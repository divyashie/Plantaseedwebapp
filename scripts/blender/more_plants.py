"""
The rest of Danielle's shop plants, hand-built in Blender on top of plant_builder.py.
Leaf, petal and bark colours come from small crops of her own photos, kept in
scripts/blender/leaf_patches/ (see LEAF_PATCHES below for where each was cut).

Run inside Blender with the repo root as the working directory:

    exec(open("scripts/blender/plant_builder.py").read())
    exec(open("scripts/blender/more_plants.py").read())
    objs = build_stonecrop()
    exec(open("scripts/blender/prepare_plant.py").read())
    prepare_and_export(objs, "public/models/stonecrop.glb", height_m=0.22, clean=False)
"""
import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

PATCH_DIR = "scripts/blender/leaf_patches"

# where each patch was cut (EXIF-rotated photo pixels: left, top, right, bottom)
LEAF_PATCHES = {
    "turtle_cream": ("public/images/uploads/1000108369.jpg", (1712, 735, 1742, 765)),
    "turtle_pink": ("public/images/uploads/1000108369.jpg", (2015, 605, 2040, 630)),
    "turtle_lime": ("public/images/uploads/1000108369.jpg", (1800, 868, 1828, 896)),
    "depressa": ("public/images/uploads/1000146646.jpg", (705, 2245, 735, 2275)),
    "doliprane": ("public/images/uploads/1000111476.jpg", (1330, 2180, 1480, 2280)),
    "stone_green": ("public/images/product-specific/stonecropPhoto.jpeg", (470, 437, 510, 457)),
    "stone_peach": ("public/images/product-specific/stonecropPhoto.jpeg", (380, 600, 420, 630)),
    "pothos": ("public/images/uploads/1000127230.jpg", (430, 100, 520, 190)),
    "orchid_petal": ("public/images/uploads/1ccec8b0-6b8f-4e2a-90af-fb7a2cbb7154-1_all_7187.jpg", (850, 1980, 950, 2080)),
    "onc_yellow": ("public/images/uploads/1000122948.jpg", (960, 1455, 1040, 1500)),
    "onc_brown": ("public/images/uploads/1000122948.jpg", (1040, 700, 1080, 740)),
    "onc_leaf": ("public/images/uploads/1000122948.jpg", (720, 1880, 800, 1960)),
    "amar_red": ("public/images/product-specific/amaryllisPhoto.jpeg", (540, 700, 600, 760)),
    "amar_white": ("public/images/product-specific/amaryllisPhoto.jpeg", (445, 800, 475, 830)),
    "amar_leaf": ("public/images/product-specific/amaryllisPhoto.jpeg", (150, 1330, 250, 1430)),
    "amar_scape": ("public/images/product-specific/amaryllisPhoto.jpeg", (535, 1050, 560, 1150)),
    "bauh_white": ("public/images/product-specific/bauhiniaPhoto.jpeg", (140, 690, 240, 790)),
    "bauh_crimson": ("public/images/product-specific/bauhiniaPhoto.jpeg", (420, 250, 500, 330)),
    "bauh_leaf": ("public/images/product-specific/bauhiniaPhoto.jpeg", (630, 750, 700, 820)),
    "jade2_leaf": ("public/images/product-specific/pottedJadePhoto.jpeg", (215, 580, 265, 630)),
    "jade2_pot": ("public/images/product-specific/pottedJadePhoto.jpeg", (250, 1100, 400, 1250)),
}

UP = Vector((0, 0, 1))


def load_patch(name, gain=1.0, tint=(1.0, 1.0, 1.0)):
    return np.clip(load_photo(f"{PATCH_DIR}/{name}.png") * gain * np.array(tint), 0, 1)

# ------------------------------------------------------------------ outlines (half-width 0..1 along the leaf)


def lanceolate(t):
    """narrow pointed leaf / petal"""
    t = np.clip(t, 0.0, 1.0)
    return (0.06 + t) ** 0.45 * (1 - t) ** 0.75 / 0.47


def strap(t):
    """long strap leaf (orchids): even width, pointed tip"""
    t = np.clip(t, 0.0, 1.0)
    return np.clip(t / 0.08, 0, 1) ** 0.5 * np.sqrt(np.clip(1 - t ** 6, 0, 1))


def heart(t):
    """pothos leaf: broad base, pointed tip"""
    t = np.clip(t, 0.0, 1.0)
    return np.sin(np.pi * (0.2 + 0.8 * t)) ** 0.85 * (1 - 0.15 * t) / 0.95


def ovate_crenate(t):
    """soft ovate leaf with a scalloped edge (doliprane)"""
    t = np.clip(t, 0.0, 1.0)
    return np.sin(np.pi * t ** 0.75) ** 0.9 * (1 - 0.07 * np.abs(np.sin(t * np.pi * 8)))


def skirt(t):
    """broad lip of a dancing-lady orchid flower, widest near the tip"""
    t = np.clip(t, 0.0, 1.0)
    return np.sqrt(t) * np.sqrt(np.clip(1 - t ** 4, 0, 1)) / 0.8


def tepal(t):
    """amaryllis tepal: broad, widest below the middle, pointed tip"""
    t = np.clip(t, 0.0, 1.0)
    return (0.04 + t) ** 0.5 * (1 - t) ** 0.6 / 0.48


def lobe(t):
    """one half of a bauhinia's two-lobed leaf: round-ended"""
    t = np.clip(t, 0.0, 1.0)
    return np.sin(np.pi * t ** 0.7) ** 0.8 * (0.25 + 0.75 * np.sqrt(np.clip(1 - t ** 8, 0, 1)))


def clawed(t):
    """bauhinia petal: a narrow claw at the base opening into a broad rounded blade"""
    t = np.clip(t, 0.0, 1.0)
    return 0.1 + 0.9 * t ** 1.6 * np.sqrt(np.clip(1 - t ** 2.5, 0, 1)) / 0.46

# ------------------------------------------------------------------ helpers


def petal_texture(name, patch, outline, base_rgb=(0.95, 0.9, 0.92), base_k=0.35, rim_k=0.75, size=128):
    """flower skin: photo colour, lighter toward the base, a little darker at the edge"""
    tex = resize(patch, size, size)
    v = np.linspace(0, 1, size)[:, None]
    u = np.linspace(-1, 1, size)[None, :]
    inside = outline(v) - np.abs(u)
    rimk = (np.clip(1 - inside / 0.15, 0, 1) ** 2)[..., None] * (1 - rim_k)
    basek = (np.clip(1 - v / 0.35, 0, 1) ** 1.5 * base_k)[..., None]
    out = tex * (1 - basek) + np.array(base_rgb) * basek
    return make_image(name, out * (1 - rimk))


