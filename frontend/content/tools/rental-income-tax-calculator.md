---
title: Rental income tax calculator for Kenyan landlords
short_title: Rental income tax calculator
description: Work out monthly residential rental income tax in Kenya - a flat rate on gross rent, filed on iTax by the 20th of the next month.
date_created: 2026-09-23
date_updated: 2026-12-26
tool: rental-income-tax-calculator
---

Resident landlords who let out homes pay a simple monthly tax: a flat
percentage of the rent they receive, with no deductions.

{% tool "rental-income-tax-calculator" %}

## Using it

Enter the **rent received** this month from all your residential units
together, not the rent due. The rate starts at KRA's published figure; change
it only if the law changes. The calculator says whether your rent falls
inside the monthly regime, and the tax to pay.

An example: KES {{ TOOL_EXAMPLES.mri.rent|shillings }} of rent received in a month means
KES {{ TOOL_EXAMPLES.mri.tax|shillings }} of tax at {{ MRI_RATE|percent }}%, due by the 20th
of the next month.

## Who pays it

- **Resident individuals and companies** whose gross residential rent is more
  than KES {{ MRI_LOWER_LIMIT|shillings }} and not more than KES
  {{ MRI_UPPER_LIMIT|shillings }} a year.
- **Above that**, rental income is declared on the ordinary annual return,
  where expenses can be deducted.
- **Non-resident landlords** fall under a separate regime introduced from
  1 July 2026, at {{ NONRESIDENT_RENT_TAX_RATE|percent }}% of gross rent unless
  tax is already withheld.

The rate in the Income Tax Act is {{ MRI_RATE|percent }}%. The Finance Bill 2026
proposed 10%, but the Finance Act 2026 left it out. Some websites still say it
went up, and one line on KRA's own page mentions 10%, so check the tax iTax
works out before you pay.

## Filing

File the monthly rental income return on [[iTax]] and pay by the **20th of the
following month** - a nil return if no rent came in. Keep your tenancy
agreements and rent records.

See [Being a landlord in Kenya](/guides/being-a-landlord-in-kenya).

## Questions people ask

**Is it a final tax?** Yes. For rent inside the monthly regime, the monthly
tax is the end of it, so that rent does not go on your annual return again.

**Can I deduct repairs, the agent or the mortgage?** No. The tax is on gross
rent received, which is why it is simple, and why landlords with high costs
sometimes do better on the ordinary annual return once their rent is above
the upper limit.

**What about shops and offices?** This tax is for **residential** rent only.
Rent from commercial property is declared on the ordinary annual return, and
some business tenants withhold part of the rent and pay it to KRA for you.

**I own the house jointly. Who files?** Each owner declares their own share
of the rent, on their own KRA PIN, so check where each share falls against
the thresholds.

**What if I file late?** Late filing and late payment both carry penalties
and interest, and the return is due even in a month with no rent. Set a
reminder for the 20th.

**How do I work out the year's rent?** The thresholds are on a year's gross
rent from all your residential property. The calculator multiplies this
month by twelve, so if your rent varies, check the year's total yourself.
