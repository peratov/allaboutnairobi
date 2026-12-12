---
title: Kenyan salary calculator - take-home pay after PAYE, NSSF, SHIF and Housing Levy
short_title: Salary calculator
description: Work out your take-home pay in Kenya from your gross salary, or the gross you need for a take-home figure, with 2026 PAYE, NSSF, SHIF and Housing Levy.
date_created: 2026-09-23
date_updated: 2026-12-12
tool: salary-calculator
---

Enter a monthly salary to see every deduction on a Kenyan payslip, or switch
to "The take-home I want" to find the gross salary to ask for.

{% tool "salary-calculator" %}

## Using it

Choose **My gross salary** to see what comes off it, or **The take-home I
want** to find the gross to ask for in a job offer. Enter the monthly amount.
The calculator lists each deduction, the taxable pay and what reaches your
account.

## A worked example

A gross salary of KES {{ TOOL_EXAMPLES.salary.gross|shillings }} a month:

| | KES |
| --- | --- |
| Gross pay | {{ TOOL_EXAMPLES.salary.gross|shillings }} |
| NSSF | − {{ TOOL_EXAMPLES.salary.nssf|shillings }} |
| SHIF | − {{ TOOL_EXAMPLES.salary.shif|shillings }} |
| Housing Levy | − {{ TOOL_EXAMPLES.salary.levy|shillings }} |
| Taxable pay | {{ TOOL_EXAMPLES.salary.taxable|shillings }} |
| PAYE, after personal relief | − {{ TOOL_EXAMPLES.salary.paye|shillings }} |
| **Take-home** | **{{ TOOL_EXAMPLES.salary.net|shillings }}** |

The employer also pays its own NSSF and Housing Levy shares on top, so this
job costs it about KES {{ TOOL_EXAMPLES.salary.employer|shillings }} a month.

## What it uses

- **NSSF** at {{ NSSF_RATE|percent }}% of pay up to KES
  {{ NSSF_UPPER_EARNINGS_LIMIT|shillings }}, in two tiers.
- **SHIF** at {{ SHIF_RATE|percent }}% of gross pay, at least KES
  {{ SHIF_MINIMUM|shillings }}.
- **The Housing Levy** at {{ HOUSING_LEVY_RATE|percent }}% of gross pay.
- **PAYE** in five bands from {{ PAYE_RATE_1|percent }}% to
  {{ PAYE_TOP_RATE|percent }}%, worked out after the three deductions above,
  less personal relief of KES {{ PERSONAL_RELIEF_MONTHLY|shillings }} a month.

Every step is explained, with a worked example, in
[PAYE, NSSF, SHIF and the Housing Levy](/guides/paye-and-taxes).

## When your payslip differs

- **Only part of your pay is pensionable.** Some employers work NSSF out on
  basic pay only, which lowers it.
- **You have other reliefs**, such as insurance relief or a pension scheme,
  which your employer may apply through payroll.
- **You are paid a bonus or arrears** this month, which is taxed in the month
  it is paid.

Nothing you type here leaves your device.
