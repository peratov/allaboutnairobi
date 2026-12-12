---
title: Household staff pay calculator for Nairobi
short_title: Household staff calculator
description: What a house manager, nanny, gardener or askari takes home and what they cost you in Nairobi, with the minimum wage, housing allowance and statutory deductions.
date_created: 2026-09-23
date_updated: 2026-12-12
tool: household-staff-calculator
---

Employing someone at home makes you an employer, with the same duties as a
company. This works out their payslip and your full monthly cost.

{% tool "household-staff-calculator" %}

## Using it

Enter the **basic monthly pay** you agreed, and tick the box if they live in
housing you provide. The calculator adds the housing allowance where it is
due, then shows two things: their payslip, and what employing them costs you
each month and each year.

## A worked example

A house worker who lives out, paid the Nairobi minimum of KES
{{ TOOL_EXAMPLES.staff.basic|shillings }}:

| | KES |
| --- | --- |
| Basic pay | {{ TOOL_EXAMPLES.staff.basic|shillings }} |
| Housing allowance ({{ HOUSING_ALLOWANCE_RATE|percent }}%) | {{ TOOL_EXAMPLES.staff.allowance|shillings }} |
| Gross pay | {{ TOOL_EXAMPLES.staff.gross|shillings }} |
| NSSF, SHIF and Housing Levy | − {{ (TOOL_EXAMPLES.staff.nssf + TOOL_EXAMPLES.staff.shif + TOOL_EXAMPLES.staff.levy)|shillings }} |
| PAYE | {{ TOOL_EXAMPLES.staff.paye|shillings }} |
| **What they take home** | **{{ TOOL_EXAMPLES.staff.net|shillings }}** |
| **What you pay in total** | **{{ TOOL_EXAMPLES.staff.employer|shillings }}** |

PAYE is nothing at this wage because personal relief covers it.

## The rules it applies

- **Minimum wage.** A general labourer in Nairobi - which covers house workers,
  cleaners, gardeners and day watchmen - must be paid at least KES
  {{ NAIROBI_MIN_WAGE_GENERAL_LABOURER|shillings }} a month from 1 May 2026.
- **Housing allowance.** If you do not provide housing, you must pay
  {{ HOUSING_ALLOWANCE_RATE|percent }}% of basic pay on top.
- **Deductions.** NSSF, SHIF and the Housing Levy apply to household staff just
  as to anyone else. PAYE is usually nothing at these wages, because personal
  relief covers it.

## Next

- [Hiring household staff in Nairobi](/guides/hiring-household-staff)
- [Working in Kenya](/guides/working-in-kenya)

## Questions people ask

**Do I really have to register as an employer?** Yes. To pay NSSF, SHIF and
the Housing Levy over you need employer accounts with NSSF, SHA and KRA. Many
households do not, and the worker loses the pension and health cover.

**Can I pay less and give food instead?** Food is welcome, but it does not
count towards the minimum wage. Only housing you provide removes the housing
allowance.

**What about leave and holidays?** House workers have the same rights as any
employee: at least {{ ANNUAL_LEAVE_DAYS }} days of annual leave, public
holidays and sick leave. See the [leave calculator](/tools/leave-calculator).
