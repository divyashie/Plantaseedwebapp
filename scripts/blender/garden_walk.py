"""
Danielle's enchanted garden walk: a winding stepping-stone path through an evening
forest, lit by lanterns, fairy lights and fireflies, with every plant from her shop
growing beside it, ending in a lantern-lit clearing around her blue pool.

The website shows it like Street View: a 360 degree render from each stop on the path
(public/images/walk/stop-N.jpg), a little walking figure on a map, and tags on the plants.

Run inside Blender, repo root as the working directory:

    for f in ("plant_builder", "more_plants", "garden", "pool_corner", "festive", "garden_walk"):
        exec(open(f"scripts/blender/{f}.py").read())
    build_walk()                       # the GardenWalk scene
    render_walk("public/images/walk")  # 360 renders, map, posters + src/site/garden/walk.json

Forest assets (trees, ferns, shrubs, forest floor, sky) are CC0 from Poly Haven, kept in
../polyhaven next to the .blend (see POLYHAVEN). Danielle's plants are the shop's own
models from public/models.
"""
import glob
import json
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

WALK = "GardenWalk"
POLYHAVEN = "/Users/divyashie/Documents/dev_plantaseed/polyhaven"
EYE = 1.6  # camera height at each stop (m)

# the path's centre line (x, y); a Catmull-Rom spline runs through these
PATH_CTRL = [(0.0, -2.0), (0.0, 0.0), (0.6, 3.5), (-1.2, 7.0), (-1.3, 10.5), (0.8, 13.5), (2.8, 16.5),
             (2.6, 20.0), (0.6, 23.0), (0.4, 26.0), (0.6, 28.0)]
STOP_EVERY = 3.1        # metres of path between stops
POOL_AT = Vector((0.55, 28.75))  # the clearing with her pool, at the end of the path

# where each shop plant grows: (slug, stop index, side -1 left / +1 right, offset along path m,
#   distance from the path centre m, stand: "stump" | "stone" | "ground" | "hang" | "palm", height m)
PLANTS = [
    ("amaryllis",         0, -1, 0.9, 1.15, "stone", 0.7),
    ("bauhinia",          0, +1, 0.9, 1.25, "ground", 1.0),
    ("jade-plant",        1, -1, 0.7, 1.1, "stump", 0.3),
    ("stonecrop",         1, +1, 0.5, 1.05, "stone", 0.22),
    ("depressa",          2, -1, 1.2, 0.55, "hang", 0.55),
    ("turtle-vine",       2, 0, 1.2, 0.0, "hang", 0.45),
    ("flaming-katy",      2, +1, 1.2, 0.55, "hang", 0.5),
    ("potted-jade-plant", 3, +1, 0.7, 1.1, "stump", 0.32),
    ("garlic-chive",      3, -1, 0.9, 1.15, "stump", 0.45),
    ("orchid",            4, -1, 0.8, 1.15, "stone", 0.45),
    ("oncidium",          5, +1, 0.6, 1.35, "palm", 0.45),
    ("doliprane",         5, -1, 0.9, 1.1, "stump", 0.4),
    ("smoke-bush",        6, +1, 1.0, 1.3, "ground", 0.95),
]

# the five presents of the Christmas hunt: (gift id, stop index, side, offset along, distance from
# centre, perched on a stump). They sit a little ahead of their stop, so you see them as you arrive
# rather than finding them under your feet. The ids are the ones the old 3D garden used, so presents
# visitors already found stay found.
GIFTS = [("table", 0, -1, 2.2, 0.75, False),      # under the entrance arch
         ("hibiscus", 2, -1, 2.3, 1.35, True),    # past the hanging baskets
         ("chair", 3, -1, 2.3, 1.4, True),        # on a stump past the golden pothos
         ("young-palm", 5, +1, 2.2, 1.4, True),   # on a stump past the palm
         ("pool-pot", 9, -1, 0.0, 1.6, False)]    # by the pool

# ------------------------------------------------------------------ path geometry


def _catmull(pts, n_per=24):
    out = []
    P = [Vector((x, y, 0)) for x, y in pts]
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(n_per):
            t = k / n_per
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-2].copy())
    return out


def path_points():
    return _catmull(PATH_CTRL)


def _arc(pts):
    s = [0.0]
    for i in range(1, len(pts)):
        s.append(s[-1] + (pts[i] - pts[i - 1]).length)
    return s


def at_s(pts, arc, s):
    """(position, unit tangent, unit left normal) at arc length s"""
    s = max(0.0, min(arc[-1] - 1e-4, s))
    i = max(0, np.searchsorted(arc, s) - 1)
    f = (s - arc[i]) / max(1e-9, arc[i + 1] - arc[i])
    p = pts[i].lerp(pts[i + 1], f)
    t = (pts[i + 1] - pts[i]).normalized()
    return p, t, Vector((-t.y, t.x, 0))


