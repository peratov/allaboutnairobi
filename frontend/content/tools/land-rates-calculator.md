---
title: Nairobi land rates calculator
short_title: Land rates calculator
description: Work out the yearly Nairobi County land rates on a plot from its unimproved site value - the 2026 rate, the monthly equivalent and unpaid years.
date_created: 2026-11-10
date_updated: 2026-12-12
tool: land-rates-calculator
---

Nairobi City County charges land rates at **{{ NAIROBI_LAND_RATE|percent(3) }}%
a year** of a plot's **unimproved site value** - the value of the land alone,
from the county's 2019 Draft Valuation Roll.

{% tool "land-rates-calculator" %}

## Using it

Enter the plot's **unimproved site value** from your rates bill or the
valuation roll, and any **years unpaid**. The calculator gives the rates for
a year, a monthly amount to set aside, and the arrears before penalties.

An example: a plot with an unimproved site value of KES
{{ TOOL_EXAMPLES.land.value|shillings }} pays KES {{ TOOL_EXAMPLES.land.yearly|shillings }} a year at
{{ NAIROBI_LAND_RATE|percent(3) }}%, or about KES
{{ TOOL_EXAMPLES.land.monthly|shillings }} a month set aside.

## Where to find the value

The unimproved site value is on your **rates bill** and in the county's
valuation roll, against the plot's **land reference number**. It is not what
the property would sell for: buildings are ignored, and the roll's values
date from 2019.

Some areas pay a **flat rate** per plot instead. Flat owners usually pay
through the **service charge** rather than directly.

## Arrears

Unpaid rates carry **penalties and interest** on top of what the calculator
shows, and stay with the land. You need a **rates clearance certificate** to
sell or transfer, so arrears always have to be settled in the end - and buyers
should make sure the seller clears them first.

**[Land rates in Nairobi: the full guide ➞](/guides/land-rates-in-nairobi)**
**[Nairobi County services ➞](/guides/nairobi-county-services)**
