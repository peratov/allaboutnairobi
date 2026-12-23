"""
The facts panel on a neighbourhood guide: a map of our own, and the census and
map figures for the places the guide covers.

Everything comes from templates/geo/nairobi-map.json and the comparer's join
(compare.py), so a guide, /map and the comparer cannot disagree. Only places
inside Nairobi County are here: the 2019 census tables we hold stop there.
"""

import json
from math import hypot
from pathlib import Path

# Guide -> the neighbourhoods on the map it is about, in the guide's order.
AREAS = {
    "living-in-buruburu": ["Buruburu"],
    "living-in-eastlands": ["Buruburu", "Donholm", "Umoja", "Kayole", "Embakasi", "Utawala"],
    "living-in-eastleigh": ["Eastleigh"],
    "living-in-embakasi-and-pipeline": ["Embakasi"],
    "living-in-kahawa": ["Kahawa West"],
    "living-in-karen-and-langata": ["Karen", "Lang'ata"],
    "living-in-kasarani-and-mwiki": ["Kasarani"],
    "living-in-kilimani": ["Kilimani", "Hurlingham"],
    "living-in-lavington-and-kileleshwa": ["Lavington", "Kileleshwa"],
    "living-in-nairobi-west-and-madaraka": ["Nairobi West", "Madaraka"],
    "living-in-ngara-and-pangani": ["Ngara", "Pangani"],
    "living-in-parklands": ["Parklands"],
    "living-in-roysambu-and-zimmerman": ["Roysambu"],
    "living-in-ruaka-and-thika-road": ["Roysambu", "Kasarani"],
    "living-in-runda-gigiri-and-muthaiga": ["Runda", "Gigiri", "Muthaiga"],
    "living-in-south-b-and-south-c": ["South B", "South C", "Nairobi West", "Madaraka"],
    "living-in-umoja-and-kayole": ["Umoja", "Kayole"],
    "living-in-upper-hill": ["Upper Hill"],
    "living-in-utawala-and-ruai": ["Utawala", "Ruai"],
    "living-in-westlands": ["Westlands", "Parklands"],
    "kilimani-vs-westlands-vs-lavington": ["Kilimani", "Westlands", "Lavington"],
}

# What "nearest" is measured to. Landmarks on /map only, so the list is of
# the big ones, and the panel says so.
NEAREST = {"health": "Big hospital", "shopping": "Mall or market", "nature": "Green space", "education": "University"}

# The label beside each figure, and its key in the census data.
FIGURES = (
    ("density", "People per km²"),
    ("householdSize", "People in a home"),
    ("rentingPct", "Homes that are rented"),
    ("pipedPct", "Homes with piped water as the main source"),
    ("sewerPct", "Homes on the main sewer"),
    ("cleanCookingPct", "Homes cooking with gas or electricity"),
    ("internetPct", "People aged 3 and over who used the internet"),
)


