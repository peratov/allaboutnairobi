# What to write next for Nairobi (2026-12)

From two sources, as All About Accra did in November:

- **Google autocomplete for Kenya** (`gl=ke`): 15,114 suggestions from 49
  stems, in [kenya-suggest-2026-12.json](kenya-suggest-2026-12.json), by
  [autocomplete_kenya.py](autocomplete_kenya.py). Autocomplete shows only what
  people actually type.
- **Search Console**, the three months to 2026-11-30.

[kenya-backlog-2026-12.csv](kenya-backlog-2026-12.csv) is every suggestion,
strongest first, with the closest existing page
([build_kenya_backlog.py](build_kenya_backlog.py)). Its word matching is
rough: it calls "how much does a passport cost" a gap although the passport
guide exists. Read a row before trusting its `kind`.

Read [diagnosis-2026-12.md](diagnosis-2026-12.md) first. The site does not
need more pages as much as it needs deeper ones, published at a pace.

## The rules

1. **Deepen before adding.** The 305 guides already cover most of what Kenyans
   search for. Most demand in the backlog lands on an existing page that answers
   it in a line, or not at all. Add the answer to that page.
2. **A new page only for an intent no page has**, and only with something only
   it holds: the steps, the office, the documents, a sourced figure.
3. **No number typed into a guide.** Constants with a source, `last_verified`
   and `fail_on`. Cost pages (MRI, DNA test, IVF) only where a hospital or
   regulator publishes a price.
4. **Ten to fifteen a week, with `publish_on`.** Never another burst.
5. **Skip the navigational rows.** "kra portal", "sha login", "ntsa ecitizen
   login" want the portal itself, and Google sends them there.

## Deepen first: demand already landing on a page

| Page | What people type that it does not answer well |
| --- | --- |
| applying-for-a-kenyan-passport | how much does a passport cost, how long it takes, requirements, applying online |
| kenya-power-tokens | how to check a Kenya Power bill, postpaid paybill, KPLC self service, contacting Kenya Power |
| death-and-succession-in-kenya | how long succession takes, its requirements |
| divorce-in-kenya | how long a divorce takes, requirements |
| getting-a-kenyan-driving-licence / driving-in-nairobi | driving in Kenya on a US or UK licence, can a foreigner drive |
| buying-land-around-nairobi / buying-property-in-kenya | can a foreigner own land, buy a house (leasehold only, 99 years) |
| kenya-eta-step-by-step | do I need an eTA for transit, entry requirements, yellow fever |
| registering-for-sha | how to pay SHA, SHA registration for employers |
| checking-your-nssf-statement | NSSF number, registration, USSD |
| swahili-for-daily-life | 26 strong "in Swahili" rows: phrases people translate |
| senior-school-and-grade-10-placement | senior school fees, the 2027 school calendar (Grade 10 starts in January) |
| receiving-paypal-payoneer-and-wise-payments | can I use PayPal, Wise, Revolut, Stripe, Zelle, Sendwave in Kenya |

**Done on 2026-12-02:** passport (cost and timing in the title, a summary box,
lost passports); Kenya Power (postpaid bills, new connections); Grade 10
(results, reporting, the 2027 calendar); succession and divorce (what to file,
how long); PayPal (Stripe, Revolut, Zelle and others); SHA (paybill 200222,
not 222222). Driving on a foreign licence and foreigners owning land were
already answered. **The Swahili rows are not worth chasing**: they are
dictionary lookups ("a in swahili") that Google Translate answers.

## New pages: a clear intent nothing here answers

| Guide | Evidence |
| --- | --- |
| Kenyan honours: what EGH, EBS, OGW, MBS, HSC and CBS mean | six separate "meaning in Kenya" rows, all in the top 2,000 |
| Kenya Police, AP, GSU and the DCI: who does what | "difference between kenya police and ap / gsu / national police service" |
| The 2027 school calendar: term dates and half-terms | "kenya 2027 school calendar", "2027 school calendar changes" |
| Paying Netflix, DStv, GOtv and Spotify with M-Pesa | "how to pay netflix / dstv / gotv in kenya (via mpesa)" |
| Checking a number plate and a car's owner on NTSA | "kenya number plate search (free)", "number plates by year" |
| Getting a CR12 for a company | "how to apply for cr12 in kenya" |
| Registering a CBO, a church or a foundation | three "how to register X in kenya" rows; one page each only if the process differs |
| Standing for office in 2027: who can be an MCA, MP or governor | "requirements for mca / mp in kenya"; link from kenyas-2027-general-election |
| Kenya's 47 counties and the old provinces | "list of counties", "former provinces", "how many counties" |
| Nairobi postal codes | "nairobi postal code" |

