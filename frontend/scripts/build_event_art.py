"""
Draw the artwork /events uses when an event has no picture of its own.

Run by hand, like build_icons.py:

    python scripts/build_event_art.py

Everything is drawn here, from shapes: nothing is anybody else's. Two things
come out, both committed under templates/staticimages/events/art/:

- <category>-<n>.svg, three for each kind of event. The event's name picks
  which, so the same event always gets the same one
  (extensions/context_processors/events.py).
- public-holiday.svg, the one picture every public holiday shares. The card
  writes the date over its lower third, so that part is kept plain.

Each is a 400 x 500 poster, the shape of a card. They carry no words, no
place and no face: an illustration that looked like a photograph of the event
would be a small lie, and these cannot be mistaken for one.
"""

import math
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "templates" / "staticimages" / "events" / "art"
W, H = 400, 500

# ground, then three colours laid on it. Three palettes a category, so two
# events of a kind side by side do not look the same.
PALETTES = {
    "music": [("#1d1440", "#f2a33a", "#e0457b", "#5ec2c8"), ("#3b0f2f", "#ffb84d", "#ef5b3c", "#f7e3b5"), ("#0d2b45", "#f6c445", "#ef6f53", "#7fd1c7")],
    "culture": [("#7a2411", "#f4b63f", "#1f6b46", "#f8e6c4"), ("#123f33", "#f2a93b", "#d9512c", "#f8e6c4"), ("#4a1a4d", "#f5b942", "#e8623a", "#79c6b0")],
    "sport": [("#0e4a37", "#f7c548", "#ef6a3b", "#f7f1df"), ("#a63a17", "#ffd166", "#154c3b", "#f8ecd2"), ("#123b63", "#ffcb47", "#f0683c", "#eef4f3")],
    "food": [("#8c2f12", "#ffc857", "#2f7a4f", "#fbead0"), ("#23492f", "#ffb740", "#e2562f", "#fbead0"), ("#5a1f2e", "#f8b84e", "#f0744a", "#fbe6c8")],
    "family": [("#14526b", "#ffd05a", "#f06a4a", "#f7f0dd"), ("#c2491d", "#ffd76a", "#1c6a5b", "#fdf1d8"), ("#3a2a72", "#ffc94f", "#f2706b", "#8bdad0")],
    "business": [("#17324a", "#f3b13f", "#d9572f", "#cfe0e2"), ("#2d2a26", "#f0a83a", "#c84f27", "#f3e6cb"), ("#0f3f3d", "#f5bc4c", "#e5673b", "#d5ebe2")],
    "tech": [("#0b2a35", "#4fd0b5", "#f5b445", "#ef6b45"), ("#1b1d4d", "#6fd6e8", "#f7c14e", "#f0648a"), ("#08322a", "#8ae08f", "#f4b740", "#f47c4c")],
}


def f(n: float) -> str:
    return f"{n:.1f}".rstrip("0").rstrip(".")


def star(cx, cy, r, turn=-90.0, inner=0.4) -> str:
    pts = []
    for i in range(10):
        a = math.radians(turn + i * 36)
        d = r if i % 2 == 0 else r * inner
        pts.append(f"{f(cx + d * math.cos(a))},{f(cy + d * math.sin(a))}")
    return f'<polygon points="{" ".join(pts)}"/>'


def rays(cx, cy, r, n, colour, opacity=0.16, turn=0.0) -> str:
    out = []
    step = 360 / n
    for i in range(n):
        a, b = math.radians(turn + i * step), math.radians(turn + i * step + step / 2)
        out.append(f"M{f(cx)} {f(cy)}L{f(cx + r * math.cos(a))} {f(cy + r * math.sin(a))} {f(cx + r * math.cos(b))} {f(cy + r * math.sin(b))}Z")
    return f'<path fill="{colour}" opacity="{opacity}" d="{"".join(out)}"/>'


