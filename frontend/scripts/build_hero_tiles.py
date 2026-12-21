"""
The street map behind the home page hero: map tiles of Nairobi, drawn here
from OpenStreetMap and served from this site. After All About Accra's.

Run by hand, like build_nairobi_map.py, and the output is committed:

    mise hero-tiles            (fetch what is not cached, then draw)
    ... --data                 (hero-map.json alone, tiles as they are)

It writes:

- templates/tiles/nairobi/v1/{light,dark}/{z}/{x}/{y}.webp - 512px tiles, one
  set per colour scheme, read by Leaflet with zoomOffset -1, so tile zoom Z
  is map zoom Z+1. Map zooms 11 to 14 cover the county and the towns round
  it; 15 covers the city.
- templates/geo/hero-map.json - the 11 census sub-counties in latitude and
  longitude (turned back from nairobi-map.json's projection), each one's label
  point, and the place names drawn over the tiles as text.

Why not a tile service: the site's CSP is default-src 'self', no one else is
told where a reader is looking, and the services that look like this want an
account, a key and, for an ad-funded site, money. Tiles drawn once from
OpenStreetMap need none of that. They are a produced work under the ODbL, so
the map credits OpenStreetMap's contributors.

OpenStreetMap is read through Overpass, in boxes, and each answer is kept in
scripts/.cache (--refresh asks again). An empty or cut-short answer stops the
run rather than draw a hole. Never use a regional Overpass instance: Accra's list had one that answers with nothing outside its country.

Change the version folder (TILE_VERSION) whenever the tiles are redrawn: they
are served as immutable.
"""

import json
import math
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path(__file__).resolve().parent / ".cache" / "hero-osm"
MAP_JSON = ROOT / "templates" / "geo" / "nairobi-map.json"
OUT_JSON = ROOT / "templates" / "geo" / "hero-map.json"
TILE_VERSION = "v1"
TILE_DIR = ROOT / "templates" / "tiles" / "nairobi" / TILE_VERSION

# A worldwide mirror. Not overpass-api.de: since 2026 it asks scripts to stay away.
OVERPASS = "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
USER_AGENT = "allaboutnairobi-map-build/1.0"

# Everything the tiles cover (south, west, north, east): the county, with
# Kikuyu, Ngong, Ruiru and Athi River round it.
BBOX = (-1.52, 36.40, -1.06, 37.36)
# The city, drawn one zoom deeper.
CITY = (-1.38, 36.68, -1.19, 36.98)
# Where the map opens: the city between Westlands, Karen's edge and Embakasi -
# what most readers will recognise.
HOME = (-1.345, 36.735, -1.225, 36.905)

MIN_TILE_ZOOM, MAX_TILE_ZOOM = 10, 13     # map zooms 11 to 14
CITY_TILE_ZOOM = 14                        # map zoom 15
TILE = 512
SS = 2                                     # drawn at twice the size, then scaled down: smooth lines
QUALITY = 72
WORKERS = 4

# --- The look: one palette per colour scheme --------------------------------
#
# Each scheme has its own tiles (tiles/nairobi/<version>/<scheme>/...), and the
# map swaps them when the reader's scheme changes. Roads warm from grey to
# amber as they get bigger, so the trunk roads read first in both.

PALETTES = {
    "dark": {
        "land": (24, 36, 31), "water": (20, 56, 72),
        "green": (29, 50, 38), "airport": (34, 47, 41), "runway": (62, 76, 69), "rail": (70, 84, 77),
        "minor": (58, 72, 65), "tertiary": (78, 90, 82), "secondary": (122, 110, 82),
        "primary": (170, 124, 72), "trunk": (222, 148, 70),
    },
    "light": {
        "land": (244, 239, 229), "water": (168, 203, 216),
        "green": (215, 230, 203), "airport": (233, 229, 221), "runway": (200, 196, 188), "rail": (178, 174, 168),
        "minor": (255, 255, 255), "tertiary": (255, 251, 242), "secondary": (246, 214, 158),
        "primary": (236, 178, 108), "trunk": (214, 128, 60),
    },
}
# Light roads are lighter than the land, so they get a thin casing there.
CASING = {"light": (214, 206, 192)}