def stops():
    pts = path_points()
    arc = _arc(pts)
    n = int(arc[-1] // STOP_EVERY) + 1
    out = [arc[0] + 0.3 + STOP_EVERY * k for k in range(n) if arc[0] + 0.3 + STOP_EVERY * k < arc[-1] - 1.6]
    out.append(arc[-1] - 0.15)  # the last stop: at the pool's edge
    return pts, arc, out


def dist_to_path(pts, x, y):
    q = np.array([[p.x, p.y] for p in pts])
    return float(np.min(np.hypot(q[:, 0] - x, q[:, 1] - y)))

# ------------------------------------------------------------------ helpers


def _walk_coll(name, parent):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
    if c.name not in parent.children:
        parent.children.link(c)
    return c


def _clear_walk(coll):
    for o in list(coll.objects):
        me = o.data if o.type == "MESH" else None
        bpy.data.objects.remove(o, do_unlink=True)
        if me is not None and me.users == 0:
            bpy.data.meshes.remove(me)


def _bbox(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


def _place_copy(src_objs, coll, loc, rot, height=None, scale=None, name=None):
    """linked copies of src_objs (meshes shared), base centred at loc"""
    lo, hi = _bbox(src_objs)
    k = scale if scale is not None else height / max(1e-6, hi.z - lo.z)
    pivot = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    T = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Scale(k, 4) @ Matrix.Translation(-pivot)
    out = []
    for o in src_objs:
        c = o.copy()
        coll.objects.link(c)
        c.matrix_world = T @ o.matrix_world
        c.hide_render = False
        c.hide_viewport = False
        if name:
            c.name = name
        out.append(c)
    return out


def _src(prefix):
    return [o for o in bpy.data.collections["WalkAssets"].objects if o.type == "MESH" and o.get("ph") == prefix]


def _noise_mat(name, base, dark, scale=6.0, rough=0.8, bump=0.3):
    """procedural material (renders only; the walk is never exported to glTF)"""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nz = nt.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = scale
    nz.inputs["Detail"].default_value = 8
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*dark, 1)
    ramp.color_ramp.elements[1].color = (*base, 1)
    bm = nt.nodes.new("ShaderNodeBump")
    bm.inputs["Strength"].default_value = bump
    nt.links.new(nz.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(nz.outputs["Fac"], bm.inputs["Height"])
    nt.links.new(bm.outputs["Normal"], b.inputs["Normal"])
    b.inputs["Roughness"].default_value = rough
    nt.links.new(b.outputs[0], out.inputs[0])
    return m


def _glow_mat(name, rgb, strength):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    e = nt.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = (*rgb, 1)
    e.inputs["Strength"].default_value = strength
    nt.links.new(e.outputs[0], out.inputs[0])
    return m


def _forest_floor_mat():
    m = bpy.data.materials.get("WalkForestFloor")
    if m is not None:
        return m
    m = bpy.data.materials.new("WalkForestFloor")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1 / 3.0, 1 / 3.0, 1)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    d = f"{POLYHAVEN}/forest_leaves_02"

    def tex(pattern, non_color=False):
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(glob.glob(f"{d}/*{pattern}*")[0], check_existing=True)
        if non_color:
            t.image.colorspace_settings.name = "Non-Color"
        nt.links.new(mp.outputs["Vector"], t.inputs["Vector"])
        return t
    diff, rough, nor = tex("diff"), tex("rough", True), tex("nor_gl", True)
    hue = nt.nodes.new("ShaderNodeHueSaturation")  # a little greener and darker: mossy, evening
    hue.inputs["Hue"].default_value = 0.53
    hue.inputs["Value"].default_value = 0.85
    nt.links.new(diff.outputs["Color"], hue.inputs["Color"])
    nt.links.new(hue.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(rough.outputs["Color"], b.inputs["Roughness"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(nor.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    nt.links.new(b.outputs[0], out.inputs[0])
    return m

# ------------------------------------------------------------------ pieces


def build_ground(coll, pts):
    """forest floor, a soft soil strip under the path, and stepping stones"""
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=90, y_segments=110, size=1.0)
    rng = np.random.default_rng(5)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((0.5, 14.5, 0)) @ Matrix.Diagonal((22, 27, 1, 1)), verts=bm.verts)
    for v in bm.verts:  # gentle undulation, flat where the path runs
        d = dist_to_path(pts, v.co.x, v.co.y)
        v.co.z = 0.18 * math.sin(v.co.x * 0.7) * math.cos(v.co.y * 0.5) * min(1.0, max(0.0, (d - 1.2) / 2.0))
        e = ((v.co.x - POOL_AT.x) / 2.6) ** 2 + ((v.co.y - POOL_AT.y) / 1.95) ** 2
        if e < 1.6:  # flat round the pool, and a pit where it sits
            v.co.z = -1.5 if e < 0.62 else 0.0
    me = bpy.data.meshes.new("WalkGround")
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(_forest_floor_mat())
    ground = bpy.data.objects.new("Walk_Ground", me)
    coll.objects.link(ground)

    soil = _forest_floor_mat().copy()  # the same leaf litter, trodden darker
    soil.name = "WalkPathEarth"
    hs = next(n for n in soil.node_tree.nodes if n.type == "HUE_SAT")
    hs.inputs["Value"].default_value = 0.45
    hs.inputs["Saturation"].default_value = 0.7
    stone = _noise_mat("WalkSteppingStone", (0.3, 0.28, 0.24), (0.17, 0.17, 0.14), scale=18, rough=0.8, bump=0.35)
    arc = _arc(pts)
    bm = bmesh.new()
    left, right = [], []
    for s in np.arange(0, arc[-1], 0.25):
        p, t, n = at_s(pts, arc, s)
        w = 0.6 + 0.08 * math.sin(s * 1.3)
        left.append(bm.verts.new(p + n * w + Vector((0, 0, 0.012))))
        right.append(bm.verts.new(p - n * w + Vector((0, 0, 0.012))))
    for i in range(len(left) - 1):
        bm.faces.new((right[i], right[i + 1], left[i + 1], left[i]))
    me = bpy.data.meshes.new("WalkPathSoil")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(soil)
    strip = bpy.data.objects.new("Walk_PathSoil", me)
    coll.objects.link(strip)

    srng = random.Random(9)
    bm = bmesh.new()
    s = 0.2
    side = 1
    while s < arc[-1] - 0.2:
        p, t, n = at_s(pts, arc, s)
        c = p + n * side * srng.uniform(0.05, 0.16)
        ring = []
        R = srng.uniform(0.2, 0.27)
        rot = srng.uniform(0, 6.28)
        for k in range(14):
            a = 2 * math.pi * k / 14
            r = R * (1 + 0.16 * math.sin(3 * a + rot) + srng.uniform(-0.05, 0.05))
            ring.append(Vector((c.x + r * math.cos(a) * 1.15, c.y + r * math.sin(a), 0.0)))
        top = [bm.verts.new((q.x, q.y, 0.05)) for q in ring]
        bot = [bm.verts.new((q.x, q.y, -0.02)) for q in ring]
        bm.faces.new(top)
        for k in range(14):
            k2 = (k + 1) % 14
            bm.faces.new((bot[k], bot[k2], top[k2], top[k]))
        s += srng.uniform(0.5, 0.6)
        side = -side
    me = bpy.data.meshes.new("WalkStones")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(stone)
    stones = bpy.data.objects.new("Walk_SteppingStones", me)
    coll.objects.link(stones)
    return [ground, strip, stones]


def build_forest(coll, pts, rng, keep_clear):
    """trees and palms further back, a dense understorey of ferns and shrubs closer in"""
    trees = [(_src("tree_small_02"), (3.8, 5.6)), (_src("island_tree_02"), (3.0, 4.2))]
    palm = [o for o in bpy.data.objects if o.name.startswith(("Palm_Trunk", "Palm_Frond", "Palm_Coconut"))
            and o.users_collection and o.users_collection[0].name != coll.name and "Walk" not in o.name]
    under = [(_src("fern_02"), 0.45, 0.95), (_src("shrub_01"), 0.5, 0.9)]
    for name in ("anthurium_botany_01_a", "anthurium_botany_01_b", "pachira_aquatica_01_leaves_d", "potted_plant_02_leaves"):
        o = bpy.data.objects.get(name)
        if o is None:
            continue
        group = [o]
        if name.startswith("pachira"):
            group.append(bpy.data.objects["pachira_aquatica_01_bark_d"])
        under.append((group, 0.6 if name.startswith("anth") else 1.4, 1.1))
    made = []

    def clear(x, y, r):
        if dist_to_path(pts, x, y) < r:
            return False
        return all((Vector((x, y)) - Vector(c[:2])).length > c[2] for c in keep_clear)

    # tall trees: an avenue on both sides, 3-7 m from the path
    arc = _arc(pts)
    s = -1.0
    while s < arc[-1] + 3:
        for side in (-1, 1):
            if rng.random() < 0.2:
                continue
            p, t, n = at_s(pts, arc, s)
            q = p + n * side * rng.uniform(3.2, 6.5) + t * rng.uniform(-1, 1)
            if not clear(q.x, q.y, 3.0):
                continue
            src, hr = trees[rng.randrange(2)] if rng.random() > 0.25 or not palm else (None, None)
            if src is None:
                made += _place_copy(palm, coll, (q.x, q.y, 0), rng.uniform(0, 6.28), scale=rng.uniform(0.8, 1.1))
            else:
                made += _place_copy(src, coll, (q.x, q.y, 0), rng.uniform(0, 6.28), height=rng.uniform(*hr))
        s += rng.uniform(2.2, 3.2)
    # understorey along the edges
    s = -1.5
    while s < arc[-1] + 2:
        for side in (-1, 1):
            p, t, n = at_s(pts, arc, s)
            d = rng.uniform(1.15, 3.2)
            q = p + n * side * d + t * rng.uniform(-0.4, 0.4)
            if not clear(q.x, q.y, 1.05):
                continue
            src, h0, h1 = under[rng.randrange(len(under))]
            made += _place_copy(src, coll, (q.x, q.y, 0), rng.uniform(0, 6.28), height=rng.uniform(h0, h1) * (0.8 + 0.25 * d / 3))
        s += rng.uniform(0.55, 0.9)
    return made


def build_arch(coll, p, t, n, rng, sign=True):
    """rustic wooden arch over the path"""
    wood = _noise_mat("WalkRusticWood", (0.2, 0.13, 0.08), (0.08, 0.05, 0.03), scale=20, rough=0.85, bump=0.6)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    w, h = 0.95, 2.45
    for side in (-1, 1):
        base = p + n * side * w
        tube(bm, uv, [base + Vector((0, 0, z)) + Vector((rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02), 0))
                      for z in np.linspace(0, h, 6)], [0.06, 0.058, 0.055, 0.052, 0.05, 0.05], 3.0, segs=8)
    top = [p + n * w * math.cos(a) + Vector((0, 0, h + 0.35 * math.sin(a))) for a in np.linspace(0, math.pi, 12)]
    tube(bm, uv, top, [0.05] * 12, 3.0, segs=8)
    me = bpy.data.meshes.new("WalkArch")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(wood)
    arch = bpy.data.objects.new("Walk_Arch", me)
    coll.objects.link(arch)
    objs = [arch]
    if sign:
        txt = bpy.data.curves.new("WalkSignText", "FONT")
        txt.body = "Danielle's Garden"
        txt.align_x = "CENTER"
        txt.size = 0.17
        txt.extrude = 0.006
        to = bpy.data.objects.new("Walk_Sign", txt)
        to.data.materials.append(_glow_mat("WalkSignGlow", (1.0, 0.82, 0.5), 2.5))
        coll.objects.link(to)
        to.matrix_world = Matrix.Translation(p + Vector((0, 0, h + 0.18)) - t * 0.06) @ \
            Vector((0, -1, 0)).rotation_difference(-t).to_matrix().to_4x4() @ Matrix.Rotation(math.pi / 2, 4, "X")
        objs.append(to)
    return objs, top


def lantern(coll, at, rng, hang=False, energy=35.0):
    """small black lantern with warm glass and a real light inside"""
    metal = bpy.data.materials.get("BlackMetal") or material("BlackMetal", color=(0.015, 0.015, 0.017), rough=0.45)
    glass = _glow_mat("WalkLanternGlow", (1.0, 0.62, 0.28), 6.0)
    bm = bmesh.new()
    h = 0.24
    if not hang:  # on a short post
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 0.45)) @ Matrix.Diagonal((0.045, 0.045, 0.9, 1)))
    base_z = 0.9 if not hang else 0.0
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, base_z + 0.01)) @ Matrix.Diagonal((0.16, 0.16, 0.02, 1)))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=4, radius1=0.12, radius2=0.01, depth=0.08,
                          matrix=Matrix.Translation((0, 0, base_z + h + 0.04)) @ Matrix.Rotation(math.pi / 4, 4, "Z"))
    me = bpy.data.meshes.new("WalkLanternFrame")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(metal)
    fr = bpy.data.objects.new("Walk_Lantern", me)
    fr.location = at
    coll.objects.link(fr)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, base_z + 0.02 + h / 2)) @ Matrix.Diagonal((0.12, 0.12, h, 1)))
    me = bpy.data.meshes.new("WalkLanternGlass")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(glass)
    gl = bpy.data.objects.new("Walk_LanternGlass", me)
    gl.location = at
    coll.objects.link(gl)
    li = bpy.data.lights.new("WalkLanternLight", "POINT")
    li.energy = energy
    li.color = (1.0, 0.66, 0.34)
    li.shadow_soft_size = 0.06
    lo = bpy.data.objects.new("Walk_LanternLight", li)
    lo.location = Vector(at) + Vector((0, 0, base_z + 0.02 + h / 2))
    coll.objects.link(lo)
    return [fr, gl, lo]


