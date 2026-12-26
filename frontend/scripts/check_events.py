"""
Checks of the event pages: addresses, the times and prices read out of the
calendar's own words, the lists by day, month and kind, and that the admin
(api/_admin/events.mjs) spells an address exactly as the build does.

    python scripts/check_events.py        (or: mise check-events)
"""

import json
import re
import subprocess
import sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import yaml  # noqa: E402

from extensions.event_pages import (  # noqa: E402
    CLIMATE, MONTHS, RESERVED, add_addresses, address, area_of, clock, event_slug, fit, list_pages, lowest_price, meta_description, meta_title,
    next_year, weekend,
)

failures = 0


def check(label, ok, extra=""):
    global failures
    print(f"{'PASS' if ok else 'FAIL'}  {label}{'  ' + str(extra) if extra and not ok else ''}")
    failures += not ok


def at(time, starts=date(2026, 12, 27), ends=None):
    return clock({"starts": starts, "ends": ends or starts, "time": time})


NEXT = date(2026, 12, 28)
check("a stated hour is the start, in Nairobi's time", at("8pm")["start"] == "2026-12-27T20:00:00+03:00")
check("no hour, no time", at(None)["start"] == "2026-12-27" and at("Evening")["start"] == "2026-12-27")
check("past midnight ends the next day", at("10pm to 5am the next morning", ends=NEXT)["end"] == "2026-12-28T05:00:00+03:00")
check("and is one night", at("10pm to 5am the next morning", ends=NEXT)["night"] and at("7pm - 4am")["night"])
check("doors opening is not the show starting", at("Gates 8pm")["door"].endswith("T20:00:00+03:00") and at("Gates 8pm")["start"] == "2026-12-27")
check("two shows give no end", at("7pm and 9pm")["end"] is None and at(None)["end"] == "2026-12-27")
daily = at("10am - midnight daily", ends=date(2026, 12, 30))
check("daily hours do not become one long day", daily["end"] == "2026-12-30" and not daily["night"])
check("noon and midnight are hours", at("Noon to midnight")["start"].endswith("T12:00:00+03:00") and at("Noon to midnight")["end"] == "2026-12-28T00:00:00+03:00", at("Noon to midnight"))
check("12am is midnight, 12.30pm is not", at("12am")["start"].endswith("T00:00:00+03:00") and at("12.30pm")["start"].endswith("T12:30:00+03:00"))
check("a price is read with its currency", lowest_price({"price": "From KSh 1,200"}) == ("1200", "KES") and lowest_price({"price": "$50 to $200"}) == ("50", "USD"))
check("words are not a price", lowest_price({"price": "Ticketed"}) is None and lowest_price({}) is None)
check("free is free", lowest_price({"price": "Free"}) == ("0", "KES"))
check("Karen is not found inside another word", area_of({"venue": "Karendi Hall"}) is None and area_of({"venue": "The Hub Karen"})["name"] == "Karen")
check("the Hub on Ngong Road is in Nairobi, the rally is not", address({"venue": "Racecourse, Ngong Road"})["town"] == "Nairobi" and address({"venue": "Stages around Naivasha", "area": "Naivasha"})["region"] == "Nakuru County")
check("Thika Superhighway is in Nairobi, Kikuyu is not", address({"venue": "Garden City Mall, Thika Superhighway"})["town"] == "Nairobi" and address({"venue": "Alliance High School", "area": "Kikuyu"})["region"] == "Kiambu County")
check("a weekend runs from Friday", weekend(date(2026, 12, 23)) == (date(2026, 12, 25), date(2026, 12, 27)))
check("and on a Sunday is that Sunday", weekend(date(2026, 12, 27)) == (date(2026, 12, 27), date(2026, 12, 27)))
check("an August fixture is next year's by December", next_year({"when": "August into September"}, date(2026, 12, 25)) == 2027)
check("one with no month named is next year's from July", next_year({"when": "Usually early in the year"}, date(2026, 12, 25)) == 2027)
check("an apostrophe leaves no gap", event_slug({"title": "New Year's Eve", "starts": date(2026, 12, 31)}) == "new-years-eve-december-2026")
check("fit cuts at a word", fit(["one two three four"], 10) == "one two…")

# The real calendar, every day for a year: no page may come out twice or broken.
raw = yaml.safe_load((ROOT / "content" / "events-calendar.yaml").read_text(encoding="utf-8"))["events"]


