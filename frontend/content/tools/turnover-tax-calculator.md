---
title: Turnover tax calculator for small businesses in Kenya
short_title: Turnover tax calculator
description: Work out monthly turnover tax on a small Kenyan business's gross sales, and check whether your turnover falls inside the regime.
date_created: 2026-09-23
date_updated: 2026-12-12
tool: turnover-tax-calculator
---

Turnover tax is a simple tax for small businesses: a percentage of gross
sales, with no accounts of expenses needed. KRA's published rate is
{{ TURNOVER_TAX_RATE|percent }}%.

{% tool "turnover-tax-calculator" %}

## Using it

Enter **gross sales** for the month: everything the business took in, before
costs. The calculator works out the tax, and warns you if a year at that level
falls outside turnover tax or passes the VAT threshold.

An example: KES {{ TOOL_EXAMPLES.tot.sales|shillings }} of sales in a month means KES
{{ TOOL_EXAMPLES.tot.tax|shillings }} of turnover tax at {{ TURNOVER_TAX_RATE|percent }}%,
whatever the business spent that month.

## Who it is for

- **Resident businesses** with a gross turnover of more than KES
  {{ TURNOVER_TAX_LOWER|shillings }} and not more than KES
  {{ TURNOVER_TAX_UPPER|shillings }} a year.
- It is filed and paid **monthly** on [[iTax]], by the 20th of the following
  month.
- A business can opt for ordinary income tax on its profit instead, which may
  be cheaper if its margins are thin.

Some businesses, such as professional services and companies, are excluded,
and the rate has changed several times, so check KRA's current rules. See
[Registering a business in Kenya](/guides/registering-a-business-in-kenya).

## Questions people ask

**Turnover tax or income tax: which is cheaper?** Turnover tax is on sales,
so a business with thin margins can pay more than it would on profit. Income
tax needs proper accounts, but taxes only what you made.

**What if I had no sales this month?** File a nil return all the same; a
missed return brings a penalty.

**Do I need eTIMS?** Most businesses must issue invoices through eTIMS, and
buyers increasingly ask for them. See [eTIMS
explained](/guides/etims-for-small-businesses).
