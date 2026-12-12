---
title: Savings calculator - money market funds, deposits and bonds in Kenya
short_title: Savings calculator
description: See how savings grow in a Kenyan money market fund, fixed deposit, Treasury bill or infrastructure bond, after the 15% withholding tax on interest.
date_created: 2026-09-23
date_updated: 2026-12-12
tool: savings-calculator
---

Interest earned in Kenya by a resident individual - from a money market fund, a
bank deposit or most government paper - has {{ INTEREST_WHT_RATE|percent }}%
withholding tax taken off at source, and that is the end of it: no further tax
to declare. Infrastructure bonds are the main exception, and are tax-free.

{% tool "savings-calculator" %}

## Using it

1. **Starting amount**, and what you will **add every month**.
2. **Interest rate**: the rate your fund or bank quotes today, before tax.
3. **Years**, and whether the interest is **taxed** or tax-free.

It adds the interest monthly, takes the withholding tax off each month's
interest, and adds your contribution.

An example: KES {{ TOOL_EXAMPLES.sav_start|shillings }} left for a year, with nothing
added, at {{ MMF_AVERAGE_YIELD|percent }}% (the average money market fund
yield in the latest month on this site) earns about KES
{{ TOOL_EXAMPLES.sav_interest|shillings }} in interest. KES {{ TOOL_EXAMPLES.sav_tax|shillings }} of
that goes in withholding tax, leaving KES {{ TOOL_EXAMPLES.sav_end|shillings }}.

This shows the arithmetic, not a recommendation. Rates change, and different
products carry different risks. See
[Saving and investing in Kenya](/guides/saving-and-investing-in-kenya).

## Questions people ask

**Why does my fund's quoted rate not match what I earn?** Money market funds
quote a yield that changes daily, usually before tax and fees. The calculator
holds one rate for the whole period, so treat it as an estimate.

**Do I declare the interest on my tax return?** No. The withholding tax is a
final tax for a resident individual, so the interest has already been taxed.

**Which is better: a money market fund, a fixed deposit or a Treasury bill?**
That depends on how soon you need the money and how much risk you accept.
Compare them in [Money market funds in Kenya](/guides/money-market-funds-in-kenya)
and [MMFs, SACCOs, Treasury bills and fixed deposits compared](/guides/mmf-vs-sacco-vs-treasury-bills-vs-fixed-deposit).
