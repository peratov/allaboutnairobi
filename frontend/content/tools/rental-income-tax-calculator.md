---
title: Rental income tax calculator for Kenyan landlords
short_title: Rental income tax calculator
description: Work out monthly residential rental income tax in Kenya - a flat rate on gross rent, filed on iTax by the 20th of the next month.
date_created: 2026-09-23
date_updated: 2026-12-12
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

KRA's published rate is {{ MRI_RATE|percent }}%. A higher rate was proposed in
the Finance Bill 2026, so confirm the current rate on KRA's website before you
file.

## Filing

File the monthly rental income return on [[iTax]] and pay by the **20th of the
following month** - a nil return if no rent came in. Keep your tenancy
agreements and rent records.

See [Being a landlord in Kenya](/guides/being-a-landlord-in-kenya).
