---
title: "Overtime pay calculator for Kenya: weekdays and holidays"
short_title: Overtime calculator
description: "Enter your monthly pay and the extra hours you worked to see what overtime you're owed in Kenya on working days, rest days and public holidays."
date_created: 2026-09-23
date_updated: 2026-12-12
tool: overtime-calculator
---

Kenya's general wage regulations set a normal week of
{{ NORMAL_WEEKLY_HOURS }} hours and minimum overtime rates on top of it.

{% tool "overtime-calculator" %}

## Using it

1. **Monthly basic pay**: your basic salary, before allowances and
   deductions.
2. **Normal hours a week**: the hours in your contract. The calculator starts
   from the regulations' {{ NORMAL_WEEKLY_HOURS }}.
3. **Overtime on normal working days**, and **hours on rest days and public
   holidays**, for the month.

It turns the monthly pay into an hourly rate (a month is taken as 52 weeks
divided by 12) and pays each kind of overtime at its multiple.

An example, at the Nairobi minimum wage for a general labourer of KES
{{ TOOL_EXAMPLES.ot_pay|shillings }}: the hourly rate is about KES
{{ TOOL_EXAMPLES.ot_hourly|shillings }}. {{ TOOL_EXAMPLES.ot_normal_hours }} hours of overtime on
working days earn KES {{ TOOL_EXAMPLES.ot_normal|shillings }}, and
{{ TOOL_EXAMPLES.ot_rest_hours }} hours on a rest day KES {{ TOOL_EXAMPLES.ot_rest|shillings }}:
KES {{ TOOL_EXAMPLES.ot_total|shillings }} on top of basic pay.

## The rates

- **{{ OVERTIME_RATE_NORMAL|number }} times** the normal hourly rate for
  overtime on ordinary working days.
- **{{ OVERTIME_RATE_REST_DAY|number }} times** for work on rest days and
  public holidays.

A contract or collective agreement can pay more, and many office contracts set
shorter normal hours. See [Working in Kenya](/guides/working-in-kenya#hours-and-overtime).

## Questions people ask

**Is overtime taxed?** Yes. It is part of your pay and goes through
[PAYE](/guides/paye-and-taxes) with the rest of the month's salary.

**Does everyone get overtime?** The rates here are minimums in the general
wage regulations. Managers and senior staff are often outside them under their
contracts, and some sectors have their own wage orders or collective
agreements that pay more.

**My employer pays a flat amount instead. Is that allowed?** Only if it comes
to at least what the regulations require. Work out the minimum here, and if
your pay falls short, raise it in writing first, then with the county labour
office: see [Working in Kenya](/guides/working-in-kenya).
