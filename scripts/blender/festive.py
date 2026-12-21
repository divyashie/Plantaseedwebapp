"""
Christmas in Danielle's garden: fairy lights, a potted Christmas tree, a wreath,
and five gold presents hidden around the garden for the website's gift hunt.

Everything lives in the "Festive" collection of the Garden scene, so the regular
garden is untouched: export_festive() switches it on, exports
public/models/garden-festive.glb plus the gift positions, then switches it off.

Run inside Blender (repo root as the working directory):

    exec(open("scripts/blender/plant_builder.py").read())
    exec(open("scripts/blender/garden.py").read())
    exec(open("scripts/blender/festive.py").read())
    build_festive()
    export_festive("public/models/garden-festive.glb", "src/site/garden/gifts.json")
"""
import json
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

FESTIVE = "Festive"

# where the five presents hide: (x, y, look-for-a-surface-from-this-height)
GIFT_SPOTS = [
    ("hibiscus", (-2.42, -0.92), 0.2),     # under the hibiscus bush
    ("pool-pot", (2.66, 2.08), 0.2),       # behind the big pot by the pool
    ("chair", (5.53, 2.42), 1.2),          # on a patio chair seat
    ("young-palm", (4.1, 3.0), 0.2),       # at the foot of the young palm, behind the big one
    ("table", (-0.9, 2.97), 0.42),         # under the market table
]


def _festive_collection(scn):
    coll = bpy.data.collections.get(FESTIVE)
    if coll is None:
        coll = bpy.data.collections.new(FESTIVE)
    if coll.name not in scn.collection.children:
        scn.collection.children.link(coll)
    return coll


def _clear(coll):
    for o in list(coll.objects):
        me = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if me is not None and me.users == 0:
            bpy.data.meshes.remove(me)


def _glow(name, rgb, strength=4.0):
    """bulb material: coloured glass that glows (exports as glTF emissive)"""
    m = material(name, color=rgb, rough=0.25)
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    for key in ("Emission Color", "Emission"):
        if key in b.inputs:
            b.inputs[key].default_value = (*rgb, 1)
            break
    if "Emission Strength" in b.inputs:
        b.inputs["Emission Strength"].default_value = strength
    return m


def _shiny(name, rgb, metal=0.0, rough=0.35):
    m = material(name, color=rgb, rough=rough)
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Metallic"].default_value = metal
    return m


def _add(coll, name, bm, mats):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    return o


def _sphere(bm, center, r, mat_index=0, subdiv=1):
    geom = bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=r, matrix=Matrix.Translation(center))
    for f in {f for v in geom["verts"] for f in v.link_faces}:
        f.material_index = mat_index


def _box(bm, center, size, mat_index=0, rot_z=0.0):
    m = Matrix.Translation(center) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Diagonal((*size, 1.0))
    geom = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    for f in {f for v in geom["verts"] for f in v.link_faces}:
        f.material_index = mat_index


def _sag(a, b, sag, n):
    """a light string hanging between two hooks"""
    return [a.lerp(b, t) - Vector((0, 0, 4 * sag * t * (1 - t))) for t in (i / n for i in range(n + 1))]


# ------------------------------------------------------------------ fairy lights