**Written on 2026-12-02, scheduled:** honours (3 December, linked from the
holidays guide on that day), police services (6 December), Netflix, DStv and
GOtv (9 December). The 2027 school calendar is covered in the Grade 10 guide.

**Written on 2026-12-12, scheduled:** CR12 (14 December), standing for office
in 2027 (16 December), the 47 counties (18 December). The number plate search
is already answered in the used-car guide. **Nairobi postal codes are on
hold**: Posta's office list only loads in a browser and the blog lists
disagree, so no code is published until Posta's own list is checked.

## Watch the season

- **Grade 10 placement and school fees** run into January 2027. The placement
  guide already ranks on page one; keep it current first.
- **The 2027 election** (August 2027) will pull search steadily all year. The
  election guide exists; candidate requirements and voter registration are
  the obvious next pages.
- **Christmas travel** ("cheapest flights", "SGR booking") peaks in the next
  two weeks.

## The 500 (written 2026-12-22)

189 guides, taking the site from 311 to 500, scheduled at 11 to 13 a week
(two a day, Monday to Saturday) from 28 December 2026 to mid-April 2027. No guide
links to one that comes out later: guides that link to each other share a day,
and a "Next" link to a later page waits in a release block.

Three new subjects on the guides page: Learning, Documents and law, Trips. The
existing guides on those subjects moved into them.

**The Learning guides were fact-checked on 2026-12-22**, and the six education
laws signed on 9 December 2026 are in them. Check again when they are gazetted
and regulated: HELB becoming TEFA (private university students, older loans),
KNEC becoming KNEAC, and school levies. Also: the 2027 dates for the last KCSE,
the county bursary judgment, 2027 senior school fees, TSC's entry grades, the
next KDF and police adverts, the 2027 ACCA exams, and Eid dates.

**The health, legal and money guides were fact-checked on 2026-12-22.** The two
big finds: individual tax returns are due 30 April from 2027 (Finance Act 2026,
s.18; nil returns too, the 31 January date was only in the Bill), and the free
national ambulance line, 922. Check again: how 922 performs, whether Parliament
kept the 2026 SHA tariffs (Legal Notice 78), the ID replacement fee after 30
October 2026, KRA's disability exemption rules (draft in November 2026), snakes
in a new wildlife law, and lenacapavir's later counties.

## Fact-check of the last 110 guides (22 December 2026)

Work and business, getting around, trips, exploring, housing and family life.
All 110 were read; the claims most likely to hurt or mislead a reader were
checked against sources. Three live guides changed too: traffic fines, shisha
and day trips (gorge closure), all with `date_updated`. Museum fees are now
constants (`MUSEUM_*`, `BLIXEN_*`).

Could not be confirmed, and worded that way or left out: PSV badge fee and
validity, KWS fee case outcome, Pochi charges after October 2026, whether
Nairobi's childcare regulations are in force, CBO registration fee.

Recheck in January 2027, before these guides come out:

- NTSA instant fines: tribunal order of 2 December (hearing was 9 December)
- Hell's Gate gorge reopening; Amboseli handover; KWS fees case
- Rironi to Naivasha road: which sections opened, and tolls
- Alcohol, tobacco and shisha bills or rules
- Parliament's fix for the Community Groups Registration Act
- YouTube thresholds on 1 February 2027
- Turkana Boy's move to Uhuru Gardens; Gikomba redevelopment
- Yearly inspection for private cars

## The evergreen briefs, applied to Nairobi (24 December 2026)

Two Google Trends briefs for all nine sites, five years to December 2026. What
they say about Nairobi, and the page that answers it:

