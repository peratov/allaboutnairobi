"""
Which pages can promise a note when a figure changes.

content/notify.yaml's `figures` lists the constants whose change the admin
suggests telling readers about, in groups: the passport fee, water prices. A
guide that quotes one of them ends with "Get a note when the passport fee
changes" (templates/_blocks/pushLine.html). Nothing is typed twice, and no
page promises a note about a figure nobody is watching: a guide that quotes
only VAT says VAT, whatever else on it moves.
"""

import re
from functools import lru_cache

import yaml
from ursus.config import config

from extensions.release import is_released

NAME = re.compile(r"\b[A-Z][A-Z0-9_]{2,}\b")
# On one line, two things are as many as can be read.
NAMED = 2


def waits(url: str) -> bool:
    """A guide that exists but has a later publish_on: what points to it waits."""
    stem = str(url).split("#")[0].split("?")[0].lstrip("/")
    return (config.content_path / f"{stem}.md").exists() and not is_released(stem)


@lru_cache(maxsize=1)
def _groups() -> tuple:
    path = config.content_path / "notify.yaml"
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return tuple(
        (g["url"], g["thing"], bool(g.get("plural")), frozenset(w["constant"] for w in g["watch"]))
        for g in data.get("figures") or [] if not waits(g["url"])
    )


def watched_note(body: str, slug: str) -> str:
    """
    "the passport fee changes" for a guide that quotes a watched figure, ""
    for one that does not. The group whose own page this is comes first, then
    the ones it quotes most.
    """
    quoted = NAME.findall(body or "")
    found = []
    for order, (url, thing, plural, names) in enumerate(_groups()):
        count = sum(1 for name in quoted if name in names)
        if count:
            found.append((url != f"/{slug}", -count, order, thing, plural))
    chosen = sorted(found)[:NAMED]
    if not chosen:
        return ""
    things = " or ".join(c[3] for c in chosen)
    return f"{things} {'change' if chosen[-1][4] else 'changes'}"