def fairy_lights(coll, strings, rng):
    """warm white bulbs strung along wires (festive.py helpers)"""
    wire = bmesh.new()
    uv = wire.loops.layers.uv.new("UVMap")
    bulbs = bmesh.new()
    for pts in strings:
        tube(wire, uv, pts, [0.004] * len(pts), 3.0, segs=4)
        total = sum((pts[i + 1] - pts[i]).length for i in range(len(pts) - 1))
        acc, nxt = 0.0, 0.05
        for i in range(len(pts) - 1):
            seg = pts[i + 1] - pts[i]
            L = seg.length
            while L > 0 and acc + L >= nxt and nxt < total:
                _sphere(bulbs, pts[i] + seg * ((nxt - acc) / L) - Vector((0, 0, 0.015)), 0.014, 0)
                nxt += 0.12
            acc += L
    a = _add(coll, "Walk_FairyWire", wire, [material("FestiveWire", color=(0.04, 0.06, 0.04), rough=0.6)])
    b = _add(coll, "Walk_FairyBulbs", bulbs, [_glow_mat("WalkFairyGlow", (1.0, 0.8, 0.5), 9.0)])
    return [a, b]


def fireflies(coll, pts, rng, n=260):
    bm = bmesh.new()
    arc = _arc(pts)
    for _ in range(n):
        p, t, nn = at_s(pts, arc, rng.uniform(-1, arc[-1] + 2))
        q = p + nn * rng.uniform(-4.5, 4.5) + Vector((0, 0, rng.uniform(0.3, 2.6)))
        if dist_to_path(pts, q.x, q.y) < 0.5 and q.z < 2.0:
            continue
        _sphere(bm, q, rng.uniform(0.006, 0.011), 0, subdiv=1)
    return [_add(coll, "Walk_Fireflies", bm, [_glow_mat("WalkFireflyGlow", (0.85, 1.0, 0.45), 28.0)])]


