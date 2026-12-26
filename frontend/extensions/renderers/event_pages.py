"""
Write a page for every event, and the pages by day, month and kind.

What goes on them is extensions/event_pages.py; how they look is
templates/events/_event.html.jinja and _list.html.jinja. Those two start with an
underscore, so the ordinary renderer leaves them alone: they are not one page
but many.

Runs after the Jinja renderer and before the sitemap, and adds its pages to
`rendered_pages`, so each goes into the sitemap by what it declares itself.
"""

import logging
from pathlib import Path
from urllib.parse import urlparse

from ursus.context_processors import Context

from extensions.event_pages import CLIMATE, address, area_of, around, meta_description, meta_title, when_words
from extensions.release import is_released
from extensions.renderers.portable_jinja import PortableJinjaRenderer

logger = logging.getLogger(__name__)


class EventPagesRenderer(PortableJinjaRenderer):
    @staticmethod
    def area(event: dict) -> dict | None:
        """Where it is. A guide to the area that is not out yet is left off until it is."""
        found = area_of(event)
        if found and found["guide"] and not is_released(found["guide"]):
            found = {**found, "guide": None}
        return found

    def render(self, context: Context, changed_files: set[Path] | None = None) -> set[Path]:
        events = context["EVENTS"]
        dated = [e for e in events["dated"] if not e["computed"]]
        written: set[Path] = set()

        # A yearly event with a guide of its own has that instead of a page here.
        yearly = [e for e in events["annual"] if e["path"].startswith("/events/")]
        for event in [*dated, *events["past"], *yearly]:
            written.update(self.render_template(Path("events/_event.html.jinja"), {
                **context,
                "event": event,
                "canonical_path": event["path"],
                "metatitle": meta_title(event),
                "metadescription": meta_description(event),
                "around": around(event, dated),
                "area": self.area(event),
                "weather": CLIMATE[event["starts"].month] if event.get("starts") else None,
                "place": address(event),
                "when": when_words(event) if event.get("starts") else event["when"],
                "image_host": urlparse(str(event.get("image_from") or "")).netloc.removeprefix("www."),
            }, Path(event["path"].lstrip("/") + ".html")))

        for page in events["pages"]:
            written.update(self.render_template(Path("events/_list.html.jinja"), {
                **context,
                "page": page,
                "canonical_path": page["path"],
                "metatitle": page["title"],
                "metadescription": page["description"],
            }, Path(page["path"].lstrip("/") + ".html")))

        context["rendered_pages"] = set(context.get("rendered_pages") or ()) | written
        logger.info("Event pages: %d written", len(written))
        return written
