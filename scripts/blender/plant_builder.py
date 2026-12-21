"""
Hand-built shop plants for the 3D viewer and the garden, made in Blender and
textured from Danielle's own photos. Free: no generator, no quota, and a busy
photo background doesn't matter because only small leaf patches are used.

Run inside Blender (repo root as the working directory):

    exec(open("scripts/blender/plant_builder.py").read())
    objs = build_jade("public/images/uploads/1000109770.jpg")
    exec(open("scripts/blender/prepare_plant.py").read())
    prepare_and_export(objs, "public/models/jade-plant.glb", height_m=0.3, clean=False)

Everything is plain geometry + image textures, so it survives glTF export.
"""
import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

# ------------------------------------------------------------------ images


def load_photo(path):
    """photo pixels as float [h, w, 3], row 0 = top of the photo"""
    img = bpy.data.images.load(bpy.path.abspath(path), check_existing=True)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(h, w, 4)[::-1, :, :3].copy()


def crop(photo, box):
    """box = (left, top, right, bottom) in photo pixels"""
    x0, y0, x1, y1 = box
    return photo[y0:y1, x0:x1]


def resize(arr, out_h, out_w):
    """bilinear resize of an [h, w, c] array"""
    h, w = arr.shape[:2]
    y = np.linspace(0, h - 1, out_h)
    x = np.linspace(0, w - 1, out_w)
    y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)
    y1, x1 = np.minimum(y0 + 1, h - 1), np.minimum(x0 + 1, w - 1)
    fy, fx = (y - y0)[:, None, None], (x - x0)[None, :, None]
    top = arr[y0][:, x0] * (1 - fx) + arr[y0][:, x1] * fx
    bot = arr[y1][:, x0] * (1 - fx) + arr[y1][:, x1] * fx
    return top * (1 - fy) + bot * fy


def make_image(name, rgb):
    """packed image from a float [h, w, 3] array; row 0 = bottom (UV v = 0)"""
    h, w = rgb.shape[:2]
    img = bpy.data.images.get(name)
    if img is not None and tuple(img.size) != (w, h):
        bpy.data.images.remove(img)
        img = None
    if img is None:
        img = bpy.data.images.new(name, w, h, alpha=False)
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    img.update()
    img.pack()
    return img


def material(name, color=None, image=None, rough=0.5):
    """Principled material: an image or a flat colour into Base Color (exports to glTF)"""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(b.outputs[0], out.inputs[0])
    b.inputs["Roughness"].default_value = rough
    if image is not None:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = image
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    elif color is not None:
        b.inputs["Base Color"].default_value = (*color, 1)
    return m


def gradient_image(name, stops, size=128):
    """vertical colour ramp: stops = [(v, (r, g, b)), ...] with v in 0..1"""
    v = np.linspace(0, 1, size)
    cols = np.stack([np.interp(v, [s[0] for s in stops], [s[1][c] for s in stops]) for c in range(3)], -1)
    return make_image(name, np.repeat(cols[:, None, :], 4, axis=1))