def mushrooms(coll, pts, rng, n=40):
    """little glowing mushrooms tucked along the path edges"""
    stem = _noise_mat("WalkMushStem", (0.75, 0.72, 0.62), (0.5, 0.47, 0.4), scale=30, rough=0.6, bump=0.1)
    cap = _glow_mat("WalkMushGlow", (0.4, 0.85, 1.0), 1.6)
    bm_s, bm_c = bmesh.new(), bmesh.new()
    arc = _arc(pts)
    for _ in range(n):
        p, t, nn = at_s(pts, arc, rng.uniform(0, arc[-1]))
        base = p + nn * rng.choice((-1, 1)) * rng.uniform(0.75, 1.05)
        for _k in range(rng.randint(1, 4)):
            c = base + Vector((rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), 0))
            h = rng.uniform(0.04, 0.1)
            bmesh.ops.create_cone(bm_s, cap_ends=True, segments=8, radius1=0.008, radius2=0.006, depth=h,
                                  matrix=Matrix.Translation(c + Vector((0, 0, h / 2))))
            bmesh.ops.create_uvsphere(bm_c, u_segments=10, v_segments=5, radius=h * 0.45,
                                      matrix=Matrix.Translation(c + Vector((0, 0, h))) @ Matrix.Diagonal((1, 1, 0.45, 1)))
    return [_add(coll, "Walk_MushStems", bm_s, [stem]), _add(coll, "Walk_MushCaps", bm_c, [cap])]


