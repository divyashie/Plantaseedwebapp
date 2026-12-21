"""
"Danielle's Garden Corner": assemble the 3D garden with the shop's plants and
export it for the website's "shop the garden" view.

Run inside Blender, with the Garden scene open:

    exec(open("scripts/blender/garden.py").read())
    create_slots()                       # once: product spots (empties)
    assemble("public/models")            # drop each product's .glb into its spot
    export_garden("public/models/garden.glb", "src/redesign/garden/hotspots.json")

A spot whose model doesn't exist yet gets a small clay-pot placeholder, so
the garden always looks complete; re-run assemble() after new models are made.
"""
import json
import math
import os

import bpy
from mathutils import Matrix, Vector

SCENE = "Garden"
SLOTS_COLLECTION = "ProductSlots"

# slug (content/products/<slug>.md) -> where it lives in the garden
#   anchor "base": model stands on the point; "hang": model's top hangs at the point
#   height: real-world height to show it at (m)
SLOTS = {
    # market display table along the back wall (top at z=0.78)
    "jade-plant":   dict(loc=(-1.45, 2.92, 0.78), anchor="base", height=0.30, rot=0.3),
    "stonecrop":    dict(loc=(-0.95, 2.95, 0.78), anchor="base", height=0.22, rot=1.0),
    "garlic-chive": dict(loc=(-0.42, 2.92, 0.78), anchor="base", height=0.45, rot=0.0),  # Golden Pothos
    "doliprane":    dict(loc=(0.10, 2.95, 0.78), anchor="base", height=0.40, rot=2.0),
    "orchid":       dict(loc=(0.56, 2.92, 0.78), anchor="base", height=0.45, rot=0.5),
    # hanging baskets on the pergola
    "depressa":     dict(loc=(-2.15, -0.05, 1.72), anchor="hang", height=0.55, rot=0.0),
    "turtle-vine":  dict(loc=(-2.15, 0.85, 1.72), anchor="hang", height=0.45, rot=1.2),
    "flaming-katy": dict(loc=(-2.15, 1.75, 1.72), anchor="hang", height=0.50, rot=2.4),
    # orchid tied to the palm trunk, like in her photo
    "oncidium":     dict(loc=(2.07, 2.43, 1.45), anchor="base", height=0.45, rot=-0.9, pot=False),
    # standing on the gravel
    "smoke-bush":   dict(loc=(1.55, 1.2, 0.0), anchor="base", height=0.95, rot=0.4),
    # the pool corner from her photo (scripts/blender/pool_corner.py)
    "potted-jade-plant": dict(loc=(3.42, 2.08, 0.52), anchor="base", height=0.32, rot=-0.4),  # on the black side table
    "amaryllis":    dict(loc=(7.2, -0.55, 0.02), anchor="base", height=0.7, rot=0.8),         # by the house wall
    "bauhinia":     dict(loc=(7.2, 1.5, 0.02), anchor="base", height=1.0, rot=2.0),
}


def _scene():
    scn = bpy.data.scenes[SCENE]
    bpy.context.window.scene = scn
    return scn


def _collection(scn):
    coll = bpy.data.collections.get(SLOTS_COLLECTION)
    if coll is None:
        coll = bpy.data.collections.new(SLOTS_COLLECTION)
        scn.collection.children.link(coll)
    return coll


def create_slots():
    scn = _scene()
    coll = _collection(scn)
    for slug, s in SLOTS.items():
        name = f"Slot_{slug}"
        e = bpy.data.objects.get(name) or bpy.data.objects.new(name, None)
        if e.name not in coll.objects:
            coll.objects.link(e)
        e.empty_display_type = "SINGLE_ARROW"
        e.empty_display_size = 0.2
        e.location = s["loc"]
        e.rotation_euler = (0, 0, s["rot"])
        e["slug"] = slug
        e["anchor"] = s["anchor"]
        e["height"] = s["height"]
        e["pot"] = s.get("pot", True)
    print("slots:", ", ".join(SLOTS))


def _bbox(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


def _fit(objs, loc, rot_z, height, anchor):
    """scale objs to `height` and stand ("base") or hang ("hang") them at loc."""
    lo, hi = _bbox(objs)
    k = height / max(1e-6, hi.z - lo.z)
    pivot = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z if anchor == "base" else hi.z))
    T = (Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot_z, 4, "Z")
         @ Matrix.Scale(k, 4) @ Matrix.Translation(-pivot))
    for o in objs:
        o.matrix_world = T @ o.matrix_world


def _attach(objs, slot):
    # the slot's matrix_world must be current, or the parent offset is applied twice
    bpy.context.view_layer.update()
    for o in objs:
        mw = o.matrix_world.copy()
        o.parent = slot
        o.matrix_world = mw