def combine(name, parts, mat=None):
    """[(mesh, [matrix, ...]), ...] -> one mesh"""
    bm = bmesh.new()
    for me, mats in parts:
        nv = len(me.vertices)
        for m in mats:
            bm.from_mesh(me)
            bm.verts.ensure_lookup_table()
            bmesh.ops.transform(bm, matrix=m, verts=bm.verts[-nv:])
    out = bpy.data.meshes.new(name)
    bm.to_mesh(out)
    bm.free()
    for p in out.polygons:
        p.use_smooth = True
    if mat is not None:
        out.materials.append(mat)
    return out


def add(coll, name, me, mat=None):
    if mat is not None and not me.materials:
        me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    return o


def stems_mesh(name, stems, segs=6, z_max=1.0):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for pts, radii in stems:
        tube(bm, uv, pts, radii, z_max, segs=segs)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    return me


def make_pot(coll, name, kind, R, H, nrng):
    """pot + soil; returns (objects, soil_z)"""
    if kind == "black":  # thin plastic nursery pot with a rolled rim
        mat = material("BlackNurseryPot", color=(0.025, 0.025, 0.025), rough=0.55)
        prof = [(0.0, 0.0), (R * 0.77, 0.0), (R * 0.8, 0.004), (R - 0.004, H - 0.008), (R + 0.004, H - 0.006),
                (R + 0.004, H), (R - 0.003, H), (R - 0.006, H - 0.012), (0.0, H - 0.012)]
    elif kind == "grey":
        mat = material("GreyNurseryPot", color=(0.42, 0.44, 0.45), rough=0.5)
        prof = [(0.0, 0.0), (R * 0.75, 0.0), (R * 0.78, 0.004), (R - 0.003, H - 0.008), (R + 0.003, H - 0.006),
                (R + 0.003, H), (R - 0.003, H), (R - 0.006, H - 0.012), (0.0, H - 0.012)]
    elif kind == "black_ceramic":  # matte black cylinder, rounded foot (pothos)
        mat = material("BlackCeramic", color=(0.03, 0.03, 0.032), rough=0.4)
        prof = [(0.0, 0.0), (R * 0.85, 0.0), (R * 0.95, 0.006), (R, 0.02), (R, H), (R - 0.006, H),
                (R - 0.006, H - 0.015), (0.0, H - 0.015)]
    else:  # white ceramic
        mat = material("WhiteCeramic", color=(0.86, 0.86, 0.84), rough=0.22)
        prof = [(0.0, 0.0), (R * 0.7, 0.0), (R, H * 0.6), (R - 0.002, H), (R - 0.008, H), (0.0, H - 0.01)]
    pot = add(coll, f"{name}_Pot", lathe(f"{name}Pot", prof), mat)
    soil_z = H - 0.016
    soil_mat = material("PottingSoil", image=soil_image("PottingSoilTex", nrng), rough=0.95)
    soil = add(coll, f"{name}_Soil", disc(f"{name}Soil", R - 0.007, soil_z), soil_mat)
    return [pot, soil], soil_z


def curve(p0, p1, p2, n):
    """quadratic Bezier points p0 -> p2 pulled toward p1"""
    return [p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t for t in (i / n for i in range(n + 1))]


def walk(pts, gaps, start):
    """positions along a polyline every gaps() metres from `start`: yields (pos, tangent, fraction)"""
    total = sum((pts[i + 1] - pts[i]).length for i in range(len(pts) - 1))
    acc, nxt = 0.0, start
    for i in range(len(pts) - 1):
        seg = pts[i + 1] - pts[i]
        L = seg.length
        while L > 0 and acc + L >= nxt and nxt <= total:
            yield pts[i] + seg * ((nxt - acc) / L), seg.normalized(), nxt / total
            nxt += gaps()
        acc += L


def ring_dirs(stem_dir, az):
    """unit vector perpendicular to stem_dir, at angle az around it"""
    n, b = frame(stem_dir)
    return n * math.cos(az) + b * math.sin(az)


def flower_matrix(pos, facing, scale):
    """place a flower built facing +Y (with +Z up) at pos, facing `facing`"""
    return leaf_matrix(pos, facing, UP, scale)

# ------------------------------------------------------------------ plants


def build_turtle_vine():
    """Turtle vine (Callisia repens): a dense dome of tiny leaves, cream, lime and pink-flushed,
    on pinkish stems, a few spilling over the rim"""
    skins = [(load_patch("turtle_cream", 0.82, (0.88, 1.0, 0.78)), 0.45), (load_patch("turtle_lime", 0.8, (0.85, 1.0, 0.6)), 0.4),
             (load_patch("turtle_pink", 0.95), 0.15)]
    return build_trailing("TurtleVine", None, None, seed=9, strands=110, leaf_len=0.015, leaf_w=0.0095,
                          stem_rgb=(0.45, 0.24, 0.24), hang=(0.05, 0.15), mound_frac=0.6, leaf_gap=(0.005, 0.0075),
                          skins=skins, mound_rise=(0.03, 0.08), leaf_res=(4, 3))


def build_depressa():
    """Depressa: a curtain of tiny round bright-green leaves on long thin stems,
    pouring out of a hanging pot"""
    return build_trailing("Depressa", None, None, seed=21, strands=88, leaf_len=0.012, leaf_w=0.0072,
                          stem_rgb=(0.42, 0.52, 0.28), hang=(0.16, 0.38), mound_frac=0.22, leaf_gap=(0.007, 0.01),
                          skins=[(load_patch("depressa", 0.72, (0.8, 1.0, 0.45)), 1.0)], leaf_res=(4, 3), leaf_thick=0.0014)


