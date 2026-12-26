"""
The events calendar as a feed a reader's own calendar can subscribe to.

Two files, both iCalendar (RFC 5545):

  /calendar/events.ics                  every dated event on /events
  /calendar/events-and-holidays.ics     the same, with Kenya's public holidays

A reader subscribes once - Google Calendar's "From URL", Apple's webcal://,
Outlook's "Subscribe from web" - and their calendar asks for the file again
on its own schedule. The daily deploy hook rebuilds it, so a new event appears
and a cancelled one goes without the reader doing anything. That is why the
"add every event" button subscribes rather than downloads: a one-off file of
today's events is wrong by tomorrow. (It is offered as well, for anyone who
does not want a subscription, and is this same file.)

What goes in follows the page exactly, from the same EVENTS context: dated
events that have not finished. The yearly fixtures with no announced date are
left out, for the reason they have no date on the page.

Every event is all-day. The calendar's `time` is free text ("7pm and 9pm",
"From 4pm") and turning it into a start time would be guessing; it goes in
the description instead, as it does in a file made from one card.

`UID` is `event_uid()` from the events processor, which events-filter.mjs's
single-event file also uses (as the card's data-uid): subscribe after adding
one event, and the calendar sees the same event, not two.

No alarms here. A subscribed calendar that rings for every festival in Nairobi
would be unsubscribed by the end of the week; Apple strips them by default
anyway. The single-event file carries one, because that reader asked for it.
"""

import logging
from datetime import date
from pathlib import Path

from ursus.config import config
from ursus.context_processors import Context
from ursus.renderers import Renderer

logger = logging.getLogger(__name__)

FEEDS = {
    Path("calendar/events.ics"): False,
    Path("calendar/events-and-holidays.ics"): True,
}


def ics_text(value) -> str:
    """Escape a value for an iCalendar text property (RFC 5545 3.3.11)."""
    return (
        str(value)
        .replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
    )


def fold(line: str) -> str:
    """
    Fold at 75 octets, as the format asks, never inside a character: a
    dash is three bytes and é two, so the line is cut by its UTF-8 length.
    """
    out, current, size = [], "", 0
    for char in line:
        width = len(char.encode("utf-8"))
        limit = 75 if not out else 74  # a continuation line starts with a space
        if size + width > limit:
            out.append(current)
            current, size = "", 0
        current += char
        size += width
    out.append(current)
    return "\r\n ".join(out)


def compact(day: date) -> str:
    return day.strftime("%Y%m%d")


def _description(event: dict, origin: str) -> str:
    parts = []
    if event.get("description"):
        parts.append(" ".join(str(event["description"]).split()))
    if event.get("time"):
        parts.append(f"Time: {event['time']}")
    if event.get("organiser"):
        parts.append(f"Organiser: {event['organiser']}")
    if event.get("url"):
        parts.append(f"More: {event['url']}")
    parts.append(f"Check the organiser's own page before travelling: dates in Nairobi move. {origin}{event.get('path') or '/events'}")
    return "\n\n".join(parts)


def vevent(event: dict, origin: str, stamp: str) -> list[str]:
    after = date.fromordinal(event["ends"].toordinal() + 1)  # DTEND is exclusive
    place = event.get("venue") or event.get("area")
    lines = [
        "BEGIN:VEVENT",
        f"UID:{event['uid']}",
        f"DTSTAMP:{stamp}",
        f"DTSTART;VALUE=DATE:{compact(event['starts'])}",
        f"DTEND;VALUE=DATE:{compact(after)}",
        f"SUMMARY:{ics_text(event['title'])}",
    ]
    if place:
        lines.append(f"LOCATION:{ics_text(place)}")
    lines.append(f"DESCRIPTION:{ics_text(_description(event, origin))}")
    if event.get("url"):
        lines.append(f"URL:{event['url']}")
    lines.append(f"CATEGORIES:{ics_text(event.get('category_label') or 'Event')}")
    # Free, not busy: a festival in the calendar should not block the day.
    lines.append("TRANSP:TRANSPARENT")
    lines.append("END:VEVENT")
    return lines


def calendar(events: list[dict], name: str, about: str, origin: str, stamp: str) -> str:
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//All About Nairobi//Events//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{ics_text(name)}",
        f"X-WR-CALDESC:{ics_text(about)}",
        "X-WR-TIMEZONE:Africa/Nairobi",
        # How often a subscribed calendar should ask again. Most clients pick
        # their own interval whatever this says; the ones that read it get a
        # day, which is how often the site rebuilds.
        "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
        "X-PUBLISHED-TTL:PT12H",
    ]
    for event in events:
        lines.extend(vevent(event, origin, stamp))
    lines.append("END:VCALENDAR")
    return "\r\n".join(fold(line) for line in lines) + "\r\n"


class CalendarFeedRenderer(Renderer):
    def get_files_to_render(self, context: Context) -> set[Path]:
        return set()

    def render(self, context: Context, changed_files: set[Path] | None = None) -> set[Path]:
        events = context.get("EVENTS")
        if not events:
            logger.warning("No EVENTS context; skipping the calendar feeds")
            return set()

        origin = context.get("CANONICAL_ORIGIN") or "https://www.allaboutnairobi.com"
        # The day the build ran for, not the clock's second: rebuilding twice
        # in a day should not make every subscribed calendar see a change.
        stamp = f"{compact(events['generated_for'])}T000000Z"

        written = set()
        for path, holidays in FEEDS.items():
            chosen = [e for e in events["dated"] if holidays or not e.get("computed")]
            name = "Nairobi events and holidays" if holidays else "Nairobi events"
            about = (
                "What is on in Nairobi, from allaboutnairobi.com/events"
                + (", with Kenya's public holidays" if holidays else "")
                + ". Updated every day."
            )
            target = config.output_path / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(calendar(chosen, name, about, origin, stamp).encode("utf-8"))
            written.add(path)
            logger.info("Generating %s with %d events", path, len(chosen))
        return written