def stand(coll, kind, at, rng):
    """what a plant stands on: a mossy stump, a flat stone or nothing"""
    if kind == "stump":
        bark = _noise_mat("WalkStumpBark", (0.11, 0.065, 0.035), (0.035, 0.022, 0.012), scale=18, rough=0.9, bump=1.0)
        h = rng.uniform(0.35, 0.5)
        prof = [(0.0, 0.0), (0.24, 0.0), (0.2, 0.05), (0.17, h * 0.5), (0.16, h), (0.0, h)]
        me = lathe("WalkStumpMe", prof, steps=20)
        me.transform(Matrix.Translation(at))
        return [add(coll, "Walk_Stump", me, bark)], h
    if kind == "stone":
        st = bpy.data.materials["WalkSteppingStone"]
        h = rng.uniform(0.18, 0.28)
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=0.3,
                                  matrix=Matrix.Translation(at) @ Matrix.Diagonal((1.05, 0.9, h / 0.3, 1)))
        for v in bm.verts:
            v.co.z = max(v.co.z, at.z - 0.02)
            v.co += Vector((rng.uniform(-0.015, 0.015), rng.uniform(-0.015, 0.015), 0))
        top = max(v.co.z for v in bm.verts)
        for v in bm.verts:  # flatten the top so the pot sits on it
            if v.co.z > top - h * 0.25:
                v.co.z = top - h * 0.12
        return [_add(coll, "Walk_Stone", bm, [st])], h * 0.88
    return [], 0.0


def import_product(coll, slug, loc, rot, height, anchor="base"):
    path = f"public/models/{slug}.glb"
    if not os.path.exists(path):
        return []
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    for o in new:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        coll.objects.link(o)
    meshes = [o for o in new if o.type == "MESH"]
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    for o in meshes:
        o.name = f"WalkPlant_{slug}"
        o["slug"] = slug
    _fit(meshes, loc, rot, height, anchor)
    return meshes


def build_pool_clearing(coll, rng):
    """her blue pool, copied from the pool corner, in a clearing ringed by lanterns"""
    objs = []
    src = [bpy.data.objects.get(n) for n in ("Pool_Shell", "Pool_WaterSurface")]
    src = [o for o in src if o is not None]
    if src:
        T = Matrix.Translation(Vector((POOL_AT.x, POOL_AT.y, 0.0)) - Vector((5.05, -0.45, 0))) @ Matrix.Identity(4)
        R = Matrix.Translation((POOL_AT.x, POOL_AT.y, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Translation((-POOL_AT.x, -POOL_AT.y, 0))
        for o in src:
            c = o.copy()
            c.data = o.data.copy()
            coll.objects.link(c)
            c.matrix_world = R @ T @ o.matrix_world
            c.name = "Walk_" + o.name
            objs.append(c)
    # a flat band of earth from the pool lip out to the forest floor
    rim = bmesh.new()
    inner = [rim.verts.new((POOL_AT.x + 2.12 * math.cos(a), POOL_AT.y + 1.48 * math.sin(a), 0.01)) for a in np.linspace(0, 2 * math.pi, 64, endpoint=False)]
    outer = [rim.verts.new((POOL_AT.x + 3.1 * math.cos(a), POOL_AT.y + 2.4 * math.sin(a), 0.01)) for a in np.linspace(0, 2 * math.pi, 64, endpoint=False)]
    for j in range(64):
        j2 = (j + 1) % 64
        rim.faces.new((inner[j], outer[j], outer[j2], inner[j2]))
    objs.append(_add(coll, "Walk_PoolRim", rim, [bpy.data.materials["WalkPathEarth"]]))
    # a ring of lanterns round the pool
    pts, arc, stop_s = stops()
    last, _t, _n = at_s(pts, arc, stop_s[-1])
    for k in range(7):
        a = 2 * math.pi * k / 7 + 0.3
        at = Vector((POOL_AT.x + math.cos(a) * 2.9, POOL_AT.y + math.sin(a) * 2.3, 0.0))
        if (at - Vector((last.x, last.y, 0))).length < 1.8:  # keep the view from the last stop open
            continue
        objs += lantern(coll, at, rng, energy=18)
    return objs


def setup_world(scn):
    w = bpy.data.worlds.get("WalkEvening") or bpy.data.worlds.new("WalkEvening")
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(glob.glob(f"{POLYHAVEN}/mossy_forest/*.hdr")[0], check_existing=True)
    tint = nt.nodes.new("ShaderNodeMix")  # dusk: push the forest sky toward deep blue
    tint.data_type = "RGBA"
    tint.blend_type = "MULTIPLY"
    tint.inputs["Factor"].default_value = 1.0
    # the Mix node has float, vector and colour sockets all named A/B/Result: take the colour ones
    ca, cb = [i for i in tint.inputs if i.type == "RGBA"][:2]
    cres = next(o for o in tint.outputs if o.type == "RGBA")
    cb.default_value = (0.72, 0.82, 1.0, 1)
    nt.links.new(env.outputs["Color"], ca)
    nt.links.new(cres, bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.5
    nt.links.new(bg.outputs[0], out.inputs["Surface"])
    scn.world = w
    # thin evening mist in a box over the walk (a world volume would swallow the sky)
    mist = bpy.data.objects.get("Walk_Mist")
    if mist is None:
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.5, 14.5, 5.0)) @ Matrix.Diagonal((46, 56, 10, 1)))
        me = bpy.data.meshes.new("WalkMist")
        bm.to_mesh(me)
        bm.free()
        mist = bpy.data.objects.new("Walk_Mist", me)
        scn.collection.objects.link(mist)
    m = bpy.data.materials.get("WalkMist") or bpy.data.materials.new("WalkMist")
    m.use_nodes = True
    m.node_tree.nodes.clear()
    mo = m.node_tree.nodes.new("ShaderNodeOutputMaterial")
    vol = m.node_tree.nodes.new("ShaderNodeVolumeScatter")
    vol.inputs["Density"].default_value = 0.005
    vol.inputs["Anisotropy"].default_value = 0.35
    m.node_tree.links.new(vol.outputs[0], mo.inputs["Volume"])
    mist.data.materials.clear()
    mist.data.materials.append(m)
    # a cool moonlight from high behind, for rim light on the leaves
    moon = bpy.data.objects.get("Walk_Moon")
    if moon is None:
        moon = bpy.data.objects.new("Walk_Moon", bpy.data.lights.new("WalkMoon", "SUN"))
        scn.collection.objects.link(moon)
    moon.data.energy = 0.9
    moon.data.color = (0.65, 0.75, 1.0)
    moon.data.angle = math.radians(2)
    moon.rotation_euler = (math.radians(50), 0, math.radians(200))
    # rich, not washed out: a light mist and AgX's punchier look
    scn.view_settings.exposure = 0.3
    for look in ("AgX - Punchy", "AgX - High Contrast"):
        try:
            scn.view_settings.look = look
            break
        except TypeError:
            pass
    scn.cycles.volume_max_steps = 64
    scn.cycles.volume_step_rate = 4.0


