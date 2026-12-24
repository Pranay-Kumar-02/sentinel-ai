"""Makes the Earth of the home page from public pictures and data.

    python art/earth.py <work folder>        needs Pillow and numpy

Fetches what is not in the work folder yet and writes src/assets/earth. Sources and terms are
in src/assets/earth/README.md.
"""
import concurrent.futures as cf
import http.client
import json
import math
import pathlib
import re
import sys
import urllib.request

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
OUT = pathlib.Path(__file__).parent.parent / "src/assets/earth"
WORK = pathlib.Path(sys.argv[1])
SOURCES = {
    "day.jpg": "https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/december/world.topo.bathy.200412.3x5400x2700.jpg",
    "night.jpg": "https://upload.wikimedia.org/wikipedia/commons/5/5d/City_Lights_2012_-_Flat_map.jpg",
    "cloudy.jpg": "https://upload.wikimedia.org/wikipedia/commons/6/6b/Land_ocean_ice_cloud_hires.jpg",
    "bare.jpg": "https://upload.wikimedia.org/wikipedia/commons/9/91/Land_shallow_topo_2048.jpg",
    "bsc.json": "https://raw.githubusercontent.com/brettonw/YaleBrightStarCatalog/master/bsc5-short.json",
}
TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/4/{}/{}.png"


def get(url, tries=4):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "asset-fetch/1.0"}), timeout=60) as r:
            return r.read()
    except OSError if tries > 1 else ():
        return get(url, tries - 1)
    except http.client.IncompleteRead:
        if tries > 1:
            return get(url, tries - 1)
        raise


def source(name):
    path = WORK / name
    if not path.exists():
        path.write_bytes(get(SOURCES[name]))
    return path


def height():
    """Metres above the sea, 8192 x 4096, from map tiles in Mercator."""
    keep = WORK / "height.npy"
    if keep.exists():
        return np.load(keep)
    flat = np.zeros((4096, 4096), np.float32)

    def tile(xy):
        x, y = xy
        path = WORK / f"tile-{x}-{y}.png"
        if not path.exists():
            path.write_bytes(get(TILES.format(x, y)))
        a = np.asarray(Image.open(path).convert("RGB"), np.float32)
        flat[y * 256:y * 256 + 256, x * 256:x * 256 + 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768

    with cf.ThreadPoolExecutor(24) as pool:
        list(pool.map(tile, [(x, y) for x in range(16) for y in range(16)]))
    lat = np.radians(90 - (np.arange(2048) + 0.5) / 2048 * 180).clip(-math.radians(85), math.radians(85))
    row = ((1 - np.arcsinh(np.tan(lat)) / math.pi) / 2 * 4096 - 0.5).clip(0, 4094.999)
    low, part = row.astype(int), (row % 1)[:, None]
    out = flat[low] * (1 - part) + flat[low + 1] * part
    np.save(keep, out.astype(np.float32))
    return out


def save(name, picture, size, quality, grey=False):
    im = picture if isinstance(picture, Image.Image) else Image.fromarray(picture)
    im = im.convert("L" if grey else "RGB").resize((size, size // 2), Image.LANCZOS)
    path = OUT / f"{name}-{size // 1024}k.webp"
    im.save(path, quality=quality, method=6)
    return f"{path.name} {path.stat().st_size // 1024} KB"


def stars():
    """Place, brightness and colour of every star the eye can see, four half floats each."""
    out = []
    for s in json.loads(source("bsc.json").read_text("utf8")):
        try:
            h, m, sec = map(float, re.findall(r"[\d.]+", s["RA"]))
            d, dm, ds = map(float, re.findall(r"[\d.]+", s["Dec"]))
            bright, kelvin = float(s["V"]), float(s.get("K") or 6500)
        except (KeyError, ValueError):
            continue
        if bright > 6.2:
            continue
        dec = (-1 if s["Dec"].strip()[0] in "-−" else 1) * (d + dm / 60 + ds / 3600)
        out.append((bright, (h + m / 60 + sec / 3600) * 15, dec, kelvin / 1000))
    out.sort()
    a = np.array([(ra, dec, v, k) for v, ra, dec, k in out], np.float32)
    # Hundredths of a degree and of a magnitude are finer than a pixel here.
    whole = np.stack([a[:, 0] * 100, a[:, 1] * 100, a[:, 2] * 100, a[:, 3] * 100], 1).round().clip(-32768, 65535)
    (OUT / "stars.bin").write_bytes(np.where(whole > 32767, whole - 65536, whole).astype("<i2").tobytes())
    return f"stars.bin {len(a)} stars"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    day, night = Image.open(source("day.jpg")).convert("RGB"), Image.open(source("night.jpg")).convert("RGB")
    up = height()
    # Light from the towns only: the picture's own blue moonlight goes.
    n = np.asarray(night.resize((4096, 2048), Image.LANCZOS), np.float32)
    # Bare ground is blue in it, lamps are yellow to white.
    town = (np.maximum(n[..., 0], n[..., 1]) - 0.5 * n[..., 2] - 2).clip(0, 140) / 140
    town = (town ** 0.85 * 255).astype(np.uint8)
    # NASA's cloud picture alone is no longer online, so it is worked out: how far the clouded
    # Earth has gone from the bare one towards white.
    c = np.asarray(day.resize((4096, 2048), Image.LANCZOS), np.float32)
    bare = np.asarray(Image.open(source("bare.jpg")).convert("RGB").resize((4096, 2048), Image.BICUBIC), np.float32)
    over = np.asarray(Image.open(source("cloudy.jpg")).convert("RGB").resize((4096, 2048), Image.LANCZOS), np.float32)
    clouds = ((((over - bare) / (255 - bare).clip(60)).min(2) - 0.10).clip(0, 0.90) / 0.90 * 255).astype(np.uint8)
    # Relief: which way the ground leans. Red is east, green is north, blue is water.
    wide = up if up.shape[1] == 4096 else up[:, ::2]
    land = np.where(wide > 0, wide, 0)
    cos = np.cos(np.radians(90 - (np.arange(2048) + 0.5) / 2048 * 180)).clip(0.15, 1)[:, None]
    east = (np.roll(land, -1, 1) - np.roll(land, 1, 1)) / cos
    north = np.zeros_like(land)
    north[1:-1] = land[:-2] - land[2:]
    lean = lambda v: (np.tanh(v / 1500) * 127 + 128).astype(np.uint8)
    water = ((c[..., 2] > c[..., 0] * 1.35) & (wide <= 60)) | ((wide <= 0) & (c.sum(2) < 200))
    water = np.asarray(Image.fromarray((water * 255).astype(np.uint8)).resize((4096, 2048)))
    # Blue would lose its sharpness in a colour picture, so the three lie under each other in grey.
    def relief(size):
        parts = [Image.fromarray(a).resize((size, size // 2), Image.LANCZOS) for a in (lean(east), lean(north), water)]
        return parts

    jobs = []
    with cf.ThreadPoolExecutor(6) as pool:
        for size, q in ((2048, 74), (4096, 72)):
            jobs += [pool.submit(save, "day", day, size, q), pool.submit(save, "night", town, size, q, True), pool.submit(save, "clouds", clouds, size, 46, True)]
            for name, part in zip(("east", "north", "water"), relief(size)):
                jobs.append(pool.submit(save, name, part, size, 60, True))
        jobs.append(pool.submit(stars))
        for j in jobs:
            print(j.result())


if __name__ == "__main__":
    main()
