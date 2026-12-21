"""
Danielle's pool corner, rebuilt from her photo: a rounded blue fibreglass pool with a
rolled blue lip on a beige stone deck, the cream house wall running along its right
side (dark curtained window, black geometric grille, black railings on the terrace
and roof, a wall lantern), an oleander growing up the wall, a coral hibiscus at the
far end, the young coconut palm behind the big one, a closed white parasol, a white
sun lounger and a small black side table.

Run inside Blender, Garden scene, repo root as the working directory:

    exec(open("scripts/blender/plant_builder.py").read())
    exec(open("scripts/blender/more_plants.py").read())
    exec(open("scripts/blender/garden.py").read())
    exec(open("scripts/blender/pool_corner.py").read())
    build_pool_corner()
    create_slots(); assemble("public/models")
    export_garden("public/models/garden.glb", "src/site/garden/hotspots.json")

Everything it makes lives in the "PoolCorner" collection, so it can be rebuilt.
"""
import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

POOL_CORNER = "PoolCorner"

# pool: a rounded rectangle (superellipse), long side running away from the camera
POOL_C = Vector((5.05, -0.45))
POOL_A, POOL_B, POOL_N = 1.4, 2.05, 3.4  # half width (x), half length (y), squareness
LIP_W = 0.16                              # rolled lip, outward from the water's edge
DECK = (2.85, -3.1, 7.6, 2.15)            # stone deck: x0, y0, x1, y1 (house wall at x1)
WALL_X = 7.6                              # pool-side face of the house wing
SEG = 96                                  # outline samples (multiple of 8: deck corners land on samples)


def _coll(scn):
    coll = bpy.data.collections.get(POOL_CORNER)
    if coll is None:
        coll = bpy.data.collections.new(POOL_CORNER)
    if coll.name not in scn.collection.children:
        scn.collection.children.link(coll)
    return coll


def _clear_corner(coll):
    for o in list(coll.objects):
        me = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if me is not None and me.users == 0:
            bpy.data.meshes.remove(me)


def _obj(coll, name, bm, mats):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    return o


def _slab(bm, lo, hi, mat_index=0, uv=None):
    """axis-aligned box from corner lo to corner hi"""
    lo, hi = Vector(lo), Vector(hi)
    r = bmesh.ops.create_cube(bm, size=1.0)
    vs = r["verts"]
    bmesh.ops.transform(bm, matrix=Matrix.Translation((lo + hi) / 2) @ Matrix.Diagonal((*(hi - lo), 1)), verts=vs)
    faces = {f for v in vs for f in v.link_faces}
    for f in faces:
        f.material_index = mat_index
        if uv is not None:
            for loop in f.loops:  # world-planar UVs for tiled textures
                co = loop.vert.co
                n = f.normal
                loop[uv].uv = (co.y, co.z) if abs(n.x) > 0.5 else ((co.x, co.z) if abs(n.y) > 0.5 else (co.x, co.y))
    return faces


def _bar(bm, uv, a, b, r, mat_index=0, segs=6):
    """round bar from a to b"""
    n0 = len(bm.faces)
    tube(bm, uv, [Vector(a), Vector(b)], [r, r], 1.0, segs=segs)
    bm.faces.ensure_lookup_table()
    for f in bm.faces[n0:]:
        f.material_index = mat_index

# ------------------------------------------------------------------ outline


def outline(offset=0.0, n=SEG):
    """pool edge points (x, y) pushed `offset` m outward along the edge normal"""
    pts = []
    for k in range(n):
        t = 2 * math.pi * k / n
        c, s = math.cos(t), math.sin(t)
        pts.append(Vector((POOL_A * math.copysign(abs(c) ** (2 / POOL_N), c),
                           POOL_B * math.copysign(abs(s) ** (2 / POOL_N), s))))
    out = []
    for k, p in enumerate(pts):
        tan = (pts[(k + 1) % n] - pts[k - 1]).normalized()
        nrm = Vector((tan.y, -tan.x))
        out.append(POOL_C + p + nrm * offset)
    return out


