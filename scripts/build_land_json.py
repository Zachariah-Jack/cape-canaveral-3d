import json
import math
import os
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box
from shapely.ops import unary_union
from shapely.validation import make_valid

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "data")

def simplify_ring(coords, tol=2.0):
    ls = LineString(coords)
    s = ls.simplify(tol, preserve_topology=True)
    pts = [[round(x, 1), round(z, 1)] for x, z in s.coords]
    if len(pts) >= 4:
        return pts
    return [[round(x, 1), round(z, 1)] for x, z in coords]

def poly_to_dict(poly: Polygon, tol=2.5):
    ext = simplify_ring(list(poly.exterior.coords), tol)
    holes = []
    for interior in poly.interiors:
        if Polygon(interior).area > 350.0:
            holes.append(simplify_ring(list(interior.coords), tol))
    return {"ext": ext, "holes": holes, "area": round(poly.area, 1)}

def extract_polys(geom):
    if geom.is_empty:
        return []
    if isinstance(geom, Polygon):
        return [geom]
    if isinstance(geom, MultiPolygon):
        return list(geom.geoms)
    out = []
    for g in getattr(geom, "geoms", []):
        out.extend(extract_polys(g))
    return out

def main():
    with open(os.path.join(DATA_DIR, "water_relations.json")) as f:
        wr = json.load(f)
    with open(os.path.join(DATA_DIR, "geography.json")) as f:
        geo = json.load(f)

    # World extent: 20km x 24km centered on Port Canaveral
    WORLD_MIN_X, WORLD_MAX_X = -10500, 9500
    WORLD_MIN_Z, WORLD_MAX_Z = -13500, 11000
    world_box = box(WORLD_MIN_X, WORLD_MIN_Z, WORLD_MAX_X, WORLD_MAX_Z)

    # 1. Build Atlantic Ocean polygon from real OSM coastline (coast[0] runs South -> North)
    coast = wr["coastlines"][0]
    # Ensure ordered south (+z) to north (-z)
    if coast[0][1] < coast[-1][1]:
        coast = list(reversed(coast))

    # Build ocean polygon: follow coast south->north, then close via far-east ocean edge
    ocean_ring = (
        [[coast[0][0], WORLD_MAX_Z + 5000]]
        + coast
        + [[coast[-1][0], WORLD_MIN_Z - 5000],
           [WORLD_MAX_X + 6000, WORLD_MIN_Z - 5000],
           [WORLD_MAX_X + 6000, WORLD_MAX_Z + 5000],
           [coast[0][0], WORLD_MAX_Z + 5000]]
    )
    atlantic = make_valid(Polygon(ocean_ring)).intersection(world_box)

    # 2. Clip Indian River Lagoon / Port Canaveral Harbor / Banana River water polygon
    water_geoms = [atlantic]
    for w in wr["water_outer"]:
        pts = w["pts"]
        if len(pts) < 4:
            continue
        p = make_valid(Polygon(pts)).intersection(world_box)
        if not p.is_empty:
            water_geoms.append(p)

    # Add small inland water ponds from geography.json
    for w in geo.get("water_polys", []):
        pts = w["pts"]
        if len(pts) >= 4:
            p = make_valid(Polygon(pts)).intersection(world_box)
            if not p.is_empty and p.area > 400:
                water_geoms.append(p)

    # Ensure Port Canaveral inlet channel cleanly connects ocean & harbor (between jetties z in [-140, 85], x in [1800, 2650])
    inlet_cut = Polygon([
        (1700, -165), (2750, -245), (2750, 95), (2050, 102), (1700, 35)
    ])
    water_geoms.append(inlet_cut)

    all_water = unary_union(water_geoms)

    # Re-add inner islands (like Merritt Island / spoil islands inside Indian River Lagoon)
    island_geoms = []
    for isl in wr["water_inner"]:
        pts = isl["pts"]
        if len(pts) < 4:
            continue
        # quick bbox check
        xs = [p[0] for p in pts]; zs = [p[1] for p in pts]
        if max(xs) < WORLD_MIN_X or min(xs) > WORLD_MAX_X or max(zs) < WORLD_MIN_Z or min(zs) > WORLD_MAX_Z:
            continue
        p = make_valid(Polygon(pts)).intersection(world_box)
        if not p.is_empty and p.area > 900:
            island_geoms.append(p)

    if island_geoms:
        all_water = all_water.difference(unary_union(island_geoms))

    # 3. Compute exact LAND = WorldBox - AllWater
    land = make_valid(world_box.difference(all_water))
    land_polys = [p for p in extract_polys(land) if p.area > 1200]
    land_polys.sort(key=lambda p: p.area, reverse=True)
    print(f"Computed {len(land_polys)} exact land polygons!")
    for i, lp in enumerate(land_polys[:8]):
        b = lp.bounds
        print(f"  land[{i}]: area={lp.area/1e6:.2f} km^2, bounds=x[{b[0]:.0f},{b[2]:.0f}] z[{b[1]:.0f},{b[3]:.0f}], holes={len(lp.interiors)}")

    # 4. Compute high-detail core beaches (real OSM beaches + 65m coastal sand ribbon inside land along Atlantic)
    coast_line = LineString([p for p in coast if WORLD_MIN_Z <= p[1] <= WORLD_MAX_Z])
    coastal_strip = coast_line.buffer(78.0).intersection(land)
    osm_beaches = []
    for b in geo.get("beaches", []):
        if len(b["pts"]) >= 4:
            bp = make_valid(Polygon(b["pts"])).intersection(land)
            if not bp.is_empty:
                osm_beaches.append(bp)
    beach_union = unary_union([coastal_strip] + osm_beaches)
    # Exclude northern space-force military pier rock area inside port inlet
    beach_polys = [p for p in extract_polys(beach_union) if p.area > 800]

    # 5. Compute Port Canaveral paved concrete apron zones (adjacent to harbor basins)
    port_zone_box = box(-2280, -1080, 1520, 390)
    port_apron = land.intersection(port_zone_box)
    # Keep only strips within 240m of harbor water for realistic port concrete docks
    harbor_water_core = all_water.intersection(box(-2450, -1350, 1850, 420))
    dock_apron = port_apron.intersection(harbor_water_core.buffer(190.0))
    dock_polys = [p for p in extract_polys(dock_apron) if p.area > 1200]

    # 6. Extract exact harbor seawall polyline segments around Port Canaveral (for realistic vertical concrete quay walls!)
    seawall_segs = []
    core_harbor_box = box(-2350, -1250, 2150, 320)
    for lp in land_polys:
        ring = LineString(lp.exterior.coords)
        clipped = ring.intersection(core_harbor_box)
        if clipped.is_empty:
            continue
        geoms = [clipped] if isinstance(clipped, LineString) else list(getattr(clipped, "geoms", []))
        for g in geoms:
            if isinstance(g, LineString) and g.length > 25:
                s = g.simplify(1.5)
                seawall_segs.append([[round(x, 1), round(z, 1)] for x, z in s.coords])

    # 7. Verify exact water clearances for every Cruise Terminal berth!
    print("\nVerifying water clearance at proposed cruise ship berths:")
    proposed_berths = [
        ("CT1 - Utopia of the Seas", -125, -45, 0.0, 362, 48),
        ("CT3 - Carnival Mardi Gras", 1120, -45, 0.0, 344, 42),
        ("CT8 - Disney Wish", -1795, -520, 1.57, 341, 39),
        ("CT10 - MSC Seashore", -1660, -210, 0.0, 339, 41),
        ("CT5/6 - Wonder of the Seas", -1590, -760, 0.0, 340, 44),
        ("Departing - Norwegian Prima", 1980, -52, 0.0, 299, 40),
    ]
    for name, cx, cz, ang, L, W in proposed_berths:
        pt = Point(cx, cz)
        in_water = all_water.contains(pt)
        dist_land = land.distance(pt)
        print(f"  {name}: center=({cx},{cz}), in_water={in_water}, dist_to_land={dist_land:.1f}m")

    # Save clean compact land.json
    # Use higher detail (tol=1.5m) inside core Port/City and coarser (tol=12m) outside
    core_box = box(-3200, -1800, 3200, 4200)
    core_land_polys = []
    far_land_polys = []
    for lp in land_polys:
        c = lp.intersection(core_box)
        for p in extract_polys(c):
            if p.area > 800:
                core_land_polys.append(poly_to_dict(p, tol=1.8))
        f = lp.difference(core_box)
        for p in extract_polys(f):
            if p.area > 3000:
                far_land_polys.append(poly_to_dict(p, tol=14.0))

    out_obj = {
        "coreLand": core_land_polys,
        "farLand": far_land_polys,
        "beaches": [poly_to_dict(p, tol=3.0) for p in beach_polys],
        "dockAprons": [poly_to_dict(p, tol=2.0) for p in dock_polys],
        "seawalls": seawall_segs,
        "coastline": [[round(x, 1), round(z, 1)] for x, z in LineString(coast).simplify(8.0).coords if WORLD_MIN_Z - 500 <= z <= WORLD_MAX_Z + 500],
    }

    out_path = os.path.join(DATA_DIR, "land.json")
    with open(out_path, "w") as f:
        json.dump(out_obj, f)

    size_kb = os.path.getsize(out_path) / 1024
    print(f"\nWrote {out_path} ({size_kb:.1f} KB) — coreLand={len(core_land_polys)}, farLand={len(far_land_polys)}, beaches={len(beach_polys)}, dockAprons={len(dock_polys)}, seawalls={len(seawall_segs)}")

    # Remove huge raw water_relations.json so public/ stays super fast & clean
    raw_path = os.path.join(DATA_DIR, "water_relations.json")
    if os.path.exists(raw_path):
        os.remove(raw_path)
        print("Cleaned up temporary water_relations.json")

if __name__ == "__main__":
    main()
