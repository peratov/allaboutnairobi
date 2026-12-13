"""
The map of Nairobi in the home page hero, and the outlines other pages draw.

The real map at /map is a module that fetches a JSON file and renders an
instrument: layers, a legend, search, zoom, a detail panel. That is the right
thing on its own page and the wrong thing in a hero, where it would be the
largest cost on the most visited page and arrive after the text beside it.

So the hero gets the shapes and the figures without the machinery, pulled
from the same nairobi-map.json at build time. Two sets:

- `districts`: the 17 constituencies, which /pulse and the Explore cards draw.
- `areas` and `who`: the 11 census sub-counties, shaded by "who lives where",
  as All About Accra's and Tokyo's heroes are. The census counts people by
  sub-county, not constituency, so the hero shades the units the figures
  were counted in rather than share them out by a model.
"""

import json
import logging
import re
from pathlib import Path

logger = logging.getLogger(__name__)

COORD = re.compile(r"-?\d+")
PADDING = 60

# The hero draws all of Nairobi - about 5,000 map units across - into a few
# hundred pixels, so roughly ten units is one pixel. Simplifying again at that
# threshold drops detail nobody can see.
SIMPLIFY_TOLERANCE = 10


def _simplify(points: list[tuple[int, int]], tolerance: float) -> list[tuple[int, int]]:
    """Ramer-Douglas-Peucker: drop points that sit on the line they span."""
    if len(points) < 3:
        return points

    (ax, ay), (bx, by) = points[0], points[-1]
    dx, dy = bx - ax, by - ay
    chord = (dx * dx + dy * dy) ** 0.5

    worst, index = 0.0, 0
    for i in range(1, len(points) - 1):
        px, py = points[i]
        if chord:
            distance = abs(dx * (ay - py) - (ax - px) * dy) / chord
        else:
            # A closed ring hands us the same point at both ends, so there is no
            # chord to measure against; fall back to distance from that point.
            distance = ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5
        if distance > worst:
            worst, index = distance, i

    if worst <= tolerance:
        return [points[0], points[-1]]

    left = _simplify(points[: index + 1], tolerance)
    right = _simplify(points[index:], tolerance)
    return left[:-1] + right


def _redraw(path: str, tolerance: float) -> str:
    """Rebuild an M/L/Z path with each of its rings simplified."""
    rings = []
    for ring in path.split("M"):
        if not ring.strip():
            continue
        numbers = [int(n) for n in COORD.findall(ring)]
        points = _simplify(list(zip(numbers[0::2], numbers[1::2])), tolerance)
        rings.append("M" + "L".join(f"{x} {y}" for x, y in points) + "Z")
    return "".join(rings)


def build_hero_map() -> dict | None:
    source = Path(__file__).resolve().parents[2] / "templates" / "geo" / "nairobi-map.json"
    try:
        constituencies = json.loads(source.read_text(encoding="utf-8"))["constituencies"]
    except (OSError, KeyError, json.JSONDecodeError) as error:
        # A missing decoration is not worth stopping a deploy for.
        logger.warning("Hero map unavailable (%s); the home page will omit it", error)
        return None

    xs: list[int] = []
    ys: list[int] = []
    for c in constituencies:
        numbers = [int(n) for n in COORD.findall(c["path"])]
        xs.extend(numbers[0::2])
        ys.extend(numbers[1::2])
    if not xs:
        return None

    min_x, min_y = min(xs) - PADDING, min(ys) - PADDING
    hero = {
        "view_box": f"{min_x} {min_y} {max(xs) + PADDING - min_x} {max(ys) + PADDING - min_y}",
        "districts": [
            {"id": c["id"], "name": c["name"], "d": _redraw(c["path"], SIMPLIFY_TOLERANCE)}
            for c in constituencies
        ],
        "areas": None,
        "who": None,
    }
    try:
        data = json.loads(source.read_text(encoding="utf-8"))
        hero.update(_who_lives_where(data))
    except (OSError, KeyError, TypeError, ValueError, ZeroDivisionError) as error:
        # The outlines still draw; the hero falls back to no shading.
        logger.warning("Hero map layers unavailable (%s)", error)
    return hero


# --- Who lives where ---------------------------------------------------------
#
# Shaded like /map: one layer at a time, chosen by a row of chips, each
# sub-county in one of five steps with a legend of what the steps hold, a
# sentence about the whole county, and a sub-county's figures on a tap. All
# worked out here from the file /map reads, so the hero says nothing /map
# would contradict, and the page arrives already shaded by the first layer.
#
# The steps are quintiles, cut exactly as /map cuts them (nairobi-map.mjs,
# `index`), so a sub-county is in the same step in both places. The legend
# gives the lowest and highest value actually inside each step, not the cut
# points, so it never names a figure no sub-county has.

