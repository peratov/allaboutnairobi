---
title: "Withholding tax in Kenya: why you were paid less"
short_title: "Withholding tax"
description: "Why a client took 5% off your invoice in Kenya, which payments carry withholding tax, how to get the certificate, and how to claim the money back."
date_created: 2027-01-12
publish_on: 2027-01-12
---

You invoice for KES 100,000 and KES 95,000 arrives. Your client has not cheated
you. They have paid part of **your income tax** to KRA for you, and you can
claim it later, if the paperwork exists.

## What it is

**Withholding tax** is income tax collected by the person paying, before you get
the money. The payer sends it to KRA against **your** [[KRA PIN]]. For most
resident freelancers it is an advance on your yearly bill, not an extra tax.

## Common rates for residents

- **Professional, consultancy and management fees:** {{
  WHT_PROFESSIONAL_RESIDENT }}%, on invoices of KES {{
  WHT_PROFESSIONAL_THRESHOLD|shillings }} or more in a month
- **Interest from a bank:** {{ INTEREST_WHT_RATE }}%, and usually final
- **Dividends** from Kenyan companies: {{ DIVIDEND_WHT_RATE }}%, and final

For someone **not resident** in Kenya, professional fees carry {{
WHT_PROFESSIONAL_NONRESIDENT }}%, unless a tax treaty says less. Other payments
such as royalties, commissions and some contract work have rates of their own.

Work out what you should receive with the [withholding tax
calculator](/tools/withholding-tax-calculator).

## Final or not?

- **Final** means that is the end of it: you do not add that income to your
  return. Bank interest and dividends for individuals work this way.
- **Not final** means it counts towards your bill. Fees for your work are in
  this group. If your real rate is higher, you pay the difference. If you earned
  very little, you may be due a refund.

## Get the certificate

The payer creates a **withholding certificate** in iTax when they send the
money. It should appear in your own account.

1. Log in to [[iTax]] and look under **Certificates**.
2. Match them against your invoices, every quarter.
3. If one is missing, ask the client. It usually means they deducted the tax and
   never sent it to KRA.

No certificate, no credit. Chase it in the same month. In April, with
everyone else asking and your return due by {{ TAX_RETURN_DEADLINE }}, it is
much harder.

## Claiming it in your return

The certificates feed into your income tax return, in the section for
withholding tax. Check that the total agrees with your own list. Then:

- **income** goes in at the **full invoice amount**, not what reached your bank
- the tax withheld is taken off what you owe
- any excess is carried forward or refunded. Refunds are slow.

## Setting your price

Quote the full amount and say "less applicable taxes". If a client promises you
a **net** figure, agree in writing who pays the tax. If you are VAT-registered,
remember that VAT is on top, and some clients withhold a small part of that as
well.

## If you are the one paying

A business that pays a consultant must **deduct, send and certify**. KRA wants it
within days, not months. If you do not deduct, KRA can ask you for the tax. Ask
every supplier for a PIN and an eTIMS invoice. See [eTIMS for small
businesses](/guides/etims-for-small-businesses).

Source: [KRA, types of taxes](https://kra.go.ke/individual/filing-paying/types-of-taxes).
Finance Acts change the rates, usually from July.

## An invoice, from beginning to end

A resident designer charges KES 100,000 and isn't registered for VAT:

| | KES |
| --- | --- |
| Invoice | 100,000 |
| Withheld at {{ WHT_PROFESSIONAL_RESIDENT }}% | {{ (100000 * WHT_PROFESSIONAL_RESIDENT / 100)|shillings }} |
| **Arrives in the bank** | **{{ (100000 - 100000 * WHT_PROFESSIONAL_RESIDENT / 100)|shillings }}** |
| Goes into the tax return as income | 100,000 |
| Comes off the tax bill | {{ (100000 * WHT_PROFESSIONAL_RESIDENT / 100)|shillings }} |

If the tax on the whole year comes to 60,000 and clients have withheld 45,000, only 15,000 is left to pay.

## Keep this list

| Invoice | Date | Client | Amount | Withheld | Certificate? |
| --- | --- | --- | --- | --- | --- |
| 014 | 3 Feb | Hotel A | 80,000 | 4,000 | Yes, 18 Feb |
| 015 | 20 Feb | School B | 120,000 | 6,000 | **No. Asked 5 March.** |

It takes a minute for each invoice, and in April it's worth days.

## A reminder that works

> Dear Jane, you withheld KES 6,000 from invoice 015 of 20 February. I can't find the certificate in iTax yet. My PIN is A00... Could you please check that it was paid to KRA under this PIN? Thank you.

Usually it's a wrong PIN or a payment that was forgotten. Write to the **accounts department**, not to the person who booked you.

## Questions people ask

- **They withheld it, but my invoice was below the limit.** Then ask for a correction, or claim it with the certificate.
- **My client is abroad.** They normally withhold nothing for Kenya. You declare the income here yourself.
- **I hardly earned anything this year.** File all the same, and ask for the refund. Without a return there isn't one.

## When you need a round sum in hand

You want KES 100,000 to arrive after tax. Don't add {{ WHT_PROFESSIONAL_RESIDENT }}% to it. Divide by {{ (1 - WHT_PROFESSIONAL_RESIDENT / 100)|round(2) }}: the invoice is KES {{ (100000 / (1 - WHT_PROFESSIONAL_RESIDENT / 100))|round|int|shillings }}. The tax on that is KES {{ (100000 / (1 - WHT_PROFESSIONAL_RESIDENT / 100) - 100000)|round|int|shillings }}, and 100,000 is left. Remember that this is only the part they withhold. Your real tax for the year may be higher, so don't spend all of it.

## Next

- [Freelancing](/guides/freelancing-in-kenya)
- [Instalment tax](/guides/instalment-tax-in-kenya)
- [PAYE and taxes](/guides/paye-and-taxes)
