"""
Every event's own page, and the pages that gather them by day, month and kind.

Until 2026-12-26 the whole calendar was one address, /events. Google wants one
page for one event before it will show it as an event, and a search for an
event's name, for "this weekend" or for "January" had nothing here to land on;
the listing sites above us had a page for each. So the build now makes:

  /events/<name>-<month>-<year>   one event (yearly ones: /events/<name>)
  /events/today, /events/this-weekend
  /events/january ... /events/december   permanent, never with a year in the
                                         address, so each keeps its standing
  /events/concerts, /events/arts-and-culture, /events/food-and-drink,
  /events/sport, /events/business-and-tech
  /events/new-years-eve

This module decides addresses, times, prices, titles and what each page holds.
It is pure: renderers/event_pages.py writes the pages, from
templates/events/_event.html.jinja and _list.html.jinja.

A page about something that has finished stays up, for the links people sent
each other, and is noindex from the next build.
"""

import logging
import re
import unicodedata
from datetime import date, timedelta

logger = logging.getLogger(__name__)

MONTHS = ["January", "February", "March", "April", "May", "June", "July",
          "August", "September", "October", "November", "December"]


def plain(text) -> str:
    """Lower case, with accents folded: "Atalé" is "atale"."""
    folded = unicodedata.normalize("NFKD", str(text).lower())
    return "".join(c for c in folded if not unicodedata.combining(c))


# --- addresses ------------------------------------------------------------------------

SLUG_MAX = 50


def event_slug(event: dict) -> str:
    """
    The event's address. api/_admin/events.mjs spells this the same way
    (slugOf), so an edit there that would move a page writes the old address
    into the calendar as `slug:` instead; scripts/check_events.py compares them.

    The month is in it and the day is not: dates slip by a day more often than
    by a month, and a page that moves loses whatever pointed at it.
    """
    if event.get("slug"):
        return str(event["slug"])
    # "New Year's Eve" is new-years-eve, not new-year-s-eve.
    slug = re.sub(r"[^a-z0-9]+", "-", re.sub("['’]", "", plain(event["title"]))).strip("-")
    starts = event.get("starts")
    if starts:
        slug = re.sub(rf"-{starts.year}(?=-|$)", "", slug)
    if len(slug) > SLUG_MAX:
        slug = slug[:SLUG_MAX + 1].rsplit("-", 1)[0]
    return f"{slug}-{MONTHS[starts.month - 1].lower()}-{starts.year}" if starts else slug


# Events with a page of their own elsewhere on the site. A yearly one with no
# date leads there and gets no page here: two of our pages about one thing
# would only compete with each other. A dated edition gets a page, which links
# there. Written as it is linked, without a leading slash.
GUIDES = {"afcon": "afcon"}


def guide_for(event: dict) -> str | None:
    name = event_slug(event)
    return next((guide for start, guide in GUIDES.items() if name.startswith(start)), None)


def add_addresses(events: list[dict], reserved: set[str]) -> None:
    """Give each its slug and path. Two of one name in one month: the later adds its day."""
    taken = set(reserved)
    for event in sorted(events, key=lambda e: (e.get("starts") or date.max, str(e["title"]))):
        slug = event_slug(event)
        if slug in taken and event.get("starts"):
            slug = f"{slug}-{event['starts'].day}"
        # The same event listed twice: a second page is untidy, a failed build
        # would stop every other page.
        first, copy = slug, 2
        while slug in taken:
            slug, copy = f"{first}-{copy}", copy + 1
        if copy > 2:
            logger.warning("Two events called %s on one day: the second is /events/%s", event["title"], slug)
        taken.add(slug)
        event["guide"] = guide_for(event)
        event["slug"] = slug
        event["path"] = f"/{event['guide']}" if event["guide"] and not event.get("starts") else f"/events/{slug}"


# --- times and prices, read from the calendar's own words -------------------------------

_TIME = r"(?:(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm)|(noon)|(midnight))"