def build_stonecrop(seed=11):
    """Stonecrop (golden sedum): clusters of rosettes of thick, pointed, glossy leaves,
    yellow-green turning peach-orange at the tips"""
    rng = random.Random(seed)
    nrng = np.random.default_rng(seed)
    coll = new_scene("build_Stonecrop").collection
    green, peach = load_patch("stone_green", 1.3, (1.08, 1.05, 0.55)), load_patch("stone_peach", 1.05, (1.08, 0.92, 0.7))
    size = 128
    v = np.linspace(0, 1, size)[:, None, None]
    k = np.clip((v - 0.35) / 0.6, 0, 1) ** 1.3
    tex = resize(green, size, size) * (1 - k) + resize(peach, size, size) * k
    u = np.linspace(-1, 1, size)[None, :, None]
    rim = (np.clip(1 - (lanceolate(v) - np.abs(u)) / 0.15, 0, 1) ** 2) * 0.5
    tex = tex * (1 - rim) + np.array((0.78, 0.45, 0.28)) * rim
    leaf_mat = material("StonecropLeaf", image=make_image("StonecropLeafSkin", tex), rough=0.32)
    stem_mat = material("StonecropStem", color=(0.45, 0.42, 0.25), rough=0.7)
    objs, soil_z = make_pot(coll, "Stonecrop", "black", 0.07, 0.085, nrng)

    lme = leaf_mesh("StonecropLeafMesh", lanceolate, length=0.036, half_w=0.0085, thick=0.0045, cup=0.3, curl=0.1, nt=6, ns=4)
    stems, leaves = [], []
    n_ros = 15
    for i in range(n_ros):
        a = 2 * math.pi * i / n_ros + rng.uniform(-0.3, 0.3)
        r0 = 0.0 if i == 0 else rng.uniform(0.018, 0.058)
        out = Vector((math.cos(a), math.sin(a), 0))
        p0 = Vector((out.x * r0, out.y * r0, soil_z - 0.005))
        lean = 0.1 if i == 0 else rng.uniform(0.5, 1.2)
        d = (UP + out * lean).normalized()
        L = rng.uniform(0.015, 0.045) if i else 0.04
        pts = curve(p0, p0 + d * L * 0.6, p0 + d * L + UP * 0.01, 5)
        stems.append((pts, [0.0045] * len(pts)))
        top, sd = pts[-1], (pts[-1] - pts[-2]).normalized()
        sz = rng.uniform(0.75, 1.05)
        n = 18
        for j in range(n):
            f = j / (n - 1)  # 0 outer .. 1 inner
            az = j * math.radians(137.5) + a
            radial = ring_dirs(sd, az)
            el = math.radians(12 + 62 * f ** 0.9)
            ld = radial * math.cos(el) + sd * math.sin(el)
            base = top - sd * 0.006 * (1 - f) + radial * 0.002
            leaves.append(leaf_matrix(base, ld, sd, sz * (1.0 - 0.55 * f) * rng.uniform(0.9, 1.08), rng.uniform(-0.15, 0.15)))
        # a couple of older leaves lower down the stem
        for pos, t, _ in walk(pts, lambda: rng.uniform(0.012, 0.02), 0.012):
            if (top - pos).length < 0.012:
                break
            ld = (ring_dirs(t, rng.uniform(0, 6.28)) + UP * 0.2).normalized()
            leaves.append(leaf_matrix(pos, ld, t, sz * 0.8, 0))
    objs.append(add(coll, "Stonecrop_Stems", stems_mesh("StonecropStems", stems), stem_mat))
    objs.append(add(coll, "Stonecrop_Leaves", leaf_batch("StonecropLeaves", lme, leaves, leaf_mat)))
    print(f"stonecrop: {n_ros} rosettes, {len(leaves)} leaves")
    return objs


def build_pothos(seed=4):
    """Golden pothos: green-and-cream marbled heart leaves on petioles, vines climbing
    a brown stake out of a matte black ceramic pot"""
    rng = random.Random(seed)
    nrng = np.random.default_rng(seed)
    coll = new_scene("build_Pothos").collection
    leaf_mat = material("PothosLeaf", image=leaf_texture("PothosLeafSkin", load_patch("pothos", 1.05), heart,
                                                         rim=(0.22, 0.36, 0.1), rim_w=0.04, pale_base=0.0), rough=0.35)
    stem_mat = material("PothosStem", color=(0.26, 0.38, 0.12), rough=0.55)
    stake_mat = material("PothosStake", color=(0.26, 0.15, 0.09), rough=0.85)
    objs, soil_z = make_pot(coll, "Pothos", "black_ceramic", 0.068, 0.13, nrng)

    stake = curve(Vector((-0.012, 0.004, soil_z - 0.03)), Vector((-0.035, 0.0, 0.3)), Vector((0.02, -0.005, 0.47)), 10)
    objs.append(add(coll, "Pothos_Stake", stems_mesh("PothosStakeMe", [(stake, [0.0055] * 10 + [0.0035])], segs=8), stake_mat))

    lme = leaf_mesh("PothosLeafMesh", heart, length=0.095, half_w=0.042, thick=0.0012, cup=0.12, curl=-0.06, nt=9, ns=6)
    stems, leaves = [], []
    vines = [(0.4, 0.33), (2.0, 0.3), (3.3, 0.25), (4.6, 0.21), (5.5, 0.16), (1.2, 0.12), (2.7, 0.08), (3.9, 0.1)]
    for vi, (a, h) in enumerate(vines):
        out = Vector((math.cos(a), math.sin(a), 0))
        p0 = Vector((out.x * 0.02, out.y * 0.02, soil_z))
        if vi == len(vines) - 1:  # one vine spills over the rim
            pts = curve(p0, out * 0.09 + UP * (soil_z + 0.08), out * 0.12 + UP * (soil_z - 0.06), 10)
        else:
            pts = curve(p0, p0 + out * 0.08 + UP * h * 0.5, out * rng.uniform(0.04, 0.09) + UP * (soil_z + h), 12)
        pts = [p + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)) * 0.002 for p in pts]
        stems.append((pts, [0.0032] * (len(pts) - 1) + [0.002]))
        side = rng.choice((-1, 1))
        for pos, t, f in walk(pts, lambda: rng.uniform(0.03, 0.042), rng.uniform(0.015, 0.03)):
            outward = Vector((pos.x, pos.y, 0))
            outward = outward.normalized() if outward.length > 1e-3 else out
            lat = t.cross(outward).normalized() * side
            side = -side
            pdir = (outward * 0.7 + lat * 0.6 + UP * 0.35).normalized()
            plen = rng.uniform(0.025, 0.04)
            pend = pos + pdir * plen + Vector((0, 0, -0.006))
            stems.append(([pos, pos + pdir * plen * 0.6, pend], [0.0018, 0.0016, 0.0014]))
            ld = (pdir * 0.6 + outward * 0.2 - UP * 0.35 + lat * rng.uniform(-0.2, 0.2)).normalized()
            face = (UP * 0.8 + outward * 0.35).normalized()
            leaves.append(leaf_matrix(pend, ld, face, (1.05 - 0.15 * f) * rng.uniform(0.85, 1.1), rng.uniform(-0.3, 0.3)))
    objs.append(add(coll, "Pothos_Stems", stems_mesh("PothosStems", stems), stem_mat))
    objs.append(add(coll, "Pothos_Leaves", leaf_batch("PothosLeaves", lme, leaves, leaf_mat)))
    print(f"pothos: {len(vines)} vines, {len(leaves)} leaves")
    return objs


