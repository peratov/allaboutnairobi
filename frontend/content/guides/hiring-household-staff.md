---
title: Hiring household staff in Nairobi
short_title: Household staff
description: Employing a house manager, nanny, gardener or askari in Nairobi - finding someone, the minimum wage, contracts, deductions, leave and fair notice.
date_created: 2026-09-23
date_updated: 2026-12-26
---

Many Nairobi households employ someone at home: a house manager (often called
a house help), a nanny, a gardener, a driver or an [[askari]]. If you do, you
are an employer, with the same legal duties as a company.

## Finding someone

- **Referrals** from friends, neighbours and colleagues are the most common
  route, and usually the best.
- **Agencies** screen candidates and often offer a replacement period. Ask
  what their fee covers and check reviews.
- **Check** ID, references (call them), and ask for a
  [[good conduct certificate]]. Agree a trial period.

## Pay

- **Minimum wage.** In Nairobi, a house worker, gardener or day watchman must
  be paid at least **KES {{ NAIROBI_MIN_WAGE_GENERAL_LABOURER|shillings }} a
  month** from 1 May 2026. Experienced nannies and house managers are
  usually paid more.
- **Housing allowance.** If they do not live in, you must add
  {{ HOUSING_ALLOWANCE_RATE|percent }}% of basic pay. If they live in, provide
  decent accommodation and food as agreed.
- **Pay on time**, by M-Pesa or bank transfer, and give a payslip.

Work out take-home pay and your total cost with the
[household staff calculator](/tools/household-staff-calculator).

## Deductions and registration

You must register as an employer and pay over, every month:

- **[[NSSF]]** - {{ NSSF_RATE|percent }}% from their pay and the same from you.
- **[[SHIF]]** - {{ SHIF_RATE|percent }}% of their gross, minimum KES
  {{ SHIF_MINIMUM|shillings }}.
- **[[Housing Levy]]** - {{ HOUSING_LEVY_RATE|percent }}% from them and the
  same from you, paid through [[iTax]].
- **PAYE** - usually nothing at these wages, after personal relief.

These contributions give your employee a pension and health cover, so they
matter to them as much as to the taxman.

## The contract

Put it in writing - it is required for any job of three months or more. Cover:

- Duties and working hours, including any live-in hours
- Pay, the pay date and how it is paid
- The weekly rest day - at least one full day a week
- Annual leave - at least {{ ANNUAL_LEAVE_DAYS }} working days a year after
  twelve months - and public holidays
- Sick leave, and what happens if they need time off to travel
  [[upcountry]]
- Notice, on both sides

See the [employment contract checklist](/docs/employment-contract-checklist).

## Ending the job

Give the notice in the contract, or at least {{ NOTICE_DAYS_MONTHLY_PAID }}
days if they are paid monthly, and pay everything owed: salary to the last day
and any leave not taken. Dismissal needs a fair reason and a chance for them to
respond. Give a certificate of service.

## A first week that works

- **Day 1:** show them the house, the main switch, the gas valve and the first aid box. Go through your hours, their room and the food.
- **Day 2:** do the main jobs together once. What is obvious to you may be new to them.
- **Day 3:** go over emergencies: your numbers, a neighbour, the nearest hospital, and what to do if a child chokes or a stranger is at the gate.
- **Day 7:** sit down for ten minutes. What is going well? What isn't clear?

If someone will be alone with a baby, pay for a first aid course. It is a small cost for what it gives you.

## Difficult moments

- **An advance on salary.** Common, often for fees or illness. Agree the amount and the monthly deduction in writing.
- **Something has gone missing.** Look properly first, and never search someone's body or hold on to their ID or wages.
- **They want to leave.** Ask why. Rest days and respect come up as often as money.
- **You are moving away.** Tell them early, pay what is due, and write a reference with a number that works.

## Live-in help

Living in doesn't mean being on call all day and night. Write down when the day ends, who gets up for the baby, and who works on Sunday. Give them a lockable room, the same food as the family, and time on the phone with their own children. Don't hire anyone under 18.

{% set w = NAIROBI_MIN_WAGE_GENERAL_LABOURER %}{% set h = (w * HOUSING_ALLOWANCE_RATE / 100)|round|int %}{% set g = w + h %}{% set n = (g * NSSF_RATE / 100)|round|int %}{% set l = (g * HOUSING_LEVY_RATE / 100)|round|int %}{% set s = [(g * SHIF_RATE / 100)|round|int, SHIF_MINIMUM]|max %}
## What the lowest legal wage costs you

For someone who doesn't live in, in Nairobi:

| A month | KES |
| --- | --- |
| Basic pay | {{ w|shillings }} |
| Housing allowance | {{ h|shillings }} |
| **Gross pay** | **{{ g|shillings }}** |
| Your NSSF share | {{ n|shillings }} |
| Your Housing Levy share | {{ l|shillings }} |
| **You pay in all** | **{{ (g + n + l)|shillings }}** |
| They receive, after their NSSF, SHIF and levy | {{ (g - n - l - s)|shillings }} |

Put aside a twelfth for the month when they're on leave and you need someone else.

## Four questions for a reference

"What did they do for you? Why did they leave? Were they ever alone with your children? Would you take them back tomorrow?" Listen for the pause before the last answer.

## Next

- [Minimum wage in Kenya](/guides/minimum-wage-in-kenya)
- [Household staff calculator](/tools/household-staff-calculator)
- [Working in Kenya](/guides/working-in-kenya)
- [Caring for elderly parents](/guides/caring-for-elderly-parents-in-kenya)
- [Laundry and dry cleaning](/guides/laundry-and-dry-cleaning-in-nairobi)