def _hour(match: tuple) -> tuple[int, int]:
    hour, minute, half, noon, midnight = match
    if noon:
        return 12, 0
    if midnight:
        return 0, 0
    return int(hour) % 12 + (12 if half == "pm" else 0), int(minute or 0)


def clock(event: dict) -> dict:
    """
    When it starts and ends, for the Event markup, as Google asks for it: a
    time only where the listing states one, otherwise the date alone. Never
    midnight by default. Nairobi is three hours ahead of UTC all year.

    `night` is true for one night that runs past midnight, which is one event
    on one date however the calendar spells its end.
    """
    starts, ends = event["starts"], event["ends"]
    said = str(event.get("time") or "").lower()
    found = [_hour(m) for m in re.findall(_TIME, said)]
    ranged = re.search(_TIME + r"\s*(?:to|till|until|-|–)\s*" + _TIME, said) and "daily" not in said
    overnight = "next morning" in said or (bool(ranged) and found[1] <= found[0])
    night = overnight and (ends - starts).days <= 1
    one_day = starts == ends or night

    def at(day: date, time: tuple[int, int]) -> str:
        return f"{day.isoformat()}T{time[0]:02d}:{time[1]:02d}:00+03:00"

    out = {"start": starts.isoformat(), "end": ends.isoformat(), "door": None, "night": night}
    if found and re.match(r"\s*(?:gates|doors)", said):
        # Doors opening is not the show starting, and no time is given for that.
        out["door"] = at(starts, found[0])
    elif found:
        out["start"] = at(starts, found[0])
    if ranged and one_day:
        out["end"] = at(starts + timedelta(days=1) if overnight else starts, found[1])
    elif one_day and "T" in out["start"]:
        # A bare date is read as midnight, which would end it before it began.
        out["end"] = None
    return out


_CURRENCY = {"ksh": "KES", "kes": "KES", "usd": "USD", "$": "USD", "us$": "USD",
             "gbp": "GBP", "£": "GBP", "eur": "EUR", "€": "EUR"}


def lowest_price(event: dict) -> tuple[str, str] | None:
    """(amount, currency) when the listing gives a figure. The first is the lowest."""
    said = str(event.get("price") or "").lower().strip()
    if said in ("free", "free entry"):
        return "0", "KES"
    found = re.search(r"(ksh|kes|us\$|usd|gbp|eur|\$|£|€)\.?\s*(\d[\d,]*(?:\.\d{1,2})?)", said)
    return (found.group(2).replace(",", ""), _CURRENCY[found.group(1)]) if found else None


# --- where -------------------------------------------------------------------------------

# What the calendar calls a place, what to call it, our page about it and what
# that page is, and where to stay. First match wins, so the narrower names come
# first. Matched on whole words. A guide with a later publish_on is left off
# until its day (renderers/event_pages.py).
STAY = "guides/where-to-stay-in-nairobi"
LIVING = "What the area is like"
AREAS = [
    (r"naivasha", "Naivasha, about two hours from Nairobi by road", "guides/lake-naivasha-from-nairobi", "Getting there and where to stay", None),
    (r"talanta|raila odinga international", "the Talanta area, off Ngong Road", "guides/afcon-2027-stadiums-in-nairobi", "Getting to the stadium", STAY),
    (r"kasarani", "Kasarani, off the Thika Superhighway", "guides/living-in-kasarani-and-mwiki", LIVING, STAY),
    (r"westlands|sarit|parklands road|mpaka road", "Westlands", "guides/living-in-westlands", LIVING, STAY),
    (r"gigiri|village market", "Gigiri", "guides/living-in-runda-gigiri-and-muthaiga", LIVING, STAY),
    (r"upper hill", "Upper Hill", "guides/living-in-upper-hill", LIVING, STAY),
    (r"lavington|kileleshwa", "Lavington and Kileleshwa", "guides/living-in-lavington-and-kileleshwa", LIVING, STAY),
    (r"karen", "Karen", "guides/living-in-karen-and-langata", LIVING, STAY),
    (r"lang.?ata|carnivore|uhuru gardens", "Langata", "guides/living-in-karen-and-langata", LIVING, STAY),
    (r"kilimani|yaya", "Kilimani", "guides/living-in-kilimani", LIVING, STAY),
    (r"city centre|cbd|uhuru park|kicc", "the city centre", "guides/living-in-the-nairobi-cbd", LIVING, STAY),
    (r"ngong road|ngong racecourse|jamhuri", "the Ngong Road side of the city", None, None, STAY),
]


