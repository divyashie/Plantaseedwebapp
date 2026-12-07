"""
Turn Poly Haven's free "Leafy Grass" (CC0) into a neat, even lawn texture:
keep its blade detail (brightness) but recolour every pixel to lawn greens,
so the brown leaves and bare soil disappear. Adds faint mowing stripes.

    python3 scripts/blender/make_lawn.py <leafy_grass_Diffuse_1k.jpg> <out_dir>

Needs Pillow + numpy. Writes lawn_diffuse.jpg (1024x1024, tiles seamlessly).
"""
import sys

import numpy as np
from PIL import Image, ImageFilter

src, out_dir = sys.argv[1], sys.argv[2]
img = Image.open(src).convert("RGB")
a = np.asarray(img).astype(np.float32) / 255.0

# brightness carries the blade detail; stretch it to a 0..1 range
lum = 0.3 * a[..., 0] + 0.59 * a[..., 1] + 0.11 * a[..., 2]
lo, hi = np.percentile(lum, 2), np.percentile(lum, 98)
t = np.clip((lum - lo) / (hi - lo), 0, 1)
t = 0.25 + 0.75 * t ** 0.9  # soften: fewer near-black crevices

# three lawn greens: shadowed blade -> mid -> sunlit tip
dark = np.array([0.09, 0.17, 0.06])
mid = np.array([0.21, 0.35, 0.13])
light = np.array([0.42, 0.55, 0.26])
t3 = t[..., None]
col = np.where(t3 < 0.6, dark + (mid - dark) * (t3 / 0.6), mid + (light - mid) * ((t3 - 0.6) / 0.4))

# gentle large-scale tone variation (tileable: blur a wrapped noise field)
rng = np.random.default_rng(7)
h, w = t.shape
noise = Image.fromarray((rng.random((h // 16, w // 16)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
noise = np.asarray(noise.filter(ImageFilter.GaussianBlur(40))).astype(np.float32) / 255.0
col *= (0.92 + 0.16 * noise)[..., None]

# two soft mowing stripes across the tile (one light, one dark: a stripe every metre on a 2 m tile)
x = np.linspace(0, 2 * np.pi, w, endpoint=False)
col *= (1.0 + 0.05 * np.sin(x))[None, :, None]

out = Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8))
out.save(f"{out_dir}/lawn_diffuse.jpg", quality=90)
print("wrote", f"{out_dir}/lawn_diffuse.jpg", out.size)
