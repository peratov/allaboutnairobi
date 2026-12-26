---
title: "Kenya public holidays 2027: dates and the Saturday rule"
short_title: Public holidays
description: "Is Monday a holiday? Every Kenya public holiday for 2027 with its weekday, what happens when one falls on a Saturday or Sunday, and whether banks open."
date_created: 2026-09-22
date_updated: 2026-12-26
---

Kenya's public holidays are set by the [Public Holidays Act (Cap.
110)](https://new.kenyalaw.org/akn/ke/act/1912/21/eng@2024-04-26). Government
offices, banks and most businesses close. Supermarkets, malls and restaurants
usually stay open.

{% set next_day, next_name = UPCOMING_HOLIDAYS[0] %}
**The next public holiday is {{ next_name }}, on {{ next_day.strftime('%A %d %B %Y') }}.**
{%- if next_day.weekday() == 5 %} It falls on a Saturday, and a Saturday
holiday does not move: the Monday after is an ordinary working day unless the
government gazettes it a holiday.
{%- elif next_day.weekday() == 6 %} It falls on a Sunday, so the Monday after is
the day off.
{%- endif %}

## The next twelve months

<div class="table-wrapper"><table>
<thead><tr><th scope="col">Date</th><th scope="col">Holiday</th></tr></thead>
<tbody>
{% for day, name in UPCOMING_HOLIDAYS %}<tr><td>{{ day.strftime('%A %d %B %Y') }}</td><td>{{ name }}</td></tr>
{% endfor %}</tbody></table></div>

Dates marked "(estimated)" depend on the sighting of the moon and are
confirmed by gazette notice shortly before.

## When a holiday falls on a weekend

**On a Sunday, the Monday after becomes the holiday.** The Act
says the first following day that is not already a holiday takes its place, so
when Christmas and Utamaduni Day fall on a Saturday and a Sunday, the Monday
is the day off for Utamaduni Day, not for both.

**On a Saturday, nothing moves.** The Act has no rule for Saturdays. The
holiday is the Saturday itself, and the Monday after is a normal working day.
Every year posts circulate saying a Saturday holiday "moves to Monday"; it does
only if the Interior Cabinet Secretary publishes a gazette notice saying so, and
such notices often come only days before.

{% set ns = namespace(sat=[], sun=[]) -%}
{%- for day, name in UPCOMING_HOLIDAYS -%}
{%- if day.weekday() == 5 %}{% set ns.sat = ns.sat + [day.day ~ ' ' ~ day.strftime('%B %Y') ~ ' (' ~ name ~ ')'] %}{% endif -%}
{%- if day.weekday() == 6 %}{% set ns.sun = ns.sun + [day.day ~ ' ' ~ day.strftime('%B %Y') ~ ' (' ~ name ~ ')'] %}{% endif -%}
{%- endfor %}
{% if ns.sat %}In the next twelve months, these fall on a **Saturday**, with no
Monday off: {{ ns.sat|join('; ') }}.{% endif %}
{% if ns.sun %}These fall on a **Sunday**, so the Monday after is the holiday
(shown in the table as "observed"): {{ ns.sun|join('; ') }}.{% endif %}

## Other rules

- **Idd-ul-Azha** is a public holiday in years when the Interior Cabinet
  Secretary gazettes it, so it is not listed above until then.
- **Extra holidays** are sometimes declared at short notice by gazette notice,
  for example for a national event or a period of mourning.

## What is open on a public holiday

- **Closed:** government offices and Huduma Centres, courts, banks (mobile
  banking and M-Pesa carry on), most offices and schools.
- **Usually open:** supermarkets, malls, restaurants, petrol stations, hospitals'
  emergency departments, and most matatus, often at a higher fare.
- **Depends:** small shops and markets. On the big national days, roads near
  the venue of the main celebration are closed in the morning.

A payment or deadline that falls on a holiday is usually due on the next
working day, but check the body that sets it: KRA's portal and most paybills
take payments every day.

## Working on a public holiday

If you work on a public holiday you are owed double pay for the hours worked.
See [Working in Kenya](/guides/working-in-kenya) and the
[overtime calculator](/tools/overtime-calculator).

## The national days

- **Madaraka Day, 1 June** - self-government in 1963.
- **Mazingira Day, 10 October** - environment day, with tree planting. It has
  had several names: Moi Day, then Huduma Day, then Utamaduni Day.
- **Mashujaa Day, 20 October** - Heroes' Day.
- **Jamhuri Day, 12 December** - independence in 1963 and the republic in
  1964.
<!-- release: guides/kenyan-national-honours.md -->
  National honours are announced around it: see [what EGH, EBS and OGW
  mean](/guides/kenyan-national-honours).
<!-- /release -->
- **Utamaduni Day, 26 December** - culture day, formerly Boxing Day.

## Around Christmas

Nairobi empties at Christmas as people travel [[upcountry]]. Traffic out of the
city is heavy in the days before, bus and SGR tickets sell out, and many small
businesses close until early January.

## The long weekends of 2027

| Holiday | You get |
| --- | --- |
| New Year's Day, Friday 1 January | Three days |
| Easter, Friday 26 to Monday 29 March | Four days |
| Madaraka Day, Tuesday 1 June | Four days, if you take the Monday off |
| Mazingira Day, Sunday 10 October | Three days, with the Monday |
| Mashujaa Day, Wednesday 20 October | Five days, for two days of leave |
| Jamhuri Day, Sunday 12 December | Three days, with the Monday |
| Christmas, Saturday 25, and Boxing Day, Sunday 26 December | Three days, with the Monday |

Labour Day falls on a Saturday, which doesn't earn you a Monday. Ask for the bridge days early, because everybody in the office has the same idea. Book the coast by February for Easter.

## Next

- [Events in Nairobi](/events)
- [Working in Kenya](/guides/working-in-kenya)
- [Christmas and New Year in Nairobi](/guides/christmas-and-new-year-in-nairobi)
