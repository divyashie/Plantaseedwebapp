"""
Turn a folder of plant photos into textured 3D models (.glb), for free,
using Microsoft's TRELLIS image-to-3D demo on Hugging Face (about 1 minute
per plant, no account needed).

  1. Put one photo per plant in a folder, named after the product file:
        photos/jade-plant.jpg      ->  content/products/jade-plant.md
        photos/smoke-bush.jpg      ->  content/products/smoke-bush.md
     Best results: the whole plant and pot in frame, plain background,
     no text or stickers on the photo.

  2. One-time setup:
        python3 -m venv .venv-3d && .venv-3d/bin/pip install gradio_client

  3. Run:
        .venv-3d/bin/python scripts/generate/photos_to_3d.py photos/ generated/

     Models already in the output folder are skipped, so you can re-run it
     after adding more photos.

  4. Then finish them in Blender with scripts/blender/prepare_plant.py,
     finish_folder(), which removes stray bits, sizes them and writes
     public/models/<name>.glb.

Free usage is limited by Hugging Face's daily GPU quota. If you hit the
limit, wait (it refills) and re-run, or create a free Hugging Face account
and set HF_TOKEN to a read token for a bigger free allowance:
    export HF_TOKEN=hf_...
(Tencent's Hunyuan3D-2.1 demo was tried too: its jobs need more GPU time
than the free tier allows, so TRELLIS is used.)
Note: photos are uploaded to the Hugging Face demo to be processed.
"""
import os
import shutil
import sys
import time
from pathlib import Path

from gradio_client import Client, handle_file

SPACE = "trellis-community/TRELLIS"
EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def generate(client: Client, photo: Path, out: Path) -> None:
    """One photo -> textured GLB (background is removed automatically)."""
    res = client.predict(
        handle_file(str(photo)),
        [],            # extra views (none)
        0,             # seed
        7.5, 12,       # shape guidance, steps
        3.0, 12,       # texture guidance, steps
        "stochastic",  # multi-image mode (unused for one photo)
        0.95,          # mesh simplification
        1024,          # texture size
        api_name="/generate_and_extract_glb",
    )
    glb = res[2] if isinstance(res[2], str) else (res[2] or {}).get("value")
    shutil.copy(glb, out)


def main() -> None:
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    src_dir, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    photos = sorted(p for p in src_dir.iterdir() if p.suffix.lower() in EXTS)
    if not photos:
        sys.exit(f"no photos found in {src_dir}")

    token = os.environ.get("HF_TOKEN")
    if not token:  # a token saved on disk (~/.cache/huggingface/token) also works
        try:
            from huggingface_hub import get_token
            token = get_token()
        except Exception:
            token = None
    print("using a Hugging Face token" if token else "no Hugging Face token: anonymous quota")
    try:
        client = Client(SPACE, token=token, verbose=False)
    except TypeError:  # older gradio_client versions call it hf_token
        client = Client(SPACE, hf_token=token, verbose=False)
    try:
        client.predict(api_name="/start_session")
    except Exception:
        pass
    done = failed = 0
    for photo in photos:
        out = out_dir / f"{photo.stem}.glb"
        if out.exists():
            print(f"skip  {photo.name} (already made)")
            continue
        print(f"make  {photo.name} ...", flush=True)
        t = time.time()
        try:
            generate(client, photo, out)
            done += 1
            print(f"   saved {out} ({out.stat().st_size // 1024} KB, {time.time() - t:.0f}s)")
        except Exception as e:
            failed += 1
            msg = str(e)
            if "quota" in msg.lower() or "GPU" in msg:
                print("   Hugging Face free GPU quota reached: wait and re-run, or set HF_TOKEN.")
            print(f"   failed: {msg[:300]}")
    print(f"\n{done} made, {failed} failed -> {out_dir}")


if __name__ == "__main__":
    main()