def calendar(today):
    dated, past, annual = [], [], []
    for item in raw:
        e = dict(item)
        if not e.get("starts"):
            annual.append({**e, "next_year": next_year(e, today)})
            continue
        e["ends"] = e.get("ends") or e["starts"]
        e["clock"], e["lowest"], e["finished"] = clock(e), lowest_price(e), e["ends"] < today
        (past if e["finished"] else dated).append(e)
    dated.sort(key=lambda e: (e["starts"], e["title"]))
    add_addresses([*dated, *annual, *past], RESERVED)
    return dated, past, annual


LISTS = 20  # three by date, twelve months, five kinds
addresses, bad = set(), []
for step in range(0, 366):
    today = date(2026, 12, 1) + timedelta(days=step)
    dated, past, annual = calendar(today)
    addresses.add(tuple(sorted(e["path"] for e in [*dated, *past, *annual])))
    pages = list_pages(dated, past, annual, [], today)
    if len({p["path"] for p in pages}) != LISTS or any(len(p["description"]) > 158 or not 20 < len(p["title"]) <= 60 for p in pages):
        bad.append(today)
    for p in pages:
        shown = [e["path"] for s in p["sections"] for e in s["events"]]
        if len(shown) != len(set(shown)):
            bad.append((today, p["slug"], "twice"))
check("twenty lists every day of a year, none showing an event twice", not bad, bad[:3])
check("an address does not change as the days pass", len(addresses) == 1)

dated, past, annual = calendar(date(2026, 12, 25))
every = [*dated, *past, *annual]
check("titles and descriptions fit a search result", all(len(meta_title(e)) <= 60 and len(meta_description(e)) <= 158 for e in every),
      [meta_title(e) for e in every if len(meta_title(e)) > 60])
check("no event is squeezed to nothing", all(len(e["slug"]) > 5 for e in every))

table = (ROOT / "content" / "guides" / "weather-in-nairobi.md").read_text(encoding="utf-8")
told = {MONTHS.index(m) + 1: {"low": int(low), "high": int(high), "days": int(days)}
        for m, low, high, days in re.findall(r"^\| (\w+) \| (\d+)°C \| (\d+)°C \| \d+ mm \| (\d+) \|", table, re.M)}
check("the weather agrees with the weather guide", told == CLIMATE, told)

node = subprocess.run(["node", "--input-type=module", "-e", """
import { readFileSync } from 'node:fs';
import { eventSlug, keepAddress, parseEvents, applyChange } from './api/_admin/events.mjs';
const text = readFileSync('content/events-calendar.yaml', 'utf8');
const events = parseEvents(text).blocks.map((b) => b.event);
const e = { title: 'Jazz Festival 2026', starts: '2026-12-26', venue: 'x' };
const change = (more) => keepAddress(e, { ...e, ...more });
const i = events.findIndex((x) => x.starts);
const edited = parseEvents(applyChange(text, { action: 'edit', index: i, event: { ...events[i], slug: '', title: events[i].title + ' Again' } })).blocks[i].event;
console.log(JSON.stringify({ slugs: events.map(eventSlug), same: change({ venue: 'y' }), title: change({ title: 'Jazz Fest' }), slipped: change({ starts: '2027-01-09' }),
	nextYear: change({ title: 'Jazz Festival 2027', starts: '2027-12-26' }), yearly: keepAddress({ title: 'Design Week' }, { title: 'Design Week', starts: '2027-08-20' }),
	kept: edited.slug === eventSlug(events[i]) }));
"""], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
if node.returncode:
    check("the admin's half runs", False, node.stderr[-600:])
else:
    js = json.loads(node.stdout)
    mine = [event_slug(e) for e in raw]
    check("the admin spells every address as the build does", js["slugs"] == mine, [p for p in zip(js["slugs"], mine) if p[0] != p[1]][:4])
    check("an edit that moves nothing writes nothing", js["same"] == "")
    check("a new title keeps the address", js["title"] == "jazz-festival-december-2026")
    check("so does a date that slips", js["slipped"] == "jazz-festival-december-2026")
    check("next year's edition gets its own", js["nextYear"] == "")
    check("a yearly event keeps its address once dated", js["yearly"] == "design-week")
    check("and the kept address is written into the calendar", js["kept"])

print(f"\n{failures} failed." if failures else "\nAll event checks passed.")
sys.exit(1 if failures else 0)
