"""
The pictures on the events page, cut to fit at build time.

An organiser's poster is any shape: tall, square, a wide web banner. A card is
always 4:5. Cropping a banner to fit cuts the headliner's name in half, and
letterboxing it in the browser means either grey bars or a blur filter on forty
cards, which a mid-range phone draws slowly. So the build composes the card
once: a tall picture fills it; a wide or square one sits whole on a blurred,
darkened copy of itself.

Five things come out for each picture, named with a hash of the source so a
replaced poster is a new address (/staticimages/ is cached for a week):

- <name>-<hash>-c300.webp and -c480.webp, the card at two widths
- <name>-<hash>-f720.webp, the whole picture, for the banner at the top
- <name>-<hash>-s1200.jpg, 1200x630, what a link to the event's page shows when
  it is sent on WhatsApp or posted
- a 20px copy inlined as data, painted under the picture until it arrives

events.py asks picture() for the names while the context is built;
renderers/event_pictures.py writes the files.
"""

import base64
import hashlib
import io
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageEnhance, ImageFilter

FOLDER = "staticimages/events/fit"
CARD = (480, 600)
SMALL = (300, 375)
FIT = 720
SHARE = (1200, 630)
# At or below this width-to-height a picture fills the card, losing a little
# off its sides; above it, it is shown whole on its own blurred ground.
FILLS_AT = 0.92


def cover(picture: Image.Image, size: tuple[int, int]) -> Image.Image:
    scale = max(size[0] / picture.width, size[1] / picture.height)
    big = picture.resize((max(size[0], round(picture.width * scale)), max(size[1], round(picture.height * scale))), Image.LANCZOS)
    left = (big.width - size[0]) // 2
    # Posters say what matters at the top: crop from the foot more than the head.
    top = round((big.height - size[1]) * 0.3)
    return big.crop((left, top, left + size[0], top + size[1]))


def compose(picture: Image.Image) -> Image.Image:
    """The picture as a 4:5 card."""
    if picture.width / picture.height <= FILLS_AT:
        return cover(picture, CARD)
    # Blurred at a tenth of the size and scaled up: the same look, a hundredth
    # of the arithmetic.
    ground = cover(picture, (CARD[0] // 10, CARD[1] // 10)).filter(ImageFilter.GaussianBlur(4))
    ground = ImageEnhance.Brightness(ground.resize(CARD, Image.BICUBIC)).enhance(0.62)
    whole = picture.copy()
    whole = whole.resize((CARD[0], max(1, round(picture.height * CARD[0] / picture.width))), Image.LANCZOS)
    # A little above the middle: the card's words sit over its foot.
    ground.paste(whole, (0, round((CARD[1] - whole.height) * 0.42)))
    return ground


def share(picture: Image.Image) -> Image.Image:
    """The whole picture on a blur of itself, at the shape a shared link is drawn."""
    ground = cover(picture, (SHARE[0] // 10, SHARE[1] // 10)).filter(ImageFilter.GaussianBlur(4))
    ground = ImageEnhance.Brightness(ground.resize(SHARE, Image.BICUBIC)).enhance(0.62)
    scale = min(SHARE[0] / picture.width, SHARE[1] / picture.height)
    whole = picture.resize((max(1, round(picture.width * scale)), max(1, round(picture.height * scale))), Image.LANCZOS)
    ground.paste(whole, ((SHARE[0] - whole.width) // 2, (SHARE[1] - whole.height) // 2))
    return ground


def tiny(card: Image.Image) -> str:
    out = io.BytesIO()
    card.resize((16, 20), Image.BILINEAR).save(out, "WEBP", quality=40)
    return "data:image/webp;base64," + base64.b64encode(out.getvalue()).decode()


@lru_cache(maxsize=512)
def picture(source: Path) -> dict:
    data = source.read_bytes()
    with Image.open(io.BytesIO(data)) as opened:
        whole = opened.convert("RGB")
    stem = f"{source.stem}-{hashlib.sha1(data).hexdigest()[:8]}"
    scale = min(1, FIT / max(whole.size))
    return {
        "kind": "picture",
        "card": f"/{FOLDER}/{stem}-c480.webp",
        "small": f"/{FOLDER}/{stem}-c300.webp",
        "fit": f"/{FOLDER}/{stem}-f720.webp",
        "share": f"/{FOLDER}/{stem}-s1200.jpg",
        "fit_w": round(whole.width * scale),
        "fit_h": round(whole.height * scale),
        "tiny": tiny(compose(whole)),
        "source": source,
    }


def write(pic: dict, output: Path) -> list[Path]:
    """Write one picture's files, skipping any already there: the hash is in the name."""
    targets = {key: output / pic[key].lstrip("/") for key in ("card", "small", "fit", "share")}
    if not all(path.is_file() for path in targets.values()):
        with Image.open(pic["source"]) as opened:
            whole = opened.convert("RGB")
        card = compose(whole)
        targets["card"].parent.mkdir(parents=True, exist_ok=True)
        card.save(targets["card"], "WEBP", quality=72, method=4)
        card.resize(SMALL, Image.LANCZOS).save(targets["small"], "WEBP", quality=72, method=4)
        whole.resize((pic["fit_w"], pic["fit_h"]), Image.LANCZOS).save(targets["fit"], "WEBP", quality=76, method=4)
        share(whole).save(targets["share"], "JPEG", quality=80, optimize=True)
    return list(targets.values())
