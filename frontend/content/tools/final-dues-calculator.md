---
title: "Final dues calculator for Kenya: redundancy or resigning"
short_title: Final dues calculator
description: "Work out what you're owed when a job in Kenya ends: salary to your last day, untaken leave, notice pay and severance, and what to do if you aren't paid."
date_created: 2026-09-23
date_updated: 2026-12-12
tool: final-dues-calculator
---

When a job ends, the employer owes more than the last month's salary. This
adds up the legal minimums under the Employment Act.

{% tool "final-dues-calculator" %}

## Using it

1. **Why the job is ending.** Only redundancy brings severance pay.
2. **Monthly basic pay** and **completed years** of service.
3. **Days worked** in the last month and not yet paid, and **leave earned and
   not taken**.
4. **Notice**, and whether it is paid instead of worked.
5. **How a day's pay is worked out.** Employers divide monthly pay by 30 or by
   26 working days; ask which yours uses.

## A worked example

Someone made redundant after {{ TOOL_EXAMPLES.dues.years }} years on KES
{{ TOOL_EXAMPLES.dues.pay|shillings }} a month, with a day's pay as a thirtieth (KES
{{ TOOL_EXAMPLES.dues.day|shillings }}):

| | KES |
| --- | --- |
| {{ TOOL_EXAMPLES.dues.worked_days }} days worked, unpaid | {{ TOOL_EXAMPLES.dues.worked|shillings }} |
| {{ TOOL_EXAMPLES.dues.leave_days }} days of untaken leave | {{ TOOL_EXAMPLES.dues.leave|shillings }} |
| {{ NOTICE_DAYS_MONTHLY_PAID }} days' notice, paid | {{ TOOL_EXAMPLES.dues.notice|shillings }} |
| Severance, {{ SEVERANCE_DAYS_PER_YEAR }} days for each of {{ TOOL_EXAMPLES.dues.years }} years | {{ TOOL_EXAMPLES.dues.severance|shillings }} |
| **Total, before tax** | **{{ TOOL_EXAMPLES.dues.total|shillings }}** |

## What goes into it

- **Salary** for every day worked up to the last day.
- **Untaken annual leave.** You earn at least {{ ANNUAL_LEAVE_DAYS }} working
  days a year, and leave not taken is paid out when the job ends.
- **Notice.** At least {{ NOTICE_DAYS_MONTHLY_PAID }} days for someone paid
  monthly, unless the contract says more. The employer can pay it instead of
  having you work it.
- **Severance on redundancy** - at least {{ SEVERANCE_DAYS_PER_YEAR }} days'
  pay for each completed year of service.

## If you are not paid

Raise it in writing first, then with the county labour office. Claims can go
to the Employment and Labour Relations Court. See
[Working in Kenya](/guides/working-in-kenya#when-things-go-wrong).

## Questions people ask

**Do I get severance if I resign or am dismissed?** No. Severance is for
redundancy. Salary owed, untaken leave and, where it applies, notice pay are
due however the job ends.

**What else should I get?** A **certificate of service**, which the employer
must give whatever the reason for leaving, and your NSSF contributions paid up
to date. Check them on your [NSSF statement](/guides/checking-your-nssf-statement).

**Is it taxed?** Yes, through PAYE. Ask for a final payslip that shows each
part, and a P9 for the year. See [Dismissal and
redundancy](/guides/dismissal-and-redundancy-in-kenya).
