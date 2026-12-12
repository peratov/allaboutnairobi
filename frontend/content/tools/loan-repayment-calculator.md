---
title: Kenya loan repayment calculator - reducing balance and flat rate
short_title: Loan calculator
description: Monthly repayments and total interest on a bank, SACCO or car loan in Kenya, and what a flat rate really costs as a reducing-balance rate.
date_created: 2026-09-23
date_updated: 2026-12-12
tool: loan-repayment-calculator
---

Kenyan lenders quote interest in two ways, and they are not comparable:

- **Reducing balance** - interest is charged on what you still owe, so it falls
  as you repay. Banks usually quote this way.
- **Flat rate** - interest is charged on the full amount for the whole term.
  Some SACCOs, microfinance lenders and car financiers quote this way, and a
  flat rate costs almost twice as much as the same number on a reducing
  balance.

{% tool "loan-repayment-calculator" %}

## Using it

Enter the **amount**, the **rate** the lender quotes, the **term** in months,
and **how the rate is quoted**. If you are not sure, ask the lender in
writing whether the rate is flat or on a reducing balance. For a flat rate,
the calculator also shows the reducing-balance rate it is really equal to.

## A worked example

KES {{ TOOL_EXAMPLES.loan.amount|shillings }} over {{ TOOL_EXAMPLES.loan.months }} months at
"{{ TOOL_EXAMPLES.loan.rate }}%":

| Quoted as | A month | Total interest |
| --- | --- | --- |
| Reducing balance | KES {{ TOOL_EXAMPLES.loan.reducing|shillings }} | KES {{ TOOL_EXAMPLES.loan.reducing_interest|shillings }} |
| Flat rate | KES {{ TOOL_EXAMPLES.loan.flat|shillings }} | KES {{ TOOL_EXAMPLES.loan.flat_interest|shillings }} |

The flat loan costs as much as a reducing-balance loan at about
{{ TOOL_EXAMPLES.loan.flat_equivalent }}%. The same number means a very different loan.

## Before you sign

- Ask for the **total cost of credit** in writing: interest plus processing
  fees, insurance and excise duty.
- Check whether you can **repay early**, and what that costs.
- Compare the monthly payment with your real take-home pay, using the
  [salary calculator](/tools/salary-calculator).

## Questions people ask

**Why is my bank's monthly figure higher?** Fees and insurance are often
added to the loan, so you pay interest on them too. Ask for the repayment
schedule.

**What happens if I miss a payment?** Lenders charge penalties and report
loans in arrears to the credit reference bureaus, which follows you to the
next lender. See [Checking your CRB status](/guides/checking-your-crb-status).

**Is a mobile loan cheaper?** Rarely, over a year. A fee of a few percent for
a month is a high yearly rate. See [What mobile loans really
cost](/guides/mobile-loans-true-cost).