# ------------------------------------------------------------------ build


def place_gifts(fest, pts, arc, stop_s, rng):
    """the five hidden presents (shown only in the Christmas renders); safe to re-run on a
    built walk: it replaces just the presents and their stumps"""
    for o in [o for o in fest.objects if o.name.startswith("WalkGift")]:
        bpy.data.objects.remove(o, do_unlink=True)
    for i, (gid, si, side, along, off, perch) in enumerate(GIFTS):
        s = stop_s[min(si, len(stop_s) - 1)] + along
        p, t, n = at_s(pts, arc, s)
        q = p + n * side * off
        z = 0.0
        if gid == "pool-pot":
            q = Vector((POOL_AT.x - 2.6, POOL_AT.y - 0.6, 0))
        if perch:  # the stump is part of the Christmas set, so the everyday renders don't change
            ob, z = stand(fest, "stump", Vector((q.x, q.y, 0.0)), rng)
            for o in ob:
                o.name = f"WalkGiftPerch_{gid}"
        g = _gift(fest, f"WalkGift_{gid}", Vector((q.x, q.y, z + 0.002)), (0.3, 0.26, 0.21), rng.uniform(-0.6, 0.6))
        g["gift"] = gid


def build_walk(seed=12):
    rng = random.Random(seed)
    scn = bpy.data.scenes.get(WALK) or bpy.data.scenes.new(WALK)
    bpy.context.window.scene = scn
    world = _walk_coll("WalkWorld", scn.collection)
    plants = _walk_coll("WalkPlants", scn.collection)
    fest = _walk_coll("WalkFestive", scn.collection)
    for c in (world, plants, fest):
        _clear_walk(c)
    assets = bpy.data.collections.get("WalkAssets")
    if assets is not None:  # forest sources stay hidden; copies are placed in WalkWorld
        lc = bpy.context.view_layer.layer_collection.children.get("WalkAssets")
        if lc is not None:
            lc.exclude = True
    setup_world(scn)
    pts, arc, stop_s = stops()
    objs = build_ground(world, pts)

    # the shop's plants, beside their stops
    keep_clear = []
    arch_top = None
    for slug, si, side, along, off, kind, h in PLANTS:
        s = stop_s[min(si, len(stop_s) - 1)] + along
        p, t, n = at_s(pts, arc, s)
        if kind == "hang":
            if arch_top is None:
                p0, t0, n0 = at_s(pts, arc, stop_s[si] + along)
                a, arch_top = build_arch(world, p0, t0, n0, rng, sign=False)
                objs += a
                strings = [_sag(arch_top[i], arch_top[i + 1], 0.02, 6) for i in range(len(arch_top) - 1)]
                objs += fairy_lights(world, strings, rng)
            hook = p + n * side * off + Vector((0, 0, 2.45 + 0.35 * math.cos(off / 0.95 * math.pi / 2) - 0.02))
            chain = material("Chain", color=(0.2, 0.2, 0.2), rough=0.4, ) if not bpy.data.materials.get("Chain") else bpy.data.materials["Chain"]
            bm = bmesh.new()
            uv = bm.loops.layers.uv.new("UVMap")
            tube(bm, uv, [hook, hook - Vector((0, 0, 0.55))], [0.004, 0.004], 1.0, segs=4)
            objs.append(_add(world, f"Walk_Chain_{slug}", bm, [chain]))
            objs += import_product(plants, slug, hook - Vector((0, 0, 0.5)), rng.uniform(0, 6.28), h, "hang")
            continue
        q = p + n * side * off
        keep_clear.append((q.x, q.y, 0.95))
        if kind == "palm":
            palm = [o for o in bpy.data.objects if o.name.startswith(("Palm_Trunk", "Palm_Frond", "Palm_Coconut"))
                    and o.users_collection and o.users_collection[0].name not in ("WalkWorld", "WalkPlants")]
            tp = q + n * side * 0.35
            objs += _place_copy(palm, world, (tp.x, tp.y, 0), rng.uniform(0, 6.28), scale=1.0)
            keep_clear.append((tp.x, tp.y, 0.8))
            objs += import_product(plants, slug, Vector((q.x, q.y, 1.35)), math.atan2(-n.y * side, -n.x * side), h)
            continue
        ob, top = stand(world, kind, Vector((q.x, q.y, 0.0)), rng)
        objs += ob
        objs += import_product(plants, slug, Vector((q.x, q.y, top)), rng.uniform(0, 6.28), h)

    # entrance arch with the sign, and the big flowering shrubs from her garden along the way
    p, t, n = at_s(pts, arc, stop_s[0] + 2.0)
    a, top = build_arch(world, p, t, n, rng, sign=True)
    objs += a
    objs += fairy_lights(world, [_sag(top[i], top[i + 1], 0.02, 6) for i in range(len(top) - 1)], rng)
    p, t, n = at_s(pts, arc, stop_s[4] + 1.8)
    ole = build_oleander(world, rng, base=p + n * 1.5)
    objs += ole
    keep_clear.append(((p + n * 1.5).x, (p + n * 1.5).y, 0.9))
    hib = [o for o in bpy.data.objects if o.name.startswith("Hibiscus_") and o.users_collection
           and o.users_collection[0].name not in ("WalkWorld", "WalkPlants", "PoolCorner")]
    for si, side in ((3, 1), (6, -1)):
        p, t, n = at_s(pts, arc, stop_s[si] + 2.2)
        q = p + n * side * 1.6
        objs += _place_copy(hib, world, (q.x, q.y, 0), rng.uniform(0, 6.28), height=1.8)
        keep_clear.append((q.x, q.y, 0.9))

    # lanterns every few metres, alternating sides, and string lights looping between them
    s = 0.8
    side = 1
    posts = []
    while s < arc[-1] - 0.5:
        if min(abs(s - ss) for ss in stop_s) < 1.0:  # never right beside a stop
            s += 1.0
        p, t, n = at_s(pts, arc, s)
        q = p + n * side * 0.95
        objs += lantern(world, Vector((q.x, q.y, 0)), rng)
        posts.append(Vector((q.x, q.y, 1.2)))
        keep_clear.append((q.x, q.y, 0.3))
        s += 2.4
        side = -side
    # string lights loop along each side of the path, from lantern to lantern
    objs += fairy_lights(world, [_sag(posts[i], posts[i + 2], 0.3, 18) for i in range(len(posts) - 2)], rng)
    objs += build_pool_clearing(world, rng)
    keep_clear.append((POOL_AT.x, POOL_AT.y, 3.0))
    objs += build_forest(world, pts, rng, keep_clear)
    objs += fireflies(world, pts, rng)
    objs += mushrooms(world, pts, rng)

    place_gifts(fest, pts, arc, stop_s, rng)
    set_walk_festive(False)
    print(f"walk: {len(stop_s)} stops over {arc[-1]:.1f} m, {len(world.objects)} scenery objects, {len(plants.objects)} plant parts")
    return stop_s


