"""
What is on in Nairobi, and how it stops being wrong.

There is no public events API worth building on for Nairobi, so this splits the
problem in two and only promises what it can keep.

**Computed.** Kenya's public holidays come from the same list the rest of the
site uses (extensions/functions.py), generated forward every build, so they
roll over on their own and cannot go stale.

**Curated.** Everything else lives in content/events-calendar.yaml with a
source and a `last_verified`, like a constant. An annual event whose dates have
not been announced carries a `when` note and no date at all, and the page files
it separately rather than inventing a Saturday for it.

Expiry happens twice: here at build time, and again in the browser in
events-filter.mjs, so a deploy that went quiet for a fortnight still never
shows a date that has passed.
"""

import logging
import re
import unicodedata
import zlib
from datetime import date, timedelta
from pathlib import Path

import yaml
from ursus.config import config
from ursus.context_processors import Context, ContextProcessor

from extensions.event_pages import RESERVED, add_addresses, clock, list_pages, lowest_price, next_year
from extensions.event_pictures import picture
from extensions.functions import get_public_holidays
from extensions.release import build_date, is_released

logger = logging.getLogger(__name__)

# How far ahead to generate the computed civic calendar.
#
# One year exactly, because the civic calendar repeats annually: a shorter
# window drops Independence Day off the page for most of the year, and a longer
# one lists every holiday twice and pads the page with 2028 dates nobody can
# act on. Twelve months shows each one once.
HORIZON_DAYS = 365

CATEGORIES = {
    "culture": "Culture",
    "music": "Music",
    "tech": "Tech",
    "business": "Business",
    "sport": "Sport",
    "food": "Food",
    "family": "Family",
    "civic": "Public holiday",
}

# Public holidays that are worth a sentence, because "the offices are shut" is
# not the only thing a reader wants to know about them.
HOLIDAY_NOTES = {
    "New Year's Day": "Government offices, banks and most businesses closed.",
    "Good Friday": "Offices and banks closed; heavy traffic out of Nairobi on the Thursday evening.",
    "Easter Monday": "Offices and banks closed.",
    "Labour Day": "Workers' day. Offices closed; the main rally is usually at Uhuru Gardens or Nyayo Stadium.",
    "Madaraka Day": "Marks self-rule in 1963. National celebrations, with the venue rotating between counties.",
    "Mazingira Day": "Environment day, with tree planting. Formerly Utamaduni, Huduma and Moi Day.",
    "Mashujaa Day": "Heroes' Day. Offices closed.",
    "Jamhuri Day": "Independence and the republic. Offices closed, national celebrations.",
    "Christmas Day": "Much of Nairobi empties as people travel upcountry for the holidays.",
    "Utamaduni Day": "Culture day, on 26 December. Formerly Boxing Day.",
    "Idd-ul-Fitr": "The end of Ramadan. The date depends on the moon and is confirmed by gazette notice.",
}


def event_uid(title: str, starts: date) -> str:
    """
    The event's identity in a calendar, the same in the feed and in a file
    made from one card - so adding an event twice, or subscribing after
    adding one, updates it rather than leaving two copies.

    Spelled exactly as the browser spelled it before 2026-12 (lower case,
    then decomposed, then anything not a-z or 0-9 becomes a hyphen), so the
    events readers already added keep their identity too.
    """
    slug = re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFD", str(title).lower())).strip("-")
    return f"{slug}-{starts.isoformat()}@allaboutnairobi.com"


# Drawn by scripts/build_event_art.py: three for each kind of event, and one
# every public holiday shares.
ART = "/staticimages/events/art"
ART_EACH = 3
# The three for culture show a thing each: a microphone, a picture, a dress. The
# event's name decides, and what it does not decide is a show.
CULTURE_ART = ((r"fashion|style|runway|design(er)? ?wear", 2), (r"\b(art|arts|design|exhibition|gallery|museum|photo\w*|film)\b", 1))
HOLIDAY_ART = f"{ART}/public-holiday.svg"

# How many events the banner at the top of /events is given. It shows five;
# the rest move up as the reader's clock passes the first ones.
STAGE = 8
STAGE_SHOWN = 5


def anchor(event: dict) -> str:
    """The event's id on the page, and so its link: /events#nairobi-fashion-week-2027-02-03."""
    if event.get("uid"):
        return event["uid"].split("@")[0]
    return "yearly-" + re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFD", str(event.get("title", "")).lower())).strip("-")