def inside_pool(x, y, margin=0.0):
    dx, dy = (x - POOL_C.x) / (POOL_A + margin), (y - POOL_C.y) / (POOL_B + margin)
    return abs(dx) ** POOL_N + abs(dy) ** POOL_N < 1.0

# ------------------------------------------------------------------ textures


def deck_image(rng, size=512, tiles=2):
    """beige stone tiles (2 x 2 per image), each a slightly different tone, thin grout"""
    img = np.zeros((size, size, 3), np.float32)
    t = size // tiles
    for i in range(tiles):
        for j in range(tiles):
            tone = np.array((0.80, 0.72, 0.60)) * rng.uniform(0.92, 1.05)
            img[i * t:(i + 1) * t, j * t:(j + 1) * t] = tone
    grain = resize(rng.random((size // 16, size // 16))[..., None], size, size)[..., 0] * 0.5 + rng.random((size, size)) * 0.5
    img *= (0.9 + 0.16 * grain)[..., None]
    g = 3
    for k in range(tiles):
        img[k * t:k * t + g, :] = (0.55, 0.5, 0.43)
        img[:, k * t:k * t + g] = (0.55, 0.5, 0.43)
    return make_image("PoolDeckTiles", img)


def floral_pot_image(rng, size=256):
    """white glazed pot painted with green leafy sprigs, like the one by her palm"""
    img = np.ones((size, size, 3), np.float32) * np.array((0.9, 0.9, 0.86))
    yy, xx = np.mgrid[0:size, 0:size]
    for _ in range(26):
        cx, cy = rng.uniform(0, size), rng.uniform(size * 0.15, size * 0.85)
        ang, ln, w = rng.uniform(0, math.pi), rng.uniform(14, 30), rng.uniform(4, 8)
        dx, dy = xx - cx, yy - cy
        u = dx * math.cos(ang) + dy * math.sin(ang)
        v = -dx * math.sin(ang) + dy * math.cos(ang)
        leaf = (u / ln) ** 2 + (v / w) ** 2 < 1
        img[leaf] = np.array((0.16, 0.42, 0.2)) * rng.uniform(0.8, 1.2)
    img[: size // 10] = img[-size // 10:] = (0.18, 0.4, 0.2)  # green bands at rim and foot
    return make_image("FloralPotGlaze", img)

# ------------------------------------------------------------------ pool + deck


def build_pool(coll, rng):
    blue = material("PoolFibreglass", color=(0.01, 0.09, 0.42), rough=0.18)
    lip_blue = material("PoolLip", color=(0.04, 0.16, 0.48), rough=0.3)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # (outward offset, z, material): rolled lip, then down the wall to a rounded floor
    rings = [(LIP_W, 0.025, 1), (LIP_W * 0.6, 0.06, 1), (LIP_W * 0.15, 0.05, 1), (0.0, 0.0, 1),
             (0.0, -0.08, 0), (-0.04, -0.85, 0), (-0.2, -1.15, 0), (-0.45, -1.25, 0)]
    loops = [[bm.verts.new((p.x, p.y, z)) for p in outline(off)] for off, z, _m in rings]
    for r in range(len(loops) - 1):
        for k in range(SEG):
            k2 = (k + 1) % SEG
            f = bm.faces.new((loops[r][k], loops[r][k2], loops[r + 1][k2], loops[r + 1][k]))
            f.material_index = rings[r][2]
            f.smooth = True
    floor = bm.faces.new(loops[-1][::-1])
    floor.material_index = 0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    # the inside of the pool faces up/in; flip if recalc chose outward for the open shell
    sample = next(f for f in bm.faces if f.material_index == 0 and f is not floor)
    if sample.normal.dot(Vector((POOL_C.x, POOL_C.y, -0.5)) - sample.calc_center_median()) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    pool = _obj(coll, "Pool_Shell", bm, [blue, lip_blue])

    # water: the existing rippled, see-through water material, a touch bluer
    water_mat = bpy.data.materials.get("PoolWater") or material("PoolWater", color=(0.3, 0.6, 0.9), rough=0.03)
    b = next(n for n in water_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    if not b.inputs["Base Color"].links:
        b.inputs["Base Color"].default_value = (0.42, 0.72, 0.95, 1)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    f = bm.faces.new([bm.verts.new((p.x, p.y, -0.07)) for p in outline(0.0)])
    for loop in f.loops:
        loop[uv].uv = (loop.vert.co.x / 1.5, loop.vert.co.y / 1.5)
    water = _obj(coll, "Pool_WaterSurface", bm, [water_mat])

    # deck: a ring from the lip out to the deck rectangle (square mapping keeps its corners)
    x0, y0, x1, y1 = DECK
    cx, cy, hx, hy = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    deck_mat = material("PoolDeck", image=deck_image(rng), rough=0.7)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    inner = [bm.verts.new((p.x, p.y, 0.02)) for p in outline(LIP_W - 0.01)]
    outer = []
    for k in range(SEG):
        t = 2 * math.pi * k / SEG
        c, s = math.cos(t), math.sin(t)
        m = max(abs(c), abs(s))
        outer.append(bm.verts.new((cx + hx * c / m, cy + hy * s / m, 0.02)))
    for k in range(SEG):
        k2 = (k + 1) % SEG
        f = bm.faces.new((inner[k], outer[k], outer[k2], inner[k2]))
        for loop in f.loops:
            loop[uv].uv = (loop.vert.co.x / 0.8, loop.vert.co.y / 0.8)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if bm.faces[0].normal.z < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    # a low step down to the lawn along the open edges
    for (ax, ay), (bx, by) in (((x0, y0), (x1, y0)), ((x0, y0), (x0, y1)), ((x0, y1), (x1, y1))):
        vs = [bm.verts.new(c) for c in ((ax, ay, 0.0), (bx, by, 0.0), (bx, by, 0.02), (ax, ay, 0.02))]
        f = bm.faces.new(vs)
        for loop in f.loops:
            loop[uv].uv = ((loop.vert.co.x + loop.vert.co.y) / 0.8, loop.vert.co.z / 0.8)
    deck = _obj(coll, "Pool_Deck", bm, [deck_mat])
    return [pool, water, deck]


def cut_lawn():
    """remove the lawn under the deck (it would poke through the new pool)"""
    lawn = bpy.data.objects["Ground_Lawn"]
    me = lawn.data
    bm = bmesh.new()
    bm.from_mesh(me)
    inv = lawn.matrix_world.inverted()
    x0, y0, x1, y1 = DECK
    for co, no in (((x0, 0, 0), (1, 0, 0)), ((x1, 0, 0), (1, 0, 0)), ((0, y0, 0), (0, 1, 0)), ((0, y1, 0), (0, 1, 0))):
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=inv @ Vector(co), plane_no=Vector(no), dist=1e-5)
    doomed = []
    for f in bm.faces:
        c = lawn.matrix_world @ f.calc_center_median()
        if x0 < c.x < x1 and y0 < c.y < y1:
            doomed.append(f)
    bmesh.ops.delete(bm, geom=doomed, context="FACES")
    bm.to_mesh(me)
    bm.free()
    print(f"lawn: removed {len(doomed)} faces under the deck")

# ------------------------------------------------------------------ house wing


def build_house_wing(coll, rng):
    """the cream wing along the pool: ground floor all the way, upper floor at the back,
    railings on the terrace and roof, dark curtained window, black geometric grille"""
    walls = bpy.data.materials["HouseRender"]
    b = next(n for n in walls.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (0.78, 0.64, 0.47, 1)  # her warm cream render
    metal = material("BlackMetal", color=(0.015, 0.015, 0.017), rough=0.45)
    curtain = material("Curtain", color=(0.09, 0.075, 0.065), rough=0.9)
    glass = material("DarkGlass", color=(0.02, 0.022, 0.025), rough=0.08)
    lamp = material("LanternGlass", color=(0.9, 0.85, 0.7), rough=0.3)
    objs = []
    gy0, gy1 = -3.2, 3.55   # ground floor runs the whole deck
    uy0 = 0.6               # the upper floor starts here; in front of it is the terrace
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    _slab(bm, (WALL_X, gy0, 0.0), (10.2, gy1, 3.0), 0, uv)
    _slab(bm, (WALL_X - 0.06, gy0 - 0.06, 2.95), (10.2, gy1, 3.12), 0, uv)    # slab edge band
    _slab(bm, (WALL_X + 0.3, uy0, 3.0), (10.2, gy1, 5.8), 0, uv)
    _slab(bm, (WALL_X + 0.24, uy0 - 0.06, 5.75), (10.2, gy1, 5.86), 0, uv)
    objs.append(_obj(coll, "House_PoolWing", bm, [walls]))

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    def railing(a, b, z, h=1.0, post_gap=1.0, bars=(0.25, 0.5, 0.75)):
        a, b = Vector(a), Vector(b)
        L = (b - a).length
        n = max(1, round(L / post_gap))
        for i in range(n + 1):
            p = a.lerp(b, i / n)
            _slab(bm, (p.x - 0.025, p.y - 0.025, z), (p.x + 0.025, p.y + 0.025, z + h))
        lo, hi = Vector((min(a.x, b.x), min(a.y, b.y))), Vector((max(a.x, b.x), max(a.y, b.y)))
        for f in bars + (1.0,):
            zz = z + h * f
            _slab(bm, (lo.x - 0.02, lo.y - 0.02, zz - 0.02), (hi.x + 0.02, hi.y + 0.02, zz + 0.02))
    # terrace on the ground-floor roof, and the roof of the upper floor
    railing((WALL_X + 0.02, gy0 + 0.02), (WALL_X + 0.02, uy0), 3.12)
    railing((WALL_X + 0.02, gy0 + 0.02), (10.2, gy0 + 0.02), 3.12)
    railing((WALL_X + 0.32, uy0), (WALL_X + 0.32, gy1), 5.86, h=0.9)

    # geometric security grille over the back doorway: jittered points joined to neighbours
    gy_a, gy_b, gz_a, gz_b, gx = 1.75, 3.4, 0.05, 2.9, WALL_X - 0.05
    _slab(bm, (gx - 0.02, gy_a, gz_a), (gx + 0.02, gy_b, gz_a + 0.04))
    _slab(bm, (gx - 0.02, gy_a, gz_b - 0.04), (gx + 0.02, gy_b, gz_b))
    _slab(bm, (gx - 0.02, gy_a, gz_a), (gx + 0.02, gy_a + 0.04, gz_b))
    _slab(bm, (gx - 0.02, gy_b - 0.04, gz_a), (gx + 0.02, gy_b, gz_b))
    cols, rows = 4, 6
    grid = [[Vector((gx, gy_a + (gy_b - gy_a) * (i + (rng.uniform(-0.3, 0.3) if 0 < i < cols else 0)) / cols,
                     gz_a + (gz_b - gz_a) * (j + (rng.uniform(-0.3, 0.3) if 0 < j < rows else 0)) / rows))
             for j in range(rows + 1)] for i in range(cols + 1)]
    for i in range(cols + 1):
        for j in range(rows + 1):
            p = grid[i][j]
            if i < cols and rng.random() < 0.55:
                _bar(bm, uv, p, grid[i + 1][j], 0.012)
            if j < rows and rng.random() < 0.55:
                _bar(bm, uv, p, grid[i][j + 1], 0.012)
            if i < cols and j < rows:
                q = grid[i + 1][j + 1] if rng.random() < 0.5 else None
                if q is not None:
                    _bar(bm, uv, p, q, 0.012)
                else:
                    _bar(bm, uv, grid[i + 1][j], grid[i][j + 1], 0.012)

    # window frame on the pool side (the curtain shows through), and the lantern
    wy0, wy1, wz0, wz1 = -0.35, 1.3, 0.75, 2.6
    for a, b in (((WALL_X - 0.05, wy0, wz0), (WALL_X, wy1, wz0 + 0.05)), ((WALL_X - 0.05, wy0, wz1 - 0.05), (WALL_X, wy1, wz1)),
                 ((WALL_X - 0.05, wy0, wz0), (WALL_X, wy0 + 0.05, wz1)), ((WALL_X - 0.05, wy1 - 0.05, wz0), (WALL_X, wy1, wz1)),
                 ((WALL_X - 0.04, (wy0 + wy1) / 2 - 0.02, wz0), (WALL_X, (wy0 + wy1) / 2 + 0.02, wz1))):
        _slab(bm, a, b)
    _slab(bm, (WALL_X - 0.12, -1.25, 2.2), (WALL_X, -1.05, 2.5))
    objs.append(_obj(coll, "House_Metalwork", bm, [metal]))

    # curtain: folds hanging just behind the glass line, and a dark sheen of glass over the top part
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    ny, nz = 40, 2
    vs = [[bm.verts.new((WALL_X - 0.015 + 0.012 * math.sin(i / ny * (wy1 - wy0) * 26), wy0 + (wy1 - wy0) * i / ny,
                          wz0 + (wz1 - wz0) * j / nz)) for j in range(nz + 1)] for i in range(ny + 1)]
    for i in range(ny):
        for j in range(nz):
            f = bm.faces.new((vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1]))
            f.smooth = True
    objs.append(_obj(coll, "House_Curtain", bm, [curtain]))
    bm = bmesh.new()
    _slab(bm, (WALL_X - 0.115, -1.22, 2.24), (WALL_X - 0.1, -1.08, 2.46))
    objs.append(_obj(coll, "House_LanternGlass", bm, [lamp]))
    # the old back-wall windows of the main house stay; the old garden wall stops at the wing
    return objs

# ------------------------------------------------------------------ oleander


def build_oleander(coll, rng, base=Vector((7.28, 0.15, 0.02))):
    """tall slender oleander against the wall: a few thin grey stems, narrow dark leaves
    in whorls of three toward the top, clusters of deep pink flowers at the tips"""
    stem_mat = material("OleanderStem", color=(0.2, 0.18, 0.14), rough=0.7)
    leaf_mat = material("OleanderLeaf", color=(0.04, 0.12, 0.035), rough=0.4)
    petal_mat = material("OleanderPetal", color=(0.72, 0.08, 0.2), rough=0.45)
    lme = leaf_mesh("OleanderLeafMe", lanceolate, length=0.2, half_w=0.02, thick=0.0015, cup=0.25, curl=-0.15, nt=6, ns=3)
    pme = leaf_mesh("OleanderPetalMe", roundleaf, length=0.026, half_w=0.014, thick=0.0006, cup=0.1, curl=-0.1, nt=3, ns=3)
    o = Vector((0, 0, 0))
    flower = combine("OleanderFlower", [(pme, [leaf_matrix(o, Vector((math.sin(a), 0.35, math.cos(a))), Vector((0, 1, 0)), 1.0)
                                               for a in (2 * math.pi * k / 5 for k in range(5))])])
    stems, leaves, flowers = [], [], []

    def cluster(tip, n):
        for _ in range(n):
            d = (Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(0.3, 1.0)))).normalized()
            p = tip + d * rng.uniform(0.03, 0.13)
            flowers.append(flower_matrix(p, (d + Vector((-0.6, 0, 0.3))).normalized(), rng.uniform(1.5, 1.9)))

    for i in range(6):
        h = rng.uniform(2.3, 3.4) if i else 3.5
        lean = Vector((rng.uniform(-0.45, -0.05), rng.uniform(-0.35, 0.35), 0))
        p0 = base + Vector((rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), 0))
        top = p0 + lean * h * 0.3 + Vector((0, 0, h))
        pts = curve(p0, p0 + Vector((0, 0, h * 0.55)) + lean * 0.1, top, 14)
        stems.append((pts, [0.022 - 0.014 * k / 14 for k in range(15)]))
        branch_tips = [pts[-1]]
        for j in (9, 11):  # two side shoots near the top
            d = (Vector((rng.uniform(-1, 0.2), rng.uniform(-1, 1), 0)).normalized() * 0.7 + Vector((0, 0, 1))).normalized()
            L = rng.uniform(0.35, 0.6)
            sp = curve(pts[j], pts[j] + d * L * 0.5, pts[j] + d * L + Vector((0, 0, 0.1)), 6)
            stems.append((sp, [0.008] * 6 + [0.005]))
            branch_tips.append(sp[-1])
            for pos, t, f in walk(sp, lambda: rng.uniform(0.07, 0.1), 0.1):
                ph = rng.uniform(0, 6.28)
                for k in range(3):
                    out = ring_dirs(t, ph + k * 2.094)
                    leaves.append(leaf_matrix(pos, (out + t * 1.1).normalized(), t, rng.uniform(0.8, 1.1), 0))
        for pos, t, f in walk(pts, lambda: rng.uniform(0.05, 0.08), h * 0.35):
            ph = rng.uniform(0, 6.28)
            for k in range(3):
                out = ring_dirs(t, ph + k * 2.094)
                leaves.append(leaf_matrix(pos, (out + t * (0.6 + f)).normalized(), t, rng.uniform(0.8, 1.1), 0))
        for tip in branch_tips:
            cluster(tip, rng.randint(8, 13))
    objs = [add(coll, "Oleander_Stems", stems_mesh("OleanderStems", stems, segs=6), stem_mat),
            add(coll, "Oleander_Leaves", leaf_batch("OleanderLeaves", lme, leaves, leaf_mat)),
            add(coll, "Oleander_Flowers", leaf_batch("OleanderFlowers", flower, flowers, petal_mat))]
    print(f"oleander: {len(leaves)} leaves, {len(flowers)} flowers")
    return objs

# ------------------------------------------------------------------ furniture & pots


def build_parasol(coll):
    """her white parasol, closed and furled, standing by the palm"""
    pole = bpy.data.objects.get("Parasol_Pole")
    old = bpy.data.objects.get("Parasol_Canopy")
    if old is not None:
        old.hide_set(True)
        old.hide_render = True
        old.hide_viewport = True
    at = Vector((2.78, 2.95, 0.0))
    if pole is not None:
        pole.location = (at.x, at.y, pole.location.z)
    canvas = bpy.data.materials.get("ParasolCanvas") or material("ParasolCanvas", color=(0.88, 0.85, 0.78), rough=0.9)
    prof = []
    for i in range(13):
        z = 1.0 + 1.35 * i / 12
        r = 0.035 + 0.11 * math.sin(math.pi * min(1.0, (i / 12) * 1.15)) ** 0.8
        prof.append((r, z))
    prof = [(0.0, 1.0)] + prof + [(0.0, 2.38)]
    me = lathe("ParasolFurledMe", prof, steps=32)
    for v in me.vertices:  # eight soft folds
        a = math.atan2(v.co.y, v.co.x)
        k = 1 + 0.18 * math.cos(8 * a)
        v.co.x *= k
        v.co.y *= k
    me.transform(Matrix.Translation((at.x, at.y, 0)))
    return [add(coll, "Parasol_Furled", me, canvas)]


def build_lounger(coll, at=Vector((7.05, -1.75, 0.02))):
    """white folding sun lounger on a grey frame, back raised toward the far end"""
    white = material("LoungerWhite", color=(0.85, 0.85, 0.83), rough=0.35)
    frame = material("LoungerFrame", color=(0.45, 0.46, 0.48), rough=0.35)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    w = 0.3
    for k in range(9):  # seat slats along the length
        y = -0.75 + 0.11 * k
        _slab(bm, (-w, y, 0.33), (w, y + 0.085, 0.36))
    back = Matrix.Translation((0, 0.25, 0.36)) @ Matrix.Rotation(math.radians(55), 4, "X")
    for k in range(6):
        y = 0.02 + 0.11 * k
        n0 = len(bm.verts)
        _slab(bm, (-w, y, 0.0), (w, y + 0.085, 0.03))
        bm.verts.ensure_lookup_table()
        bmesh.ops.transform(bm, matrix=back, verts=bm.verts[n0:])
    me_w = bm
    o1 = _obj(coll, "Lounger_Slats", me_w, [white])
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for x in (-w - 0.02, w + 0.02):
        _bar(bm, uv, (x, -0.78, 0.33), (x, 0.28, 0.33), 0.016)
        _bar(bm, uv, (x, 0.28, 0.33), (x, 0.28 + 0.66 * math.cos(math.radians(55)), 0.33 + 0.66 * math.sin(math.radians(55))), 0.016)
        _bar(bm, uv, (x, -0.7, 0.0), (x, -0.35, 0.33), 0.016)
        _bar(bm, uv, (x, -0.35, 0.0), (x, -0.7, 0.33), 0.016)
        _bar(bm, uv, (x, 0.05, 0.0), (x, 0.22, 0.33), 0.016)
    o2 = _obj(coll, "Lounger_Frame", bm, [frame])
    for o in (o1, o2):
        o.data.transform(Matrix.Translation(at))
    return [o1, o2]


def build_side_table(coll, at=Vector((3.42, 2.08, 0.02))):
    """small black metal side table (the potted jade stands on it)"""
    black = bpy.data.materials.get("BlackMetal") or material("BlackMetal", color=(0.015, 0.015, 0.017), rough=0.45)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    s, h = 0.22, 0.5
    _slab(bm, (-s, -s, h - 0.03), (s, s, h))
    for x in (-s + 0.02, s - 0.02):
        for y in (-s + 0.02, s - 0.02):
            _slab(bm, (x - 0.015, y - 0.015, 0), (x + 0.015, y + 0.015, h))
    _slab(bm, (-s, -s, 0.12), (s, s, 0.14))  # lower shelf
    o = _obj(coll, "SideTable", bm, [black])
    o.data.transform(Matrix.Translation(at))
    return [o]


def build_pots(coll, rng):
    """the white pot with green sprigs by the palm, and two green glazed pots by the wall"""
    floral = material("FloralPot", image=floral_pot_image(rng), rough=0.25)
    green = material("GreenGlazePot", color=(0.06, 0.2, 0.08), rough=0.3)
    prof = [(0.0, 0.0), (0.15, 0.0), (0.2, 0.06), (0.24, 0.22), (0.25, 0.3), (0.235, 0.31), (0.22, 0.29), (0.0, 0.27)]
    objs = []
    fill = bpy.data.objects.get("anthurium_botany_01_c")
    for name, mat, at, k in (("FloralPot", floral, (2.95, -0.55), 1.0), ("GreenPot_0", green, (7.3, -2.75), 1.15),
                             ("GreenPot_1", green, (7.32, 2.95), 1.0)):
        me = lathe(f"{name}Me", [(r * k, z * k) for r, z in prof], steps=40)
        uvl = me.uv_layers.new(name="UVMap")
        for loop in me.loops:
            co = me.vertices[loop.vertex_index].co
            uvl.data[loop.index].uv = ((math.atan2(co.y, co.x) / (2 * math.pi)) % 1.0 * 2, co.z / (0.31 * k))
        for poly in me.polygons:
            us = [uvl.data[i].uv[0] for i in poly.loop_indices]
            if max(us) - min(us) > 1.0:
                for i in poly.loop_indices:
                    if uvl.data[i].uv[0] < 1.0:
                        uvl.data[i].uv[0] += 2
        me.transform(Matrix.Translation((at[0], at[1], 0.02)))
        objs.append(add(coll, name, me, mat))
        soil = disc(f"{name}Soil", 0.215 * k, 0.02 + 0.285 * k)
        objs.append(add(coll, f"{name}_Soil", soil, material("PottingSoil", image=soil_image("PottingSoilTex", np.random.default_rng(1)), rough=0.95)))
        if fill is not None:  # a leafy plant in each
            p = fill.copy()
            coll.objects.link(p)
            p.name = f"{name}_Plant"
            lo = Vector([min((fill.matrix_world @ Vector(c))[i] for c in fill.bound_box) for i in range(3)])
            hi = Vector([max((fill.matrix_world @ Vector(c))[i] for c in fill.bound_box) for i in range(3)])
            s = 0.6 * k / max(hi.x - lo.x, hi.y - lo.y)
            ctr = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
            p.matrix_world = (Matrix.Translation((at[0], at[1], 0.02 + 0.27 * k)) @ Matrix.Rotation(rng.uniform(0, 6.28), 4, "Z")
                              @ Matrix.Scale(s, 4) @ Matrix.Translation(-ctr) @ fill.matrix_world)
            objs.append(p)
    return objs

# ------------------------------------------------------------------ moving existing pieces


def rearrange(coll):
    """old rectangular pool out; barrels out (the wall is there now); young palm moves
    behind the big palm; a coral hibiscus by the far corner of the house"""
    for n in ("Pool_Coping", "Pool_Basin", "Pool_Water", "Barrel_0", "Barrel_0_Hoop", "Barrel_0_Hoop.001", "Barrel_0_Plant",
              "Barrel_1", "Barrel_1_Hoop", "Barrel_1_Hoop.001", "Barrel_1_Plant", "PoolPot_1", "PoolPot_1_Plant"):
        o = bpy.data.objects.get(n)
        if o is not None:
            o.hide_set(True)
            o.hide_viewport = True
            o.hide_render = True
    # young palm: from where the house wing now stands to behind the big palm
    trunk = bpy.data.objects.get("YoungPalm_Trunk")
    if trunk is not None and not trunk.get("moved"):
        pts = [trunk.matrix_world @ Vector(c) for c in trunk.bound_box]
        base = Vector((sum(p.x for p in pts) / 8, sum(p.y for p in pts) / 8, 0))
        d = Matrix.Translation(Vector((3.75, 3.1, 0)) - base)
        for o in bpy.data.objects:
            if o.name.startswith("YoungPalm_"):
                o.matrix_world = d @ o.matrix_world
        trunk["moved"] = True
    # the coral hibiscus from her photo: a copy of the garden's hibiscus at the far corner
    petal = bpy.data.materials.get("HibiscusPetal")
    if petal is not None:
        b = next(n for n in petal.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Base Color"].default_value = (0.92, 0.26, 0.17, 1)
    src = [o for o in bpy.data.objects if o.name.startswith("Hibiscus_") and o.users_collection and POOL_CORNER not in o.users_collection[0].name]
    made = []
    if src:
        stems = bpy.data.objects["Hibiscus_Stems"]
        pts = [stems.matrix_world @ Vector(c) for c in stems.bound_box]
        base = Vector((sum(p.x for p in pts) / 8, sum(p.y for p in pts) / 8, 0))
        T = Matrix.Translation(Vector((7.05, 3.05, 0.02))) @ Matrix.Rotation(2.2, 4, "Z") @ Matrix.Scale(1.15, 4) @ Matrix.Translation(-base)
        for o in src:
            c = o.copy()
            coll.objects.link(c)
            c.name = "Pool" + o.name
            c.matrix_world = T @ o.matrix_world
            made.append(c)
    return made

# ------------------------------------------------------------------ build


def build_pool_corner(seed=31):
    rng = random.Random(seed)
    nrng = np.random.default_rng(seed)
    scn = bpy.data.scenes["Garden"]
    bpy.context.window.scene = scn
    coll = _coll(scn)
    _clear_corner(coll)
    objs = []
    objs += build_pool(coll, nrng)
    cut_lawn()
    objs += build_house_wing(coll, rng)
    objs += build_oleander(coll, rng)
    objs += build_parasol(coll)
    objs += build_lounger(coll)
    objs += build_side_table(coll)
    objs += build_pots(coll, rng)
    objs += rearrange(coll)
    print(f"pool corner: {len(coll.objects)} objects")
    return objs