def area_of(event: dict) -> dict | None:
    text = plain(f"{event.get('area') or ''} {event.get('venue') or ''}")
    for pattern, name, guide, label, hotels in AREAS:
        if re.search(rf"\b(?:{pattern})\b", text):
            return {"name": name, "guide": guide, "guide_label": label, "hotels": hotels}
    return None


# Places outside the city that the calendar covers, and the county each is in.
TOWNS = {"Naivasha": "Nakuru County", "Kajiado": "Kajiado County", "Lukenya": "Machakos County", "Kijabe": "Kiambu County",
         "Kikuyu": "Kiambu County", "Ruiru": "Kiambu County", "Thika": "Kiambu County", "Limuru": "Kiambu County", "Kiambu": "Kiambu County",
         "Machakos": "Machakos County", "Athi River": "Machakos County"}


def address(event: dict) -> dict:
    """The venue's name, the street and quarter the calendar gives, and the town."""
    parts = [p.strip() for p in str(event.get("venue") or event.get("area") or "Nairobi").split(",")]
    said = parts[1:] + [p.strip() for p in str(event.get("area") or "").split(",")]
    town = next((t for t in TOWNS if re.search(rf"\b{t}\b(?! Road| Superhighway)", ", ".join(parts + said))), "Nairobi")
    rest = [p for p in dict.fromkeys(said) if p and p not in (parts[0], town) and p.lower() not in ("nairobi", "kenya")]
    return {"name": parts[0], "street": ", ".join(rest), "town": town, "region": TOWNS.get(town, "Nairobi")}


# --- words --------------------------------------------------------------------------------

def day_words(day: date, year: bool = True) -> str:
    return f"{day:%A} {day.day} {day:%B}" + (f" {day.year}" if year else "")


def when_words(event: dict, short: bool = False) -> str:
    starts, ends = event["starts"], event["ends"]
    if starts == ends or event["clock"]["night"]:
        return f"{starts.day} {starts:%B %Y}" if short else day_words(starts)
    if (starts.year, starts.month) == (ends.year, ends.month):
        return f"{starts.day}-{ends.day} {ends:%B %Y}" if short else f"{starts:%A} {starts.day} to {day_words(ends)}"
    first = f"{starts.day} {starts:%B}" + (f" {starts.year}" if starts.year != ends.year else "")
    return f"{first} to {ends.day} {ends:%B %Y}"


# As every other page on the site: a longer title is cut in a search result.
TITLE_MAX = 60


def fit(choices: list[str], limit: int) -> str:
    """The first that fits, else the last, cut at a word."""
    for choice in choices:
        if len(choice) <= limit:
            return choice
    return choices[-1][:limit - 1].rsplit(" ", 1)[0].rstrip(",.:;- ") + "…"


def meta_title(event: dict) -> str:
    title = str(event["title"])
    if not event.get("starts"):
        return fit([f"{title} {event['next_year']}: when is it, and where?", f"When is {title}?", title], TITLE_MAX)
    # The name often carries the year already.
    when = when_words(event, short=True)
    bare = when.removesuffix(f" {event['starts'].year}") if str(event["starts"].year) in title else when
    venue = address(event)["name"]
    return fit([f"{title}: {bare}, {venue}", f"{title}: {bare}, Nairobi", f"{title}: {bare}", title], TITLE_MAX)