def build_doliprane(seed=6):
    """Doliprane (a soft Plectranthus): upright, branching green stems with opposite
    pairs of soft, scalloped, fresh-green leaves, in a black nursery pot"""
    rng = random.Random(seed)
    nrng = np.random.default_rng(seed)
    coll = new_scene("build_Doliprane").collection
    leaf_mat = material("DolipraneLeaf", image=leaf_texture("DolipraneLeafSkin", load_patch("doliprane", 1.0), ovate_crenate,
                                                            rim=(0.3, 0.45, 0.18), rim_w=0.05, pale_base=0.15), rough=0.6)
    stem_mat = material("DolipraneStem", color=(0.42, 0.55, 0.3), rough=0.6)
    objs, soil_z = make_pot(coll, "Doliprane", "black", 0.07, 0.095, nrng)

    lme = leaf_mesh("DolipraneLeafMesh", ovate_crenate, length=0.052, half_w=0.027, thick=0.0012, cup=0.15, curl=-0.12, nt=8, ns=6)
    stems, leaves = [], []

    def shoot(p0, d, L, r, depth):
        mid = p0 + d * L * 0.5 + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)) * 0.01
        end = p0 + d * L + UP * L * 0.15
        pts = curve(p0, mid, end, 8)
        stems.append((pts, [r] * len(pts)))
        phase = rng.uniform(0, math.pi)
        for pos, t, f in walk(pts, lambda: rng.uniform(0.03, 0.04), rng.uniform(0.02, 0.035)):
            phase += math.pi / 2
            sz = (1.05 - 0.5 * f) * rng.uniform(0.85, 1.1)
            for side in (0, math.pi):
                out = ring_dirs(t, phase + side)
                el = math.radians(rng.uniform(10, 35))
                ld = (out * math.cos(el) + UP * math.sin(el)).normalized()
                leaves.append(leaf_matrix(pos + out * 0.006, ld, UP, sz, rng.uniform(-0.2, 0.2)))
            if depth == 0 and 0.3 < f < 0.7 and rng.random() < 0.35:  # side shoot
                sd = (ring_dirs(t, phase) * 0.7 + UP).normalized()
                shoot(pos, sd, L * 0.45, r * 0.75, 1)
        # the growing tip: a small upright pair
        tip, td = pts[-1], (pts[-1] - pts[-2]).normalized()
        for side in (0, math.pi):
            out = ring_dirs(td, phase + math.pi / 2 + side)
            leaves.append(leaf_matrix(tip, (out * 0.5 + UP).normalized(), -out, 0.4, 0))

    for i in range(8):
        a = 2 * math.pi * i / 8 + rng.uniform(-0.3, 0.3)
        out = Vector((math.cos(a), math.sin(a), 0))
        r0 = rng.uniform(0.005, 0.04)
        p0 = Vector((out.x * r0, out.y * r0, soil_z - 0.005))
        d = (UP + out * rng.uniform(0.15, 0.55)).normalized()
        shoot(p0, d, rng.uniform(0.18, 0.29), 0.0028, 0)
    objs.append(add(coll, "Doliprane_Stems", stems_mesh("DolipraneStems", stems), stem_mat))
    objs.append(add(coll, "Doliprane_Leaves", leaf_batch("DolipraneLeaves", lme, leaves, leaf_mat)))
    print(f"doliprane: {len(stems)} stems, {len(leaves)} leaves")
    return objs


def build_orchid(seed=8):
    """Reed-stem orchid (Epidendrum) like Danielle's: tall thin canes with small leaves,
    each topped by a round cluster of vivid magenta star-shaped flowers"""
    rng = random.Random(seed)
    nrng = np.random.default_rng(seed)
    coll = new_scene("build_Orchid").collection
    petal_mat = material("OrchidPetal", image=petal_texture("OrchidPetalSkin", load_patch("orchid_petal", 1.0), lanceolate,
                                                            base_rgb=(0.95, 0.75, 0.9)), rough=0.45)
    leaf_mat = material("OrchidLeaf", image=leaf_texture("OrchidLeafSkin", load_patch("onc_leaf", 1.35, (1.0, 1.05, 0.8)),
                                                         lanceolate, rim=(0.2, 0.3, 0.12), rim_w=0.05, pale_base=0.0), rough=0.4)
    stem_mat = material("OrchidCane", color=(0.35, 0.45, 0.22), rough=0.55)
    objs, soil_z = make_pot(coll, "Orchid", "grey", 0.06, 0.09, nrng)
    objs[1].data.materials[0] = material("OrchidBark", color=(0.3, 0.2, 0.13), rough=0.9)  # orchids grow in bark

    # one flower facing +Y: 5 narrow petals in a star + a frilly lip pointing down
    pme = leaf_mesh("OrchidPetalMesh", lanceolate, length=0.016, half_w=0.0045, thick=0.0006, cup=-0.1, curl=-0.1, nt=4, ns=3)
    lip = leaf_mesh("OrchidLipMesh", ovate_crenate, length=0.012, half_w=0.009, thick=0.0006, cup=0.1, curl=0.0, nt=4, ns=4)
    o = Vector((0, 0, 0))
    petals = [leaf_matrix(o, Vector((math.sin(a), 0.25, math.cos(a))), Vector((0, 1, 0)), 1.0)
              for a in (math.radians(d) for d in (0, 65, 130, 230, 295))]
    flower = combine("OrchidFlower", [(pme, petals),
                                      (lip, [leaf_matrix(Vector((0, 0.002, 0)), Vector((0, 0.45, -1)), Vector((0, 1, 0.3)), 1.0)])])

    lme = leaf_mesh("OrchidLeafMesh", lanceolate, length=0.065, half_w=0.011, thick=0.0012, cup=0.25, curl=-0.1, nt=6, ns=3)
    stems, leaves, flowers = [], [], []
    for i in range(6):
        a = 2 * math.pi * i / 6 + rng.uniform(-0.4, 0.4)
        out = Vector((math.cos(a), math.sin(a), 0))
        p0 = out * rng.uniform(0.005, 0.03) + UP * (soil_z - 0.005)
        h = rng.uniform(0.24, 0.4)
        top = p0 + out * rng.uniform(0.03, 0.07) + UP * h
        pts = curve(p0, p0 + UP * h * 0.6, top, 10)
        stems.append((pts, [0.003] * (len(pts) - 1) + [0.0022]))
        side = 1
        for pos, t, f in walk(pts, lambda: rng.uniform(0.03, 0.04), 0.03):
            if f > 0.72:
                break
            lat = ring_dirs(t, a + math.pi / 2) * side
            side = -side
            leaves.append(leaf_matrix(pos, (lat + UP * 0.75).normalized(), UP, rng.uniform(0.8, 1.05), 0))
        # flower ball on top
        c = top + UP * 0.03
        n = 20
        for j in range(n):
            z = 1 - 1.6 * (j + 0.5) / n  # upper ~80% of a sphere
            rr = math.sqrt(max(0.0, 1 - z * z))
            ang = j * math.radians(137.5) + a
            f = Vector((rr * math.cos(ang), rr * math.sin(ang), z))
            pos = c + f * 0.032
            stems.append(([top, top + (pos - top) * 0.5 + UP * 0.004, pos], [0.0011] * 3))
            flowers.append(flower_matrix(pos, f, rng.uniform(0.9, 1.1)))
    objs.append(add(coll, "Orchid_Stems", stems_mesh("OrchidStems", stems, segs=5), stem_mat))
    objs.append(add(coll, "Orchid_Leaves", leaf_batch("OrchidLeaves", lme, leaves, leaf_mat)))
    objs.append(add(coll, "Orchid_Flowers", leaf_batch("OrchidFlowers", flower, flowers, petal_mat)))
    print(f"orchid: 6 canes, {len(leaves)} leaves, {len(flowers)} flowers")
    return objs


