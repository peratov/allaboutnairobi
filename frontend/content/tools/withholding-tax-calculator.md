---
title: Withholding tax calculator for freelancers and consultants in Kenya
short_title: Withholding tax calculator
description: What you receive after a Kenyan client withholds tax on professional or consultancy fees - 5% for residents, 20% for non-residents - and what to invoice.
date_created: 2026-09-23
date_updated: 2026-12-12
tool: withholding-tax-calculator
---

When a Kenyan company pays a consultant or freelancer, it usually keeps back
part of the fee as **withholding tax** and pays it to KRA on your behalf. This
shows what actually reaches your account.

{% tool "withholding-tax-calculator" %}

## Using it

Say whether you are **resident** in Kenya, then whether you know **the fee
you invoice** or **the amount you want to receive**. Enter it before VAT. The
calculator shows the tax withheld and what reaches you, or the fee to invoice
to receive a set amount.

An example: a resident consultant who invoices KES
{{ TOOL_EXAMPLES.wht.fee|shillings }} has KES {{ TOOL_EXAMPLES.wht.tax|shillings }} withheld at
{{ WHT_PROFESSIONAL_RESIDENT|percent }}% and receives KES
{{ TOOL_EXAMPLES.wht.received|shillings }}. The KES {{ TOOL_EXAMPLES.wht.tax|shillings }} is not lost:
it counts against the consultant's income tax for the year.

## The rates

- **{{ WHT_PROFESSIONAL_RESIDENT|percent }}%** on management, professional,
  consultancy and training fees paid to Kenyan residents. Payments to one
  person totalling KES {{ WHT_PROFESSIONAL_THRESHOLD|shillings }} or less in a
  month are exempt.
- **{{ WHT_PROFESSIONAL_NONRESIDENT|percent }}%** for non-residents, sometimes
  reduced by a tax treaty.

## For residents it is a credit, not a final tax

Ask every client for the **withholding tax certificate**, and check it appears
on your [[iTax]] account. On your annual return, the tax already withheld is
credited against what you owe, and any excess can be refunded.

See [Freelancing in Kenya](/guides/freelancing-in-kenya).