def meta_description(event: dict) -> str:
    title = str(event["title"])
    if not event.get("starts"):
        return fit([
            f"{title}: {event['when'][:1].lower() + event['when'][1:]}, {event.get('venue') or event.get('area') or 'Nairobi'}. What it is, when it is held, and where new dates are announced.",
            f"{title}: what it is, when it is held, and where new dates are announced.",
        ], 158)
    place = address(event)["name"]
    lead = f"{title}: {when_words(event)}, {place}"
    time = f", {event['time']}" if event.get("time") else ""
    price = f" {event['price']}." if event.get("price") else ""
    return fit([
        f"{lead}{time}.{price} Tickets, directions and what else is on in Nairobi.",
        f"{lead}{time}.{price} Tickets and directions.",
        f"{lead}{time}.",
        f"{lead}.",
    ], 158)


# --- the pages that gather events ------------------------------------------------------------

KINDS = [
    {
        "slug": "concerts", "categories": ("music",), "label": "Concerts and parties",
        "h1": "Concerts and parties in Nairobi",
        "title": "Concerts in Nairobi: upcoming shows, dates and tickets",
        "lede": "Every concert, festival and DJ night in our calendar, soonest first.",
        "links": [("guides/live-music-in-nairobi", "Live music in Nairobi, any week"),
                  ("guides/nightlife-in-nairobi", "Nightlife in Nairobi"),
                  ("guides/ride-hailing-and-delivery-apps-in-nairobi", "Getting home: ride-hailing apps")],
    },
    {
        "slug": "arts-and-culture", "categories": ("culture",), "label": "Arts and theatre",
        "h1": "Theatre, fashion and art in Nairobi",
        "title": "Theatre, comedy, fashion and art events in Nairobi",
        "lede": "Plays, comedy, fashion, design and festivals in our calendar, soonest first.",
        "links": [("guides/festivals-and-events-in-nairobi", "Festivals and events, through the year"),
                  ("guides/cinemas-and-theatre-in-nairobi", "Cinemas and theatres in Nairobi"),
                  ("guides/things-to-do-in-nairobi", "Things to do in Nairobi")],
    },
    {
        "slug": "sport", "categories": ("sport",), "label": "Races and sport",
        "h1": "Races and sport in Nairobi",
        "title": "Runs, marathons, matches and sports events in Nairobi",
        "lede": "Runs to enter and matches to watch, soonest first.",
        "links": [("guides/running-in-nairobi", "Running in Nairobi: routes, clubs and races"),
                  ("afcon", "AFCON 2027 in Nairobi"),
                  ("guides/golf-in-nairobi", "Golf in Nairobi")],
    },
    {
        "slug": "business-and-tech", "categories": ("business", "tech"), "label": "Trade fairs and tech",
        "h1": "Trade fairs, conferences and tech events in Nairobi",
        "title": "Trade fairs, conferences and tech events in Nairobi",
        "lede": "Exhibitions, summits and conferences in our calendar, soonest first. Many are free for the trade if you register before the day.",
        "links": [("guides/where-to-stay-in-nairobi", "Where to stay in Nairobi"),
                  ("guides/ride-hailing-and-delivery-apps-in-nairobi", "Ride-hailing in Nairobi")],
    },
    {
        "slug": "food-and-drink", "categories": ("food",), "label": "Food and drink",
        "h1": "Food and drink events in Nairobi",
        "title": "Food festivals, tastings and dinners in Nairobi",
        "lede": "Food festivals, tastings and dinners in our calendar, soonest first.",
        "links": [("guides/kenyan-food-and-eating-out", "Kenyan food and eating out"),
                  ("guides/street-food-in-nairobi", "Street food in Nairobi"),
                  ("seasons", "What is in season, month by month")],
    },
]