CENSUS = Path(__file__).resolve().parents[2] / "content" / "geo" / "census-2019.yaml"

# Label size in map units, which CSS draws at the same size. Nairobi is some
# 5,000 units across, drawn about 330px wide on a phone and 480px on a wide
# screen, so this is about 10 to 13px. Mathare and Kamukunji are too small to
# carry a name at any legible size; they are named on a tap.
LABEL_SIZE = 150

# Average advance of a character in the label face, as a share of its size.
# Generous, so a name that fits on paper fits on a screen.
CHAR_WIDTH = 0.6


def _count(n: float) -> str:
    return f"{round(n):,}"


def _pct(n: float) -> str:
    return f"{n:.1f}%"


def _rings(path: str) -> list[list[tuple[int, int]]]:
    rings = []
    for ring in path.split("M"):
        numbers = [int(n) for n in COORD.findall(ring)]
        if len(numbers) >= 6:
            rings.append(list(zip(numbers[0::2], numbers[1::2])))
    return rings


def _inside(x: float, y: float, rings) -> bool:
    """Even-odd point in polygon over every ring, so a hole counts as outside."""
    hit = False
    for ring in rings:
        j = len(ring) - 1
        for i in range(len(ring)):
            (xi, yi), (xj, yj) = ring[i], ring[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                hit = not hit
            j = i
    return hit


def _area(path: str) -> float:
    total = 0.0
    for ring in _rings(path):
        pairs = zip(ring, ring[1:] + ring[:1])
        total += abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in pairs)) / 2
    return total


def _place_labels(shapes) -> dict[str, dict]:
    """Which districts can carry their name, and where.

    Largest first, so when two would touch the bigger one keeps its name. A
    label's middle line must lie inside its own district, so it reads as that
    district's even where its ends cross a boundary (the halo keeps it
    legible), and its box must clear every label already placed."""
    placed: list[tuple[float, float, float, float]] = []
    out: dict[str, dict] = {}

    for shape in sorted(shapes, key=lambda s: _area(s["d"]), reverse=True):
        if shape.get("cx") is None:
            continue
        text = shape["short"]
        rings = _rings(shape["d"])
        half_w = len(text) * CHAR_WIDTH * LABEL_SIZE / 2 + LABEL_SIZE * 0.25
        half_h = LABEL_SIZE * 0.75
        xs = [x for ring in rings for x, _ in ring]
        ys = [y for ring in rings for _, y in ring]
        if max(xs) - min(xs) < 1.4 * half_w:
            continue

        # The label point first, then the nearest spot on a grid across the
        # district where the label fits: an irregular district often has room
        # beside its centre rather than on it.
        cx, cy = shape["cx"], shape["cy"]
        step = LABEL_SIZE / 3
        grid = [
            (min(xs) + i * step, min(ys) + j * step)
            for i in range(int((max(xs) - min(xs)) / step) + 1)
            for j in range(int((max(ys) - min(ys)) / step) + 1)
        ]
        grid.sort(key=lambda p: (p[0] - cx) ** 2 + (p[1] - cy) ** 2)

        for x0, y0 in [(cx, cy)] + grid:
            probes = [(x0 + dx * half_w * 0.8, y0) for dx in (-1, -0.5, 0, 0.5, 1)]
            if not all(_inside(x, y, rings) for x, y in probes):
                continue
            box = (x0 - half_w, y0 - half_h, x0 + half_w, y0 + half_h)
            if any(not (box[2] < b[0] or box[0] > b[2] or box[3] < b[1] or box[1] > b[3]) for b in placed):
                continue
            placed.append(box)
            out[shape["id"]] = {"x": round(x0), "y": round(y0), "text": text}
            break
    return out


