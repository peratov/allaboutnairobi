"""
Where a page's figures came from and when they were last checked -
`entry.body|figure_sources(CONSTANT_SOURCES)` in a template.

Reads the constants a page's own text names, and groups the ones with a source
by that source: its host, or the Act where the description names one and no
link. Each group carries its oldest check, because a date that flatters the
newest figure says nothing about the rest. `unsourced` is true when the text
also uses a figure with neither, so the page can say so rather than let the
list imply it covers everything. Worked-example figures (EXAMPLE_*) are not
claims about anything and are left out.

Figures derived in ursus_config.py are not traced back to what they came from.
"""

from __future__ import annotations

import re

NAME = re.compile(r"\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b")
TAG = re.compile(r"\{\{(.*?)\}\}|\{%(.*?)%\}", re.S)


def figure_sources(body: str, sources: dict) -> dict:
    names: set[str] = set()
    for output, statement in TAG.findall(body or ""):
        names.update(NAME.findall(output or statement))

    groups: dict[str, dict] = {}
    unsourced = False
    for name in sorted(names):
        spec = sources.get(name)
        if not spec or name.startswith("EXAMPLE_"):
            continue
        label = spec["host"] or (spec["act"] or "").strip("()")
        if not label or not spec["checked"]:
            unsourced = True
            continue
        group = groups.setdefault(
            label, {"label": label, "url": spec["url"], "checked": spec["checked"]}
        )
        group["checked"] = min(group["checked"], spec["checked"])

    return {
        "sources": sorted(groups.values(), key=lambda g: g["label"]),
        "oldest": min((g["checked"] for g in groups.values()), default=None),
        "unsourced": unsourced,
    }