def beads(y, h, colours, n=10) -> str:
    """A band of beadwork the width of the card: triangles over and under, a bead between."""
    w = W / n
    out = [f'<path fill="{colours[0]}" d="M0 {f(y)}h{W}v{f(h)}H0z"/>']
    for i in range(n):
        x = i * w
        a, b = colours[1 + i % (len(colours) - 1)], colours[1 + (i + 1) % (len(colours) - 1)]
        out.append(f'<path fill="{a}" d="M{f(x)} {f(y)}h{f(w)}l-{f(w / 2)} {f(h * .46)}z"/>')
        out.append(f'<path fill="{b}" d="M{f(x)} {f(y + h)}h{f(w)}l-{f(w / 2)} -{f(h * .46)}z"/>')
        out.append(f'<circle fill="{a}" cx="{f(x)}" cy="{f(y + h / 2)}" r="{f(h * .13)}"/>')
    out.append(f'<path fill="{colours[-1]}" d="M0 {f(y)}h{W}v3H0zM0 {f(y + h - 3)}h{W}v3H0z"/>')
    return "".join(out)


def bunting(y, colours, sag=38, n=9, size=34) -> str:
    out = [f'<path d="M-10 {y}Q200 {y + sag * 2} 410 {y}" fill="none" stroke="{colours[-1]}" stroke-width="3"/>']
    for i in range(n):
        t = (i + 0.5) / n
        x = -10 + 420 * t
        yy = y + sag * 4 * t * (1 - t)
        out.append(f'<path fill="{colours[i % len(colours)]}" d="M{f(x - size / 2)} {f(yy)}h{size}l-{f(size / 2)} {f(size * 1.15)}z"/>')
    return "".join(out)


def music(g, a, b, c, v):
    cx, cy = (200, 215) if v != 1 else (200, 230)
    out = [rays(cx, cy, 420, 18, a, 0.14, v * 7)]
    for r, col in ((150, b), (128, g), (118, c), (100, g), (92, a), (50, g), (40, b)):
        out.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{col}"/>')
    out.append(f'<circle cx="{cx}" cy="{cy}" r="9" fill="{g}"/>')
    heights = [[70, 120, 95, 150, 60, 130, 85, 140, 75, 110], [110, 60, 140, 90, 125, 70, 150, 80, 120, 65], [80, 135, 65, 115, 145, 90, 60, 130, 100, 75]][v]
    for i, h in enumerate(heights):
        out.append(f'<rect x="{12 + i * 38}" y="{500 - h}" width="28" height="{h + 10}" rx="8" fill="{(a, b, c)[i % 3]}"/>')
    return "".join(out)


def culture(g, a, b, c, v):
    # A stage before the curtain-up: drapes, a pool of light, a microphone or a
    # frame or a clothes-horse of colours, between two bands of beadwork.
    out = [f'<path fill="{b}" d="M0 0h400v500H0z"/>', rays(200, 60, 520, 26, g, 0.35, v * 5)]
    out.append(f'<path fill="{c}" opacity=".3" d="M170 40h60l110 340H60z"/><ellipse cx="200" cy="384" rx="142" ry="30" fill="{c}"/>')
    if v == 0:
        out.append(f'<path d="M200 384V206" stroke="{g}" stroke-width="9" stroke-linecap="round"/><ellipse cx="200" cy="386" rx="44" ry="9" fill="{g}"/>')
        out.append(f'<g transform="rotate(24 200 190)"><rect x="180" y="118" width="40" height="66" rx="20" fill="{a}"/><path fill="{g}" d="M176 156h48v9h-48zM190 184h20l-4 40h-12z"/></g>')
    elif v == 1:
        out.append(f'<rect x="118" y="156" width="164" height="190" fill="{a}"/><rect x="134" y="172" width="132" height="158" fill="{g}"/>')
        out.append(f'<circle cx="222" cy="214" r="22" fill="{a}"/><path fill="{b}" d="M134 330v-52l44-50 40 54 22-26 26 32v42z"/><path fill="{c}" d="M134 330v-20q66-26 132 0v20z"/>')
        out.append(f'<path d="M150 346l-20 42M250 346l20 42" stroke="{a}" stroke-width="9" stroke-linecap="round"/>')
    else:
        out.append(f'<path fill="{a}" d="M164 170q36 26 72 0l40 26-20 44-20-10v52l34 102H130l34-102v-52l-20 10-20-44z"/>')
        zig = "M154 326" + "l11.5 14 11.5-14" * 4
        out.append(f'<path fill="{g}" d="M164 268h72v14h-72z"/><path d="{zig}" fill="none" stroke="{g}" stroke-width="7" stroke-linejoin="round"/>')
    # The curtain, held back on both sides.
    for side in ("", ' transform="matrix(-1 0 0 1 400 0)"'):
        out.append(f'<g{side}><path fill="{g}" d="M0 30h150C140 150 96 236 58 270 84 330 76 400 70 470H0z"/><path fill="none" stroke="{b}" stroke-width="5" opacity=".55" d="M112 36C104 140 74 220 40 266M72 36C66 130 48 210 22 262M34 36C32 120 24 200 8 256M44 288C62 340 56 400 50 460M22 288C34 340 30 400 26 460"/><path fill="{a}" d="M0 260q34 6 64 0v18q-32 8-64 0z"/></g>')
    out.append(beads(440, 60, (g, a, b, c)))
    out.append(beads(0, 44, (g, a, b, c)))
    return "".join(out)