def _light_strings(coll, rng):
    strings = []
    # under the pergola beam, scalloped between the rafters
    hooks = [-0.7, -0.2, 1.3, 2.8, 3.25]
    for a, b in zip(hooks, hooks[1:]):
        strings.append(_sag(Vector((-2.15, a, 2.17)), Vector((-2.15, b, 2.17)), 0.05 + 0.08 * (b - a) / 1.5, 18))
    # along the top of the back wall, in front of it
    xs = [-2.0 + 0.9 * i for i in range(7)]
    for a, b in zip(xs, xs[1:]):
        strings.append(_sag(Vector((a, 3.24, 2.3)), Vector((b, 3.24, 2.3)), 0.12, 14))
    # spiralling up the coconut palm
    cx, cy = 1.9, 2.34
    spiral = []
    for i in range(160):
        t = i / 159
        z = 0.45 + t * 2.4
        r = 0.27 - 0.08 * t
        a = t * 2 * math.pi * 5.5
        spiral.append(Vector((cx + r * math.cos(a), cy + r * math.sin(a), z)))
    strings.append(spiral)

    wire = bmesh.new()
    uv = wire.loops.layers.uv.new("UVMap")
    bulbs = bmesh.new()
    palette = [(1.0, 0.82, 0.45), (0.95, 0.15, 0.12), (0.2, 0.8, 0.3), (1.0, 0.65, 0.1), (0.25, 0.45, 1.0)]
    for pts in strings:
        tube(wire, uv, pts, [0.004] * len(pts), 3.0, segs=4)
        total = sum((pts[i + 1] - pts[i]).length for i in range(len(pts) - 1))
        step, acc, nxt = 0.11, 0.0, 0.05
        for i in range(len(pts) - 1):
            seg = pts[i + 1] - pts[i]
            L = seg.length
            while L > 0 and acc + L >= nxt and nxt < total:
                p = pts[i] + seg * ((nxt - acc) / L) - Vector((0, 0, 0.018))
                _sphere(bulbs, p, 0.016, rng.randrange(len(palette)))
                nxt += step
            acc += L
    _add(coll, "Festive_LightWire", wire, [material("FestiveWire", color=(0.04, 0.06, 0.04), rough=0.6)])
    return _add(coll, "Festive_LightBulbs", bulbs, [_glow(f"FestiveBulb{i}", c) for i, c in enumerate(palette)])


# ------------------------------------------------------------------ Christmas tree


