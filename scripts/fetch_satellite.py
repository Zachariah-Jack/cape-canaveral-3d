import json
import math
import os
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from PIL import Image, ImageEnhance

ORIGIN_LAT = 28.4090
ORIGIN_LON = -80.6100
METERS_PER_DEG_LAT = 110824.0
METERS_PER_DEG_LON = 111320.0 * math.cos(math.radians(ORIGIN_LAT))

def xz_to_latlon(x, z):
    lat = ORIGIN_LAT - z / METERS_PER_DEG_LAT
    lon = ORIGIN_LON + x / METERS_PER_DEG_LON
    return lat, lon

def latlon_to_tile_f(lat, lon, zoom):
    n = 2 ** zoom
    lat_rad = math.radians(lat)
    tx = (lon + 180.0) / 360.0 * n
    ty = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    return tx, ty

def fetch_tile(args):
    z, tx, ty = args
    url = f"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{ty}/{tx}"
    req = urllib.request.Request(url, headers={"User-Agent": "CapeCanaveral3D/2.0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            im = Image.open(BytesIO(resp.read())).convert("RGB")
            return (tx, ty, im)
    except Exception as e:
        print(f"Tile {z}/{ty}/{tx} failed: {e}")
        return (tx, ty, None)

def build_orthophoto(name, min_x, max_x, min_z, max_z, zoom, out_size, out_path):
    # Corner lat/lon (note: min_z is North -> max_lat; max_z is South -> min_lat)
    max_lat, min_lon = xz_to_latlon(min_x, min_z)
    min_lat, max_lon = xz_to_latlon(max_x, max_z)

    tx0_f, ty0_f = latlon_to_tile_f(max_lat, min_lon, zoom)
    tx1_f, ty1_f = latlon_to_tile_f(min_lat, max_lon, zoom)

    tx_min = int(math.floor(tx0_f))
    tx_max = int(math.floor(tx1_f))
    ty_min = int(math.floor(ty0_f))
    ty_max = int(math.floor(ty1_f))

    tiles_w = tx_max - tx_min + 1
    tiles_h = ty_max - ty_min + 1
    print(f"[{name}] zoom={zoom}: fetching {tiles_w}x{tiles_h} = {tiles_w*tiles_h} Esri satellite tiles...")

    jobs = [(zoom, tx, ty) for ty in range(ty_min, ty_max + 1) for tx in range(tx_min, tx_max + 1)]
    mosaic = Image.new("RGB", (tiles_w * 256, tiles_h * 256), (48, 72, 52))

    with ThreadPoolExecutor(max_workers=12) as ex:
        for tx, ty, im in ex.map(fetch_tile, jobs):
            if im is not None:
                mosaic.paste(im, ((tx - tx_min) * 256, (ty - ty_min) * 256))

    # Exact sub-pixel crop matching [min_x..max_x] x [min_z..max_z]
    px0 = (tx0_f - tx_min) * 256.0
    py0 = (ty0_f - ty_min) * 256.0
    px1 = (tx1_f - tx_min) * 256.0
    py1 = (ty1_f - ty_min) * 256.0

    cropped = mosaic.crop((px0, py0, px1, py1))
    resized = cropped.resize((out_size, out_size), Image.Resampling.LANCZOS)
    # Crisp photographic contrast & sharpness so satellite ground looks razor-clear under PBR sunlight
    resized = ImageEnhance.Contrast(resized).enhance(1.12)
    resized = ImageEnhance.Color(resized).enhance(1.08)
    resized = ImageEnhance.Sharpness(resized).enhance(1.38)

    resized.save(out_path, "JPEG", quality=88, optimize=True)
    kb = os.path.getsize(out_path) / 1024
    print(f"[{name}] saved {out_path} ({out_size}x{out_size}, {kb:.0f} KB)")
    return {"minX": min_x, "maxX": max_x, "minZ": min_z, "maxZ": max_z}

def main():
    root = os.path.join(os.path.dirname(__file__), "..")
    tex_dir = os.path.join(root, "public", "textures")
    data_dir = os.path.join(root, "public", "data")
    os.makedirs(tex_dir, exist_ok=True)

    # Core ULTRA-SHARP zoom-16 satellite orthophoto: Port Canaveral + Cape Canaveral City + Jetty Park + Beach (4096x4096!)
    core_bounds = build_orthophoto(
        "sat_core",
        min_x=-2600, max_x=2500,
        min_z=-1250, max_z=3850,
        zoom=16,
        out_size=4096,
        out_path=os.path.join(tex_dir, "sat_core.jpg")
    )

    # Wide Space Coast satellite orthophoto: Merritt Island, Banana River, Cocoa Beach, Space Force Station (21km x 24km at zoom 13 -> 2048x2048!)
    wide_bounds = build_orthophoto(
        "sat_wide",
        min_x=-10500, max_x=9500,
        min_z=-13500, max_z=11000,
        zoom=13,
        out_size=2048,
        out_path=os.path.join(tex_dir, "sat_wide.jpg")
    )

    with open(os.path.join(data_dir, "sat_bounds.json"), "w") as f:
        json.dump({"core": core_bounds, "wide": wide_bounds}, f, indent=2)
    print("Wrote public/data/sat_bounds.json")

if __name__ == "__main__":
    main()