def build_oncidium(seed=12):
    """Oncidium 'dancing lady' like the one on Danielle's palm: pseudobulbs and long strap
    leaves on a bark mount, and an arching spray of yellow flowers with brown-barred petals"""
    rng = random.Random(seed)
    coll = new_scene("build_Oncidium").collection
    yellow = load_patch("onc_yellow", 1.25, (1.05, 1.0, 0.5))
    brown, yel = resize(load_patch("onc_brown", 0.9), 128, 128), resize(yellow, 128, 128)
    bars = (np.sin(np.linspace(0, 1, 128)[:, None, None] * np.pi * 7) > -0.2).astype(np.float32)
    sepal_mat = material("OncidiumSepal", image=make_image("OncidiumSepalSkin", brown * bars + yel * (1 - bars)), rough=0.45)
    lip_mat = material("OncidiumLip", image=petal_texture("OncidiumLipSkin", yellow, skirt, base_rgb=(0.6, 0.32, 0.08),
                                                          base_k=0.3, rim_k=0.9), rough=0.45)
    leaf_mat = material("OncidiumLeaf", image=leaf_texture("OncidiumLeafSkin", load_patch("onc_leaf", 1.3), strap,
                                                           rim=(0.18, 0.28, 0.1), rim_w=0.05, pale_base=0.1), rough=0.35)
    bulb_mat = material("OncidiumBulb", color=(0.32, 0.44, 0.18), rough=0.35)
    stem_mat = material("OncidiumSpike", color=(0.36, 0.38, 0.18), rough=0.6)
    mount_mat = material("OncidiumMount", color=(0.32, 0.22, 0.14), rough=0.95)

    mount_me = lathe("OncidiumMountMe", [(0.0, 0.0), (0.03, 0.002), (0.05, 0.012), (0.052, 0.024), (0.04, 0.032), (0.0, 0.035)], steps=20)
    mount_me.transform(Matrix.Diagonal((1.0, 0.8, 1.0, 1.0)))
    objs = [add(coll, "Oncidium_Mount", mount_me, mount_mat)]
    bulb_me = lathe("OncidiumBulbMe", [(0.0, 0.0), (0.012, 0.004), (0.017, 0.016), (0.015, 0.032), (0.008, 0.045), (0.0, 0.05)], steps=12)
    lme = leaf_mesh("OncidiumLeafMesh", strap, length=0.2, half_w=0.011, thick=0.0012, cup=0.35, curl=-0.25, nt=10, ns=3)
    leaves, bulbs = [], []
    for a in (0.3, 2.4, 4.4):
        out = Vector((math.cos(a), math.sin(a), 0))
        base = out * 0.022 + UP * 0.03
        bulbs.append(Matrix.Translation(base) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Diagonal((1.0, 0.65, rng.uniform(0.9, 1.15), 1)))
        for k in (-1, 1):
            ld = (UP + out * 0.35 + ring_dirs(UP, a + math.pi / 2) * 0.25 * k).normalized()
            leaves.append(leaf_matrix(base + UP * 0.04, ld, -out, rng.uniform(0.8, 1.1), 0))
    objs.append(add(coll, "Oncidium_Bulbs", combine("OncidiumBulbs", [(bulb_me, bulbs)]), bulb_mat))
    objs.append(add(coll, "Oncidium_Leaves", leaf_batch("OncidiumLeaves", lme, leaves, leaf_mat)))

    # one flower facing +Y: big yellow skirt below, small barred sepals and petals above
    lip = leaf_mesh("OncidiumLipMesh", skirt, length=0.022, half_w=0.017, thick=0.0006, cup=0.05, curl=0.05, nt=5, ns=4)
    sep = leaf_mesh("OncidiumSepalMesh", lanceolate, length=0.012, half_w=0.0045, thick=0.0005, cup=0.2, curl=-0.1, nt=3, ns=3)
    lip_part = combine("OncidiumFlowerLip", [(lip, [leaf_matrix(Vector((0, 0, -0.002)), Vector((0, 0.3, -1)), Vector((0, 1, 0)), 1.0)])])
    sep_part = combine("OncidiumFlowerSep", [(sep, [leaf_matrix(Vector((0, 0, 0)), Vector((math.sin(a), 0.15, math.cos(a))), Vector((0, 1, 0)), 1.0)
                                                    for a in (math.radians(d) for d in (0, 70, -70, 125, -125))])])

    # flower spike: rises from between the bulbs, arches out, branches into a spray
    spike = curve(Vector((0, 0, 0.04)), Vector((0.03, 0.0, 0.25)), Vector((0.2, 0.02, 0.42)), 14)
    stems, flowers = [(spike, [0.0022] * 14 + [0.0012])], []

    def blooms(pts, n):
        for j, (pos, t, f) in enumerate(walk(pts, lambda: rng.uniform(0.018, 0.024), 0.012)):
            if j >= n:
                break
            fdir = (Vector((0.3, -1, 0)) + Vector((rng.uniform(-0.4, 0.4), 0, rng.uniform(-0.1, 0.3)))).normalized()
            fp = pos + Vector((0, 0, -0.008)) + fdir * 0.006
            stems.append(([pos, fp], [0.0008, 0.0008]))
            flowers.append(flower_matrix(fp, fdir, rng.uniform(0.85, 1.1)))

    for pos, t, f in list(walk(spike, lambda: rng.uniform(0.022, 0.032), 0.17)):
        side = ring_dirs(t, rng.uniform(0, 6.28))
        side.z = abs(side.z) * 0.3
        L = rng.uniform(0.06, 0.11) * (1.1 - 0.5 * f)
        br = curve(pos, pos + side * L * 0.5 + UP * 0.02, pos + side * L - UP * 0.01, 6)
        stems.append((br, [0.0013] * 6 + [0.0008]))
        blooms(br, 5)
    blooms(spike[10:], 4)
    objs.append(add(coll, "Oncidium_Spike", stems_mesh("OncidiumSpike", stems, segs=5), stem_mat))
    objs.append(add(coll, "Oncidium_Lips", leaf_batch("OncidiumLips", lip_part, flowers, lip_mat)))
    objs.append(add(coll, "Oncidium_Sepals", leaf_batch("OncidiumSepals", sep_part, flowers, sepal_mat)))
    print(f"oncidium: {len(leaves)} leaves, {len(flowers)} flowers")
    return objs


