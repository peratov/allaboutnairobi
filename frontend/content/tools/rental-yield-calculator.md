---
title: Rental yield calculator for Nairobi property
short_title: Rental yield calculator
description: Work out the gross and net yield on a Nairobi rental property after empty months, agent fees, service charge, repairs and rental income tax.
date_created: 2026-09-23
date_updated: 2026-12-12
tool: rental-yield-calculator
---

A flat's headline yield - a year's rent divided by the price - flatters it.
Empty months, fees and tax take a large share. This shows what is left.

{% tool "rental-yield-calculator" %}

## Using it

Enter the **price with buying costs**, the **monthly rent**, and the costs a
landlord carries: **months empty**, **service charge**, the **agent's fee**
and a year's **repairs**. Rental income tax is applied for you.

## A worked example

A flat bought for KES {{ TOOL_EXAMPLES.yield.price|shillings }} and let at KES
{{ TOOL_EXAMPLES.yield.rent|shillings }} a month looks like a
{{ TOOL_EXAMPLES.yield.gross_pct }}% yield. With one month empty a year, a 10% agent, KES
{{ TOOL_EXAMPLES.yield.service|shillings }} a year of service charge and KES
{{ TOOL_EXAMPLES.yield.repairs|shillings }} of repairs:

| | KES a year |
| --- | --- |
| Rent collected | {{ TOOL_EXAMPLES.yield.collected|shillings }} |
| Rental income tax | − {{ TOOL_EXAMPLES.yield.tax|shillings }} |
| Agent | − {{ TOOL_EXAMPLES.yield.agent|shillings }} |
| Service charge | − {{ TOOL_EXAMPLES.yield.service|shillings }} |
| Repairs | − {{ TOOL_EXAMPLES.yield.repairs|shillings }} |
| **Net income** | **{{ TOOL_EXAMPLES.yield.net|shillings }}** |

That is a net yield of about {{ TOOL_EXAMPLES.yield.net_pct }}%, before any mortgage.

## Reading the result

- **Gross yield** is a year's rent over the price, with no costs.
- **Net yield** is what is left after costs and tax, over the price. It is the
  figure to compare with a [savings product](/tools/savings-calculator).
- Neither includes **mortgage interest**, or any change in the property's
  value.

Rental income tax is charged at {{ MRI_RATE|percent }}% of gross rent, with no
deductions. See [Being a landlord in Kenya](/guides/being-a-landlord-in-kenya)
and [Buying property in Kenya](/guides/buying-property-in-kenya).
