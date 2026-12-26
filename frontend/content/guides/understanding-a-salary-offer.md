---
title: Understanding a salary offer in Nairobi
short_title: Salary offers
description: How to read and compare a job offer in Nairobi - gross vs take-home pay, allowances, medical cover, pension, and the questions to ask before you accept.
date_created: 2026-09-28
date_updated: 2026-12-26
---

Job offers in Kenya are usually quoted as a **gross monthly salary**. What
reaches your bank account is noticeably less, and benefits can be worth as
much as a pay rise. This is how to compare offers properly.

## Gross vs take-home

From your gross pay, your employer deducts:

- **PAYE** (income tax), from 10% up to 35% on the top band.
- **NSSF**, {{ NSSF_RATE|percent }}% up to the upper earnings limit.
- **SHIF**, {{ SHIF_RATE|percent }}% for the Social Health Authority.
- **The Housing Levy**, {{ HOUSING_LEVY_RATE|percent }}%.

Put any offer into the [salary calculator](/tools/salary-calculator) to see
your net pay. See [PAYE and taxes](/guides/paye-and-taxes) for how each
deduction works.

## What else is in the package

- **Allowances** - house, transport or airtime. Most are taxable, and
  counted in gross pay.
- **Medical cover** - private cover for you and often your family. Check the
  limits; this can be worth hundreds of thousands of shillings a year. See
  [Private health insurance](/guides/health-insurance-in-kenya).
- **Pension** - an employer pension scheme on top of NSSF, often with the
  employer matching your contributions.
- **Bonus** - ask whether it is guaranteed or discretionary, and how it has
  paid out in the past.
- **Leave** - the legal minimum is {{ ANNUAL_LEAVE_DAYS }} working days a
  year; many employers give more.
- **Staff loans and mortgages** - banks especially offer cheaper loans to
  staff.

## Questions to ask

1. Is the figure **gross or net**, and monthly or annual?
2. Which **allowances** are included, and are they taxable?
3. What does the **medical cover** include, and does it cover my family?
4. Is there a **pension scheme**, and what does the employer contribute?
5. How long is **probation**, and what is the **notice period**?
6. When are **salary reviews**, and how are increases decided?
7. For expatriate roles - who pays for the **work permit**, relocation,
   housing, school fees and flights home?

## Comparing salaries

Salaries vary widely by sector. International organisations, banks, large
technology companies and NGOs usually pay more than local private firms, and
far more than the minimum wage. Useful ways to benchmark:

- **Ask people in the same role**, and recruiters in your field.
- **Look at advertised ranges** on job boards.
- **Use published salary surveys** from recruitment firms, knowing they
  reflect larger employers.

See [Finding a job in Nairobi](/guides/finding-a-job-in-nairobi).

## Get it in writing

Before you resign from your current job, get a **written contract** stating the
salary, benefits, start date, probation and notice. See
[Working in Kenya](/guides/working-in-kenya#the-contract).

{% set ns = namespace(out=[]) %}{% for g in [100000, 110000] %}{% set nssf = [g, NSSF_UPPER_EARNINGS_LIMIT]|min * NSSF_RATE / 100 %}{% set shif = g * SHIF_RATE / 100 %}{% set levy = g * HOUSING_LEVY_RATE / 100 %}{% set tx = g - nssf - shif - levy %}{% set paye = PAYE_BAND_1_LIMIT * PAYE_RATE_1 / 100 + (PAYE_BAND_2_LIMIT - PAYE_BAND_1_LIMIT) * PAYE_RATE_2 / 100 + (tx - PAYE_BAND_2_LIMIT) * PAYE_RATE_3 / 100 - PERSONAL_RELIEF_MONTHLY %}{% set ns.out = ns.out + [g - nssf - shif - levy - paye] %}{% endfor %}
## What a KES 10,000 rise is worth

On a gross salary of KES 100,000 you take home about KES {{ ns.out[0]|round|int|shillings }}. At KES 110,000 it is about KES {{ ns.out[1]|round|int|shillings }}. A rise of KES 10,000 puts roughly **KES {{ (ns.out[1] - ns.out[0])|round|int|shillings }}** in your pocket.

## Comparing two offers

| | Offer A | Offer B |
| --- | --- | --- |
| Gross a month | 120,000 | 105,000 |
| Employer pension | None | 10%, or 10,500 |
| Medical cover | You only | You and family |
| Commute | 2 hours a day | 30 minutes, or home |
| Contract | One year | Permanent |

On paper A pays KES 15,000 more. The pension alone closes most of that gap, and a family medical policy bought privately could cost more than the rest. Put a price on each line before you choose.

## Asking for more

- Wait for the offer. You are in the strongest position between "we want you" and "I accept".
- Give one figure and a reason: "Based on the role and my five years in it, I was expecting 130,000."
- Then stop talking.
- If the salary is fixed, ask for a review after probation, extra leave, a phone allowance, or a later start date.
- Get the answer in the letter, not on the phone.

Employers often ask for your current payslip. You can say that you would rather discuss the value of this role.

## Read these lines twice

- **"Up to"** before a bonus. It can mean nothing.
- **"Consolidated"** pay. House allowance is already inside.
- **"Consultant"** or "contractor", for a normal full-time job. You'd have no leave, notice or pension.
- **A bond** for training, or a long ban on joining a competitor
- **"Any other duties"** together with "any location in Kenya"
- **Net salary quoted**, with nothing about who pays the tax

Ask about each one before you sign. The answers often improve the offer.

## Next

- [Salary calculator](/tools/salary-calculator)
- [Cost of living in Nairobi](/guides/cost-of-living-in-nairobi)
- [Minimum wage in Kenya](/guides/minimum-wage-in-kenya)
