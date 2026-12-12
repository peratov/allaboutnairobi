---
title: Nairobi cost of living - what salary do you need?
short_title: Cost of living calculator
description: Pick a modest or comfortable life in Nairobi, change any line, and see the salary you would need after PAYE, NSSF, SHIF and the Housing Levy.
date_created: 2026-11-23
date_updated: 2026-12-12
tool: cost-of-living-calculator
---

"Is KES 100,000 a good salary in Nairobi?" depends on how you want to live.
This calculator works the other way round: say how you want to live, and it
shows the salary you would need, after PAYE, NSSF, SHIF and the Housing Levy
come off.

{% tool "cost-of-living-calculator" %}

## Using it

1. **Start from** the modest or comfortable lifestyle. Every line fills in.
2. **Change each line** to how you actually want to live, rent first.
3. **Add anything else**: health insurance, school fees, household staff,
   family and church.
4. **Choose how much to save** each month, as a share of take-home pay.

The result is the take-home pay that covers all of it, the deductions on top,
and the gross salary to look for, a month and a year.

## A worked example

Someone whose spending and saving come to a take-home of KES
{{ TOOL_EXAMPLES.col.take_home|shillings }} a month needs a gross salary of about KES
{{ TOOL_EXAMPLES.col.gross|shillings }}. The difference, about KES
{{ (TOOL_EXAMPLES.col.gross - TOOL_EXAMPLES.col.take_home)|shillings }}, is PAYE, NSSF, SHIF and the
Housing Levy. That gap is why an offer that sounds large can feel small.

## Where the starting figures come from

The two lifestyles are the midpoints of the rough monthly budgets for a single
person in [What living in Nairobi costs](/guides/cost-of-living-in-nairobi):

- **Modest** - renting a bedsitter or one-bedroom in a budget area, cooking at
  home, and getting around by matatu.
- **Comfortable** - a one-bedroom in an upmarket area, eating out often, and
  using ride-hailing or a car.

They are rough 2026 ranges, not quotes. Rent changes the answer more than
anything else, so check [rents by area](/guides/finding-housing#rough-asking-rents)
and put in a real figure.

## How the salary is worked out

The calculator adds up your spending and your savings to get the take-home pay
you need. It then finds the gross pay that leaves exactly that after this
year's deductions:

- PAYE
- NSSF
- SHIF at {{ SHIF_RATE|percent }}%
- the Housing Levy at {{ HOUSING_LEVY_RATE|percent }}%

It uses the same arithmetic as the [salary calculator](/tools/salary-calculator).

## Already know your salary?

Use the [budget planner](/tools/budget-planner) to see what is left from your
pay each month.

## When you compare an offer

- **Compare take-home, not gross.** Two offers with the same gross can differ
  once allowances and pension schemes are counted.
- **Ask what is included**: medical cover, a housing or transport allowance, a
  thirteenth month. Each one is a line you no longer pay yourself.
- **Allow for where the job is.** An office far from where you can afford to
  live adds transport and hours; try the
  [commute calculator](/tools/commute-cost-calculator).

## Next

- [What living in Nairobi costs](/guides/cost-of-living-in-nairobi)
- [Understanding a salary offer](/guides/understanding-a-salary-offer)
- [Move-in cost calculator](/tools/move-in-cost-calculator)
