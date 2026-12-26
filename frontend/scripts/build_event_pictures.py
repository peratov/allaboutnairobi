"""
Fetch the picture an organiser publishes for their event, and put it in the
calendar.

Run by hand, like build_food_photos.py:

    python scripts/build_event_pictures.py                    # what is missing, and what was found
    python scripts/build_event_pictures.py --write            # take them all
    python scripts/build_event_pictures.py --picks picks.json --write

Every coming event with a link and no picture is looked at. The picture taken
is the one its own page - the ticket page or the organiser's site - names for
sharing (og:image, the one WhatsApp and Facebook show when the link is sent).
It is resized to 1200px, saved as WebP under templates/staticimages/events/,
and named in content/events-calendar.yaml with `image_from`, the page it came
from: the site shows that beside the picture, with a way to ask for it to be
changed or taken down.

--picks names a picture for an event by hand, where the page offers none or
the wrong one: {"Event title": {"src": "https://... or a local file",
"from": "https://...", "credit": "Name, CC BY-SA 4.0", "crop": [l, t, r, b]}}.
null for an event leaves it with the site's own artwork.

LOOK AT EVERY PICTURE before committing. An og:image can be last year's
poster, a news site's logo, or nothing to do with the event; a poster with old
dates on it is worse than artwork. A site that refuses the request is left
alone, and an event with no picture gets artwork (build_event_art.py), so
nothing is ever empty.
"""

import argparse
import datetime
import html
import io
import json
import re
import sys
import unicodedata
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
import yaml
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
CALENDAR = ROOT / "content" / "events-calendar.yaml"
OUT = ROOT / "templates" / "staticimages" / "events"
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; link-preview)"}
LONGEST = 1200
NAMES = ("og:image:secure_url", "og:image", "twitter:image")


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()).strip("-")[:60].strip("-")


def shared_picture(page: str) -> str | None:
    answer = requests.get(page, headers=HEADERS, timeout=20)
    answer.raise_for_status()
    tags = re.findall(r"<meta[^>]+>", answer.text)
    for name in NAMES:
        for tag in tags:
            if re.search(rf'(?:property|name)=["\']{re.escape(name)}["\']', tag):
                found = re.search(r'content=["\']([^"\']+)', tag)
                if found:
                    return urllib.parse.urljoin(answer.url, html.unescape(found[1]))
    return None


def load(src: str) -> Image.Image:
    data = requests.get(src, headers=HEADERS, timeout=30) if src.startswith("http") else None
    if data is not None:
        data.raise_for_status()
    picture = Image.open(io.BytesIO(data.content) if data is not None else src)
    picture = ImageOps.exif_transpose(picture)
    if picture.mode in ("RGBA", "LA", "P"):
        picture = picture.convert("RGBA")
        ground = Image.new("RGBA", picture.size, "white")
        picture = Image.alpha_composite(ground, picture)
    return picture.convert("RGB")


def coming(event: dict, today: datetime.date) -> bool:
    end = event.get("ends") or event.get("starts")
    return bool(event.get("annual")) or (isinstance(end, datetime.date) and end >= today)


def write_fields(text: str, title: str, starts, fields: dict) -> str:
    """Put image, image_from and image_credit into one event's block, before its description."""
    lines = text.split("\n")
    i = 0
    while i < len(lines):
        if lines[i].startswith("  - title:"):
            end = i + 1
            while end < len(lines) and lines[end].startswith("    "):
                end += 1
            block = yaml.safe_load("\n".join(lines[i:end]))[0]
            if block["title"] == title and block.get("starts") == starts:
                body = [line for line in lines[i:end] if not re.match(r"    image(_from|_credit)?:", line)]
                at = next(n for n, line in enumerate(body) if line.startswith("    description:"))
                body[at:at] = [f"    {k}: {json.dumps(v, ensure_ascii=False)}" for k, v in fields.items() if v]
                return "\n".join(lines[:i] + body + lines[end:])
            i = end
        else:
            i += 1
    raise SystemExit(f"{title}: its block was not found in the calendar")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--write", action="store_true", help="save the pictures and name them in the calendar")
    parser.add_argument("--picks", type=Path, help="pictures chosen by hand, as JSON")
    args = parser.parse_args()
    picks = json.loads(args.picks.read_text(encoding="utf-8")) if args.picks else {}

    raw = CALENDAR.read_bytes().decode("utf-8")
    eol = "\r\n" if "\r\n" in raw else "\n"
    text = raw.replace("\r\n", "\n")
    today = datetime.date.today()
    events = [e for e in yaml.safe_load(text)["events"] if coming(e, today) and not e.get("image")]

    def look(event: dict):
        title = event["title"]
        try:
            if title in picks:
                pick = picks[title]
                if pick is None:
                    return event, None, None, "left to the artwork"
                picture = load(pick["src"])
                if pick.get("crop"):
                    picture = picture.crop(tuple(pick["crop"]))
                return event, picture, {"image_from": pick.get("from"), "image_credit": pick.get("credit")}, "chosen by hand"
            if not event.get("url"):
                return event, None, None, "no link"
            src = shared_picture(event["url"])
            if not src:
                return event, None, None, "its page offers no picture"
            return event, load(src), {"image_from": event["url"]}, "from its page"
        except (requests.RequestException, OSError) as error:
            return event, None, None, f"{type(error).__name__}: {str(error)[:80]}"

    with ThreadPoolExecutor(8) as pool:
        found = list(pool.map(look, events))

    OUT.mkdir(parents=True, exist_ok=True)
    for event, picture, fields, note in found:
        size = f"{picture.width}x{picture.height}" if picture else "-"
        print(f"{event['title'][:52]:54}{size:12}{note}")
        if not (args.write and picture):
            continue
        picture.thumbnail((LONGEST, LONGEST), Image.LANCZOS)
        # The date is in the name, so the next edition's poster is a new file:
        # /staticimages/ is cached for a week, by name.
        starts = event.get("starts")
        name = f"{slug(event['title'])}-{starts.isoformat() if starts else today.year}.webp"
        picture.save(OUT / name, "WEBP", quality=80, method=6)
        text = write_fields(text, event["title"], starts, {"image": f"/staticimages/events/{name}", **fields})
    if args.write:
        CALENDAR.write_bytes(text.replace("\n", eol).encode("utf-8"))
        yaml.safe_load(text)


if __name__ == "__main__":
    sys.exit(main())
