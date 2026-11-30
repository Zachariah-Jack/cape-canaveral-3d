import json
import math
import os
import urllib.request
import urllib.parse
import time

# Origin at Port Canaveral main channel center (meters ENU: +X = East, -Z = North, +Y = Up)
ORIGIN_LAT = 28.4090
ORIGIN_LON = -80.6100
METERS_PER_DEG_LAT = 110824.0
METERS_PER_DEG_LON = 111320.0 * math.cos(math.radians(ORIGIN_LAT))

def latlon_to_xz(lat, lon):
    x = (lon - ORIGIN_LON) * METERS_PER_DEG_LON
    z = -(lat - ORIGIN_LAT) * METERS_PER_DEG_LAT
    return [round(x, 2), round(z, 2)]

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]

def query_overpass(ql_query):
    data = urllib.parse.urlencode({"data": ql_query}).encode("utf-8")
    last_err = None
    for endpoint in OVERPASS_ENDPOINTS:
        try:
            req = urllib.request.Request(
                endpoint,
                data=data,
                headers={"User-Agent": "CapeCanaveral3DBuilder/1.0"}
            )
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as e:
            print(f"Endpoint {endpoint} failed: {e}")
            last_err = e
            time.sleep(1)
    raise RuntimeError(f"All Overpass endpoints failed: {last_err}")

