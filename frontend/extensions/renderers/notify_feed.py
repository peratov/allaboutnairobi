"""
Write what there is to tell readers about: /api/notify-feed.json.

The admin's Notifications view suggests what to send, already written
(api/_push/suggest.mjs). A function cannot see the build, so the build says
here what the site holds today: guides with their dates and length, the
newsletter's issues, what is on, public holidays, food in season, the figures
worth a notification when they change, and the messages written by hand in
content/notify.yaml. The function compares it with what it saw the day before
to notice a changed figure or a rewritten guide.

content/notify.yaml is checked here and the build stops on a mistake: a link
to a page that does not exist, a title or line too long for a phone, an
unknown topic, kind or constant. No figure is typed into it: `{NAME|shillings}` is
filled from the constants, as in the paperwork planner.
"""

import json
import logging
import re
from datetime import date, datetime, timedelta
from pathlib import Path

import yaml
from ursus.config import config
from ursus.context_processors import Context
from ursus.renderers import Renderer

from extensions.context_processors.collections import entries_in_collection
from extensions.functions import to_count, to_number, to_percent, to_shillings, to_usd
from extensions.release import build_date, is_released
from extensions.watched_figures import waits as _waits

logger = logging.getLogger(__name__)

OUTPUT_PATH = Path("api/notify-feed.json")
SOURCE = "notify.yaml"
SECTIONS = {"guides": "guide", "tools": "tool", "docs": "template"}
# How long a page counts as new, and as lately rewritten. The function has
# its own, shorter, idea of when each is worth a notification.
RECENT_DAYS = 45
EVENT_DAYS = 21
FORMATS = {"shillings": to_shillings, "usd": to_usd, "percent": to_percent, "count": to_count, "number": to_number, "text": str}
STYLES = {"news", "direct", "question"}
TOKEN = re.compile(r"\{([A-Z][A-Z0-9_]*)(?:\|([a-z]+))?\}")
# Never announced: a phone's lock screen is no place for them.
NOT_ANNOUNCED = {"guides/betting-and-gambling-in-kenya"}
FRONT_MATTER = re.compile(r"\A---\s*\n.*?\n---\s*\n", re.DOTALL)
MONTH_DAY = re.compile(r"^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")


def _iso(value) -> str | None:
    if isinstance(value, datetime):
        value = value.date()
    return value.isoformat() if isinstance(value, date) else None


def _page_exists(url: str) -> bool:
    path = url.split("#")[0].split("?")[0]
    if path == "/":
        return True
    stem = path.lstrip("/")
    return (
        (config.content_path / f"{stem}.md").exists() and is_released(stem)
    ) or (
        (config.templates_path / f"{stem}.html.jinja").exists()
        or (config.templates_path / stem / "index.html.jinja").exists()
        or _is_collection(stem)
    )


def _is_collection(stem: str) -> bool:
    if not stem.startswith("collections/"):
        return False
    return any(c["id"] == stem.split("/")[1] for c in yaml.safe_load(
        (config.content_path / "collections.yaml").read_text(encoding="utf-8")))


def fill(text, context: Context, where: str) -> str:
    def one(match):
        name, fmt = match.group(1), match.group(2) or "text"
        if name not in context:
            raise ValueError(f"{SOURCE}: {where} names an unknown constant, {name}")
        if fmt not in FORMATS:
            raise ValueError(f"{SOURCE}: {where} uses an unknown format, {fmt}")
        return str(FORMATS[fmt](context[name]))
    return " ".join(TOKEN.sub(one, str(text)).split())