def build_amaryllis(seed=14):
    """Amaryllis (Hippeastrum) like Danielle's: a bulb half out of the soil, glossy strap
    leaves arching out, and two tall bare stalks each topped by four big coral-red
    trumpets with a pale star in the throat"""
    rng = random.Random(seed)
    nrng = np.random.default_rng(seed)
    coll = new_scene("build_Amaryllis").collection
    size = 128
    v = np.linspace(0, 1, size)[:, None, None]
    u = np.linspace(-1, 1, size)[None, :, None]
    red = resize(load_patch("amar_red", 1.0, (1.0, 0.85, 0.8)), size, size)
    pale = load_patch("amar_white", 1.15).mean((0, 1)) * 0.5 + np.array((0.95, 0.92, 0.84)) * 0.5
    star = np.clip(1 - np.abs(u) / (0.04 + 0.22 * np.clip(1 - v / 0.5, 0, 1)), 0, 1) * np.clip(1 - (v - 0.15) / 0.35, 0, 1)
    tex = red * (1 - star) + pale * star
    throat = np.clip(1 - v / 0.12, 0, 1) * 0.7
    tex = tex * (1 - throat) + np.array((0.6, 0.68, 0.4)) * throat
    tepal_mat = material("AmaryllisTepal", image=make_image("AmaryllisTepalSkin", tex), rough=0.35)
    leaf_mat = material("AmaryllisLeaf", image=leaf_texture("AmaryllisLeafSkin", load_patch("amar_leaf", 1.3), strap,
                                                            rim=(0.16, 0.26, 0.1), rim_w=0.04, pale_base=0.25), rough=0.3)
    scape_mat = material("AmaryllisScape", image=make_image("AmaryllisScapeSkin", load_patch("amar_scape", 1.15)), rough=0.4)
    stamen_mat = material("AmaryllisStamen", color=(0.8, 0.75, 0.6), rough=0.5)
    bulb_mat = material("AmaryllisBulb", color=(0.17, 0.1, 0.05), rough=0.8)
    objs, soil_z = make_pot(coll, "Amaryllis", "black", 0.085, 0.13, nrng)

    bulb_me = lathe("AmaryllisBulbMe", [(0.0, 0.0), (0.03, 0.005), (0.043, 0.025), (0.04, 0.045), (0.022, 0.062),
                                        (0.012, 0.078), (0.0, 0.08)], steps=24)
    bulb_me.transform(Matrix.Translation((0, 0, soil_z - 0.035)))
    objs.append(add(coll, "Amaryllis_Bulb", bulb_me, bulb_mat))
    neck = Vector((0, 0, soil_z + 0.04))

    # strap leaves in two loose ranks, arching out and down
    lme = leaf_mesh("AmaryllisLeafMesh", strap, length=0.36, half_w=0.019, thick=0.0018, cup=0.3, curl=-0.32, nt=12, ns=3)
    a0 = rng.uniform(0, math.pi)
    leaves = []
    for i in range(8):
        az = a0 + (i % 2) * math.pi + rng.uniform(-0.65, 0.65)
        out = Vector((math.cos(az), math.sin(az), 0))
        el = math.radians(rng.uniform(52, 74))
        d = out * math.cos(el) + UP * math.sin(el)
        leaves.append(leaf_matrix(neck - UP * 0.01 + out * 0.004, d, UP, rng.uniform(0.75, 1.1), rng.uniform(-0.2, 0.2)))
    objs.append(add(coll, "Amaryllis_Leaves", leaf_batch("AmaryllisLeaves", lme, leaves, leaf_mat)))

    # one flower facing +Y: 3 outer + 3 inner tepals forming a flared trumpet, curved stamens
    outer = leaf_mesh("AmaryllisOuterMe", tepal, length=0.08, half_w=0.027, thick=0.0008, cup=0.15, curl=-0.3, nt=8, ns=5)
    inner = leaf_mesh("AmaryllisInnerMe", tepal, length=0.074, half_w=0.022, thick=0.0008, cup=0.18, curl=-0.26, nt=8, ns=5)
    o = Vector((0, 0, 0))

    def ring(offset, spread):
        return [leaf_matrix(o, Vector((math.sin(a) * spread, 1.0, math.cos(a) * spread)), Vector((0, 1, 0)), 1.0)
                for a in (math.radians(offset + 120 * k) for k in range(3))]
    tepals = combine("AmaryllisTepals", [(outer, ring(0, 1.0)), (inner, ring(60, 0.85))])
    fil = []
    for k in range(6):
        x = (k - 2.5) * 0.0025
        pts = curve(o, Vector((x, 0.04, -0.014)), Vector((x * 1.6, 0.072, -0.004)), 6)
        fil.append((pts, [0.0007] * 6 + [0.0018]))  # fat last segment reads as the anther
    fil.append((curve(o, Vector((0, 0.045, -0.018)), Vector((0, 0.085, -0.002)), 7), [0.0008] * 8))  # style
    stamens = stems_mesh("AmaryllisStamenMe", fil, segs=4)

    stems, flowers = [], []
    for h, lean_az in ((0.46, a0 + math.pi / 2), (0.38, a0 - math.pi / 2)):
        lean = Vector((math.cos(lean_az), math.sin(lean_az), 0))
        p0 = neck + lean * 0.006
        top = p0 + lean * 0.03 + UP * h
        pts = curve(p0, p0 + UP * h * 0.5, top, 10)
        stems.append((pts, [0.0068 - 0.0015 * k / 10 for k in range(11)]))
        fa = rng.uniform(0, math.pi / 2)
        for k in range(4):
            az = fa + k * math.pi / 2 + rng.uniform(-0.2, 0.2)
            out = Vector((math.cos(az), math.sin(az), 0))
            facing = (out + UP * rng.uniform(0.05, 0.3)).normalized()
            end = top + out * 0.03 + UP * 0.004
            stems.append((curve(top, top + out * 0.012 + UP * 0.01, end, 4), [0.003] * 5))
            flowers.append(flower_matrix(end, facing, rng.uniform(0.92, 1.05)))
    objs.append(add(coll, "Amaryllis_Scapes", stems_mesh("AmaryllisScapes", stems, segs=10), scape_mat))
    objs.append(add(coll, "Amaryllis_Tepals", leaf_batch("AmaryllisTepalsAll", tepals, flowers, tepal_mat)))
    objs.append(add(coll, "Amaryllis_Stamens", leaf_batch("AmaryllisStamensAll", stamens, flowers, stamen_mat)))
    print(f"amaryllis: {len(leaves)} leaves, {len(flowers)} flowers")
    return objs