def _quintiles(values: dict[str, float]):
    """Five steps by rank, cut exactly as /map cuts them."""
    ordered = sorted(values.values())
    cuts = [ordered[(i * len(ordered)) // 5] for i in range(1, 5)]
    step = {k: sum(1 for c in cuts if v >= c) + 1 for k, v in values.items()}
    ranges = []
    for q in range(1, 6):
        inside = [v for k, v in values.items() if step[k] == q]
        if inside:
            ranges.append((q, min(inside), max(inside)))
    return step, ranges


def _names(items: list[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1]



def _who_lives_where(data: dict) -> dict:
    import yaml

    subs = data["subcounties"]
    shapes = [
        {
            "id": s["id"],
            "name": s["name"],
            "short": s["name"],
            "d": _redraw(s["path"], SIMPLIFY_TOLERANCE),
            "cx": s["label"][0],
            "cy": s["label"][1],
        }
        for s in subs
    ]
    xs, ys = [], []
    for shape in shapes:
        numbers = [int(n) for n in COORD.findall(shape["d"])]
        xs.extend(numbers[0::2])
        ys.extend(numbers[1::2])
    min_x, min_y = min(xs) - PADDING, min(ys) - PADDING

    by_id = {s["id"]: s for s in subs}
    name = {s["id"]: s["name"] for s in subs}
    county = yaml.safe_load(CENSUS.read_text(encoding="utf-8"))["county"]

    people = sum(s["population"] for s in subs)
    area = sum(s["areaKm2"] for s in subs)
    # County-wide age shares from each sub-county's people, not by averaging
    # its percentages; the household shares are the census's own county row.
    under_15 = sum(s["population"] * s["under15Pct"] for s in subs) / people
    over_64 = sum(s["population"] * s["over64Pct"] for s in subs) / people
    source = "Kenya National Bureau of Statistics, 2019 Kenya Population and Housing Census."

    def extremes(field):
        rows = [s for s in subs if isinstance(s.get(field), (int, float))]
        return min(rows, key=lambda s: s[field]), max(rows, key=lambda s: s[field])

    def span(field, fmt):
        lo, hi = extremes(field)
        return f"from {fmt(lo[field])} in {name[lo['id']]} to {fmt(hi[field])} in {name[hi['id']]}"

    layers = []

    def quantile(id_, label, field, fmt, title, note, summary, src=source):
        values = {k: s[field] for k, s in by_id.items() if isinstance(s.get(field), (int, float))}
        step, ranges = _quintiles(values)
        layers.append({
            "id": id_,
            "label": label,
            "title": title,
            "note": note,
            "summary": summary,
            "source": src,
            "legend": [
                {"q": q, "text": f"{fmt(lo)} to {fmt(hi)}" if lo != hi else fmt(lo)}
                for q, lo, hi in ranges
            ],
            "q": step,
            "value": {k: fmt(v) for k, v in values.items()},
        })

    quantile(
        "density", "Density", "density", _count, "People per km²",
        "People counted in the 2019 census, over the sub-county's land area.",
        f"<strong>{_count(people / area)}</strong> people to the square kilometre across "
        f"Nairobi, {span('density', _count)}.",
    )
    hi = extremes("population")[1]
    quantile(
        "population", "Population", "population", _count, "People",
        "Everyone counted in the sub-county in the 2019 census.",
        f"<strong>{_count(people)}</strong> people were counted in Nairobi's {len(subs)} "
        f"sub-counties. The most populous is {name[hi['id']]}, with {_count(hi['population'])}.",
    )
    quantile(
        "children", "Children", "under15Pct", _pct, "Under 15",
        "Children under 15, as a share of everyone in the sub-county.",
        f"About <strong>{_pct(under_15)}</strong> of Nairobians are under 15, "
        f"{span('under15Pct', _pct)}.",
    )
    quantile(
        "older", "Aged 65+", "over64Pct", _pct, "Aged 65 and over",
        "People aged 65 and over, as a share of everyone in the sub-county.",
        f"About <strong>{_pct(over_64)}</strong> of Nairobians are 65 or over, "
        f"{span('over64Pct', _pct)}.",
    )
    quantile(
        "renting", "Renting", "rentingPct", _pct, "Households renting",
        "Households that rent their home, as a share of all households.",
        f"<strong>{_pct(county['rentingPct'])}</strong> of Nairobi's households rent, "
        f"{span('rentingPct', _pct)}.",
    )
    quantile(
        "piped", "Piped water", "pipedPct", _pct, "Piped water at home",
        "Households with water piped into the home, yard or plot.",
        f"<strong>{_pct(county['pipedPct'])}</strong> of Nairobi's households have water "
        f"piped to the home, yard or plot, {span('pipedPct', _pct)}.",
    )
    quantile(
        "internet", "Internet", "internetPct", _pct, "Using the internet",
        "People aged 3 and over who used the internet, as a share of that age group.",
        f"<strong>{_pct(county['internetPct'])}</strong> of Nairobians aged 3 and over used "
        f"the internet, {span('internetPct', _pct)}.",
    )

    areas = {
        k: {
            "name": s["name"],
            "short": s["name"],
            "population": _count(s["population"]),
            "households": _count(s["households"]),
            "householdSize": f"{s['householdSize']:.1f}",
        }
        for k, s in by_id.items()
    }

    logger.info(
        "Hero map: %d sub-counties, %d bytes of path data",
        len(shapes), sum(len(s["d"]) for s in shapes),
    )
    return {
        "areas": shapes,
        "area_view_box": f"{min_x} {min_y} {max(xs) + PADDING - min_x} {max(ys) + PADDING - min_y}",
        "who": {
            "layers": layers,
            "default": layers[0],
            "districts": areas,
            "labels": _place_labels(shapes),
            "count": len(subs),
        },
    }