# Width in CSS pixels at map zooms 10..15 (None: not drawn).
ROADS = [
    ("minor", (None, None, None, 0.8, 1.5, 2.8)),
    ("tertiary", (None, None, 1.0, 1.8, 2.6, 3.8)),
    ("secondary", (None, 1.0, 1.5, 2.4, 3.2, 4.6)),
    ("primary", (1.1, 1.5, 2.1, 3.0, 4.0, 5.4)),
    ("trunk", (1.5, 2.0, 2.6, 3.4, 4.6, 6.2)),
]
CLASS = {
    "motorway": "trunk", "trunk": "trunk", "motorway_link": "trunk", "trunk_link": "trunk",
    "primary": "primary", "primary_link": "primary",
    "secondary": "secondary", "secondary_link": "secondary",
    "tertiary": "tertiary", "tertiary_link": "tertiary",
    "unclassified": "minor", "residential": "minor", "living_street": "minor",
}

# --- Reading OpenStreetMap ------------------------------------------------

WATER_AREA = {("natural", "water"), ("natural", "wetland"), ("waterway", "riverbank"), ("landuse", "reservoir")}
GREEN_AREA = {
    ("leisure", "park"), ("leisure", "golf_course"), ("leisure", "nature_reserve"),
    ("landuse", "forest"), ("landuse", "grass"), ("landuse", "recreation_ground"), ("landuse", "cemetery"),
    ("natural", "wood"), ("natural", "scrub"),
    ("boundary", "national_park"),
}


def has(el, pairs):
    tags = el.get("tags", {})
    return any(tags.get(k) == v for k, v in pairs)


def boxes(nx, ny):
    s, w, n, e = BBOX
    return [(s + (n - s) * j / ny, w + (e - w) * i / nx, s + (n - s) * (j + 1) / ny, w + (e - w) * (i + 1) / nx)
            for i in range(nx) for j in range(ny)]


def ask(job):
    """One Overpass question, cached. Waits and tries again when it fails."""
    name, query = job
    path = CACHE / f"{name}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))["elements"]
    body = urllib.parse.urlencode({"data": f"[out:json][timeout:120];({query});out geom;"}).encode()
    for attempt in range(6):
        try:
            request = urllib.request.Request(OVERPASS, data=body, headers={"User-Agent": USER_AGENT})
            text = urllib.request.urlopen(request, timeout=150).read().decode("utf-8")
            answer = json.loads(text)
            if answer.get("remark") or not answer["elements"]:
                raise ValueError(answer.get("remark") or "an empty answer")
            path.write_text(text, encoding="utf-8")
            print(f"  {name}: {len(answer['elements'])}", flush=True)
            return answer["elements"]
        except (urllib.error.URLError, TimeoutError, ValueError, OSError) as error:
            print(f"  {name}: {error}", flush=True)
            time.sleep(5 * (attempt + 1))
    raise SystemExit(f"No whole answer for {name}. Nothing was drawn.")


def read(refresh=False):
    """Roads, water, green, airports, rail and place names."""
    CACHE.mkdir(parents=True, exist_ok=True)
    if refresh:
        for old in CACHE.glob("*.json"):
            old.unlink()
    at = ",".join(str(v) for v in BBOX)
    big = "|".join(k for k, v in CLASS.items() if v != "minor")
    small = "|".join(k for k, v in CLASS.items() if v == "minor")

    def pairs(kinds):
        return "".join(f'way["{k}"="{v}"]({at});relation["{k}"="{v}"]({at});' for k, v in sorted(kinds))

    jobs = [
        ("big-roads", f'way["highway"~"^({big})$"]({at});'),
        ("water", pairs(WATER_AREA) + f'way["waterway"~"^(river|canal)$"]({at});'),
        ("green", pairs(GREEN_AREA)),
        ("rail-air", f'way["railway"="rail"]({at});way["aeroway"~"^(runway|taxiway|aerodrome)$"]({at});relation["aeroway"="aerodrome"]({at});'),
        ("places", f'node["place"]["name"]({at});'),
    ]
    for i, b in enumerate(boxes(4, 2)):
        jobs.append((f"minor-{i}", f'way["highway"~"^({small})$"]({",".join(f"{v:.5f}" for v in b)});'))
    # One at a time: it is someone else's free server.
    got = {job[0]: ask(job) for job in jobs}
    roads = {el["id"]: el for name, els in got.items() if "roads" in name or "minor" in name for el in els}
    return list(roads.values()), got["water"], got["green"] + got["rail-air"], got["places"]


# --- Geometry ---------------------------------------------------------------


def line_of(el):
    return [(p["lon"], p["lat"]) for p in el.get("geometry") or [] if p]


def stitch(segments):
    """Join way segments into chains by shared end points."""
    chains = [list(s) for s in segments if len(s) > 1]
    joined = True
    while joined:
        joined = False
        for i in range(len(chains)):
            for j in range(len(chains)):
                if i == j or not chains[i] or not chains[j]:
                    continue
                a, b = chains[i], chains[j]
                if a[-1] == b[0]:
                    a.extend(b[1:]); chains[j] = []; joined = True
                elif a[-1] == b[-1]:
                    a.extend(reversed(b[:-1])); chains[j] = []; joined = True
        chains = [c for c in chains if c]
    return chains


