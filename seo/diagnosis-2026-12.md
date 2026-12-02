# Why Nairobi is flat while Accra climbed (2026-12-02)

Search Console, both sites, the three months to 2026-11-30.

| | Nairobi | Accra |
| --- | ---: | ---: |
| Clicks | 87 | 1,470 |
| Impressions | 21.4K | 188K |
| Average position | **28.5** | **8.5** |
| Pages indexed | 204 | 552 |
| Discovered, never crawled | **205** | 6 |
| Googlebot requests, ~2 months | 1.6K | 13.1K |
| External links | **0** | 7 (x.com, wanderlog, others) |
| Guide length, median words | **456** | 756 |
| Glossary entry, median words | **55** | 150 |

Both properties start in September 2026, so this is not age alone. Accra was
just as flat until about 2026-11-08; it climbed after its 6-11 November push
(Accra commits 7e6b0c5, c9d2eda, a2cc7d0, 50c038d, 8add33e):

1. **Keyword research first** - Search Console plus Google autocomplete for
   Ghana - into a backlog of guide ideas ranked by evidence of demand.
2. **About a hundred guides written to that demand**, mostly documents and
   processes (Ghana Card lookups, change of name, the knocking ceremony, day
   names). Those are now its top pages, at positions 4 to 7.
3. **Retitling pages that ranked on page one and were not clicked**, so the
   title promised more than Google's own answer box.
4. **Linking the guides nothing linked to.**

The technical side (title lengths, subject hubs, `CollectionPage`, `Event`,
`WebApplication` markup, robots, sitemap, canonical) was already ported to
Nairobi and is not the difference. Every guide has inbound links and sits in a
collection.

## What is different on Nairobi

- **Two bursts, not a pace.** 150 guides were created 22-28 September and 155
  on 10-15 November - 120 of them on 14 November alone, with no `publish_on`.
  The "Discovered - currently not indexed" count jumped from about 70 to 205
  on 2026-11-19, five days after that burst. Google crawls a new site with no
  links slowly, and a few hundred similar pages at once is what its *scaled
  content* policy looks for. It has not crawled them at all, including hubs
  such as /data, /flights and the collections.
- **Thin, uniform pages.** Guides run 390 to 570 words (p10 to p90); Accra's
  run 540 to 1,120. Glossary entries were one sentence.
- **Broad, contested queries.** 556 of the top 1,000 queries rank below 50, and
  they hold 62% of impressions: "send money to Kenya" (1,302 impressions on the
  page, position 72), Nairobi National Park (946, 79), money market funds
  (479, 69). Kenyan publishers, banks and the services themselves own those.
  What ranks on page one is specific: DSQ, mama mboga, "is Tuesday a public
  holiday", grade 10 placement, the overtime calculator.
- **No links in.** Zero external links, against Accra's seven, and no social
  account.

## Done on 2026-12-02

- Public holidays (3,663 impressions, 0.2% CTR): names the next holiday and its
  weekday, and answers the Saturday question. Jamhuri Day 2026 is a Saturday,
  and the Act moves only Sunday holidays.
- Six page-one glossary words rewritten to answer more than Google does: DSQ,
  mama mboga, kanjo, kitu kidogo, mzungu, NTSA.
- Good conduct certificate rewritten: the old "post the C24 abroad" route was
  replaced in September 2026 by fingerprints at Kenyan missions.
- CRB status: how to know if you are listed. Birth certificate: the Nairobi
  offices and the entry number.
- `autocomplete_kenya.py`: Google autocomplete for Kenya, as Accra did.

## The rules from here

1. **No more bursts.** New guides go out with `publish_on`, ten to fifteen a
   week, until the Discovered count falls.
2. **Deepen before adding.** The pages with impressions at positions 10 to 40
   are worth more expanded than new pages are written. Each needs the steps,
   the office, the documents and a sourced figure, as Accra's do.
3. **Write to the backlog's A and B rows** - queries Search Console or
   autocomplete show - not to broad topics.
4. **Judge nothing before an export ending after 2026-12-20.** Changes take
   about a week to appear, and two to judge.

## Needs the owner

- **Links.** An X (or other) account for the site, and listing it where Accra
  is listed: Wanderlog, expat forums, Reddit r/Kenya and r/Nairobi answers
  that link a guide where it is the answer.
- **Request indexing** in Search Console for the ten best unindexed pages
  (a handful a day is the limit).