def _tree(coll, rng, base=Vector((6.3, 2.78, 0.0))):
    objs = []
    pot = bpy.data.objects.new("Festive_TreePot", lathe("FestiveTreePotMe", [
        (0.0, 0.0), (0.16, 0.0), (0.2, 0.26), (0.225, 0.27), (0.225, 0.31), (0.2, 0.31), (0.0, 0.29)]))
    pot.data.materials.append(material("FestiveTerracotta", color=(0.62, 0.3, 0.17), rough=0.8))
    pot.location = base
    coll.objects.link(pot)
    objs.append(pot)

    # tiers of drooping branches, widest at the bottom, each with a jagged edge
    bm = bmesh.new()
    tiers = 9
    for k in range(tiers):
        f = k / (tiers - 1)
        z0 = 0.38 + f * 1.22
        r = 0.56 - 0.45 * f
        h = 0.3 - 0.1 * f
        n = 40
        tip = bm.verts.new(base + Vector((0, 0, z0 + h)))
        rim = []
        for i in range(n):
            a = 2 * math.pi * i / n + k * 0.4
            rr = r * (1.0 if i % 2 == 0 else 0.7) * rng.uniform(0.88, 1.1)
            rim.append(bm.verts.new(base + Vector((rr * math.cos(a), rr * math.sin(a), z0 - (rng.uniform(0.05, 0.09) if i % 2 == 0 else 0.0)))))
        for i in range(n):
            bm.faces.new((rim[i], rim[(i + 1) % n], tip))
        bm.faces.new(list(reversed(rim)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    trunk = [base + Vector((0, 0, 0.28)), base + Vector((0, 0, 0.45))]
    uv = bm.loops.layers.uv.new("UVMap")
    tube(bm, uv, trunk, [0.04, 0.035], 2.0, segs=8)
    branches = _add(coll, "Festive_Tree", bm, [material("FestivePine", color=(0.025, 0.1, 0.045), rough=0.9)])
    for p in branches.data.polygons:
        p.use_smooth = False
    objs.append(branches)

    # baubles on the outside of each tier, and a gold star on top
    orn = bmesh.new()
    for k in range(tiers - 1):
        f = k / (tiers - 1)
        z0 = 0.38 + f * 1.22
        r = (0.56 - 0.45 * f) * 0.84
        for i in range(6 - k // 2):
            a = rng.uniform(0, 2 * math.pi)
            _sphere(orn, base + Vector((r * math.cos(a), r * math.sin(a), z0 + 0.02)), rng.uniform(0.03, 0.045), rng.randrange(3), subdiv=2)
    objs.append(_add(coll, "Festive_Baubles", orn, [
        _shiny("FestiveBaubleRed", (0.75, 0.05, 0.06), metal=0.3, rough=0.2),
        _shiny("FestiveBaubleGold", (0.95, 0.68, 0.2), metal=0.8, rough=0.25),
        _shiny("FestiveBaubleSilver", (0.85, 0.87, 0.9), metal=0.9, rough=0.2)]))

    star = bmesh.new()
    top = base + Vector((0, 0, 1.98))
    pts = []
    for i in range(10):
        a = math.pi / 2 + i * math.pi / 5
        r = 0.11 if i % 2 == 0 else 0.045
        pts.append(star.verts.new(top + Vector((r * math.cos(a), 0, r * math.sin(a)))))
    face = star.faces.new(pts)
    ext = bmesh.ops.extrude_face_region(star, geom=[face])
    bmesh.ops.translate(star, vec=(0, 0.03, 0), verts=[v for v in ext["geom"] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.translate(star, vec=(0, -0.015, 0), verts=star.verts[:])
    bmesh.ops.recalc_face_normals(star, faces=star.faces[:])
    s = _add(coll, "Festive_Star", star, [_glow("FestiveStar", (1.0, 0.78, 0.25), strength=6.0)])
    for p in s.data.polygons:
        p.use_smooth = False
    objs.append(s)
    return objs


# ------------------------------------------------------------------ wreath on the back wall


def _wreath(coll, rng, center=Vector((1.0, 3.25, 1.78))):
    bm = bmesh.new()
    n = 46
    for i in range(n):  # clusters of needles round a ring, facing the garden (-Y)
        a = 2 * math.pi * i / n
        p = center + Vector((0.2 * math.cos(a), 0, 0.2 * math.sin(a)))
        _sphere(bm, p + Vector((rng.uniform(-0.02, 0.02), rng.uniform(-0.03, 0), rng.uniform(-0.02, 0.02))), rng.uniform(0.045, 0.06), 0)
    for i in range(9):  # red berries
        a = rng.uniform(0, 2 * math.pi)
        _sphere(bm, center + Vector((0.2 * math.cos(a), -0.06, 0.2 * math.sin(a))), 0.018, 1)
    # bow at the bottom
    for side in (-1, 1):
        _box(bm, center + Vector((side * 0.06, -0.07, -0.2)), (0.1, 0.02, 0.06), 1, rot_z=0)
    _box(bm, center + Vector((0, -0.08, -0.2)), (0.04, 0.03, 0.05), 1)
    for side in (-1, 1):
        _box(bm, center + Vector((side * 0.03, -0.07, -0.29)), (0.025, 0.012, 0.13), 1)
    return _add(coll, "Festive_Wreath", bm, [
        material("FestiveWreathGreen", color=(0.06, 0.22, 0.08), rough=0.85),
        _shiny("FestiveRibbon", (0.72, 0.04, 0.06), rough=0.4)])


# ------------------------------------------------------------------ the five hidden gifts


def _ground_z(scn, x, y, from_z, skip):
    """height of whatever surface is under (x, y), looking down from from_z"""
    dg = bpy.context.evaluated_depsgraph_get()
    origin = Vector((x, y, from_z))
    for _ in range(6):
        hit, loc, _n, _i, obj, _m = scn.ray_cast(dg, origin, Vector((0, 0, -1)))
        if not hit:
            return 0.0
        if obj.name in skip or obj.name.startswith("Festive_"):
            origin = loc - Vector((0, 0, 0.001))
            continue
        return loc.z
    return 0.0


def _gift(coll, name, base, size, rot):
    w, d, h = size
    bm = bmesh.new()
    _box(bm, base + Vector((0, 0, h / 2)), (w, d, h), 0, rot)
    # ribbons crossing over the lid and down the sides
    _box(bm, base + Vector((0, 0, h / 2)), (w * 0.18, d * 1.02, h * 1.02), 1, rot)
    _box(bm, base + Vector((0, 0, h / 2)), (w * 1.02, d * 0.18, h * 1.02), 1, rot)
    # bow: two loops and a knot
    for side in (-1, 1):
        off = Matrix.Rotation(rot, 4, "Z") @ Vector((side * w * 0.16, 0, 0))
        _box(bm, base + off + Vector((0, 0, h + 0.022)), (w * 0.3, d * 0.12, 0.04), 1, rot + side * 0.35)
    _box(bm, base + Vector((0, 0, h + 0.02)), (w * 0.14, d * 0.14, 0.035), 1, rot)
    o = _add(coll, name, bm, [_shiny("FestiveGiftGold", (0.92, 0.66, 0.16), metal=0.55, rough=0.3), bpy.data.materials["FestiveRibbon"]])
    for p in o.data.polygons:
        p.use_smooth = False
    return o


def _gifts(coll, scn, rng):
    gifts = []
    for i, (gid, (x, y), from_z) in enumerate(GIFT_SPOTS):
        z = _ground_z(scn, x, y, from_z, skip=set())
        size = (rng.uniform(0.23, 0.27), rng.uniform(0.2, 0.24), rng.uniform(0.16, 0.19))
        o = _gift(coll, f"Festive_Gift_{i + 1}", Vector((x, y, z + 0.002)), size, rng.uniform(-0.6, 0.6))
        gifts.append((gid, o, Vector((x, y, z + size[2] + 0.06))))
    return gifts


# ------------------------------------------------------------------ build + export


def build_festive(seed=24):
    rng = random.Random(seed)
    scn = bpy.data.scenes["Garden"]
    bpy.context.window.scene = scn
    coll = _festive_collection(scn)
    _clear(coll)
    _wreath(coll, rng)  # defines the ribbon material the gifts reuse
    _light_strings(coll, rng)
    _tree(coll, rng)
    gifts = _gifts(coll, scn, rng)
    faces = sum(len(o.data.polygons) for o in coll.objects if o.type == "MESH")
    print(f"festive: {len(coll.objects)} objects, {faces} faces, gifts at",
          [(g, tuple(round(c, 2) for c in p)) for g, _o, p in gifts])
    return gifts


def set_festive(on):
    lc = bpy.context.view_layer.layer_collection.children.get(FESTIVE)
    if lc is not None:
        lc.exclude = not on


def export_festive(out_glb, gifts_json):
    """garden + decorations -> out_glb; gift hunt positions (glTF Y-up) -> gifts_json"""
    bpy.context.window.scene = bpy.data.scenes["Garden"]
    set_festive(True)
    bpy.context.view_layer.update()
    try:
        tmp_spots = os.path.join(bpy.app.tempdir or "/tmp", "festive_hotspots.json")
        export_garden(out_glb, tmp_spots)
        gifts = []
        for i, (gid, _xy, _z) in enumerate(GIFT_SPOTS):
            o = bpy.data.objects[f"Festive_Gift_{i + 1}"]
            cs = [o.matrix_world @ Vector(c) for c in o.bound_box]
            # the middle of the box, so the tap target sits right on the present
            p = Vector((sum(c.x for c in cs) / 8, sum(c.y for c in cs) / 8, (min(c.z for c in cs) + max(c.z for c in cs)) / 2))
            gifts.append({"id": gid, "position": [round(p.x, 3), round(p.z, 3), round(-p.y, 3)]})
        with open(gifts_json, "w") as f:
            json.dump(gifts, f, indent=2)
        print(f"wrote {len(gifts)} gift positions to {gifts_json}")
    finally:
        set_festive(False)
