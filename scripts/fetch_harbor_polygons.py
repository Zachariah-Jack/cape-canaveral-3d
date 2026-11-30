import json
import math
import os
import urllib.request
import urllib.parse
import time

ORIGIN_LAT = 28.4090
ORIGIN_LON = -80.6100
METERS_PER_DEG_LAT = 110824.0
METERS_PER_DEG_LON = 111320.0 * math.cos(math.radians(ORIGIN_LAT))

def latlon_to_xz(lat, lon):
    x = (lon - ORIGIN_LON) * METERS_PER_DEG_LON
    z = -(lat - ORIGIN_LAT) * METERS_PER_DEG_LAT
    return [round(x, 2), round(z, 2)]

ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

def query(ql):
    data = urllib.parse.urlencode({"data": ql}).encode("utf-8")
    for ep in ENDPOINTS:
        try:
            req = urllib.request.Request(ep, data=data, headers={"User-Agent": "CapeCanaveral3D/1.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:
            print("Failed", ep, e)
            time.sleep(1)
    raise RuntimeError("Overpass failed")

def stitch_ways(way_lists):
    """Stitch unordered open polyline segments into closed rings."""
    segs = [list(w) for w in way_lists if len(w) >= 2]
    rings = []
    while segs:
        cur = segs.pop(0)
        changed = True
        while changed:
            changed = False
            if len(cur) >= 4 and math.hypot(cur[0][0] - cur[-1][0], cur[0][1] - cur[-1][1]) < 3.0:
                break
            best_i = -1
            best_mode = None
            best_d = 12.0  # meters snap tolerance
            for i, s in enumerate(segs):
                d_ef = math.hypot(cur[-1][0] - s[0][0], cur[-1][1] - s[0][1])
                d_ee = math.hypot(cur[-1][0] - s[-1][0], cur[-1][1] - s[-1][1])
                d_sf = math.hypot(cur[0][0] - s[0][0], cur[0][1] - s[0][1])
                d_se = math.hypot(cur[0][0] - s[-1][0], cur[0][1] - s[-1][1])
                for d, mode in ((d_ef, "ef"), (d_ee, "ee"), (d_sf, "sf"), (d_se, "se")):
                    if d < best_d:
                        best_d = d
                        best_i = i
                        best_mode = mode
            if best_i >= 0:
                s = segs.pop(best_i)
                if best_mode == "ef":
                    cur.extend(s[1:])
                elif best_mode == "ee":
                    cur.extend(list(reversed(s))[1:])
                elif best_mode == "se":
                    cur = s[:-1] + cur
                elif best_mode == "sf":
                    cur = list(reversed(s))[:-1] + cur
                changed = True
        rings.append(cur)
    return rings

def main():
    # Fetch Port Canaveral harbor, turning basins, barge canal, and Banana River water relations & ways
    ql = """
    [out:json][timeout:45];
    (
      relation["natural"="water"](28.375,-80.655,28.435,-80.580);
      way["waterway"~"canal|fairway"](28.395,-80.660,28.425,-80.575);
      way["natural"="coastline"](28.350,-80.630,28.460,-80.560);
    );
    out geom;
    """
    raw = query(ql)
    out_dir = os.path.join(os.path.dirname(__file__), "..", "public", "data")

    harbor_water_rings = []
    inner_islands = []
    coast_segs = []

    for el in raw.get("elements", []):
        tags = el.get("tags", {})
        if el["type"] == "way" and tags.get("natural") == "coastline":
            pts = [latlon_to_xz(p["lat"], p["lon"]) for p in el.get("geometry", [])]
            if len(pts) >= 2:
                coast_segs.append(pts)
        elif el["type"] == "relation":
            name = tags.get("name", "")
            outer_ways = []
            inner_ways = []
            for m in el.get("members", []):
                if m.get("type") == "way" and "geometry" in m:
                    pts = [latlon_to_xz(p["lat"], p["lon"]) for p in m["geometry"]]
                    if len(pts) >= 2:
                        if m.get("role") == "inner":
                            inner_ways.append(pts)
                        else:
                            outer_ways.append(pts)
            outer_rings = stitch_ways(outer_ways)
            inner_rings = stitch_ways(inner_ways)
            print(f"Relation '{name}' ({tags.get('water','')}): {len(outer_rings)} outer rings, {len(inner_rings)} inner rings")
            for r in outer_rings:
                xs = [p[0] for p in r]; zs = [p[1] for p in r]
                print(f"   outer len={len(r)} x=[{min(xs):.0f},{max(xs):.0f}] z=[{min(zs):.0f},{max(zs):.0f}]")
                harbor_water_rings.append({"name": name, "pts": r})
            for r in inner_rings:
                xs = [p[0] for p in r]; zs = [p[1] for p in r]
                print(f"   inner len={len(r)} x=[{min(xs):.0f},{max(xs):.0f}] z=[{min(zs):.0f},{max(zs):.0f}]")
                inner_islands.append({"name": name, "pts": r})

    stitched_coast = stitch_ways(coast_segs)
    print(f"Stitched coastlines: {[len(c) for c in stitched_coast]}")
    for i, c in enumerate(stitched_coast):
        xs = [p[0] for p in c]; zs = [p[1] for p in c]
        print(f"   coast[{i}] len={len(c)} start={c[0]} end={c[-1]} x=[{min(xs):.0f},{max(xs):.0f}] z=[{min(zs):.0f},{max(zs):.0f}]")

    with open(os.path.join(out_dir, "water_relations.json"), "w") as f:
        json.dump({
            "coastlines": stitched_coast,
            "water_outer": harbor_water_rings,
            "water_inner": inner_islands,
        }, f)
    print("Wrote water_relations.json")

if __name__ == "__main__":
    main()