def build_bauhinia(seed=17):
    """Bauhinia (orchid tree) sapling: a slim woody trunk branching out, two-lobed
    'butterfly' leaves on petioles, and orchid-like flowers of four white petals
    speckled pink plus one crimson petal with a cream-yellow rim, long white stamens"""
    rng = random.Random(seed)
    nrng = np.random.default_rng(seed)
    coll = new_scene("build_Bauhinia").collection
    size = 128
    v = np.linspace(0, 1, size)[:, None, None]
    u = np.linspace(-1, 1, size)[None, :, None]
    white = resize(load_patch("bauh_white", 1.3, (1.0, 0.97, 0.98)), size, size)
    claw = np.clip(1 - v / 0.22, 0, 1) * 0.6
    white = white * (1 - claw) + np.array((0.82, 0.88, 0.7)) * claw
    inside = clawed(v) - np.abs(u)
    blade = np.clip((v - 0.22) / 0.15, 0, 1)
    speck = resize(nrng.random((24, 24))[..., None], size, size)
    red = np.clip((inside - 0.05) / 0.12 + (speck - 0.5) * 0.9, 0, 1) * blade
    rim = np.clip(1 - inside / 0.12, 0, 1) * blade
    standard = white * (1 - rim) + np.array((0.95, 0.85, 0.5)) * rim
    standard = standard * (1 - red) + resize(load_patch("bauh_crimson", 1.0), size, size) * red
    petal_mat = material("BauhiniaPetal", image=make_image("BauhiniaPetalSkin", white), rough=0.45)
    standard_mat = material("BauhiniaStandard", image=make_image("BauhiniaStandardSkin", standard), rough=0.45)
    stamen_mat = material("BauhiniaStamen", color=(0.85, 0.85, 0.75), rough=0.5)
    leaf_mat = material("BauhiniaLeaf", image=leaf_texture("BauhiniaLeafSkin", load_patch("bauh_leaf", 1.7, (1.0, 1.0, 0.85)), lobe,
                                                           rim=(0.12, 0.25, 0.06), rim_w=0.04, pale_base=0.2), rough=0.4)
    bark_mat = material("BauhiniaBark", image=gradient_image("BauhiniaBarkRamp", [
        (0.0, (0.3, 0.22, 0.15)), (0.55, (0.36, 0.3, 0.2)), (0.8, (0.32, 0.38, 0.2)), (1.0, (0.3, 0.45, 0.2))]), rough=0.7)
    bud_mat = material("BauhiniaBud", color=(0.35, 0.5, 0.22), rough=0.45)
    objs, soil_z = make_pot(coll, "Bauhinia", "black", 0.09, 0.13, nrng)

    # leaf: two lobes splayed from one base, pointing +Y with its top +Z
    lobe_me = leaf_mesh("BauhiniaLobeMe", lobe, length=0.075, half_w=0.028, thick=0.0008, cup=0.12, curl=-0.1, nt=7, ns=5)
    leaf_me = combine("BauhiniaLeafMe", [(lobe_me, [Matrix.Rotation(r, 4, "Z") for r in (0.32, -0.32)])])
    # flower facing +Y: crimson standard on top, four speckled petals, stamens sweeping down
    pme = leaf_mesh("BauhiniaPetalMe", clawed, length=0.052, half_w=0.02, thick=0.0006, cup=0.1, curl=-0.08, nt=8, ns=5)
    o = Vector((0, 0, 0))

    def petal(a):
        return leaf_matrix(o, Vector((math.sin(a), 0.3, math.cos(a))), Vector((0, 1, 0)), 1.0)
    standard_part = combine("BauhiniaStandardPart", [(pme, [petal(0.0)])])
    petal_part = combine("BauhiniaPetalPart", [(pme, [petal(math.radians(d)) for d in (75, 145, 215, 285)])])
    fil = [(curve(o, Vector((x, 0.03, -0.032)), Vector((x * 2 + 0.01, 0.05, -0.012)), 7), [0.0011] * 7 + [0.0019])
           for x in (-0.006, -0.002, 0.003)]
    stamen_part = stems_mesh("BauhiniaStamenPart", fil, segs=4)
    bud_me = lathe("BauhiniaBudMe", [(0.0, 0.0), (0.005, 0.004), (0.007, 0.015), (0.004, 0.026), (0.0, 0.032)], steps=10)

    stems, leaves, flowers, buds = [], [], [], []

    def branch(p0, d, L, r0, r1, flower_tip=True):
        mid = p0 + d * L * 0.5 + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)) * 0.015
        pts = curve(p0, mid, p0 + d * L + UP * L * 0.15, 8)
        stems.append((pts, [r0 + (r1 - r0) * k / 8 for k in range(9)]))
        phase = rng.uniform(0, 2 * math.pi)
        for pos, t, f in walk(pts, lambda: rng.uniform(0.026, 0.036), 0.03):
            if f > 0.93:
                break
            phase += math.pi + rng.uniform(-0.4, 0.4)  # alternate sides
            lat = ring_dirs(t, phase)
            pdir = (lat + UP * 0.45).normalized()
            pend = pos + pdir * 0.028
            stems.append(([pos, pend], [0.0011, 0.0009]))
            ld = (pdir + UP * 0.1 + lat * 0.2).normalized()
            leaves.append(leaf_matrix(pend, ld, (UP + lat * 0.3).normalized(), (1.05 - 0.4 * f) * rng.uniform(0.85, 1.1), 0))
        tip, td = pts[-1], (pts[-1] - pts[-2]).normalized()
        if flower_tip:
            out = Vector((td.x, td.y, 0))
            out = out.normalized() if out.length > 1e-3 else Vector((1, 0, 0))
            facing = (out + UP * 0.5).normalized()
            fp = tip + td * 0.012
            stems.append(([tip, fp], [0.0012, 0.001]))
            flowers.append(flower_matrix(fp, facing, rng.uniform(0.9, 1.1)))
            if rng.random() < 0.6:  # a bud beside the flower
                bd = (td + ring_dirs(td, rng.uniform(0, 6.28)) * 0.6).normalized()
                buds.append(Matrix.Translation(tip) @ bd.to_track_quat("Z", "Y").to_matrix().to_4x4())
        return pts

    trunk = branch(Vector((0, 0, soil_z - 0.01)), Vector((0.05, 0.02, 1)).normalized(), 0.5, 0.0085, 0.0035)
    for k, j in enumerate((3, 4, 5, 6)):
        az = k * 2.3 + rng.uniform(-0.3, 0.3)
        el = math.radians(rng.uniform(28, 50))
        d = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))
        branch(trunk[j], d, rng.uniform(0.15, 0.22) * (1.1 - 0.12 * k), 0.0048, 0.0025)
    objs.append(add(coll, "Bauhinia_Wood", stems_mesh("BauhiniaWood", stems, segs=8, z_max=0.65), bark_mat))
    objs.append(add(coll, "Bauhinia_Leaves", leaf_batch("BauhiniaLeaves", leaf_me, leaves, leaf_mat)))
    objs.append(add(coll, "Bauhinia_Petals", leaf_batch("BauhiniaPetals", petal_part, flowers, petal_mat)))
    objs.append(add(coll, "Bauhinia_Standards", leaf_batch("BauhiniaStandards", standard_part, flowers, standard_mat)))
    objs.append(add(coll, "Bauhinia_Stamens", leaf_batch("BauhiniaStamens", stamen_part, flowers, stamen_mat)))
    if buds:
        objs.append(add(coll, "Bauhinia_Buds", leaf_batch("BauhiniaBuds", bud_me, buds, bud_mat)))
    print(f"bauhinia: {len(leaves)} leaves, {len(flowers)} flowers, {len(buds)} buds")
    return objs