def soil_image(name, rng, size=256):
    """dark potting soil with a few light perlite specks"""
    base = np.array([0.075, 0.05, 0.035])
    noise = rng.random((size // 8, size // 8))
    noise = resize(noise[..., None], size, size)[..., 0] * 0.6 + rng.random((size, size)) * 0.4
    img = base * (0.6 + 0.8 * noise[..., None])
    specks = rng.random((size, size)) > 0.992
    img[specks] = (0.75, 0.72, 0.66)
    return make_image(name, img)

# ------------------------------------------------------------------ leaves


def obovate(t):
    """jade / succulent leaf outline: narrow base, broad rounded tip (half-width 0..1)"""
    t = np.clip(t, 0.0, 1.0)
    return (t ** 0.6) * np.sqrt(np.clip(1 - t ** 3, 0, 1)) / 0.66


def leaf_texture(name, patch, outline, rim=(0.42, 0.13, 0.1), rim_w=0.12, size=256, pale_base=0.22):
    """leaf skin from a photo patch, with a coloured rim along the outline (UV space:
    u across the leaf, v from base 0 to tip 1)"""
    tex = resize(patch, size, size)
    v = np.linspace(0, 1, size)[:, None]
    u = np.linspace(-1, 1, size)[None, :]
    inside = outline(v) - np.abs(u)  # distance inside the edge, in half-widths
    rimk = (np.clip(1 - inside / rim_w, 0, 1) ** 1.6)[..., None]
    basek = (np.clip(1 - v / 0.4, 0, 1) * pale_base)[..., None]
    out = tex * (1 - basek) + (tex * 0.6 + np.array([0.32, 0.4, 0.26]) * 0.4) * basek
    out = out * (1 - rimk) + np.array(rim) * rimk
    return make_image(name, out)


def leaf_mesh(name, outline, length, half_w, thick, cup=0.15, curl=0.12, nt=12, ns=8):
    """a thick, slightly cupped leaf lying along +Y with its top facing +Z;
    the base sits at the origin. UVs match leaf_texture()."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for side in (1, -1):  # top skin, bottom skin (they meet along the edge)
        rows = []
        for i in range(nt + 1):
            t = i / nt
            w = float(outline(t)) * half_w
            row = []
            for j in range(ns + 1):
                s = -1 + 2 * j / ns
                bulge = thick * math.sqrt(max(0.0, 1 - s * s)) * math.sqrt(max(0.0, float(outline(t))))
                z = cup * half_w * s * s + curl * length * t * t + side * bulge
                row.append(bm.verts.new((s * w, t * length, z)))
            rows.append(row)
        for i in range(nt):
            for j in range(ns):
                q = (rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j])
                if side < 0:
                    q = q[::-1]
                f = bm.faces.new(q)
                for loop in f.loops:
                    co = loop.vert.co
                    loop[uv].uv = (0.5 + co.x / (2 * half_w), co.y / length)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-7)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    return me


def place_leaf(me, coll, name, base, direction, up, scale, twist=0.0):
    """leaf object at `base`, pointing along `direction`, top skin turned toward `up`"""
    o = bpy.data.objects.new(name, me.copy())  # own copy: export bakes transforms into it
    coll.objects.link(o)
    o.matrix_world = leaf_matrix(base, direction, up, scale, twist)
    return o


def leaf_matrix(base, direction, up, scale, twist=0.0):
    y = direction.normalized()
    z = (up - y * up.dot(y))
    if z.length < 1e-6:
        z = y.orthogonal()
    z.normalize()
    x = y.cross(z)
    rot = Matrix((x, y, z)).transposed().to_4x4()
    return Matrix.Translation(base) @ rot @ Matrix.Rotation(twist, 4, "Y") @ Matrix.Scale(scale, 4)


def leaf_batch(name, leaf_me, matrices, mat):
    """many leaves as ONE mesh (hundreds of leaves stay light to export and load)"""
    bm = bmesh.new()
    nv = len(leaf_me.vertices)
    for m in matrices:
        bm.from_mesh(leaf_me)  # appends
        bm.verts.ensure_lookup_table()
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts[-nv:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(mat)
    return me

# ------------------------------------------------------------------ stems & pots


def frame(t):
    ref = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
    n = t.cross(ref).normalized()
    return n, t.cross(n)


def tube(bm, uv, pts, radii, z_max, segs=10):
    """stem along pts (parallel-transported rings); UV v = height / z_max for gradient textures"""
    rings, prev = [], None
    for k, p in enumerate(pts):
        a, b = pts[max(k - 1, 0)], pts[min(k + 1, len(pts) - 1)]
        t = (b - a).normalized()
        n = frame(t)[0] if prev is None else (prev - t * prev.dot(t)).normalized()
        prev = n
        bn = t.cross(n)
        rings.append([bm.verts.new(p + (n * math.cos(2 * math.pi * i / segs) + bn * math.sin(2 * math.pi * i / segs)) * radii[k])
                      for i in range(segs)])
    for k in range(len(rings) - 1):
        for i in range(segs):
            i2 = (i + 1) % segs
            f = bm.faces.new((rings[k][i], rings[k][i2], rings[k + 1][i2], rings[k + 1][i]))
            for loop in f.loops:
                loop[uv].uv = (i / segs, min(1.0, max(0.0, loop.vert.co.z / z_max)))


def lathe(name, profile, steps=48):
    """revolve an (r, z) profile around Z: pots, saucers, cans"""
    bm = bmesh.new()
    vs = [bm.verts.new((r, 0, z)) for r, z in profile]
    es = [bm.edges.new((vs[i], vs[i + 1])) for i in range(len(vs) - 1)]
    bmesh.ops.spin(bm, geom=vs + es, axis=(0, 0, 1), cent=(0, 0, 0), angle=2 * math.pi, steps=steps, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    return me


def disc(name, radius, z, segs=40):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    ring = [bm.verts.new((radius * math.cos(2 * math.pi * i / segs), radius * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)]
    f = bm.faces.new(ring)
    for loop in f.loops:
        loop[uv].uv = (0.5 + loop.vert.co.x / (2 * radius), 0.5 + loop.vert.co.y / (2 * radius))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me


def new_scene(name):
    """a clean scene lit by the garden sky, for building and checking one plant"""
    old = bpy.data.scenes.get(name)
    if old is not None:
        for o in list(old.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.scenes.remove(old)
    scn = bpy.data.scenes.new(name)
    garden = bpy.data.scenes.get("Garden")
    if garden is not None and garden.world is not None:
        scn.world = garden.world
    try:
        scn.render.engine = "CYCLES"
    except TypeError:
        pass
    bpy.context.window.scene = scn
    return scn

# ------------------------------------------------------------------ plants


def build_jade(photo, seed=7, leaf_box=(300, 350, 360, 400), gain=1.65):
    """Jade plant (Crassula ovata) like Danielle's: white round pot, a woody trunk
    splitting into a few green branches, thick glossy spoon-shaped leaves in
    opposite pairs with red-brown rims, bare lower stems."""
    rng = random.Random(seed)
    nrng = np.random.default_rng(seed)
    scn = new_scene("build_jade")
    coll = scn.collection

    # materials from her photo
    patch = np.clip(crop(load_photo(photo), leaf_box) * gain, 0, 1)  # the first photo is a little dim
    leaf_mat = material("JadeLeaf", image=leaf_texture("JadeLeafSkin", patch, obovate), rough=0.45)
    stem_mat = material("JadeStem", image=gradient_image("JadeStemRamp", [
        (0.0, (0.26, 0.19, 0.12)), (0.28, (0.36, 0.27, 0.16)), (0.42, (0.3, 0.38, 0.17)), (1.0, (0.3, 0.42, 0.2))]), rough=0.55)
    pot_mat = material("WhiteCeramic", color=(0.86, 0.86, 0.84), rough=0.22)
    soil_mat = material("PottingSoil", image=soil_image("PottingSoilTex", nrng), rough=0.95)

    # white round ceramic pot (as in her photo)
    pot = bpy.data.objects.new("Jade_Pot", lathe("JadePot", [
        (0.0, 0.0), (0.038, 0.0), (0.045, 0.004), (0.054, 0.025), (0.059, 0.055), (0.058, 0.08),
        (0.055, 0.096), (0.052, 0.099), (0.049, 0.095), (0.048, 0.084), (0.0, 0.084)]))
    pot.data.materials.append(pot_mat)
    coll.objects.link(pot)
    soil_z = 0.085
    soil = bpy.data.objects.new("Jade_Soil", disc("JadeSoil", 0.049, soil_z))
    soil.data.materials.append(soil_mat)
    coll.objects.link(soil)

    # branch skeleton
    stems = []        # (points, radii)
    leaf_nodes = []   # (position, tangent, leaf scale, radius)

    def grow(start, direction, length, r0, r1, up_pull, n=7):
        pts, d, p = [], direction.normalized(), start.copy()
        for _ in range(n + 1):
            pts.append(p.copy())
            d = (d + Vector((rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), up_pull))).normalized()
            p = p + d * (length / n)
        radii = [r0 + (r1 - r0) * k / n for k in range(n + 1)]
        stems.append((pts, radii))
        return pts, radii

    def leaves_along(pts, radii, start_frac=0.4, nodes=4, tip_scale=0.55):
        for k in range(nodes):
            f = start_frac + (1 - start_frac) * k / (nodes - 1)
            i = min(len(pts) - 2, int(f * (len(pts) - 1)))
            p = pts[i] if k < nodes - 1 else pts[-1]
            t = (pts[i + 1] - pts[i]).normalized()
            s = 1.0 - (1.0 - tip_scale) * (k / (nodes - 1)) ** 1.5
            leaf_nodes.append((p, t, s, radii[i]))
        # tiny new pair at the very tip
        leaf_nodes.append((pts[-1], (pts[-1] - pts[-2]).normalized(), tip_scale * 0.6, radii[-1]))

    trunk_top = 0.03 + soil_z
    trunk, tr = grow(Vector((0, 0, soil_z - 0.02)), Vector((0.06, 0.03, 1)), trunk_top - soil_z + 0.02, 0.0105, 0.0085, 0.0, n=6)
    top = trunk[-1]
    base_az = rng.uniform(0, 2 * math.pi)
    for i in range(4):
        az = base_az + i * 2 * math.pi / 4 + rng.uniform(-0.35, 0.35)
        el = math.radians(rng.uniform(40, 62))
        d = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))
        pts, rad = grow(top, d, rng.uniform(0.1, 0.14), 0.0068, 0.0042, 0.03)
        if rng.random() < 0.9:  # a side shoot from the middle of the branch
            j = int(len(pts) * 0.55)
            az2 = az + rng.choice((-1, 1)) * rng.uniform(0.7, 1.1)
            d2 = Vector((math.cos(az2) * 0.6, math.sin(az2) * 0.6, 0.8))
            spts, srad = grow(pts[j], d2, rng.uniform(0.045, 0.065), rad[j] * 0.8, 0.0032, 0.04, n=5)
            leaves_along(spts, srad, 0.25, 4)
        leaves_along(pts, rad, 0.2, 5)
    # a lower branch leaning out of the trunk, like the left one in her photo
    j = 3
    az = base_az + math.pi / 3
    pts, rad = grow(trunk[j], Vector((math.cos(az) * 0.85, math.sin(az) * 0.85, 0.5)), 0.07, 0.006, 0.0038, 0.05, n=6)
    leaves_along(pts, rad, 0.25, 4)

    # stems -> one mesh
    z_max = max(p.z for pts, _ in stems for p in pts)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for pts, radii in stems:
        tube(bm, uv, pts, radii[:-1] + [radii[-1] * 0.4], z_max)
    me = bpy.data.meshes.new("JadeStems")
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(stem_mat)
    stem_obj = bpy.data.objects.new("Jade_Stems", me)
    coll.objects.link(stem_obj)

    # leaves: opposite pairs, each pair turned 90 degrees from the one below
    lme = leaf_mesh("JadeLeafMesh", obovate, length=0.048, half_w=0.0165, thick=0.0042)
    lme.materials.append(leaf_mat)
    objs = [pot, soil, stem_obj]
    phase = 0.0
    for n_i, (p, t, s, r) in enumerate(leaf_nodes):
        n, b = frame(t)
        phase += math.pi / 2 + rng.uniform(-0.25, 0.25)
        for side in (0, math.pi):
            az = phase + side
            out = n * math.cos(az) + b * math.sin(az)
            open_ang = math.radians(rng.uniform(42, 62) if s > 0.5 else rng.uniform(18, 32))
            d = t * math.cos(open_ang) + out * math.sin(open_ang)
            d = (d + Vector((0, 0, -0.12 * (1 - s)))).normalized()
            scale = s * rng.uniform(0.85, 1.12)
            objs.append(place_leaf(lme, coll, f"Jade_Leaf_{n_i}", p + out * r * 0.6, d, t, scale, rng.uniform(-0.25, 0.25)))
    print(f"jade: {len(stems)} stems, {len(objs) - 3} leaves, height {z_max:.2f} m")
    return objs


def roundleaf(t):
    """small round, fleshy leaf with a softly pointed tip (Flaming Katy, turtle vine)"""
    t = np.clip(t, 0.0, 1.0)
    return np.sqrt(np.clip(4 * t * (1 - t), 0, 1)) * (1 - 0.25 * t ** 4)


def build_trailing(name, photo, leaf_box, seed=3, strands=46, leaf_len=0.016, leaf_w=0.0085,
                   stem_rgb=(0.47, 0.3, 0.3), brighten=1.0, tint=(1.0, 1.0, 1.0), pot="black", hang=(0.12, 0.3),
                   mound_frac=0.3, leaf_gap=(0.009, 0.013), skins=None, leaf_res=(5, 4), mound_rise=(0.01, 0.035),
                   leaf_thick=0.0017):
    """A trailing plant spilling out of a pot: thin stems arch over the rim and hang down,
    with small round leaves alternating along them; a few short stems form the mound on top.
    skins: optional [(patch, weight), ...] for plants with several leaf colours (turtle vine)."""
    rng = random.Random(seed)
    srng = random.Random(seed + 99)  # picks leaf skins without disturbing the shape
    nrng = np.random.default_rng(seed)
    scn = new_scene(f"build_{name}")
    coll = scn.collection
    if skins is None:
        skins = [(np.clip(crop(load_photo(photo), leaf_box) * brighten * np.array(tint), 0, 1), 1.0)]
    leaf_mats = []
    for i, (patch, _) in enumerate(skins):
        sfx = "" if len(skins) == 1 else str(i)
        leaf_mats.append(material(f"{name}_Leaf{sfx}", image=leaf_texture(
            f"{name}_LeafSkin{sfx}", patch, roundleaf, rim=tuple(np.clip(patch.mean((0, 1)) * 0.8, 0, 1)),
            rim_w=0.08, pale_base=0.1), rough=0.4))
    weights = [w for _, w in skins]
    stem_mat = material(f"{name}_Stem", color=stem_rgb, rough=0.6)
    soil_mat = material("PottingSoil", image=soil_image("PottingSoilTex", nrng), rough=0.95)

    # pot: black plastic nursery pot with a rolled rim
    R, H = 0.075, 0.11
    if pot == "black":
        pot_mat = material("BlackNurseryPot", color=(0.025, 0.025, 0.025), rough=0.55)
        prof = [(0.0, 0.0), (0.058, 0.0), (0.06, 0.004), (R - 0.004, H - 0.008), (R + 0.004, H - 0.006),
                (R + 0.004, H), (R - 0.003, H), (R - 0.006, H - 0.012), (0.0, H - 0.012)]
    else:
        pot_mat = material("WhiteCeramic", color=(0.86, 0.86, 0.84), rough=0.22)
        prof = [(0.0, 0.0), (0.05, 0.0), (R, H * 0.6), (R - 0.002, H), (R - 0.008, H), (0.0, H - 0.01)]
    pot_obj = bpy.data.objects.new(f"{name}_Pot", lathe(f"{name}Pot", prof))
    pot_obj.data.materials.append(pot_mat)
    coll.objects.link(pot_obj)
    soil_z = H - 0.014
    soil = bpy.data.objects.new(f"{name}_Soil", disc(f"{name}Soil", R - 0.007, soil_z))
    soil.data.materials.append(soil_mat)
    coll.objects.link(soil)

    stems, leaves = [], []
    up = Vector((0, 0, 1))
    for k in range(strands):
        a = 2 * math.pi * k / strands + rng.uniform(-0.12, 0.12)
        out = Vector((math.cos(a), math.sin(a), 0))
        r0 = rng.uniform(0.0, R - 0.02)
        p = Vector((out.x * r0, out.y * r0, soil_z))
        pts = [p.copy()]
        mound = rng.random() < mound_frac
        # rise out of the soil and arch toward the rim
        crest_r = R + rng.uniform(0.004, 0.012) if not mound else rng.uniform(0.25, 0.85) * R
        crest_z = H + rng.uniform(0.006, 0.03) + (rng.uniform(*mound_rise) if mound else 0)
        for i in range(1, 6):
            f = i / 5
            r = r0 + (crest_r - r0) * f
            z = soil_z + (crest_z - soil_z) * math.sin(f * math.pi / 2)
            pts.append(Vector((out.x * r, out.y * r, z)))
        if not mound:
            # hang over the rim: drift out a little, then fall, with a gentle sway
            length = rng.uniform(*hang) * (0.45 if rng.random() < 0.3 else 1.0)
            sway = Vector((-out.y, out.x, 0)) * rng.uniform(-0.25, 0.25)
            steps = max(6, int(length / 0.012))
            for i in range(1, steps + 1):
                f = i / steps
                r = crest_r + 0.03 * (1 - math.exp(-4 * f)) + 0.01 * f
                z = crest_z - length * f ** 1.15 - 0.01 * math.sin(f * math.pi)
                q = Vector((out.x * r, out.y * r, z)) + sway * length * f * f
                q += Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)) * 0.002
                pts.append(q)
        else:
            # mound stems end in a short arch outward
            for i in range(1, 4):
                pts.append(pts[-1] + (out * 0.012 + up * (0.004 - 0.004 * i)))
        radii = [0.0014] * (len(pts) - 1) + [0.0006]
        stems.append((pts, radii))
        # leaves alternate along the stem, every ~1.1 cm, smaller toward the tip
        side, total = 1, sum((pts[i + 1] - pts[i]).length for i in range(len(pts) - 1))
        dist, acc, nxt = 0.0, 0.0, rng.uniform(0.006, 0.012)
        for i in range(len(pts) - 1):
            seg = pts[i + 1] - pts[i]
            L = seg.length
            while acc + L >= nxt:
                f = (nxt - acc) / L
                pos = pts[i] + seg * f
                t = seg.normalized()
                outward = Vector((pos.x, pos.y, 0))
                outward = outward.normalized() if outward.length > 1e-4 else out
                lateral = t.cross(outward).normalized() * side
                tipf = nxt / total
                d = (lateral * 0.75 + outward * 0.45 + t * 0.25).normalized()
                face = (outward * 0.8 + up * 0.6).normalized()
                s = rng.uniform(0.8, 1.15) * (1.0 - 0.45 * max(0.0, tipf - 0.6) / 0.4)
                leaves.append((leaf_matrix(pos + lateral * 0.0015, d, face, s, rng.uniform(-0.5, 0.5)),
                               srng.choices(range(len(skins)), weights)[0]))
                side = -side
                nxt += rng.uniform(*leaf_gap)
            acc += L

    z_min = min(p.z for pts, _ in stems for p in pts)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for pts, radii in stems:
        tube(bm, uv, pts, radii, 1.0, segs=5)
    me = bpy.data.meshes.new(f"{name}Stems")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(stem_mat)
    stem_obj = bpy.data.objects.new(f"{name}_Stems", me)
    coll.objects.link(stem_obj)

    lme = leaf_mesh(f"{name}LeafMesh", roundleaf, length=leaf_len, half_w=leaf_w, thick=leaf_thick, cup=0.25, curl=0.05,
                    nt=leaf_res[0], ns=leaf_res[1])
    leaf_objs = []
    for i, mat in enumerate(leaf_mats):
        mats = [m for m, k in leaves if k == i]
        sfx = "" if len(leaf_mats) == 1 else str(i)
        o = bpy.data.objects.new(f"{name}_Leaves{sfx}", leaf_batch(f"{name}Leaves{sfx}", lme, mats, mat))
        coll.objects.link(o)
        leaf_objs.append(o)
    print(f"{name}: {len(stems)} stems, {len(leaves)} leaves, hangs to {z_min:.2f} m")
    return [pot_obj, soil, stem_obj] + leaf_objs


def build_flaming_katy(photo="public/images/product-specific/flamingKathyPhoto.jpeg"):
    """Danielle's 'Flaming Katy': soft sage, round fleshy leaves on thin mauve stems,
    cascading from a black nursery pot"""
    return build_trailing("FlamingKaty", photo, (566, 586, 598, 618), seed=5, leaf_len=0.019, leaf_w=0.0105,
                          brighten=0.9, tint=(0.85, 1.0, 0.7), hang=(0.08, 0.3), mound_frac=0.4, strands=74,
                          leaf_gap=(0.0065, 0.0095))