# What each month is like for going out. No dates that move, no figures: those
# come from the calendar, the holidays and the climate normals beside it.
MONTH_NOTES = {
    1: "The year starts slowly. Many people are only just back from upcountry or the coast, school fees are due, and the first big shows come later in the month. The weather is on your side: warm and mostly dry.",
    2: "Usually the warmest month and one of the driest, so outdoor events are a safe bet. Runs, trade fairs and Valentine's concerts share the weekends.",
    3: "Still warm, with the long rains usually arriving before the month is out. If you are paying for something outdoors late in March, ask what happens if it rains.",
    4: "Usually the wettest month. Easter often falls in it, and many people leave the city for the long weekend, so Nairobi itself is quieter and the roads out are not.",
    5: "The long rains ease towards the end of the month. Exhibitions and indoor shows fill the calendar while the ground dries.",
    6: "Madaraka Day opens the month on the 1st. The rain has mostly gone and it turns cool and grey: take a jacket to anything in the evening.",
    7: "The coldest month, often grey all day. It seldom rains, so outdoor events go ahead, but dress for an evening that feels far colder than the equator should.",
    8: "Dry and cool, with schools usually closed for part of the month, so there is more on for children and more traffic towards the parks and the coast.",
    9: "Dry and warming up, and a good month to be outdoors. The Nairobi International Trade Fair usually falls at the end of it or just after.",
    10: "Two public holidays fall in October, Mazingira Day and Mashujaa Day, and the city's biggest road race is usually run towards the end of the month. The short rains can start before it is over.",
    11: "The short rains are usually at their heaviest. The end-of-year concerts are announced about now, and the early tickets are usually the cheaper ones.",
    12: "Jamhuri Day on the 12th starts the festive season. Concerts and parties run until about Christmas, when much of Nairobi goes upcountry or to the coast; then the city fills again for New Year's Eve.",
}
MONTH_LINKS = {
    1: [("guides/running-in-nairobi", "Running in Nairobi")],
    3: [("guides/floods-and-the-rainy-season-in-nairobi", "Floods and the rainy season")],
    4: [("guides/weekend-getaways-from-nairobi", "Weekends away from Nairobi"), ("guides/floods-and-the-rainy-season-in-nairobi", "Floods and the rainy season")],
    6: [("afcon", "AFCON 2027 in Nairobi")],
    7: [("afcon", "AFCON 2027 in Nairobi")],
    8: [("guides/weekend-getaways-from-nairobi", "Weekends away from Nairobi")],
    10: [("guides/running-in-nairobi", "Running in Nairobi"), ("guides/public-holidays-in-kenya", "Public holidays and what closes")],
    11: [("guides/floods-and-the-rainy-season-in-nairobi", "Floods and the rainy season")],
    12: [("guides/christmas-and-new-year-in-nairobi", "Christmas and New Year in Nairobi")],
}

# Average low and high in Celsius and days with rain: the World Meteorological
# Organization's normals for Nairobi, from the Kenya Meteorological Department.
# The same table as guides/weather-in-nairobi.md; scripts/check_events.py
# compares the two.
CLIMATE = {
    month: {"low": low, "high": high, "days": days}
    for month, (low, high, days) in enumerate([
        (12, 25, 4), (12, 26, 5), (13, 26, 9), (14, 24, 16), (13, 23, 13), (11, 22, 5),
        (10, 21, 3), (10, 21, 4), (11, 24, 4), (13, 25, 7), (13, 23, 15), (13, 23, 8),
    ], 1)
}

RESERVED = {"submit", "today", "this-weekend", "new-years-eve"} | {m.lower() for m in MONTHS} | {k["slug"] for k in KINDS}


def yearly_months(event: dict) -> list[int]:
    """The months a yearly event's note names: "August into September" is 8 and 9."""
    said = str(event.get("when") or "")
    return [i for i, name in enumerate(MONTHS, 1) if re.search(rf"\b{name}\b", said)]


def next_year(event: dict, today: date) -> int:
    """
    The year its next edition falls in, going by the last month its note names.
    "Usually early in the year" names none: from July it is next year's.
    """
    months = yearly_months(event)
    return today.year + (1 if (max(months) if months else 6) < today.month else 0)


def weekend(today: date) -> tuple[date, date]:
    """Friday to Sunday; from Friday on, what is left of this one. As events-page.mjs has it."""
    start = today if today.weekday() >= 4 else today + timedelta(days=4 - today.weekday())
    return start, start + timedelta(days=6 - start.weekday())


def dates_words(start: date, end: date) -> str:
    if start == end:
        return f"{start.day} {start:%B}"
    if start.month == end.month:
        return f"{start.day}-{end.day} {end:%B}"
    return f"{start.day} {start:%B} - {end.day} {end:%B}"


