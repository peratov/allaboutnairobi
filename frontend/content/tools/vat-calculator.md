---
title: Kenya VAT calculator
short_title: VAT calculator
description: Add 16% VAT to a price, or work out how much of a price is VAT, for standard-rated goods and services in Kenya.
date_created: 2026-09-23
date_updated: 2026-12-12
tool: vat-calculator
---

Kenya's standard VAT rate is {{ VAT_RATE|percent }}%. Shelf prices already
include it; quotes between businesses often do not.

{% tool "vat-calculator" %}

## Using it

Choose what you have. **A price before VAT** is what a supplier quotes a
business ("KES 50,000 plus VAT"). **A price including VAT** is what is on a
shelf, a menu or a receipt. Enter the amount, and the calculator gives the
price before VAT, the VAT and the total.

An example: a quote of KES {{ TOOL_EXAMPLES.vat_net|shillings }} plus VAT comes to
KES {{ (TOOL_EXAMPLES.vat_net + TOOL_EXAMPLES.vat_vat)|shillings }}, of which KES
{{ TOOL_EXAMPLES.vat_vat|shillings }} is VAT.

The other way round is where people slip. A receipt for KES
{{ TOOL_EXAMPLES.vat_gross|shillings }} with VAT included does not hold
{{ VAT_RATE|percent }}% of KES {{ TOOL_EXAMPLES.vat_gross|shillings }} in tax. The VAT
was added to a smaller price, so you divide rather than subtract: the price
before VAT was KES {{ TOOL_EXAMPLES.vat_gross_net|shillings }}, and the VAT inside it is
KES {{ TOOL_EXAMPLES.vat_gross_tax|shillings }}.

## Do you need to register?

A business must register for VAT once its turnover passes KES
{{ VAT_REGISTRATION_THRESHOLD|shillings }} in twelve months. Separately, small businesses
with a turnover between KES {{ TURNOVER_TAX_LOWER|shillings }} and KES
{{ TURNOVER_TAX_UPPER|shillings }} a year can pay turnover tax at
{{ TURNOVER_TAX_RATE|percent }}% of gross sales instead of income tax. See
[Registering a business in Kenya](/guides/registering-a-business-in-kenya).

## Questions people ask

**Does everything carry VAT?** No. Some supplies are **zero-rated**, charged
at 0%, and others are **exempt**, outside VAT altogether; both lists include
basic foods. A business under the registration threshold does not charge VAT
at all, so a small shop's prices may have none in them.

**Can I claim back the VAT I paid?** Only as a VAT-registered business, as
**input VAT** against the VAT you charge, and only on purchases backed by a
valid **eTIMS** invoice. A consumer cannot.

**How do I know a receipt's VAT is real?** A VAT-registered seller's receipt
comes through eTIMS and shows the seller's KRA PIN. See
[eTIMS explained](/guides/etims-for-small-businesses) and
[Registering for VAT](/guides/registering-for-vat).