class Messages:
    """content/notify.yaml, checked and filled."""

    def __init__(self, context: Context):
        self.context = context
        self.vocab = context["PUSH"]
        self.topics = {t["id"] for t in self.vocab["topics"]}
        self.kinds = {k["id"] for k in self.vocab["kinds"]}
        self.limits = self.vocab["limits"]
        self.data = yaml.safe_load((config.content_path / SOURCE).read_text(encoding="utf-8")) or {}
        self.seen: set[str] = set()

    def bad(self, where: str, why: str):
        raise ValueError(f"{SOURCE}: {where}: {why}")

    def wordings(self, item: dict, where: str) -> list[dict]:
        out = []
        for w in item.get("wordings") or []:
            style = w.get("style", "news")
            if style not in STYLES:
                self.bad(where, f"unknown style {style}")
            title, body = fill(w["title"], self.context, where), fill(w["body"], self.context, where)
            if len(title) > self.limits["titleMax"]:
                self.bad(where, f"the title is {len(title)} characters, over {self.limits['titleMax']}: {title}")
            if len(body) > self.limits["bodyMax"]:
                self.bad(where, f"the line is {len(body)} characters, over {self.limits['bodyMax']}: {body}")
            out.append({"style": style, "title": title, "body": body})
        if not out:
            self.bad(where, "has no wordings")
        if len({w["style"] for w in out}) != len(out):
            self.bad(where, "repeats a style")
        return out

    def common(self, item: dict, kind: str | None = None) -> dict:
        where = item.get("id") or "an entry with no id"
        if not re.fullmatch(r"[a-z0-9-]{2,60}", str(item.get("id", ""))) or item["id"] in self.seen:
            self.bad(where, "needs an id of its own, in small letters and hyphens")
        self.seen.add(item["id"])
        kind = item.get("kind", kind)
        if kind not in self.kinds:
            self.bad(where, f"unknown kind {kind}")
        if item.get("topic") not in self.topics:
            self.bad(where, f"unknown topic {item.get('topic')}")
        if not _page_exists(str(item.get("url", ""))):
            self.bad(where, f"there is no page at {item.get('url')}")
        if not item.get("why"):
            self.bad(where, "needs a `why`: the reason shown to the owner")
        return {
            "id": item["id"], "kind": kind, "topic": item["topic"], "url": item["url"],
            "why": fill(item["why"], self.context, where),
            **({"needs": item["needs"]} if item.get("needs") else {}),
            "wordings": self.wordings(item, where),
        }

    def dates(self, item: dict, where: str) -> dict:
        start, end = _iso(item.get("from")), _iso(item.get("until"))
        if not start or not end or start > end:
            self.bad(where, "needs `from` and `until` dates, in order")
        return {"from": start, "until": end}

    def written(self) -> list[dict]:
        today = build_date().isoformat()
        out = []
        for item in self.data.get("written") or []:
            if _waits(item.get("url", "")):
                continue
            entry = {**self.common(item), **self.dates(item, item["id"])}
            if item.get("collection"):
                if not _is_collection(f"collections/{item['collection']}"):
                    self.bad(item["id"], f"unknown collection {item['collection']}")
                entry["collection"] = item["collection"]
            if entry["until"] >= today:
                out.append(entry)
        return out

    def yearly(self) -> list[dict]:
        out = []
        for item in self.data.get("yearly") or []:
            if _waits(item.get("url", "")):
                continue
            for field in ("from", "until"):
                if not MONTH_DAY.match(str(item.get(field, ""))):
                    self.bad(item.get("id"), f"`{field}` must be a month and day, quoted: \"04-01\"")
            out.append({**self.common(item, "weather"), "from": item["from"], "until": item["until"]})
        return out

    def anytime(self) -> list[dict]:
        out = []
        for item in self.data.get("anytime") or []:
            if _waits(item.get("url", "")):
                continue
            months = item.get("months") or list(range(1, 13))
            if not all(isinstance(m, int) and 1 <= m <= 12 for m in months):
                self.bad(item.get("id"), "months are numbers from 1 to 12")
            out.append({**self.common(item, "evergreen"), "months": months})
        return out

    def figures(self) -> list[dict]:
        out = []
        for group in self.data.get("figures") or []:
            where = group.get("id") or "a figure group with no id"
            if _waits(group.get("url", "")):
                continue
            if not _page_exists(str(group.get("url", ""))):
                self.bad(where, f"there is no page at {group.get('url')}")
            if not str(group.get("thing") or "").strip():
                self.bad(where, "needs `thing`, for \"Get a note when ... changes\"")
            for figure in group["watch"]:
                name = figure["constant"]
                if name not in self.context:
                    self.bad(where, f"unknown constant {name}")
                value = str(FORMATS[figure.get("format", "shillings")](self.context[name]))
                out.append({
                    "name": name, "group": group["id"], "group_label": group["label"], "plural": bool(group.get("plural")),
                    "label": figure["label"], "value": f"{figure.get('before', '')}{value}{figure.get('after', '')}",
                    "url": group["url"], "tail": group.get("tail", ""),
                })
        return out


