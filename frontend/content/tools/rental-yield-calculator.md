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

## Is it a good yield?

Compare the **net** yield with what the same money would earn without the
work. A shilling money market fund averaged about
{{ MMF_AVERAGE_YIELD|percent }}% a year before tax in the latest month on this
site. A flat whose net yield is well below that earns less than cash each
year, and only pays off if its value rises, which is not guaranteed and is
hard to realise quickly.

## Questions people ask

**What should the price include?** Everything it cost to own the flat:
the price, [stamp duty](/tools/stamp-duty-calculator), the advocate's fees and
any furnishing you paid for. Leaving them out flatters the yield.

**Should I count the mortgage?** Not here. The yield measures the property;
interest measures the loan. If you borrow, compare your net income with the
repayments separately in the [loan repayment
calculator](/tools/loan-repayment-calculator).

**How many months empty should I allow?** Ask agents how long similar flats
in the block take to let, and allow for the weeks of repairs between tenants.
Assuming none is the most common mistake.

**Does off-plan change it?** The rent only starts when the flat is finished
and let, so a delay of a year cuts the first years' return. See [Buying
property in Kenya](/guides/buying-property-in-kenya).