def set_walk_festive(on):
    lc = bpy.context.view_layer.layer_collection.children.get("WalkFestive")
    if lc is not None:
        lc.exclude = not on

# ------------------------------------------------------------------ cameras + render


def _pano_cam(scn):
    cam = bpy.data.objects.get("WalkPano")
    if cam is None:
        cam = bpy.data.objects.new("WalkPano", bpy.data.cameras.new("WalkPano"))
        scn.collection.objects.link(cam)
    cam.data.type = "PANO"
    try:
        cam.data.panorama_type = "EQUIRECTANGULAR"
    except (AttributeError, TypeError):
        cam.data.cycles.panorama_type = "EQUIRECTANGULAR"
    cam.data.clip_start = 0.05
    return cam


def _equirect_uv(cam_pos, yaw, target):
    """where a world point lands in this stop's 360 image: u right, v down, both 0..1.
    The image centre is the heading `yaw`; turning left moves things to the left."""
    d = Vector(target) - Vector(cam_pos)
    az = math.atan2(d.y, d.x)
    rel = (az - yaw + math.pi) % (2 * math.pi) - math.pi  # + = to the left
    pitch = math.atan2(d.z, math.hypot(d.x, d.y))
    return round((0.5 - rel / (2 * math.pi)) % 1.0, 4), round(0.5 - pitch / math.pi, 4)


def _visible(scn, a, b, skip_prefix=("Walk_Firefl", "Walk_Fairy")):
    dg = bpy.context.evaluated_depsgraph_get()
    d = Vector(b) - Vector(a)
    L = d.length
    origin = Vector(a)
    for _ in range(8):
        hit, loc, _n, _i, obj, _m = scn.ray_cast(dg, origin, d.normalized(), distance=L - (origin - Vector(a)).length)
        if not hit:
            return True
        if obj.name.startswith(skip_prefix) or obj.name.startswith(("WalkPlant_", "WalkGift")):
            origin = loc + d.normalized() * 0.01
            continue
        return False
    return True