def _placeholder(slot, coll):
    """small clay pot with a leafy clump (linked copies of scene meshes)"""
    slug, anchor, h = slot["slug"], slot["anchor"], slot["height"]
    loc, rot = Vector(slot.location), slot.rotation_euler.z
    made = []
    pot_src = bpy.data.objects.get("planter_pot_clay")
    plant_src = bpy.data.objects.get("anthurium_botany_01_c")
    top_z = loc.z
    if pot_src and anchor == "base" and slot.get("pot", True):
        pot = pot_src.copy()
        coll.objects.link(pot)
        pot.name = f"Placeholder_{slug}_pot"
        _fit([pot], loc, rot, 0.16, "base")
        top_z = loc.z + 0.14
        made.append(pot)
    if plant_src:
        plant = plant_src.copy()
        coll.objects.link(plant)
        plant.name = f"Placeholder_{slug}_plant"
        if anchor == "base":
            _fit([plant], (loc.x, loc.y, top_z), rot, h * 0.55, "base")
        else:  # sits in the hanging basket
            _fit([plant], (loc.x, loc.y, loc.z - 0.12), rot, 0.22, "base")
        made.append(plant)
    return made


def assemble(models_dir):
    scn = _scene()
    coll = _collection(scn)
    bpy.context.view_layer.update()
    for slug in SLOTS:
        slot = bpy.data.objects[f"Slot_{slug}"]
        for c in list(slot.children):
            bpy.data.objects.remove(c, do_unlink=True)
        for o in [o for o in coll.objects if o.name.startswith(f"Placeholder_{slug}")]:
            bpy.data.objects.remove(o, do_unlink=True)
        path = os.path.join(models_dir, f"{slug}.glb")
        if os.path.exists(path):
            before = set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=path)
            new = [o for o in bpy.data.objects if o not in before]
            for o in new:
                for c in o.users_collection:
                    c.objects.unlink(o)
                coll.objects.link(o)
            meshes = [o for o in new if o.type == "MESH"]
            for o in new:
                if o.type != "MESH":
                    bpy.data.objects.remove(o, do_unlink=True)
            for o in meshes:
                o.name = f"Product_{slug}"
            _fit(meshes, slot.location, slot.rotation_euler.z, slot["height"], slot["anchor"])
            _attach(meshes, slot)
            print(f"{slug}: model")
        else:
            _attach(_placeholder(slot, coll), slot)
            print(f"{slug}: placeholder")


# textures are capped for the web export (tiled surfaces repeat, so 512 px holds up)
WEB_TEX_FULL = ("lawn_", "stone_pavers", "white_stucco", "palm_tree_bark")


def _scene_images(scn):
    imgs = set()
    for o in scn.objects:
        if o.type != "MESH" or not o.visible_get():
            continue
        for slot in o.material_slots:
            m = slot.material
            if m and m.use_nodes:
                imgs |= {n.image for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image}
    return imgs


def export_garden(out_glb, hotspots_json, small_tex=512, full_tex=512):
    """Export the garden as one Draco GLB plus hotspot positions (glTF Y-up).
    Textures are shrunk only for the export, then reloaded at full size."""
    scn = _scene()
    shrunk = []
    for img in _scene_images(scn):
        cap = full_tex if img.name.startswith(WEB_TEX_FULL) else small_tex
        w, h = img.size
        if max(w, h) > cap:
            k = cap / max(w, h)
            img.scale(max(1, int(w * k)), max(1, int(h * k)))
            shrunk.append(img)
    keep = {"MESH"}
    bpy.ops.object.select_all(action="DESELECT")
    for o in scn.objects:
        if o.type in keep and o.visible_get():
            o.select_set(True)
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    kw = dict(filepath=out_glb, use_selection=True, export_apply=True, export_format="GLB")
    if "use_active_scene" in props.keys():
        kw["use_active_scene"] = True
    if "export_draco_mesh_compression_enable" in props.keys():
        kw["export_draco_mesh_compression_enable"] = True
    if "export_image_format" in props.keys():
        kw["export_image_format"] = "JPEG"
        if "export_jpeg_quality" in props.keys():
            kw["export_jpeg_quality"] = 80
    try:
        bpy.ops.export_scene.gltf(**kw)
    finally:
        for img in shrunk:
            img.reload()

    spots = []
    for slug, s in SLOTS.items():
        slot = bpy.data.objects[f"Slot_{slug}"]
        kids = [c for c in slot.children_recursive if c.type == "MESH"]
        if kids:
            lo, hi = _bbox(kids)
            p = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, hi.z + 0.06 if s["anchor"] == "base" else (lo.z + hi.z) / 2))
        else:
            p = slot.location
        # Blender Z-up -> glTF Y-up: (x, y, z) -> (x, z, -y)
        spots.append({"slug": slug, "position": [round(p.x, 3), round(p.z, 3), round(-p.y, 3)],
                      "hasModel": any(c.name.startswith("Product_") for c in kids)})
    os.makedirs(os.path.dirname(hotspots_json), exist_ok=True)
    with open(hotspots_json, "w") as f:
        json.dump(spots, f, indent=2)
    print(f"exported {out_glb} ({os.path.getsize(out_glb) // 1024} KB) and {len(spots)} hotspots")