def build_potted_jade(seed=19):
    """The bigger jade in Danielle's modern pot: the jade from plant_builder.py, coloured
    from the new photo, set in a brushed dark-grey pot standing on four wooden legs"""
    objs = build_jade("public/images/product-specific/pottedJadePhoto.jpeg", seed=seed,
                      leaf_box=(215, 580, 265, 630), gain=1.1)
    for o in objs[:2]:  # replace the white pot and its soil
        bpy.data.objects.remove(o, do_unlink=True)
    plant = objs[2:]
    coll = bpy.context.scene.collection
    nrng = np.random.default_rng(seed)
    pot_mat = material("GreyStonePot", image=make_image("GreyStonePotSkin", load_patch("jade2_pot", 0.62, (0.95, 0.93, 0.85))), rough=0.6)
    wood_mat = material("PotLegWood", color=(0.55, 0.33, 0.18), rough=0.6)
    leg_h, H, Rb, Rt = 0.03, 0.115, 0.066, 0.075
    pot_me = lathe("GreyStonePotMe", [(0.0, leg_h), (Rb - 0.003, leg_h), (Rb, leg_h + 0.004), (Rt, leg_h + H),
                                      (Rt - 0.004, leg_h + H), (Rb - 0.006, leg_h + 0.012), (0.0, leg_h + 0.012)])
    # cylinder UVs so the brushed photo texture wraps round the pot
    uv = pot_me.uv_layers.new(name="UVMap")
    for loop in pot_me.loops:
        co = pot_me.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = ((math.atan2(co.y, co.x) / (2 * math.pi)) % 1.0 * 3, (co.z - leg_h) / H)
    for poly in pot_me.polygons:  # faces straddling the wrap-around: keep their u continuous
        us = [uv.data[i].uv[0] for i in poly.loop_indices]
        if max(us) - min(us) > 1.5:
            for i in poly.loop_indices:
                if uv.data[i].uv[0] < 1.5:
                    uv.data[i].uv[0] += 3
    objs = [add(coll, "PottedJade_Pot", pot_me, pot_mat)]
    leg_me = lathe("PotLegMe", [(0.0, 0.0), (0.0055, 0.0), (0.0085, leg_h + 0.004), (0.0, leg_h + 0.004)], steps=12)
    legs = [Matrix.Translation((math.cos(a) * 0.046, math.sin(a) * 0.046, 0)) @ Matrix.Rotation(-0.12, 4, Vector((-math.sin(a), math.cos(a), 0)))
            for a in (math.pi / 4 + k * math.pi / 2 for k in range(4))]
    objs.append(add(coll, "PottedJade_Legs", combine("PotLegs", [(leg_me, legs)]), wood_mat))
    soil_z = leg_h + H - 0.018
    soil_mat = material("PottingSoil", image=soil_image("PottingSoilTex", nrng), rough=0.95)
    objs.append(add(coll, "PottedJade_Soil", disc("PottedJadeSoil", Rt - 0.006, soil_z), soil_mat))
    # this jade is bigger than the first one: grow it 1.3x about its soil point, then sit it in the new pot
    lift = Matrix.Translation((0, 0, soil_z)) @ Matrix.Scale(1.3, 4) @ Matrix.Translation((0, 0, -0.085))
    for o in plant:
        o.matrix_world = lift @ o.matrix_world
    return objs + plant


# slug -> (builder, export height in metres)
BUILDERS = {
    "turtle-vine": (build_turtle_vine, 0.3),
    "depressa": (build_depressa, 0.4),
    "stonecrop": (build_stonecrop, 0.2),
    "garlic-chive": (build_pothos, 0.45),  # the Golden Pothos product
    "doliprane": (build_doliprane, 0.38),
    "orchid": (build_orchid, 0.45),
    "oncidium": (build_oncidium, 0.45),
    "amaryllis": (build_amaryllis, 0.6),
    "bauhinia": (build_bauhinia, 0.7),
    "potted-jade-plant": (build_potted_jade, 0.32),
}