def render_walk(out_dir, json_path="src/site/garden/walk.json", res=(8192, 4096), samples=40, only=None, festive_too=True,
                plain=True):
    """one 360 render per stop (plus Christmas versions of stops with a present in view),
    the top-down map, and the hotspot data the website reads"""
    scn = bpy.data.scenes[WALK]
    bpy.context.window.scene = scn
    os.makedirs(out_dir, exist_ok=True)
    pts, arc, stop_s = stops()
    cam = _pano_cam(scn)
    scn.camera = cam
    scn.render.resolution_x, scn.render.resolution_y = res
    scn.render.resolution_percentage = 100
    scn.cycles.samples = samples
    scn.render.image_settings.file_format = "JPEG"
    scn.render.image_settings.quality = 88
    scn.cycles.use_denoising = True

    plant_tops = {}
    for o in bpy.data.collections["WalkPlants"].objects:
        lo, hi = _bbox([o])
        slug = o["slug"]
        cur = plant_tops.get(slug)
        if cur is None:
            plant_tops[slug] = [lo, hi]
        else:
            cur[0] = Vector((min(cur[0].x, lo.x), min(cur[0].y, lo.y), min(cur[0].z, lo.z)))
            cur[1] = Vector((max(cur[1].x, hi.x), max(cur[1].y, hi.y), max(cur[1].z, hi.z)))
    gifts = {o["gift"]: o for o in bpy.data.collections["WalkFestive"].objects if "gift" in o}

    data = {"stops": [], "map": {}}
    for i, s in enumerate(stop_s):
        p, t, n = at_s(pts, arc, s)
        pos = Vector((p.x, p.y, EYE))
        if i == len(stop_s) - 1:  # last stop looks at the pool
            t = (Vector((POOL_AT.x, POOL_AT.y, 0)) - Vector((p.x, p.y, 0))).normalized()
        yaw = math.atan2(t.y, t.x)
        stop = {"id": i, "x": round(p.x, 2), "y": round(p.y, 2), "heading": round(math.degrees(yaw), 1),
                "image": f"stop-{i}.jpg", "plants": [], "links": [], "gifts": []}
        for slug, (lo, hi) in plant_tops.items():
            c = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2 + (hi.z - lo.z) * 0.25))
            dist = (c - pos).length
            if dist > 7.0 or not _visible(scn, pos, c):
                continue
            u, v = _equirect_uv(pos, yaw, c)
            stop["plants"].append({"slug": slug, "u": u, "v": v, "dist": round(dist, 1)})
        for j in (i - 1, i + 1):
            if 0 <= j < len(stop_s):
                q, _t, _n = at_s(pts, arc, stop_s[j])
                aim = Vector((q.x, q.y, 0.15))
                u, v = _equirect_uv(pos, yaw, aim)
                stop["links"].append({"to": j, "u": u, "v": max(v, 0.62)})
        # every stop that can see a present gets a Christmas version, with a tap target on
        # each present in view: walk past one and you can still catch it from the next stop
        home = {gid for gid, si, *_r in GIFTS if min(si, len(stop_s) - 1) == i}
        set_walk_festive(True)
        bpy.context.view_layer.update()
        for gid, g in gifts.items():
            lo, hi = _bbox([g])
            c = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, hi.z - 0.03))
            if gid in home or ((c - pos).length < 11.0 and _visible(scn, pos, c)):
                u, v = _equirect_uv(pos, yaw, Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2)))
                stop["gifts"].append({"id": gid, "u": u, "v": v})
        set_walk_festive(False)
        data["stops"].append(stop)

        cam.location = pos
        cam.rotation_euler = (math.pi / 2, 0, yaw - math.pi / 2)
        if only is None or i in only:
            set_walk_festive(False)
            if plain:
                scn.render.filepath = os.path.join(out_dir, f"stop-{i}.jpg")
                bpy.ops.render.render(write_still=True)
                print("rendered stop", i, flush=True)
            if festive_too and stop["gifts"]:
                set_walk_festive(True)
                scn.render.filepath = os.path.join(out_dir, f"stop-{i}-festive.jpg")
                bpy.ops.render.render(write_still=True)
                set_walk_festive(False)
                print("rendered festive stop", i, flush=True)
        if stop["gifts"]:
            stop["festiveImage"] = f"stop-{i}-festive.jpg"

    # map: every stop's position, as fractions of the map image
    xs = [st["x"] for st in data["stops"]] + [POOL_AT.x]
    ys = [st["y"] for st in data["stops"]] + [POOL_AT.y]
    pad = 2.5
    x0, x1, y0, y1 = min(xs) - pad, max(xs) + pad, min(ys) - pad, max(ys) + pad
    data["map"] = {"x0": round(x0, 2), "x1": round(x1, 2), "y0": round(y0, 2), "y1": round(y1, 2),
                   "path": [[round(q.x, 2), round(q.y, 2)] for q in pts[::6]] + [[round(pts[-1].x, 2), round(pts[-1].y, 2)]]}
    with open(json_path, "w") as f:
        json.dump(data, f, indent=1)
    print(f"wrote {json_path}: {len(data['stops'])} stops")
    return data


def render_posters(out_dir, samples=96):
    """the still shown before the walk starts: from the entrance, looking down the path"""
    scn = bpy.data.scenes[WALK]
    bpy.context.window.scene = scn
    cam = bpy.data.objects.get("WalkPosterCam")
    if cam is None:
        cam = bpy.data.objects.new("WalkPosterCam", bpy.data.cameras.new("WalkPosterCam"))
        scn.collection.objects.link(cam)
    scn.camera = cam
    scn.cycles.samples = samples
    scn.render.image_settings.file_format = "JPEG"
    scn.render.image_settings.quality = 82
    cam.location = (0.25, -2.6, 1.45)
    cam.rotation_euler = (Vector((0.2, 6.0, 1.25)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    for festive in (False, True):
        set_walk_festive(festive)
        for tall, res, lens in ((False, (2400, 1000), 18), (True, (1000, 1250), 17)):
            cam.data.lens = lens
            scn.render.resolution_x, scn.render.resolution_y = res
            scn.render.filepath = os.path.join(out_dir, f"walk-poster{'-festive' if festive else ''}{'-tall' if tall else ''}.jpg")
            bpy.ops.render.render(write_still=True)
            print("rendered", scn.render.filepath, flush=True)
    set_walk_festive(False)
