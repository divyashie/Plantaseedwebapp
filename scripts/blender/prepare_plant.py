"""
Prepare a plant model in Blender for the website's interactive 3D viewer.

Typical flow (one product at a time):
  1. Generate the model from the product photo (MCP for Blender generate_3d,
     or any image-to-3D tool), or import a .glb/.fbx/.obj into Blender.
  2. Run this file in Blender (Scripting tab, or exec(open(path).read())), then:

        prepare_and_export(
            [bpy.data.objects["JadePlant"]],
            "/path/to/repo/public/models/jade-plant.glb",
            height_m=0.32,   # real height of the plant incl. pot, in metres
        )

  3. In the CMS, set the product's "3D Model" field to /models/jade-plant.glb
     (or add `model: /models/jade-plant.glb` to content/products/<slug>.md).

What it does: joins the parts into one mesh, scales it to the real height
(so "View in your room" AR shows it life-size), sets the origin at the
centre of the pot base, decimates heavy scans, shrinks huge textures and
exports a Draco-compressed GLB small enough for phones.
"""
import os

import bpy
from mathutils import Vector


def _enum_ids(op_props, name):
    return [i.identifier for i in op_props[name].enum_items]


def remove_floaters(obj, gap_ratio=0.03, keep_ratio=0.15):
    """Delete junk floating apart from the plant (e.g. bits of background or
    phone-screenshot buttons that AI generators turn into 3D blobs).

    Every leaf is usually its own loose piece, so pieces are grouped by
    proximity: pieces closer than gap_ratio x model size join one cluster.
    The biggest cluster (the plant) is kept, plus any cluster at least
    keep_ratio of its size; everything else is removed."""
    import bmesh
    from mathutils.kdtree import KDTree

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    n = len(bm.verts)
    if n == 0:
        bm.free()
        return 0
    # loose pieces
    piece = [-1] * n
    pid = 0
    for v in bm.verts:
        if piece[v.index] != -1:
            continue
        stack = [v]
        piece[v.index] = pid
        while stack:
            x = stack.pop()
            for e in x.link_edges:
                o = e.other_vert(x)
                if piece[o.index] == -1:
                    piece[o.index] = pid
                    stack.append(o)
        pid += 1
    # union pieces that are close to each other
    parent = list(range(pid))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    lo = Vector((min(v.co.x for v in bm.verts), min(v.co.y for v in bm.verts), min(v.co.z for v in bm.verts)))
    hi = Vector((max(v.co.x for v in bm.verts), max(v.co.y for v in bm.verts), max(v.co.z for v in bm.verts)))
    gap = (hi - lo).length * gap_ratio
    kd = KDTree(n)
    for v in bm.verts:
        kd.insert(v.co, v.index)
    kd.balance()
    step = max(1, n // 20000)  # sample vertices on big meshes
    for i in range(0, n, step):
        a = find(piece[i])
        for _, j, _ in kd.find_range(bm.verts[i].co, gap):
            b = find(piece[j])
            if a != b:
                parent[b] = a
    size = {}
    for i in range(n):
        r = find(piece[i])
        size[r] = size.get(r, 0) + 1
    biggest = max(size.values())
    keep = {r for r, s in size.items() if s >= biggest * keep_ratio}
    doomed = [v for v in bm.verts if find(piece[v.index]) not in keep]
    bmesh.ops.delete(bm, geom=doomed, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return len(doomed)


def prepare_and_export(objs, out_path, height_m=0.3, max_faces=60000, max_tex=2048, clean=True):
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    # include children, and turn curves/text (e.g. bevelled stems) into meshes
    wanted = {"MESH", "CURVE", "SURFACE", "META", "FONT"}
    objs = list({o for root in objs for o in [root, *root.children_recursive] if o.type in wanted})
    if not objs:
        raise ValueError("no mesh objects given")
    curves = [o for o in objs if o.type != "MESH"]
    if curves:
        bpy.ops.object.select_all(action="DESELECT")
        for o in curves:
            o.select_set(True)
        bpy.context.view_layer.objects.active = curves[0]
        bpy.ops.object.convert(target="MESH")
    # note: glTF keeps image textures and plain Principled colours; procedural
    # node colours (mix/ramp/noise) must be baked to an image first.
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    # unparent (keep world transform) so the join captures everything
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(objs) > 1:
        bpy.ops.object.join()
    plant = bpy.context.view_layer.objects.active

    if clean:
        removed = remove_floaters(plant)
        if removed:
            print(f"removed {removed} stray vertices floating apart from the plant")

    # scale to real-world height, base centred at the origin
    def bbox():
        pts = [plant.matrix_world @ Vector(c) for c in plant.bound_box]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        return lo, hi

    lo, hi = bbox()
    h = hi.z - lo.z
    if h <= 0:
        raise ValueError("model has no height")
    plant.scale *= height_m / h
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    lo, hi = bbox()
    plant.location -= Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # decimate heavy meshes (generated scans are often 200k+ faces)
    faces = len(plant.data.polygons)
    if faces > max_faces:
        mod = plant.modifiers.new("web_decimate", "DECIMATE")
        mod.ratio = max_faces / faces
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # shrink oversized textures
    for slot in plant.material_slots:
        mat = slot.material
        if not (mat and mat.use_nodes):
            continue
        for node in mat.node_tree.nodes:
            img = getattr(node, "image", None)
            if img and max(img.size) > max_tex:
                k = max_tex / max(img.size)
                img.scale(int(img.size[0] * k), int(img.size[1] * k))

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    kwargs = dict(filepath=out_path, use_selection=True, export_apply=True)
    if "GLB" in _enum_ids(props, "export_format"):
        kwargs["export_format"] = "GLB"
    if "export_draco_mesh_compression_enable" in props.keys():
        kwargs["export_draco_mesh_compression_enable"] = True
    # only this scene (the exporter otherwise walks every scene in the file)
    if "use_active_scene" in props.keys():
        kwargs["use_active_scene"] = True
    # JPEG textures: scans come out as big lossless PNGs; JPEG is ~5x smaller on phones
    if "export_image_format" in props.keys():
        fmts = _enum_ids(props, "export_image_format")
        kwargs["export_image_format"] = "JPEG" if "JPEG" in fmts else "AUTO"
        if "export_jpeg_quality" in props.keys():
            kwargs["export_jpeg_quality"] = 85
    bpy.ops.object.select_all(action="DESELECT")
    plant.select_set(True)
    bpy.ops.export_scene.gltf(**kwargs)

    size_kb = os.path.getsize(out_path) / 1024
    print(f"exported {out_path}: {len(plant.data.polygons)} faces, {size_kb:.0f} KB, height {height_m} m")
    return plant


def finish_folder(in_dir, out_dir, heights=None, default_height=0.35):
    """Batch: every .glb in in_dir (e.g. from scripts/generate/photos_to_3d.py)
    -> cleaned, real-size, web-ready out_dir/<same name>.glb.

        finish_folder("/path/generated", "/path/repo/public/models",
                      heights={"smoke-bush": 0.9, "jade-plant": 0.3})

    heights are metres including the pot. Each model is built in its own
    temporary scene so nothing else in the .blend file is touched."""
    import glob

    heights = heights or {}
    done = []
    for path in sorted(glob.glob(os.path.join(in_dir, "*.glb"))):
        name = os.path.splitext(os.path.basename(path))[0]
        scn = bpy.data.scenes.new(f"web_{name}")
        bpy.context.window.scene = scn
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        new = [o for o in bpy.data.objects if o not in before]
        prepare_and_export(new, os.path.join(out_dir, f"{name}.glb"), height_m=heights.get(name, default_height))
        done.append(name)
    print("finished:", ", ".join(done) or "nothing")
    return done