| Topic (Trends verdict) | Page | Done |
| --- | --- | --- |
| Nairobi airport (core) | jkia-airport-guide | Terminals, times to each area, fares, late landing |
| Nairobi hotels (core) | where-to-stay-in-nairobi | Budgets, finding a cheap hotel |
| Things to do (core) | things-to-do-in-nairobi | Day plans, free, rain, by weekday |
| Nairobi restaurants (core) | restaurants-in-nairobi-by-area | New, 26 December |
| Nairobi National Park (core) | nairobi-national-park | Already deep; left alone |
| M-Pesa (core) | mpesa-and-mobile-money | First payment, paybills, visitors, failures |
| Nairobi Water (core) | water-bills-and-connections-in-nairobi | Moved from April to 26 December; 2026 tariff |
| Weather, best time (#2 query in Kenya) | weather-in-nairobi | Twelve-month table from the WMO |
| Jobs (#1 in Kenya) | finding-a-job-in-nairobi | Where each kind of vacancy is |
| Rent (#3) | finding-housing | Cheapest bedsitters, timeline |
| Neighbourhoods | neighbourhoods-of-nairobi | Choose by workplace |
| Nakuru, Kisumu, Eldoret, Mombasa routes | buses-and-shuttles-from-nairobi | New, 27 December |

The second ring, deepened the same day: getting around, matatus, Uber and Bolt,
day trips, Maasai Mara, Westlands, Kilimani, shopping, safety for tourists,
international schools, healthcare, pharmacies, rental scams, tenancy agreements,
eCitizen and IDs. Already deep and left alone: cost of living, SIM cards, serviced
apartments, county services, schools, studying.

**Found on the way:** since 5 October 2026 most foreign visitors must buy Kenya's
Inbound Travel Health Insurance (insurance.ecitizen.go.ke). Now in the eTA guide
and ten other pages, with VISITOR_INSURANCE_USD in constants.yaml. Recheck the
price, the age rule for children and the Nairobi court case in January.

Left alone on purpose: KRA PIN (peaks every June), eCitizen passport (falling),
"moving to" and "cost of living in" Nairobi (no proven search from abroad; the
pages stay as hubs), schools (peaks in January and August to October).

Recheck: Bomas reopening, the Rironi to Naivasha road, Easy Coach fares,
restaurants still open (twice a year), and the yearly water tariff adjustment.

## The last thin guides (24 December 2026)

Fifty-three live guides that had never been deepened got tables, worked examples,
sample letters and what goes wrong. The two left as they were, the 47 counties and
national honours, are reference lists. Every example figure is labelled as one.

Corrected on the way: Kenya's qualifying results and coach (AFCON hub, two guides),
KCSE results are no longer sent by SMS, the Rent Restriction Act's KES 2,500 limit,
and US visa rules for Kenyans in 2026.

Recheck in January: the new Harambee Stars coach, the KCSE release date, the degree
rule for candidates (Bill in mediation), AFCON ticket sales, US visa fees and bonds,
and travel to Tanzania on an ID card.

## Every guide under 600 words (26 December 2026)

A count of all 503 guides found 147 under 600 words, 52 live and 95 scheduled, so
the note above was wrong to call its batch the last. 145 of them now have budgets,
timetables, decision tables, sample letters and step-by-steps. The 47 counties and
national honours stay as reference lists. A stricter count found 21 more at 572 to 599, done
the same day. About 210 guides are 600 to 699 words.

The new parts are general guidance. Example budgets and prices are illustrations
and labelled so; they are not survey figures and need no yearly update.

## Guides of 600 to 699 words (26 December 2026)

The 212 guides in this range, 140 live and 72 scheduled, each got one to three new
sections: worked budgets, decision tables, timetables, sample messages and common
questions. All are now above 715 words. `kenyan-national-honours` was left alone
again, as a reference list. Figures in the examples are illustrations, as before.

## Guides of 700 to 799 words (26 December 2026)

All 89 guides in this range (55 live, 34 scheduled) are now at 800 words or
more. 42 had not been touched that day and got one or two new sections: worked
budgets, letters and messages to copy, checklists, comparison tables. The other
47 had already grown in the 600 to 699 batch and got one more short section.

Example wages were also put right in three guides: the daycare budget used pay
below the Nairobi minimum, and two examples now say that the helper works half
days.

## Guides of 800 to 899 words (26 December 2026)

65 guides in this range had not been extended on 26 December. Each got one or
two short sections (a table, a letter to copy, a checklist or a worked sum) and
is now at 900 words or more.

252 more guides are in this range only because they grew that same day in the
earlier batches. They were left alone: a third addition in one day would mostly
be padding. Go back to them when there is something new to say, such as a price,
a rule or a question from a reader.