def build_area_facts(templates_path: Path, compare: dict, census: dict) -> dict:
    geo = json.loads((templates_path / "geo" / "nairobi-map.json").read_text(encoding="utf-8"))
    metres = geo["meta"]["metresPerUnit"]
    points = {n["name"]: n for n in geo["neighbourhoods"]}
    marks = {m["id"]: m for m in geo["landmarks"]}
    places = {p["name"]: p for p in compare["places"]}
    constituencies = {c["id"]: c for c in compare["constituencies"]}
    county = dict(census["county"])
    county["density"] = round(geo["meta"]["population"] / geo["meta"]["countyAreaKm2"])
    subs = {s["id"]: s for s in geo["subcounties"]}

    def km(a, b):
        return hypot(a["x"] - b["x"], a["y"] - b["y"]) * metres / 1000

    out = {}
    for guide, names in AREAS.items():
        rows, sub_ids = [], []
        for name in names:
            assert name in places, f"area_facts: {name} is not a neighbourhood on the map"
            place, point = places[name], points[name]
            near = {}
            for category in NEAREST:
                best = min((m for m in geo["landmarks"] if m["category"] == category), key=lambda m: km(m, point))
                near[category] = {"name": best["name"], "id": best["id"], "km": round(km(best, point), 1)}
            rows.append({
                "name": name, "km": place["km"], "near": near,
                "band": compare["bands"].get(place["rent"]) if place["rent"] else None,
                "constituency": constituencies[place["constituency"]],
                "subcounty": subs[place["subcounty"]]["name"],
            })
            if place["subcounty"] not in sub_ids:
                sub_ids.append(place["subcounty"])
        for sub in sub_ids:
            for key, _ in FIGURES:
                assert subs[sub].get(key) is not None, f"area_facts: {sub} has no {key}"

        # The picture: these places with the CBD and Westlands for bearings,
        # never tighter than about 9 km across.
        frame = [points[n] for n in names] + [points["CBD"], points["Westlands"]]
        xs, ys = [p["x"] for p in frame], [p["y"] for p in frame]
        cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
        width = max(max(xs) - min(xs) + 420, (max(ys) - min(ys) + 260) * 1.8, 900)
        height = width / 1.8
        box = (cx - width / 2, cy - height / 2, width, height)

        def seen(p):
            return box[0] + width * .03 < p["x"] < box[0] + width * .97 and box[1] + height * .05 < p["y"] < box[1] + height * .97

        own = {r["constituency"]["id"] for r in rows}
        dots, taken = [], [
            (points[n]["x"] - width * .008, points[n]["y"] - width * .008, points[n]["x"] + width * .008, points[n]["y"] + width * .008)
            for n in names
        ]
        # The guide's places first, so theirs are the labels that always fit.
        order = [(n, points[n], True) for n in names] + [
            (n["name"], n, False) for n in sorted(geo["neighbourhoods"], key=lambda n: n["rank"]) if n["name"] not in names
        ]
        for name, p, main in order:
            if not seen(p):
                continue
            size = width / (34 if main else 42)
            text = len(name) * size * (.62 if main else .56)
            # Right of the point, then left, then the same a line up or down.
            # The guide's own places are always named; others only where they fit.
            spot = None
            for dy in (0, -size * .95, size * .95) if main else (0,):
                for left in (False, True) if main else (p["x"] + width * .012 + text > box[0] + width,):
                    x0 = p["x"] - width * .012 - text if left else p["x"] + width * .012
                    y = p["y"] + dy
                    rect = (x0, y - size * .55, x0 + text, y + size * .5)
                    inside = rect[0] >= box[0] and rect[2] <= box[0] + width
                    clash = any(rect[0] < t[2] and rect[2] > t[0] and rect[1] < t[3] and rect[3] > t[1] for t in taken)
                    if inside and not clash:
                        spot = (left, y, rect)
                        break
                if spot:
                    break
            if not spot:
                if not main:
                    continue
                print(f"area map: no clear place for {name} on {guide}")
                left, y = False, p["y"]
                spot = (left, y, (p["x"], y - size * .55, p["x"] + text, y + size * .5))
            left, y, rect = spot
            taken.append(rect)
            dots.append({"name": name, "x": p["x"], "y": p["y"], "ty": round(y, 1), "main": main, "left": left, "size": round(size, 1)})
        out[guide] = {
            "rows": rows,
            "names": " and ".join([", ".join(names[:-1]), names[-1]]) if len(names) > 1 else names[0],
            "subcounties": [subs[s] for s in sub_ids],
            "figures": [
                {"label": label, "percent": key.endswith("Pct"), "values": [subs[s][key] for s in sub_ids], "county": county[key]}
                for key, label in FIGURES
            ],
            "nearest": NEAREST,
            "svg": {
                "box": " ".join(str(round(v)) for v in box), "width": width,
                "dots": dots,
                "shapes": [{"path": c["path"], "own": c["id"] in own, "name": c["name"]} for c in geo["constituencies"]],
                "scale": {"x": round(box[0] + width * .03), "y": round(box[1] + height * .95), "w": round(2000 / metres), "size": round(width / 46, 1)},
            },
        }
    return out