def main():
    out_dir = os.path.join(os.path.dirname(__file__), "..", "public", "data")
    os.makedirs(out_dir, exist_ok=True)

    # Bounding box covering Port Canaveral, City of Cape Canaveral, N. Cocoa Beach, Banana River & Merritt Island edge
    # Core high-detail bbox: 28.372,-80.640,28.425,-80.585
    core_bbox = "28.374,-80.638,28.424,-80.584"
    wide_bbox = "28.340,-80.690,28.460,-80.560"

    print("1/3 Fetching coastlines, water polygons, piers, breakwaters, beaches...")
    water_query = f"""
    [out:json][timeout:45];
    (
      way["natural"="coastline"]({wide_bbox});
      way["natural"="beach"]({core_bbox});
      way["natural"="water"]({core_bbox});
      relation["natural"="water"]({core_bbox});
      way["man_made"~"pier|breakwater|groyne|quay"]({core_bbox});
      way["leisure"~"marina|park"]({core_bbox});
      way["landuse"~"harbour|port|industrial|commercial|residential|grass|meadow"]({core_bbox});
    );
    out body;
    >;
    out skel qt;
    """
    water_raw = query_overpass(water_query)

    print("2/3 Fetching roads and bridges...")
    road_query = f"""
    [out:json][timeout:45];
    (
      way["highway"~"motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|unclassified|service"]({core_bbox});
    );
    out body;
    >;
    out skel qt;
    """
    road_raw = query_overpass(road_query)

    print("3/3 Fetching buildings, terminals, parking, landmarks...")
    bldg_query = f"""
    [out:json][timeout:45];
    (
      way["building"]({core_bbox});
      node["name"~"Cruise Terminal|Exploration Tower|Jetty Park|Grills|Fishlips|Rusty|Victory|Coast Guard",i]({core_bbox});
      way["name"~"Cruise Terminal|Exploration Tower|Jetty Park|Grills|Fishlips|Rusty|Cove",i]({core_bbox});
      way["amenity"="parking"]({core_bbox});
    );
    out body;
    >;
    out skel qt;
    """
    bldg_raw = query_overpass(bldg_query)

    def build_node_map(raw):
        nodes = {}
        for el in raw.get("elements", []):
            if el["type"] == "node":
                nodes[el["id"]] = (el["lat"], el["lon"], el.get("tags", {}))
        return nodes

    # Process Coastlines & Marine features
    w_nodes = build_node_map(water_raw)
    coastlines = []
    piers = []
    beaches = []
    parks = []
    marinas = []
    water_polys = []

    for el in water_raw.get("elements", []):
        if el["type"] != "way":
            continue
        tags = el.get("tags", {})
        pts = [latlon_to_xz(w_nodes[nid][0], w_nodes[nid][1]) for nid in el.get("nodes", []) if nid in w_nodes]
        if len(pts) < 2:
            continue
        if tags.get("natural") == "coastline":
            coastlines.append(pts)
        elif tags.get("man_made") in ("pier", "breakwater", "groyne", "quay"):
            piers.append({"type": tags.get("man_made"), "name": tags.get("name", ""), "pts": pts})
        elif tags.get("natural") == "beach":
            beaches.append({"name": tags.get("name", ""), "pts": pts})
        elif tags.get("leisure") == "park":
            parks.append({"name": tags.get("name", ""), "pts": pts})
        elif tags.get("leisure") == "marina":
            marinas.append({"name": tags.get("name", ""), "pts": pts})
        elif tags.get("natural") == "water":
            water_polys.append({"name": tags.get("name", ""), "pts": pts})

    # Process Roads
    r_nodes = build_node_map(road_raw)
    roads = []
    for el in road_raw.get("elements", []):
        if el["type"] != "way":
            continue
        tags = el.get("tags", {})
        hw = tags.get("highway", "")
        # skip tiny driveway/parking_aisle clutter to keep geometry crisp & fast
        if hw == "service" and tags.get("service") in ("parking_aisle", "driveway"):
            continue
        pts = [latlon_to_xz(r_nodes[nid][0], r_nodes[nid][1]) for nid in el.get("nodes", []) if nid in r_nodes]
        if len(pts) < 2:
            continue
        lanes = 2
        try:
            lanes = int(tags.get("lanes", 2))
        except Exception:
            pass
        roads.append({
            "hw": hw,
            "name": tags.get("name", tags.get("ref", "")),
            "lanes": lanes,
            "bridge": tags.get("bridge") == "yes",
            "oneway": tags.get("oneway") == "yes",
            "pts": pts
        })

    # Process Buildings & Named Landmarks
    b_nodes = build_node_map(bldg_raw)
    buildings = []
    landmarks = []
    parkings = []

    for el in bldg_raw.get("elements", []):
        tags = el.get("tags", {})
        if el["type"] == "node" and "name" in tags:
            xz = latlon_to_xz(el["lat"], el["lon"])
            landmarks.append({"name": tags["name"], "xz": xz, "lat": el["lat"], "lon": el["lon"], "tags": tags})
        elif el["type"] == "way":
            pts = [latlon_to_xz(b_nodes[nid][0], b_nodes[nid][1]) for nid in el.get("nodes", []) if nid in b_nodes]
            if len(pts) < 3:
                continue
            if tags.get("amenity") == "parking" and not tags.get("building"):
                parkings.append({"name": tags.get("name", ""), "pts": pts})
                continue
            if "building" in tags:
                # compute centroid & approximate bounding radius
                cx = sum(p[0] for p in pts[:-1]) / max(1, len(pts) - 1)
                cz = sum(p[1] for p in pts[:-1]) / max(1, len(pts) - 1)
                levels = 0
                height = 0.0
                if "height" in tags:
                    try:
                        height = float(tags["height"].replace("m", "").strip())
                    except Exception:
                        pass
                if "building:levels" in tags:
                    try:
                        levels = int(float(tags["building:levels"]))
                    except Exception:
                        pass
                buildings.append({
                    "b": tags.get("building", "yes"),
                    "name": tags.get("name", ""),
                    "levels": levels,
                    "height": height,
                    "c": [round(cx, 1), round(cz, 1)],
                    "pts": pts
                })
            elif "name" in tags:
                cx = sum(p[0] for p in pts) / len(pts)
                cz = sum(p[1] for p in pts) / len(pts)
                landmarks.append({"name": tags["name"], "xz": [round(cx, 1), round(cz, 1)], "tags": tags})

    summary = {
        "origin": {"lat": ORIGIN_LAT, "lon": ORIGIN_LON},
        "counts": {
            "coastlines": len(coastlines),
            "piers": len(piers),
            "beaches": len(beaches),
            "parks": len(parks),
            "marinas": len(marinas),
            "roads": len(roads),
            "buildings": len(buildings),
            "parkings": len(parkings),
            "landmarks": len(landmarks),
        },
        "landmarks": landmarks
    }

    with open(os.path.join(out_dir, "geography.json"), "w") as f:
        json.dump({
            "origin": summary["origin"],
            "coastlines": coastlines,
            "piers": piers,
            "beaches": beaches,
            "parks": parks,
            "marinas": marinas,
            "water_polys": water_polys,
            "parkings": parkings,
            "landmarks": landmarks,
        }, f)

    with open(os.path.join(out_dir, "roads.json"), "w") as f:
        json.dump(roads, f)

    with open(os.path.join(out_dir, "buildings.json"), "w") as f:
        json.dump(buildings, f)

    print("Saved OSM data successfully!")
    print(json.dumps(summary["counts"], indent=2))
    print("\nNamed landmarks found:")
    for lm in landmarks[:40]:
        print(f"  - {lm['name']}: xz={lm['xz']}")
    print("\nNamed buildings (cruise/port/tower/garage):")
    for b in buildings:
        if b["name"]:
            n = b["name"]
            if any(k in n.lower() for k in ["terminal", "cruise", "tower", "garage", "parking", "cove", "grill", "fish", "rusty", "jetty", "hotel", "radisson", "residence", "homewood", "hilton", "marriott", "coast"]):
                print(f"  - {n} ({b['b']}, L={b['levels']}, H={b['height']}): c={b['c']}")

if __name__ == "__main__":
    main()