def sport(g, a, b, c, v):
    out = []
    for i, r in enumerate((420, 366, 312, 258, 204)):
        out.append(f'<circle cx="{(400, 0, 400)[v]}" cy="500" r="{r}" fill="{(b, g)[i % 2]}"/>')
    for r in (393, 339, 285, 231):
        out.append(f'<circle cx="{(400, 0, 400)[v]}" cy="500" r="{r}" fill="none" stroke="{c}" stroke-width="4" stroke-dasharray="26 16" opacity=".75"/>')
    cx, cy = ((120, 120), (280, 120), (130, 125))[v]
    out.append(f'<circle cx="{cx}" cy="{cy}" r="82" fill="{a}"/><g fill="{g}">{star(cx, cy, 56)}</g>')
    out.append(f'<path fill="{c}" d="M{cx - 30} {cy + 78}l-26 74 32-12 18 28 20-84zM{cx + 30} {cy + 78}l26 74-32-12-18 28-20-84z" opacity=".95"/>')
    return "".join(out)


def food(g, a, b, c, v):
    out = [f'<circle cx="200" cy="270" r="185" fill="{b}"/>', rays(200, 270, 185, 22, c, 0.14)]
    for i, x in enumerate((140, 200, 260)):
        out.append(f'<path d="M{x} 205c-26-28 26-50 0-82s22-50 0-{(70, 82, 66)[i]}" fill="none" stroke="{c}" stroke-width="13" stroke-linecap="round" opacity=".9"/>')
    out.append(f'<path fill="{a}" d="M70 268h260c0 80-52 128-88 138v22h-84v-22c-36-10-88-58-88-138z"/>')
    out.append(f'<ellipse cx="200" cy="268" rx="130" ry="30" fill="{c}"/>')
    for x, y, r, col in ((150, 262, 22, b), (196, 254, 25, g), (244, 262, 23, b), (172, 276, 15, a), (222, 276, 15, a)):
        out.append(f'<ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r * .62:.0f}" fill="{col}"/>')
    zig = "M80 316" + "l12 16 12-16" * 10
    out.append(f'<path d="{zig}" fill="none" stroke="{g}" stroke-width="7" stroke-linejoin="round"/>')
    return "".join(out)


def family(g, a, b, c, v):
    out = [f'<circle cx="{(310, 90, 300)[v]}" cy="105" r="62" fill="{a}"/>']
    out.append(f'<path fill="{c}" opacity=".9" d="M0 410q100-60 200-20t200-20v130H0z"/><path fill="{b}" d="M0 452q120-50 230-14t170-16v78H0z"/>')
    for x, y, s, tilt, c1, c2 in ((135, 190, 1.0, -14, b, c), (270, 265, 0.78, 16, a, b)) if v != 1 else ((265, 200, 1.0, 14, b, c), (125, 265, 0.78, -14, a, c)):
        out.append(f'<g transform="translate({x} {y}) rotate({tilt}) scale({s})"><path fill="{c1}" d="M0-92 66 0 0 104-66 0z"/><path fill="{c2}" d="M0-92 66 0H0zM0 104-66 0H0z"/><path d="M0 104q26 28 0 56t0 58" fill="none" stroke="{c}" stroke-width="4"/><path fill="{a}" d="M0 140l-17-10v22zm0 0 17-10v22zM0 184l-17-10v22zm0 0 17-10v22z"/></g>')
    out.append(bunting(-6, (a, b, c), 26, 9, 32))
    return "".join(out)


