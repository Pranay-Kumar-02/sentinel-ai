"""Fetches the Poly Haven files of the home page (CC0) and makes them small enough to ship.

    python art/polyhaven.py        needs Pillow and numpy

Writes src/assets/polyhaven: the studio light as gzipped Radiance HDR and the surfaces as WebP.
"""
import concurrent.futures as cf
import gzip
import io
import json
import pathlib
import urllib.request

import numpy as np
from PIL import Image

OUT = pathlib.Path(__file__).parent.parent / "src/assets/polyhaven"
LIGHT = "wooden_studio_16"
# name of the file here: asset, map, size, quality, greyscale
SURFACES = {
    "floor-color": ("concrete_floor_painted", "Diffuse", 512, 72, False),
    "floor-normal": ("concrete_floor_painted", "nor_gl", 1024, 82, False),
    "floor-rough": ("concrete_floor_painted", "Rough", 1024, 72, True),
}
# The fine wear on the metal: one clean sheet of a scratched plate, cut out between its seams.
WEAR = ("blue_metal_plate", (650, 640, 1550, 1415))



def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "asset-fetch/1.0"}), timeout=60) as r:
        return r.read()


def files(asset):
    return json.loads(get(f"https://api.polyhaven.com/files/{asset}"))


def surface(name, asset, kind, size, quality, grey):
    im = Image.open(io.BytesIO(get(files(asset)[kind]["1k"]["jpg"]["url"])))
    im = im.convert("L" if grey else "RGB").resize((size, size), Image.LANCZOS)
    im.save(OUT / f"{name}.webp", quality=quality, method=6)


def wear():
    asset, part = WEAR
    im = Image.open(io.BytesIO(get(files(asset)["Rough"]["2k"]["jpg"]["url"])))
    im.convert("L").crop(part).save(OUT / "metal-wear.webp", quality=88, method=6)


def light():
    raw = get(files(LIGHT)["hdri"]["1k"]["hdr"]["url"])
    head, rest = raw.split(b"\n\n", 1)
    size, rest = rest.split(b"\n", 1)
    h, w = int(size.split()[1]), int(size.split()[3])
    out, at = np.zeros((h, 4, w), np.uint8), 0
    for y in range(h):
        at += 4
        for c in range(4):
            x = 0
            while x < w:
                n = rest[at]
                if n > 128:
                    out[y, c, x:x + n - 128] = rest[at + 1]; x += n - 128; at += 2
                else:
                    out[y, c, x:x + n] = np.frombuffer(rest, np.uint8, n, at + 1); x += n; at += 1 + n
    # Five bits a colour are plenty for a light, and pack far better than camera noise.
    rgb, e = out[:, :3].astype(int), out[:, 3:4]
    rgb = np.where(e > 0, np.minimum((rgb + 4) & ~7, 248), 0).astype(np.uint8)
    out[:, :3] = rgb
    # Stored line by line, one colour after the other, as the format's own packing does.
    body = bytearray()
    for y in range(h):
        body += bytes((2, 2, w >> 8, w & 255))
        for c in range(4):
            for x in range(0, w, 128):
                part = out[y, c, x:x + 128].tobytes(); body += bytes((len(part),)) + part
    (OUT / "studio.hdr.bin").write_bytes(gzip.compress(head + b"\n\n" + size + b"\n" + bytes(body), 9, mtime=0))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with cf.ThreadPoolExecutor(6) as pool:
        for job in [pool.submit(light), pool.submit(wear), *(pool.submit(surface, n, *s) for n, s in SURFACES.items())]:
            job.result()
    for f in sorted(OUT.iterdir()):
        print(f"{f.name:20} {f.stat().st_size / 1024:7.0f} KB")
