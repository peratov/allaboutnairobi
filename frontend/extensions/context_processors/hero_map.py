"""
The map of Nairobi in the home page hero, and the outlines other pages draw.

Two things, both from the file /map reads (nairobi-map.json), so neither can
contradict it:

- `districts`: the 17 constituencies' shapes, simplified for a screen, which
  /pulse and the Explore cards draw.
- `who`: the 2019 census figures for the 11 census sub-counties, a layer at a
  time, for the card on the hero's street map (hero-map.mjs). The census
  counted people by sub-county, not constituency, so the hero reads the units
  the figures were counted in rather than share them out by a model.

The street map itself - its tiles, the sub-counties' outlines and the place
names - is drawn by scripts/build_hero_tiles.py.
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
        "who": None,
    }
    try:
        data = json.loads(source.read_text(encoding="utf-8"))
        hero["who"] = _who_lives_where(data)
    except (OSError, KeyError, TypeError, ValueError, ZeroDivisionError) as error:
        # The outlines still draw; the hero has no map.
        logger.warning("Hero map layers unavailable (%s)", error)
    return hero


# --- Who lives where ---------------------------------------------------------


def _count(n: float) -> str:
    return f"{round(n):,}"


def _pct(n: float) -> str:
    return f"{n:.1f}%"


def _rank(n: int, word: str, of: int) -> str:
    """'3rd most crowded of 11', with 'Most' and 'Least crowded' for the ends."""
    if n == of:
        return f"{word.replace('most', 'Least').replace('highest', 'Lowest')} of {of}"
    if n == 1:
        return f"{word[0].upper()}{word[1:]} of {of}"
    suffix = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix} {word} of {of}"


SOURCE = "Kenya National Bureau of Statistics, 2019 Kenya Population and Housing Census."

# id, chip, field, format, what the figure is, how it is ranked.
LAYERS = [
    ("density", "Density", "density", _count, "People per km²", "most crowded"),
    ("population", "Population", "population", _count, "People", "most populous"),
    ("children", "Children", "under15Pct", _pct, "Under 15", "highest"),
    ("older", "Aged 65+", "over64Pct", _pct, "Aged 65 and over", "highest"),
    ("renting", "Renting", "rentingPct", _pct, "Households renting", "highest"),
    ("piped", "Piped water", "pipedPct", _pct, "Households with water piped to the home, yard or plot", "highest"),
    ("internet", "Internet", "internetPct", _pct, "Used the internet, aged 3 and over", "highest"),
]


def _who_lives_where(data: dict) -> dict:
    subs = data["subcounties"]
    layers = []
    for id_, label, field, fmt, title, word in LAYERS:
        values = {s["id"]: s[field] for s in subs if isinstance(s.get(field), (int, float))}
        layers.append({
            "id": id_,
            "label": label,
            "title": title,
            "source": SOURCE,
            "value": {k: fmt(v) for k, v in values.items()},
            "rank": {k: _rank(1 + sum(o > v for o in values.values()), word, len(values)) for k, v in values.items()},
            # Where each sits from lowest (0) to highest (1), for the card's strip.
            "pos": {k: round(sum(o < v for o in values.values()) / (len(values) - 1), 3) for k, v in values.items()},
        })
    return {
        "layers": layers,
        "districts": {
            s["id"]: {
                "short": s["name"],
                "population": _count(s["population"]),
                "households": _count(s["households"]),
                "householdSize": f"{s['householdSize']:.1f}",
            }
            for s in subs
        },
        "count": len(subs),
    }