class NotifyFeedRenderer(Renderer):
    def render(self, context: Context, changed_files: set[Path] | None = None) -> set[Path]:
        messages = Messages(context)
        today = build_date()
        flags = {
            name: bool(context.get(f"{name.upper()}_LIVE"))
            for name in ("lostfound", "pulse", "feedback", "newsletter")
        }
        feed = {
            "commit": str(context.get("commit_id") or ""),
            "built_for": today.isoformat(),
            "live": flags,
            **self._pages(context, today),
            "issues": self._issues(context),
            "events": self._events(context, today),
            "season": self._season(context),
            "figures": messages.figures(),
            "written": messages.written(),
            "yearly": messages.yearly(),
            "anytime": messages.anytime(),
        }
        absolute_path = config.output_path / OUTPUT_PATH
        absolute_path.parent.mkdir(parents=True, exist_ok=True)
        absolute_path.write_text(json.dumps(feed, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        logger.info("Generating %s: %d recent pages, %d events, %d figures watched",
                    OUTPUT_PATH, len(feed["pages"]), len(feed["events"]), len(feed["figures"]))
        return {OUTPUT_PATH}

    def _pages(self, context: Context, today: date) -> dict:
        """Recent pages in full, and every page's length to compare tomorrow."""
        entries = context["entries"]
        collections: dict[str, list[str]] = {}
        labels = {}
        for uri, collection in entries.items():
            if not str(uri).startswith("collections/") or "entries" not in collection:
                continue
            labels[collection["id"]] = collection.get("short_title") or collection["title"]
            for entry_uri in entries_in_collection(collection):
                collections.setdefault(entry_uri, []).append(collection["id"])
        since = (today - timedelta(days=RECENT_DAYS)).isoformat()
        pages, words = [], {}
        for uri, entry in entries.items():
            section = str(uri).split("/")[0]
            if section not in SECTIONS or not str(uri).endswith(".md") or not entry.get("url"):
                continue
            path = "/" + str(uri).removesuffix(".md")
            source = config.content_path / uri
            words[path] = len(FRONT_MATTER.sub("", source.read_text(encoding="utf-8")).split())
            created = _iso(entry.get("publish_on")) or _iso(entry.get("date_created")) or ""
            updated = _iso(entry.get("date_updated")) or ""
            if max(created, updated) < since:
                continue
            if path.lstrip("/") in NOT_ANNOUNCED:
                continue
            pages.append({
                "path": path, "type": SECTIONS[section],
                "title": entry.get("title") or path, "short": entry.get("short_title") or entry.get("title") or path,
                "description": " ".join(str(entry.get("description") or "").split()),
                "created": created, "updated": updated,
                "collections": collections.get(uri, []),
            })
        pages.sort(key=lambda p: (p["created"], p["path"]), reverse=True)
        return {"pages": pages, "words": words, "collections": labels}

    def _issues(self, context: Context) -> list[dict]:
        issues = [
            {"issue": int(e["issue"]), "title": e.get("title") or "", "description": " ".join(str(e.get("description") or "").split()),
             "date": _iso(e.get("date_created")) or "", "path": "/" + str(uri).removesuffix(".md")}
            for uri, e in context["entries"].items()
            if str(uri).startswith("newsletter/") and e.get("issue") and e.get("url")
        ]
        return sorted(issues, key=lambda i: i["issue"], reverse=True)[:3]

    def _events(self, context: Context, today: date) -> list[dict]:
        until = today + timedelta(days=EVENT_DAYS)
        return [
            {
                "title": e["title"], "starts": e["starts"].isoformat(), "ends": e["ends"].isoformat(),
                "time": str(e.get("time") or ""), "where": str(e.get("venue") or e.get("area") or ""),
                "category": e["category"], "holiday": bool(e["computed"]), "note": e.get("description") if e["computed"] else "",
                "picture": bool(e.get("image")), "url": e.get("path") or "",
            }
            for e in context["EVENTS"]["dated"] if e["starts"] <= until
        ]

    def _season(self, context: Context) -> list[dict]:
        return [
            {"month": m["number"], "name": m["name"], "rains": m["rains"]["label"],
             "best": [i["name"] for i in m["best"]]}
            for m in context["AGRICULTURE_MONTHS"]
        ]