def business(g, a, b, c, v):
    out = [f'<circle cx="{(265, 140, 250)[v]}" cy="180" r="105" fill="{a}"/>', rays((265, 140, 250)[v], 180, 420, 20, a, 0.1)]
    towers = ((14, 250, 74), (94, 175, 66), (166, 290, 60), (232, 215, 78), (316, 265, 72))
    for i, (x, y, w) in enumerate(towers):
        col = (b, c, a, b, c)[(i + v) % 5]
        out.append(f'<path fill="{col}" d="M{x} {y}h{w}v{520 - y}h-{w}z"/>')
        wins = "".join(f"M{x + 11 + k * 19} {yy}h9v13h-9z" for yy in range(y + 20, 470, 30) for k in range((w - 12) // 19))
        out.append(f'<path fill="{g}" opacity=".75" d="{wins}"/>')
    out.append(f'<path fill="{g}" d="M0 474h400v26H0z"/>')
    return "".join(out)


def tech(g, a, b, c, v):
    pts = [(60, 90), (200, 60), (330, 130), (110, 215), (255, 225), (350, 300), (70, 345), (200, 375), (320, 430)]
    links = [(0, 1), (1, 2), (0, 3), (1, 4), (3, 4), (2, 5), (4, 5), (3, 6), (4, 7), (6, 7), (7, 8), (5, 8), (2, 4)]
    d = "".join(f"M{pts[i][0]} {pts[i][1]}L{pts[j][0]} {pts[j][1]}" for i, j in links)
    grid = "".join(f"M{x} 0V500" for x in range(20, 400, 40)) + "".join(f"M0 {y}H400" for y in range(20, 500, 40))
    out = [f'<path d="{grid}" stroke="{a}" stroke-width="1.5" opacity=".16"/>', f'<path d="{d}" stroke="{a}" stroke-width="5" fill="none" opacity=".8"/>']
    for i, (x, y) in enumerate(pts):
        r = 34 if (i + v) % 4 == 0 else 20
        out.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{(a, b, c)[(i + v) % 3]}"/><circle cx="{x}" cy="{y}" r="{r * .45:.0f}" fill="{g}"/>')
    return "".join(out)


def acacia(x, y, s, colour) -> str:
    """A flat-topped acacia, its foot at x, y."""
    trunk = "M-5 0C-3-40-8-60-26-84L-20-88C-6-72 0-62 1-50 4-64 14-76 30-88L35-83C16-64 8-40 9 0z"
    crown = "M-104-84C-92-104-60-104-46-112-24-128 24-130 48-114 66-106 96-104 106-86 84-78 40-82 0-80-40-80-84-76-104-84z"
    return f'<g transform="translate({x} {y}) scale({s})" fill="{colour}"><path d="{trunk}"/><path d="{crown}"/></g>'


def holiday() -> str:
    """
    Every public holiday's picture: a low red sun behind acacias, bunting in
    the flag's black, red, white and green, and a plain foreground for the date.
    """
    green, deep, gold, red, black = "#0b6b3a", "#084a2a", "#fcc834", "#c32a22", "#16120e"
    out = [f'<path fill="{gold}" d="M0 0h400v500H0z"/>', rays(200, 250, 460, 24, "#f39a1f", 0.45, 3.75), f'<circle cx="200" cy="235" r="138" fill="{red}"/>']
    out.append(f'<path fill="#d9772a" d="M0 330L70 296 128 318 214 282 300 314 400 288V400H0z"/>')
    out.append(acacia(238, 366, 1.35, black) + acacia(84, 356, 0.72, black))
    out.append(f'<path fill="{green}" d="M0 352q110-24 210-4t190-10v170H0z"/><path fill="{deep}" d="M0 398q130-30 230-4t170-12v118H0z"/>')
    out.append(bunting(-8, (black, "#ffffff", red, "#ffffff", green), 24, 10, 34))
    return "".join(out)


DRAW = {"music": music, "culture": culture, "sport": sport, "food": food, "family": family, "business": business, "tech": tech}


def save(name: str, body: str) -> None:
    text = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">{body}</svg>\n'
    (OUT / name).write_text(text, encoding="utf-8", newline="\n")
    print(f"{name}  {len(text) / 1024:.1f}KB")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for category, draw in DRAW.items():
        for v in range(3):
            g, a, b, c = PALETTES[category][v]
            save(f"{category}-{v + 1}.svg", f'<path fill="{g}" d="M0 0h{W}v{H}H0z"/>' + draw(g, a, b, c, v))
    save("public-holiday.svg", holiday())