def rings_of(el):
    if el["type"] == "way":
        pts = line_of(el)
        return [pts] if len(pts) > 2 else []
    outer = [[(p["lon"], p["lat"]) for p in m.get("geometry") or [] if p]
             for m in el.get("members", []) if m.get("type") == "way" and m.get("role") in ("outer", "")]
    return [c for c in stitch(outer) if len(c) > 2]


# --- Projection: Web Mercator ----------------------------------------------


def world(lon, lat, z):
    size = TILE * SS * (2 ** z)
    x = (lon + 180) / 360 * size
    s = math.sin(math.radians(lat))
    y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * size
    return x, y


def tile_range(bbox, z):
    s, w, n, e = bbox
    x0, y0 = world(w, n, z)
    x1, y1 = world(e, s, z)
    t = TILE * SS
    return int(x0 // t), int(x1 // t), int(y0 // t), int(y1 // t)


# --- Drawing ----------------------------------------------------------------


class Layer:
    """Features projected for one zoom and filed by the tiles they touch."""

    def __init__(self, z):
        self.z = z
        self.by_tile = {}

    def add(self, kind, pts, style):
        if len(pts) < 2:
            return
        xy = [world(lon, lat, self.z) for lon, lat in pts]
        xs = [p[0] for p in xy]
        ys = [p[1] for p in xy]
        t = TILE * SS
        pad = 40
        for tx in range(int((min(xs) - pad) // t), int((max(xs) + pad) // t) + 1):
            for ty in range(int((min(ys) - pad) // t), int((max(ys) + pad) // t) + 1):
                self.by_tile.setdefault((tx, ty), []).append((kind, xy, style))


def draw_tile(items, tx, ty, scheme):
    pal = PALETTES[scheme]
    casing = CASING.get(scheme)
    t = TILE * SS
    img = Image.new("RGB", (t, t), pal["land"])
    d = ImageDraw.Draw(img)
    ox, oy = tx * t, ty * t
    # Painter's order: the order added. Road casings go under every road.
    shifted = [(kind, [(x - ox, y - oy) for x, y in xy], style) for kind, xy, style in items]
    for kind, pts, style in shifted:
        if kind == "poly":
            d.polygon(pts, fill=pal[style])
        elif kind == "line":
            key, width = style
            d.line(pts, fill=pal[key], width=max(1, round(width)), joint="curve")
    if casing:
        for kind, pts, (key, width) in (i for i in shifted if i[0] == "road"):
            d.line(pts, fill=casing, width=max(1, round(width + 1.4 * SS)), joint="curve")
    for kind, pts, (key, width) in (i for i in shifted if i[0] == "road"):
        d.line(pts, fill=pal[key], width=max(1, round(width)), joint="curve")
    return img.resize((TILE, TILE), Image.LANCZOS)


def features():
    """Everything drawn, as lines and rings, kept for the drawing processes."""
    r, w, g, p = read()
    polys = {"water": [], "green": [], "airport": []}
    lines = {"river": [], "runway": [], "rail": []}
    for el in w:
        if el.get("tags", {}).get("waterway") in ("river", "canal"):
            lines["river"].append(line_of(el))
        else:
            polys["water"].extend(rings_of(el))
    for el in g:
        tags = el.get("tags", {})
        if tags.get("railway") == "rail":
            lines["rail"].append(line_of(el))
        elif tags.get("aeroway") in ("runway", "taxiway"):
            lines["runway"].append((tags["aeroway"], line_of(el)))
        elif tags.get("aeroway") == "aerodrome":
            polys["airport"].extend(rings_of(el))
        else:
            polys["green"].extend(rings_of(el))
    by_class = {}
    for el in r:
        cls = CLASS.get(el.get("tags", {}).get("highway"))
        if cls:
            by_class.setdefault(cls, []).append(line_of(el))
    return polys, lines, by_class, p


DRAWN = None


def start():
    global DRAWN
    DRAWN = features()


def file_by_tile(z):
    """One zoom's features, in the order they are painted."""
    polys, lines, by_class, _ = DRAWN
    i = z + 1 - 10
    layer = Layer(z)
    for kind in ("green", "airport", "water"):
        for ring in polys[kind]:
            layer.add("poly", ring, kind)
    for line in lines["river"]:
        layer.add("line", line, ("water", (0.8, 1, 1.4, 2, 2.6, 3.4)[i] * SS))
    for kind, line in lines["runway"]:
        layer.add("line", line, ("runway", ((1, 1.5, 3, 6, 11, 20) if kind == "runway" else (0, 0, 0.6, 1.2, 2.2, 4))[i] * SS))
    if i >= 2:
        for line in lines["rail"]:
            layer.add("line", line, ("rail", (0, 0, 0.8, 1, 1.4, 2)[i] * SS))
    for cls, widths in ROADS:
        if widths[i] is not None:
            for line in by_class.get(cls, []):
                layer.add("road", line, (cls, widths[i] * SS))
    return layer


FILED = {}


def draw_column(job):
    """One column of tiles at one zoom, in both schemes. Returns (zoom, tiles, bytes)."""
    z, tx, y0, y1 = job
    if z not in FILED:
        FILED.clear()
        FILED[z] = file_by_tile(z)
    n = size = 0
    for ty in range(y0, y1 + 1):
        items = FILED[z].by_tile.get((tx, ty), [])
        for scheme in PALETTES:
            path = TILE_DIR / scheme / str(z) / str(tx) / f"{ty}.webp"
            path.parent.mkdir(parents=True, exist_ok=True)
            draw_tile(items, tx, ty, scheme).save(path, "WEBP", quality=QUALITY, method=4)
            size += path.stat().st_size
            n += 1
    return z, n, size


def draw():
    jobs = []
    for z in range(MIN_TILE_ZOOM, CITY_TILE_ZOOM + 1):
        x0, x1, y0, y1 = tile_range(CITY if z == CITY_TILE_ZOOM else BBOX, z)
        jobs += [(z, tx, y0, y1) for tx in range(x0, x1 + 1)]
    count = total = 0
    with ProcessPoolExecutor(WORKERS, initializer=start) as pool:
        for z, n, size in pool.map(draw_column, jobs):
            count += n
            total += size
    print(f"  {count} tiles, {total / 1e6:.1f}MB", flush=True)


def main():
    p = read("--refresh" in sys.argv)[3]
    if "--fetch" in sys.argv:
        return

    if "--data" not in sys.argv:
        draw()

    # --- The overlay data ---------------------------------------------------
    data = json.loads(MAP_JSON.read_text(encoding="utf-8"))
    meta = data["meta"]
    lon0, lat0 = meta["origin"]

    def unproject(x, y):
        return round(lat0 - y / meta["unitsPerDegLat"], 5), round(lon0 + x / meta["unitsPerDegLon"], 5)

    districts = []
    for sub in data["subcounties"]:
        rings = []
        for ring in sub["path"].split("M"):
            nums = [float(v) for v in ring.replace("Z", " ").replace("L", " ").replace(",", " ").split()]
            if len(nums) >= 6:
                rings.append([unproject(nums[j], nums[j + 1]) for j in range(0, len(nums), 2)])
        districts.append({"id": sub["id"], "rings": rings, "at": unproject(*sub["label"])})

    rank = {"city": 1, "town": 2, "suburb": 3, "quarter": 4, "neighbourhood": 4, "village": 4}
    names = sorted(
        ({"n": el["tags"]["name"], "r": rank[el["tags"]["place"]], "at": [round(el["lat"], 5), round(el["lon"], 5)]}
         for el in p if el["tags"].get("place") in rank),
        key=lambda x: x["r"],
    )
    # A town mapped more than once is named once, at its highest rank.
    kept = []
    for x in names:
        x["n"] = x["n"][0].upper() + x["n"][1:]
        if not any(k["n"] == x["n"] and math.dist(k["at"], x["at"]) < 0.1 for k in kept):
            kept.append(x)
    names = kept
    out = {
        "generated": time.strftime("%Y-%m-%d"),
        "tiles": f"/tiles/nairobi/{TILE_VERSION}/{{scheme}}/{{z}}/{{x}}/{{y}}.webp",
        "zooms": [MIN_TILE_ZOOM + 1, MAX_TILE_ZOOM + 1, CITY_TILE_ZOOM + 1],
        "bounds": [[BBOX[0], BBOX[1]], [BBOX[2], BBOX[3]]],
        "city": [[CITY[0], CITY[1]], [CITY[2], CITY[3]]],
        "home": [[HOME[0], HOME[1]], [HOME[2], HOME[3]]],
        "districts": districts,
        "places": names,
    }
    OUT_JSON.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {OUT_JSON.name} ({OUT_JSON.stat().st_size // 1024}KB)")


if __name__ == "__main__":
    main()