def guide_is_out(uri: str) -> bool:
    """Whether a page may be linked to: a guide with a later publish_on may not."""
    return not uri.startswith("guides/") or is_released(uri)


def _as_date(value) -> date | None:
    """YAML gives us a date for `2026-08-17`; anything else is not a date."""
    return value if isinstance(value, date) else None


class EventsProcessor(ContextProcessor):
    def process(self, context: Context, changed_files: set[Path] | None = None) -> None:
        today = build_date()
        horizon = today + timedelta(days=HORIZON_DAYS)

        curated, meta = self._read_curated()
        dated, annual, past = self._split(curated, today)
        add_addresses([*dated, *annual, *past], RESERVED)
        for event in annual:
            event["next_year"] = next_year(event, today)
        for event in [*dated, *past]:
            event["clock"] = clock(event)
            event["lowest"] = lowest_price(event)
            # One night that ends after midnight is one night, not two days.
            event["is_multi_day"] = event["ends"] != event["starts"] and not event["clock"]["night"]
        dated.extend(self._public_holidays(today, horizon))
        dated.sort(key=lambda e: (e["starts"], e["title"]))
        self._add_pictures([e for e in dated if not e["computed"]] + annual)
        self._add_pictures(past)
        for event in dated:
            if event["computed"]:
                event["pic"] = {"kind": "holiday", "card": HOLIDAY_ART}

        holidays = [e for e in dated if e["computed"]]
        listed = [e for e in dated if not e["computed"]]
        context["EVENTS"] = {
            "dated": dated,
            # Finished, newest first: each keeps its page, off the calendar.
            "past": past,
            # The pages by day, month and kind (extensions/event_pages.py).
            "pages": list_pages(listed, past, annual, holidays, today, guide_is_out),
            # When the listings last changed, for the pages' `lastmod`.
            "updated": max((e["last_verified"] for e in [*listed, *annual] if _as_date(e.get("last_verified"))), default=None),
            "stage": self._stage(dated, today),
            "holidays": holidays,
            "annual": annual,
            "months": self._by_month(listed),
            "categories": self._categories_present(dated + annual),
            "meta": meta,
            "generated_for": today,
        }

        logger.info(
            "Events: %d upcoming dated, %d annual fixtures without a date",
            len(dated),
            len(annual),
        )

    # -- sources ------------------------------------------------------------

    def _read_curated(self) -> tuple[list[dict], dict]:
        # Deliberately not "events.yaml": a content file whose stem matches a
        # template stem gets rendered BY that template, so content/events.yaml
        # and templates/events.html.jinja would collide and fail the build.
        # The map dodges the same trap by calling its data map-summary.yaml.
        path = config.content_path / "events-calendar.yaml"
        try:
            loaded = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        except (OSError, yaml.YAMLError) as error:
            # An unreadable events file must not take the site down with it.
            logger.warning("events-calendar.yaml unreadable (%s); listing holidays only", error)
            return [], {}
        return list(loaded.get("events") or []), dict(loaded.get("meta") or {})

    def _split(self, curated: list[dict], today: date) -> tuple[list[dict], list[dict], list[dict]]:
        """Dated events that have not finished, undated annual fixtures, and what is over."""
        dated: list[dict] = []
        annual: list[dict] = []
        past: list[dict] = []

        for raw in curated:
            event = dict(raw)
            event.setdefault("category", "culture")
            event["category_label"] = CATEGORIES.get(event["category"], "Event")

            # An organiser's poster, committed beside the calendar when their
            # event was approved. A path to a file this site does not hold is
            # dropped, loudly, rather than drawn as a broken picture.
            image = event.get("image")
            if image and not (config.templates_path / str(image).lstrip("/")).is_file():
                logger.warning("Event %r names a poster the site does not hold (%s); left out",
                               event.get("title"), image)
                event.pop("image")

            starts = _as_date(event.get("starts"))
            if starts is None:
                # No date at all. Only legitimate for an annual fixture; an
                # undated one-off is a mistake worth seeing in the build log.
                if event.get("annual"):
                    annual.append(event)
                else:
                    logger.warning("Event %r has no date and is not annual; skipped",
                                   event.get("title"))
                continue

            ends = _as_date(event.get("ends")) or starts
            event["starts"], event["ends"] = starts, ends
            event["computed"] = False
            event["finished"] = ends < today
            event["uid"] = event_uid(event.get("title", ""), starts)
            # Over: off the calendar by itself, though its page stays up for
            # the links people sent each other.
            (past if event["finished"] else dated).append(event)

        past.sort(key=lambda e: (e["starts"], e["title"]), reverse=True)
        return dated, annual, past

    def _public_holidays(self, today: date, horizon: date) -> list[dict]:
        """The civic calendar, generated rather than typed."""
        years = range(today.year, horizon.year + 1)
        events = []

        for holiday_date, name in sorted(get_public_holidays(years).items()):
            if not today <= holiday_date <= horizon:
                continue
            events.append({
                "title": name,
                "starts": holiday_date,
                "ends": holiday_date,
                "is_multi_day": False,
                "category": "civic",
                "category_label": CATEGORIES["civic"],
                "area": "Nationwide",
                # No note rather than a filler one: "A statutory public holiday"
                # repeated the card's own tag and cost every card a line.
                "description": HOLIDAY_NOTES.get(name.replace(" (estimated)", "")),
                "card_note": HOLIDAY_NOTES.get(name.replace(" (estimated)", "")),
                "computed": True,
                "uid": event_uid(name.replace(" (estimated)", ""), holiday_date),
            })

        return events

    # -- pictures -----------------------------------------------------------

    @staticmethod
    def _add_pictures(events: list[dict]) -> None:
        """
        The organiser's picture where there is one, the site's own artwork
        where there is not. Which of a kind's three is decided by the name, so
        an event keeps its artwork from build to build, moved on by one when
        the card before it has the same.
        """
        last = None
        for event in events:
            event["anchor"] = anchor(event)
            if event.get("image"):
                event["pic"] = picture(config.templates_path / str(event["image"]).lstrip("/"))
                last = None
                continue
            if event["category"] == "civic":
                event["pic"] = {"kind": "holiday", "card": HOLIDAY_ART}
                continue
            title = str(event.get("title"))
            pick = zlib.crc32(title.encode()) % ART_EACH
            if event["category"] == "culture":
                pick = next((n for words, n in CULTURE_ART if re.search(words, title.lower())), 0)
            elif (event["category"], pick) == last:
                pick = (pick + 1) % ART_EACH
            last = (event["category"], pick)
            card = f"{ART}/{event['category']}-{pick + 1}.svg"
            # The banner reads the last four, for an event with no poster.
            event["pic"] = {"kind": "art", "card": card, "fit": card, "tiny": card, "fit_w": 400, "fit_h": 500}

    @staticmethod
    def _stage(dated: list[dict], today: date) -> list[dict]:
        """
        The banner: the soonest events with a picture of their own. One that has
        been running for days waits behind those starting today, and the same
        show on two dates is there once. Until enough of them have a picture,
        the banner takes the soonest of all, with our artwork.
        """
        pictured = {e["title"] for e in dated if e["pic"]["kind"] == "picture"}
        enough = len(pictured) >= STAGE_SHOWN
        seen: set[str] = set()
        chosen = []
        for event in sorted(dated, key=lambda e: (max(e["starts"], today), e["starts"] < today, e["starts"])):
            if event["computed"] or event["title"] in seen or (enough and event["pic"]["kind"] != "picture"):
                continue
            seen.add(event["title"])
            chosen.append(event)
        return chosen[:STAGE]

    # -- shaping ------------------------------------------------------------

    def _by_month(self, dated: list[dict]) -> list[dict]:
        """Group in date order, so the page can print one heading per month."""
        months: list[dict] = []
        for event in dated:
            key = (event["starts"].year, event["starts"].month)
            if not months or months[-1]["key"] != key:
                months.append({
                    "key": key,
                    "label": event["starts"].strftime("%B %Y"),
                    "events": [],
                })
            months[-1]["events"].append(event)
        return months

    def _categories_present(self, events: list[dict]) -> list[dict]:
        """Only offer a filter for a category that actually has something in it."""
        present = {e.get("category") for e in events}
        return [
            {"slug": slug, "label": label}
            for slug, label in CATEGORIES.items()
            if slug in present
        ]