def by_day(events: list[dict], days: list[date]) -> list[dict]:
    """Each event once, under the first of these days it is on."""
    left, out = list(events), []
    for day in days:
        there = [e for e in left if e["starts"] <= day <= e["ends"]]
        left = [e for e in left if e not in there]
        # What starts that day before what has been running for a fortnight.
        there.sort(key=lambda e: (e["starts"] != day, e["starts"], e["title"]))
        out.append({"day": day, "heading": day_words(day, year=False), "events": there})
    return out


def by_month(events: list[dict]) -> list[dict]:
    out: list[dict] = []
    for event in events:
        heading = f"{event['starts']:%B %Y}"
        if not out or out[-1]["heading"] != heading:
            out.append({"day": None, "heading": heading, "events": []})
        out[-1]["events"].append(event)
    return out


def count(n: int, word: str = "event") -> str:
    return f"{n} {word}" + ("" if n == 1 else "s")


def list_pages(dated: list[dict], past: list[dict], annual: list[dict], holidays: list[dict], today: date, live=lambda uri: True) -> list[dict]:
    """
    Every gathering page, in the order the links between them are drawn. `live`
    says whether a guide is out, so no page links to one before its day.
    """
    pages = []

    def page(slug, label, h1, title, description, lede, sections, **more):
        more["links"] = [(uri, words) for uri, words in more.get("links", []) if live(uri)]
        pages.append({
            "slug": slug, "path": f"/events/{slug}", "label": label, "h1": h1,
            "title": title, "description": fit([description], 158), "lede": lede,
            "sections": [s for s in sections if s["events"]],
            "past": [], "holidays": [], "annual": [], "note": None, "links": [], "month": None,
            "index": True, "group": "when", "weather": None, **more,
        })

    week = by_day(dated, [today + timedelta(days=i) for i in range(7)])
    n = sum(len(s["events"]) for s in week)
    page("today", "Today and this week", "Events in Nairobi today and this week",
         "Events in Nairobi today and this week",
         f"What is on in Nairobi today, tonight and over the next seven days: {count(n)}, with times, venues and ticket links. Updated every morning.",
         "What is on today, tonight and over the next seven days. Updated every morning.", week,
         links=[("guides/nightlife-in-nairobi", "Nightlife in Nairobi, any week"), ("guides/things-to-do-in-nairobi", "Things to do in Nairobi")])

    friday, sunday = weekend(today)
    after = sunday + timedelta(days=5)
    days = [friday + timedelta(days=i) for i in range((sunday - friday).days + 1)]
    days += [after + timedelta(days=i) for i in range(3)]
    both = by_day(dated, days)
    n = sum(len(s["events"]) for s in both if s["day"] <= sunday)
    page("this-weekend", "This weekend", "Events in Nairobi this weekend",
         f"Events in Nairobi this weekend, {dates_words(friday, sunday)}",
         f"What to do in Nairobi this weekend, {dates_words(friday, sunday)}: {count(n)}, from concerts and theatre to races and family days, with times and tickets.",
         "Friday to Sunday, day by day, and the weekend after it.", both,
         links=[("guides/things-to-do-in-nairobi", "Things to do in Nairobi any weekend"), ("guides/weekend-getaways-from-nairobi", "Weekends away from the city")])

    # From this month on, a year's worth. This month first.
    for step in range(12):
        number = (today.month - 1 + step) % 12 + 1
        year = today.year + (1 if number < today.month else 0)
        name = MONTHS[number - 1]
        there = [e for e in dated if (e["starts"].year, e["starts"].month) == (year, number)
                 or (step == 0 and e["starts"] < today and e["ends"] >= today)]
        gone = [e for e in past if e["starts"].month == number and e["starts"].year == (today.year if step == 0 else year - 1)]
        yearly = [e for e in annual if number in yearly_months(e)]
        off = [h for h in holidays if (h["starts"].year, h["starts"].month) == (year, number)]
        what = f"{count(len(there))} with dates, times and tickets" if there else "what comes round every year"
        page(name.lower(), f"{name} {year}", f"Events in Nairobi in {name} {year}",
             f"Events in Nairobi, {name} {year}: dates and tickets" if there else f"Events in Nairobi in {name} {year}: what to expect",
             f"What is on in Nairobi in {name} {year}: {what}, public holidays and what the weather is like.",
             None, [{"day": None, "heading": f"{name} {year}", "events": there}],
             past=gone, past_heading=f"Already been this {name}" if step == 0 else f"Last {name}",
             holidays=off, annual=yearly, note=MONTH_NOTES[number], links=MONTH_LINKS.get(number, []),
             # An empty month is a heading and the weather: out of search
             # results until an organiser announces something in it.
             month=number, weather=CLIMATE[number], group="month", index=bool(there or yearly))

    for kind in KINDS:
        there = [e for e in dated if e["category"] in kind["categories"]]
        yearly = [e for e in annual if e["category"] in kind["categories"]]
        first = ", ".join(str(e["title"]) for e in there[:2])
        page(kind["slug"], kind["label"], kind["h1"], kind["title"],
             fit([f"{kind['h1']}: {count(len(there))} coming up, with dates, venues and ticket links. Next: {first}.",
                  f"{kind['h1']}: {count(len(there))} coming up, with dates, times, venues and ticket links."], 158),
             kind["lede"], by_month(there), annual=yearly, links=kind["links"], group="kind",
             # Two events and a heading are not a page worth a search result.
             index=len(there) + len(yearly) >= 3)

    # Until New Year's Day is over it is this one; from the 2nd, the next.
    year = today.year - 1 if (today.month, today.day) == (1, 1) else today.year
    eve, new = date(year, 12, 31), date(year + 1, 1, 1)
    nights = [e for e in dated if e["starts"] <= new and e["ends"] >= eve]
    last = [e for e in past if e["starts"] in (eve, new, date(year - 1, 12, 31), date(year, 1, 1))]
    page("new-years-eve", "New Year's Eve", f"New Year's Eve in Nairobi, {year}",
         f"New Year's Eve in Nairobi {year}: parties and fireworks",
         fit([f"Where to see in {year + 1} in Nairobi: {count(len(nights))} on 31 December and 1 January, with times, prices and tickets, and how to get home after.",
              f"Where to see in {year + 1} in Nairobi: parties and concerts, and how to get home."], 158) if nights
         else f"Where to see in the new year in Nairobi: what usually happens on 31 December, last year's parties, and when {year}'s are announced.",
         "Churches fill for the night services that see the year in, while clubs, gardens and rooftops count down and fireworks go up over the city.",
         by_day(nights, [eve, new]), past=last, past_heading="Last time",
         note="Buy before the day where you can: early tickets are usually the cheaper ones. Settle the way home before midnight, because everybody wants a car at the same time.",
         links=[("guides/christmas-and-new-year-in-nairobi", "Christmas and New Year in Nairobi"), ("guides/ride-hailing-and-delivery-apps-in-nairobi", "Ride-hailing in Nairobi"), ("guides/nightlife-in-nairobi", "Nightlife in Nairobi")],
         index=bool(nights or last))
    return pages


# --- one event's page -----------------------------------------------------------------------------

def around(event: dict, dated: list[dict]) -> dict:
    """What else is on then, and what else is like it. Never the same card twice."""
    others = [e for e in dated if e is not event and e["title"] != event["title"]]
    if event.get("starts") and not event.get("finished"):
        last = event["starts"] if event["clock"]["night"] else event["ends"]
        near = [e for e in others if e["starts"] <= last and e["ends"] >= event["starts"]]
        near.sort(key=lambda e: (abs((e["starts"] - event["starts"]).days), e["title"]))
        near = near[:4]
    else:
        near = []
    after = event["starts"] if near else None
    like = [e for e in others if e not in near and e["category"] == event["category"] and (not after or e["starts"] >= after)]
    like = like[:4]
    if len(like) < 4:
        like += [e for e in others if e not in near and e not in like][:4 - len(like)]
    return {"same": near, "like": like}
