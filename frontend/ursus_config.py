"""
All About Nairobi - Ursus configuration.

Ursus turns `content/` (Markdown + YAML) plus `templates/` (Jinja2) into a
static site in `output/`. Constants come from content/constants.yaml and the
map data from content/geo/map-summary.yaml, which scripts/build_nairobi_map.py
generates.
"""

import json
import re
import logging
import os
import subprocess
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import yaml
from ursus.config import config

from extensions.context_processors.area_facts import build_area_facts
from extensions.context_processors.compare import build_compare
from extensions.release import is_released
from extensions.ad_breaks import ad_breaks
from extensions.figure_sources import figure_sources
from extensions.watched_figures import watched_note
from extensions.context_processors.hero_map import build_hero_map
from extensions.functions import (
    build_wikilinks_url,
    get_public_holidays,
    glossary_groups,
    load_constants_from_file,
    load_constants_metadata,
    or_list,
    patched_slugify,
    random_id,
    slugify_plain,
    to_compact,
    to_count,
    to_number,
    to_percent,
    to_shillings,
    to_usd,
)


def env_str(name: str, default: str = "") -> str:
    """An environment variable, treating an empty value as unset."""
    return (os.environ.get(name) or "").strip() or default


def load_yaml(relative: str, fallback):
    path = config.content_path / relative
    try:
        return yaml.safe_load(path.read_text(encoding="utf-8")) or fallback
    except FileNotFoundError:
        logging.warning("%s is missing; using an empty placeholder", relative)
        return fallback


config.content_path = Path(__file__).parent / "content"
config.templates_path = Path(__file__).parent / "templates"

ctx: dict = {}
ctx.update(load_constants_from_file(config.content_path / "constants.yaml"))

# PAYE as a list, for tables. Built from the constants so the bands are typed once.
ctx["PAYE_BANDS"] = [
    {"from": 0, "to": ctx["PAYE_BAND_1_LIMIT"], "rate": ctx["PAYE_RATE_1"]},
    {"from": ctx["PAYE_BAND_1_LIMIT"] + 1, "to": ctx["PAYE_BAND_2_LIMIT"], "rate": ctx["PAYE_RATE_2"]},
    {"from": ctx["PAYE_BAND_2_LIMIT"] + 1, "to": ctx["PAYE_BAND_3_LIMIT"], "rate": ctx["PAYE_RATE_3"]},
    {"from": ctx["PAYE_BAND_3_LIMIT"] + 1, "to": ctx["PAYE_BAND_4_LIMIT"], "rate": ctx["PAYE_RATE_4"]},
    {"from": ctx["PAYE_BAND_4_LIMIT"] + 1, "to": None, "rate": ctx["PAYE_TOP_RATE"]},
]

# The figures the calculators need, handed to the browser as JSON by the tool
# pages, so a calculator can never disagree with the guide that explains it.
ctx["TOOL_CONSTANTS"] = {
    name: float(ctx[name]) for name in (
        "PAYE_BAND_1_LIMIT", "PAYE_BAND_2_LIMIT", "PAYE_BAND_3_LIMIT", "PAYE_BAND_4_LIMIT",
        "PAYE_RATE_1", "PAYE_RATE_2", "PAYE_RATE_3", "PAYE_RATE_4", "PAYE_TOP_RATE",
        "PERSONAL_RELIEF_MONTHLY", "NSSF_RATE", "NSSF_LOWER_EARNINGS_LIMIT", "NSSF_UPPER_EARNINGS_LIMIT",
        "SHIF_RATE", "SHIF_MINIMUM", "HOUSING_LEVY_RATE", "VAT_RATE",
        "NAIROBI_MIN_WAGE_GENERAL_LABOURER", "HOUSING_ALLOWANCE_RATE",
        "STAMP_DUTY_URBAN", "STAMP_DUTY_RURAL", "MRI_RATE", "MRI_LOWER_LIMIT", "MRI_UPPER_LIMIT",
        "CAR_IMPORT_DUTY_RATE", "CAR_IDF_RATE", "CAR_RDL_RATE", "SEVERANCE_DAYS_PER_YEAR", "ANNUAL_LEAVE_DAYS",
        "NOTICE_DAYS_MONTHLY_PAID", "INTEREST_WHT_RATE", "NORMAL_WEEKLY_HOURS", "OVERTIME_RATE_NORMAL",
        "OVERTIME_RATE_REST_DAY", "TURNOVER_TAX_RATE", "TURNOVER_TAX_LOWER", "TURNOVER_TAX_UPPER",
        "WHT_PROFESSIONAL_RESIDENT", "WHT_PROFESSIONAL_THRESHOLD", "WHT_PROFESSIONAL_NONRESIDENT", "VAT_REGISTRATION_THRESHOLD",
        "ETA_FEE_USD", "VISITOR_INSURANCE_USD", "NNP_FEE_NONRESIDENT_USD", "NNP_FEE_CITIZEN", "MARA_FEE_LOW_USD", "MARA_FEE_PEAK_USD",
        "REMITTANCE_COST_TARGET", "REMITTANCE_COST_CEILING",
        "IMPORT_DUTY_BAND_ZERO", "IMPORT_DUTY_BAND_INTERMEDIATE", "IMPORT_DUTY_BAND_FINISHED", "IMPORT_DUTY_BAND_TOP",
        "PHONE_IMPORT_DUTY_RATE",
        "CAPITAL_GAINS_TAX_RATE", "NAIROBI_LAND_RATE", "MMF_AVERAGE_YIELD",
        "PENSION_DEDUCTION_MONTHLY", "NSSF_PENSIONABLE_AGE", "CBK_INFLATION_TARGET",
    )
}

# Site essentials
ctx["SITE_NAME"] = "All About Nairobi"
# Who the guides are by (the byline, the Article markup, /about#author) and who
# /terms#your-rights names as running the site, so change it with both in mind.
ctx["AUTHOR_NAME"] = "Yaw Eyram Anku"
ctx["SITE_TAGLINE"] = "Free guides and tools for living in Nairobi, Kenya"
ctx["SITE_DESCRIPTION"] = (
    "Practical, sourced guides to living in Nairobi: visas, housing, tax, "
    "M-Pesa, transport, health and schools, plus an interactive map of the city."
)
ctx["CANONICAL_DOMAIN"] = env_str("DOMAIN", "www.allaboutnairobi.com")
ctx["CANONICAL_ORIGIN"] = f"https://{ctx['CANONICAL_DOMAIN']}"
ctx["SITE_URL"] = env_str("SITE_URL", "")
ctx["CONTACT_EMAIL"] = env_str("CONTACT_EMAIL", "hello@allaboutnairobi.com")
ctx["X_HANDLE"] = env_str("X_HANDLE", "AllAboutNairobi")
ctx["X_URL"] = f"https://x.com/{ctx['X_HANDLE']}"
ctx["SUPPORT_URL"] = env_str("SUPPORT_URL", "https://buymeacoffee.com/allaboutnairobi")

# Analytics are off unless this site's own IDs are configured.
ctx["GA_MEASUREMENT_ID"] = env_str("GA_MEASUREMENT_ID", "G-G0SGZ244K0")
ctx["CLARITY_PROJECT_ID"] = env_str("CLARITY_PROJECT_ID", "ymtnkudhcj")
# Analytics load only on the production deployment, so local builds and
# Vercel preview deploys never record sessions.
ctx["IS_PRODUCTION"] = env_str("VERCEL_ENV") == "production" or env_str("FORCE_ANALYTICS") == "1"
# Google AdSense (Auto ads). The publisher id is public - it is in every
# page's source and in /ads.txt. ADSENSE_CLIENT="" switches ads off.
ctx["ADSENSE_CLIENT"] = env_str("ADSENSE_CLIENT", "ca-pub-4576059307781134")
# The site's own ad places, between sections (extensions/ad_breaks.py and
# _blocks/adSlot.html). Off until ADSENSE_SLOT names a display ad unit made
# in the AdSense dashboard; with it empty, pages are exactly what they were.
# ADS_PREVIEW=1 draws every slot locally with a stand-in box instead.
ctx["ADSENSE_SLOT"] = env_str("ADSENSE_SLOT", "")
ctx["ADS_PREVIEW"] = env_str("ADS_PREVIEW") == "1"
ctx["GOOGLE_SITE_VERIFICATION"] = env_str("GOOGLE_SITE_VERIFICATION")
ctx["BING_SITE_VERIFICATION"] = env_str("BING_SITE_VERIFICATION")

ctx["NEWSLETTER_ACTION"] = env_str("NEWSLETTER_ACTION")
ctx["NEWSLETTER_FIELD"] = env_str("NEWSLETTER_FIELD", "email")
ctx["NEWSLETTER_PROVIDER"] = env_str("NEWSLETTER_PROVIDER", "the email service that runs the list")

# Time
ctx["now"] = datetime.now(ZoneInfo("Africa/Nairobi"))
ctx["current_year"] = date.today().year
ctx["CONTENT_LAST_UPDATED"] = date.today()


# Where each constant comes from and when it was last checked, for the home
# page's "The numbers, today": a link if the description carries one, else the
# law it names ("VAT Act 2013"), printed unlinked.
def _constant_sources() -> dict:
    out = {}
    for name, spec in load_constants_metadata(config.content_path / "constants.yaml").items():
        text = str(spec.get("description", ""))
        found = re.search(r"https://[^\s)>\]]+", text)
        url = found.group(0).rstrip(".,;") if found else None
        checked = spec.get("last_verified")
        act = re.search(r"\b(?:[A-Z][A-Za-z()]* )+Act(?:,? \d{4})?", text)
        out[name] = {
            "checked": date.fromisoformat(str(checked)) if checked else None,
            "url": url,
            "host": url.split("/")[2].removeprefix("www.") if url else None,
            # A `source:` names the Act or the body that publishes a figure
            # whose description carries no link; it is printed unlinked.
            "act": spec.get("source") or (act.group(0) if act else None),
        }
    return out


ctx["CONSTANT_SOURCES"] = _constant_sources()


def _tool_examples() -> dict:
    """
    The worked examples on the calculators' own pages, after All About Accra,
    so a reader (or a reviewer) without scripting still sees what each tool
    works out. The inputs are round illustrations, called examples on the
    page; every rate comes from the constants, so the examples move with them.
    Amounts are whole shillings, as the calculators show them.
    """
    def num(name):
        return float(ctx[name])

    out = {}
    # VAT: a price before VAT, and a price with VAT inside it.
    vat = num("VAT_RATE") / 100
    out["vat_net"] = 10000
    out["vat_vat"] = round(10000 * vat)
    out["vat_gross"] = 5800
    out["vat_gross_net"] = round(out["vat_gross"] / (1 + vat))
    out["vat_gross_tax"] = out["vat_gross"] - out["vat_gross_net"]
    # Overtime: the general labourer's minimum wage, ten hours on working days
    # and four on a rest day, at the regulations' normal week.
    pay = num("NAIROBI_MIN_WAGE_GENERAL_LABOURER")
    hourly = pay / (num("NORMAL_WEEKLY_HOURS") * 52 / 12)
    normal = 10 * hourly * num("OVERTIME_RATE_NORMAL")
    rest = 4 * hourly * num("OVERTIME_RATE_REST_DAY")
    out.update(ot_pay=round(pay), ot_hourly=round(hourly), ot_normal_hours=10, ot_rest_hours=4,
               ot_normal=round(normal), ot_rest=round(rest), ot_total=round(normal + rest))
    # Stamp duty: a KES 8 million flat in Nairobi.
    out["sd_price"] = 8_000_000
    out["sd_duty"] = round(8_000_000 * num("STAMP_DUTY_URBAN") / 100)
    # Savings: KES 100,000 left for a year at the average money market yield,
    # interest added monthly and taxed at source, as the calculator does it.
    balance, interest = 100_000.0, 0.0
    keep = 1 - num("INTEREST_WHT_RATE") / 100
    for _ in range(12):
        earned = balance * num("MMF_AVERAGE_YIELD") / 100 / 12
        interest += earned
        balance += earned * keep
    out.update(sav_start=100_000, sav_interest=round(interest), sav_tax=round(interest * (1 - keep)),
               sav_end=round(balance))
    # Leave: seven months into the leave year, five days taken.
    per_month = num("ANNUAL_LEAVE_DAYS") / 12
    out.update(leave_per_month=round(per_month, 2), leave_months=7, leave_taken=5,
               leave_earned=round(per_month * 7, 2), leave_left=round(per_month * 7 - 5, 2))
    # Mortgage: KES 150,000 take-home, 40% of it on repayments, over 20 years
    # at the KMRC-backed rate, with a 10% deposit.
    payment = 150_000 * 0.40
    r, n = num("MORTGAGE_RATE_KMRC") / 100 / 12, 20 * 12
    loan = payment * (1 - (1 + r) ** -n) / r
    price = loan / 0.9
    out.update(mtg_income=150_000, mtg_share=40, mtg_years=20, mtg_deposit_share=10,
               mtg_payment=round(payment), mtg_loan=round(loan, -3), mtg_price=round(price, -3),
               mtg_deposit=round(price - loan, -3),
               mtg_duty=round(price * num("STAMP_DUTY_URBAN") / 100, -3))

    # Payroll, as templates/js/utils/payroll.mjs works it out: NSSF, SHIF and
    # the Housing Levy come off before PAYE. Keep the two in step.
    def payslip(gross):
        rate = num("NSSF_RATE") / 100
        nssf = (min(gross, num("NSSF_LOWER_EARNINGS_LIMIT")) * rate
                + max(0, min(gross, num("NSSF_UPPER_EARNINGS_LIMIT")) - num("NSSF_LOWER_EARNINGS_LIMIT")) * rate)
        shif = max(gross * num("SHIF_RATE") / 100, num("SHIF_MINIMUM"))
        levy = gross * num("HOUSING_LEVY_RATE") / 100
        taxable = max(0, gross - nssf - shif - levy)
        tax, previous = 0.0, 0.0
        for limit, band in (("PAYE_BAND_1_LIMIT", "PAYE_RATE_1"), ("PAYE_BAND_2_LIMIT", "PAYE_RATE_2"),
                            ("PAYE_BAND_3_LIMIT", "PAYE_RATE_3"), ("PAYE_BAND_4_LIMIT", "PAYE_RATE_4"),
                            (None, "PAYE_TOP_RATE")):
            up_to = num(limit) if limit else float("inf")
            if taxable <= previous:
                break
            tax += (min(taxable, up_to) - previous) * num(band) / 100
            previous = up_to
        paye = max(0, tax - num("PERSONAL_RELIEF_MONTHLY"))
        return {"gross": round(gross), "nssf": round(nssf), "shif": round(shif), "levy": round(levy),
                "taxable": round(taxable), "paye": round(paye), "net": round(gross - nssf - shif - levy - paye),
                "employer": round(gross + nssf + levy)}

    def gross_net(gross):
        return payslip(gross)["net"]

    out["salary"] = payslip(100_000)
    # Cost of living: the gross pay that leaves KES 80,000 after deductions.
    low, high = 80_000.0, 200_000.0
    for _ in range(60):
        mid = (low + high) / 2
        low, high = (mid, high) if gross_net(mid) < 80_000 else (low, mid)
    out["col"] = {"take_home": 80_000, **payslip(round(high))}
    basic = num("NAIROBI_MIN_WAGE_GENERAL_LABOURER")
    allowance = basic * num("HOUSING_ALLOWANCE_RATE") / 100
    out["staff"] = {**payslip(basic + allowance), "basic": round(basic), "allowance": round(allowance)}

    # Final dues: KES 60,000 a month, redundancy after four years, a day's
    # pay as a thirtieth, ten unpaid days, seven days' leave, notice paid.
    day = 60_000 / 30
    severance = day * num("SEVERANCE_DAYS_PER_YEAR") * 4
    notice = day * num("NOTICE_DAYS_MONTHLY_PAID")
    out["dues"] = {"pay": 60_000, "years": 4, "day": round(day), "worked_days": 10, "worked": round(day * 10),
                   "leave_days": 7, "leave": round(day * 7), "notice": round(notice),
                   "severance": round(severance),
                   "total": round(day * 10 + day * 7 + notice + severance)}

    # Land rates on a plot whose unimproved site value is KES 10 million.
    out["land"] = {"value": 10_000_000, "yearly": round(10_000_000 * num("NAIROBI_LAND_RATE") / 100)}
    out["land"]["monthly"] = round(out["land"]["yearly"] / 12)

    # A loan of KES 500,000 over 36 months at 14% a year, quoted both ways.
    amount, rate, months = 500_000, 14, 36
    def reducing(r_year):
        r = r_year / 100 / 12
        return amount * r / (1 - (1 + r) ** -months)
    flat = (amount + amount * rate / 100 * months / 12) / months
    low, high = 0.0, 300.0
    for _ in range(80):
        mid = (low + high) / 2
        low, high = (mid, high) if reducing(mid) < flat else (low, mid)
    out["loan"] = {"amount": amount, "rate": rate, "months": months,
                   "reducing": round(reducing(rate)), "reducing_interest": round(reducing(rate) * months - amount),
                   "flat": round(flat), "flat_interest": round(flat * months - amount),
                   "flat_equivalent": round((low + high) / 2, 1)}

    # Taxes on round monthly amounts.
    out["mri"] = {"rent": 60_000, "tax": round(60_000 * num("MRI_RATE") / 100)}
    out["tot"] = {"sales": 250_000, "tax": round(250_000 * num("TURNOVER_TAX_RATE") / 100)}
    out["wht"] = {"fee": 100_000, "tax": round(100_000 * num("WHT_PROFESSIONAL_RESIDENT") / 100)}
    out["wht"]["received"] = out["wht"]["fee"] - out["wht"]["tax"]
    # Capital gains: bought for 6 million with 300,000 of buying costs, an
    # extension of 700,000, sold for 9 million with 450,000 of selling costs.
    cost = 6_000_000 + 300_000 + 700_000 + 450_000
    out["cgt"] = {"sale": 9_000_000, "paid": 6_000_000, "buying": 300_000, "improvements": 700_000,
                  "selling": 450_000, "cost": cost, "gain": 9_000_000 - cost,
                  "tax": round((9_000_000 - cost) * num("CAPITAL_GAINS_TAX_RATE") / 100),
                  "naive": round(9_000_000 * num("CAPITAL_GAINS_TAX_RATE") / 100)}

    # Move-in: KES 45,000 rent, two months' deposit, half a month to the agent.
    out["move"] = {"rent": 45_000, "deposit": 90_000, "agency": 22_500, "total": 45_000 + 90_000 + 22_500}

    # Rental yield: a KES 8 million flat let at 50,000, one month empty, with
    # 5,000 service charge, a 10% agent and 30,000 a year of repairs.
    collected = 50_000 * 11
    mri = collected * num("MRI_RATE") / 100 if num("MRI_LOWER_LIMIT") < collected <= num("MRI_UPPER_LIMIT") else 0
    net = collected - mri - collected * 0.10 - 5_000 * 12 - 30_000
    out["yield"] = {"price": 8_000_000, "rent": 50_000, "gross_pct": round(100 * 50_000 * 12 / 8_000_000, 1),
                    "collected": collected, "tax": round(mri), "agent": round(collected * 0.10),
                    "service": 60_000, "repairs": 30_000, "net": round(net),
                    "net_pct": round(100 * net / 8_000_000, 1)}
    return out


ctx["TOOL_EXAMPLES"] = _tool_examples()

_today = date.today()
ctx["UPCOMING_HOLIDAYS"] = [
    (day, name) for day, name in get_public_holidays([_today.year, _today.year + 1]).items()
    if _today <= day < _today.replace(year=_today.year + 1)
]
# The same, for the home page's "Now in Nairobi" strip, which picks the next
# one against the reader's clock rather than the build's.
ctx["UPCOMING_HOLIDAYS_JSON"] = json.dumps(
    [{"date": day.isoformat(), "name": name} for day, name in ctx["UPCOMING_HOLIDAYS"]],
    separators=(",", ":"),
).replace("</", "<\\/")

# Data
ctx["MAP"] = load_yaml("geo/map-summary.yaml", {})
ctx["HERO_MAP"] = build_hero_map()
ctx["FLIGHTS"] = load_yaml("geo/flights-summary.yaml", {"destinations": [], "airlines": []})
ctx["RADIO"] = load_yaml("geo/radio.yaml", {"stations": [], "meta": {}})
# Templates run under StrictUndefined, so fill the optional station fields once
# here rather than guarding every use.
for _station in ctx["RADIO"]["stations"]:
    for _field in ("frequency", "owner", "language", "homepage", "bitrate", "stream"):
        _station.setdefault(_field, None)
# The figures behind /data, summarised: every series' endpoints, extremes and
# scope. Written by scripts/build_dashboard_data.py beside the full
# templates/api/indicators.json that the dashboard itself fetches.
ctx["INDICATORS"] = load_yaml("geo/indicators-summary.yaml", {"meta": {}, "series": []})
# How Nairobi's households live, county and sub-county, from the 2019 census -
# Kenya's latest. Written by scripts/fetch_census_2019.py; the map build merges
# the sub-county rows into the map, and /map and /data print them.
ctx["CENSUS_2019"] = load_yaml("geo/census-2019.yaml", {"meta": {}, "county": {}, "subcounties": {}})
# The neighbourhood comparer: every neighbourhood joined to its constituency,
# its census sub-county and its distances. See the module.
ctx["COMPARE"] = build_compare(config.templates_path, config.content_path, is_released)
def _official_sources() -> dict:
    """Guide slug -> the official bodies to confirm it with, for the foot of the page."""
    data = load_yaml("geo/official-sources.yaml", {"sources": {}, "guides": {}})
    out = {}
    for guide, keys in data["guides"].items():
        assert (config.content_path / "guides" / f"{guide}.md").exists(), f"official-sources.yaml: no guide {guide}"
        for key in keys:
            assert key in data["sources"], f"official-sources.yaml: {guide} names unknown source {key}"
        out[f"guides/{guide}"] = [data["sources"][key] for key in keys]
    return out


ctx["OFFICIAL_SOURCES"] = _official_sources()

# The map and figures on each neighbourhood guide, from the same join.
ctx["AREA_FACTS"] = build_area_facts(config.templates_path, ctx["COMPARE"], ctx["CENSUS_2019"])
ctx["COMPARE_JSON"] = json.dumps(ctx["COMPARE"], ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
def _phrasebook():
    """The Swahili phrasebook (/tools/phrasebook), checked as it loads."""
    data = load_yaml("geo/phrasebook.yaml", None)
    ids, sections = set(), set()
    allowed = {"id", "en", "sw", "say", "sheng", "note"}
    count = sheng = 0
    for section in data["sections"]:
        assert section["id"] not in sections, f"phrasebook.yaml: duplicate section {section['id']}"
        sections.add(section["id"])
        for phrase in section["phrases"]:
            assert set(phrase) <= allowed, f"phrasebook.yaml: unknown field in {phrase}"
            for key in ("id", "en", "sw", "say"):
                assert isinstance(phrase.get(key), str) and phrase[key], f"phrasebook.yaml: {phrase} has no {key}"
            assert phrase["id"] not in ids, f"phrasebook.yaml: duplicate phrase {phrase['id']}"
            ids.add(phrase["id"])
            phrase.setdefault("sheng", None)
            phrase.setdefault("note", None)
            count += 1
            sheng += bool(phrase["sheng"])
    data["count"] = count
    data["sheng_count"] = sheng
    return data


ctx["PHRASEBOOK"] = _phrasebook()


def _mmf():
    """
    Money market funds for the comparer (/tools/mmf-comparer). Yields come from
    one monthly source so they compare; terms only where the fund confirms
    them. The after-tax yield is worked out here from INTEREST_WHT_RATE.
    """
    data = load_yaml("geo/mmf.yaml", None)
    allowed = {"id", "name", "manager", "currency", "yield", "minimum", "top_up", "fee", "terms", "terms_source"}
    keep = 1 - float(ctx["INTEREST_WHT_RATE"]) / 100
    seen = set()
    for fund in data["funds"]:
        assert set(fund) <= allowed, f"mmf.yaml: unknown field in {fund}"
        for key in ("id", "name", "manager", "currency"):
            assert fund.get(key), f"mmf.yaml: {fund} has no {key}"
        assert fund["id"] not in seen, f"mmf.yaml: duplicate fund {fund['id']}"
        seen.add(fund["id"])
        assert fund["currency"] in ("KES", "USD"), f"mmf.yaml: {fund['id']} currency must be KES or USD"
        for key in ("yield", "minimum", "top_up", "fee"):
            fund.setdefault(key, None)
            assert fund[key] is None or isinstance(fund[key], (int, float)), f"mmf.yaml: {fund['id']} {key} must be a number"
        assert fund["yield"] is None or 0 < fund["yield"] < 30, f"mmf.yaml: {fund['id']} yield looks wrong"
        if fund["minimum"] is not None or fund["fee"] is not None or fund.get("terms"):
            assert fund.get("terms_source"), f"mmf.yaml: {fund['id']} has terms but no terms_source"
        fund.setdefault("terms", None)
        fund.setdefault("terms_source", None)
        fund["net"] = round(fund["yield"] * keep, 2) if fund["yield"] is not None else None
    for currency in ("KES", "USD"):
        ranked = sorted((f for f in data["funds"] if f["currency"] == currency and f["yield"] is not None),
                        key=lambda f: -f["yield"])
        for i, fund in enumerate(ranked, 1):
            fund["rank"] = i
        data[currency] = ranked + [f for f in data["funds"] if f["currency"] == currency and f["yield"] is None]
        assert data["average"].get(currency), f"mmf.yaml: no average for {currency}"
    assert float(data["average"]["KES"]) == float(ctx["MMF_AVERAGE_YIELD"]), (
        "mmf.yaml: the KES average and MMF_AVERAGE_YIELD in constants.yaml must match"
    )
    data["average_net"] = {k: round(v * keep, 2) for k, v in data["average"].items()}
    return data


ctx["MMF"] = _mmf()


def _paperwork():
    """
    The paperwork planner's plans (/tools/paperwork-planner). {NAME} in the
    text prints a constant and {NAME|shillings} one as an amount, so a fee is
    never typed twice; a dead link, an unknown icon or a step waiting on an
    answer no question offers stops the build.
    """
    import re as _re
    from extensions.functions import to_shillings

    data = load_yaml("geo/paperwork.yaml", None)
    icons = {p.stem for p in (config.templates_path / "_icons").glob("*.svg")}

    def fill(text):
        def one(match):
            name, _, flt = match.group(1).partition("|")
            if name not in ctx:
                raise ValueError(f"paperwork.yaml: unknown constant {name}")
            return to_shillings(ctx[name]) if flt == "shillings" else str(ctx[name])
        return _re.sub(r"\{([A-Z0-9_]+(?:\|shillings)?)\}", one, str(text))

    def page_exists(href):
        if href.startswith("#plan="):
            return href[6:] in {t["id"] for t in data["tasks"]}
        path = href.lstrip("/").split("#")[0]
        return (config.content_path / f"{path}.md").exists()

    seen = set()
    for task in data["tasks"]:
        assert task["id"] not in seen, f"paperwork.yaml: duplicate task {task['id']}"
        seen.add(task["id"])
        assert task["symbol"] in icons, f"paperwork.yaml: no icon {task['symbol']}"
        assert (config.content_path / task["guide"]).exists(), f"paperwork.yaml: no {task['guide']}"
        task["guide_url"] = "/" + task["guide"][: -len(".md")]
        task["lead"] = fill(task["lead"])
        answers = {}
        for q in task.get("questions", []):
            q["text"] = fill(q["text"])
            answers[q["id"]] = {o["value"] for o in q["options"]}
            q["default"] = q["options"][0]["value"]
        task.setdefault("questions", [])
        step_ids = set()
        for step in task["steps"]:
            assert step["id"] not in step_ids, f"paperwork.yaml: duplicate step {task['id']}/{step['id']}"
            step_ids.add(step["id"])
            for field in ("title", "text", "where", "cost"):
                step[field] = fill(step[field]) if step.get(field) else None
            step["bring"] = [fill(b) for b in step.get("bring", [])]
            step.setdefault("links", [])
            for link in step["links"]:
                assert page_exists(link["href"]), f"paperwork.yaml: dead link {link['href']}"
            step["when"] = step.get("when") or {}
            for q, v in step["when"].items():
                assert q in answers and v in answers[q], f"paperwork.yaml: {task['id']}/{step['id']} waits on {q}={v}"
    return data


ctx["PAPERWORK"] = _paperwork()
ctx["AFCON"] = load_yaml("geo/afcon.yaml", {"meta": {}, "nairobi_venues": [], "key_dates": [], "stay_areas": []})
# The same data with dates as ISO strings, for pages that hand it to JavaScript.
ctx["AFCON_DATA"] = json.loads(json.dumps(ctx["AFCON"], default=str))

# What is in season in Nairobi, hand-kept with every source numbered. /seasons
# renders every item from it as HTML - the no-JavaScript page and what a
# crawler indexes - and the homepage's seasons card reads the same months.
#
# The photos' credits come from food-photos.yaml, which
# scripts/build_food_photos.py writes from the Wikimedia Commons API. Each is
# attached to its item here, and an item without one stops the build: most
# of these are CC BY-SA, and a photo shown without its author and licence is
# a photo used against its terms.
ctx["AGRICULTURE"] = yaml.safe_load(
    (config.content_path / "geo" / "agriculture.yaml").read_text(encoding="utf-8")
)
_food_photos = yaml.safe_load(
    (config.content_path / "geo" / "food-photos.yaml").read_text(encoding="utf-8")
)["photos"]
for _item in ctx["AGRICULTURE"]["items"]:
    if _item["id"] not in _food_photos:
        raise ValueError(f"agriculture.yaml: {_item['id']} has no photo in food-photos.yaml")
    _item["photo"] = _food_photos[_item["id"]]
    _unknown = [s for s in _item["sources"] if s not in ctx["AGRICULTURE"]["sources"]]
    if _unknown:
        raise ValueError(f"agriculture.yaml: {_item['id']} cites unknown sources {_unknown}")
for _area in ctx["AGRICULTURE"]["areas"]:
    _unknown = [s for s in _area["sources"] if s not in ctx["AGRICULTURE"]["sources"]]
    if _unknown:
        raise ValueError(f"agriculture.yaml: {_area['name']} cites unknown sources {_unknown}")

_MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July",
                "August", "September", "October", "November", "December"]


def month_span(months: list[int]) -> str:
    """[4, 5, 6, 11, 12, 1] -> "April to June and November to January".

    Runs wrap round the new year, so December, January and February are one
    run rather than two. Used for the words a screen reader hears in place of
    each item's twelve-month strip.
    """
    have = sorted(set(months))
    if not have:
        return ""
    if len(have) == 12:
        return "all year"
    runs: list[list[int]] = []
    for m in have:
        if runs and m == runs[-1][-1] + 1:
            runs[-1].append(m)
        else:
            runs.append([m])
    # Join a run ending in December to one starting in January, and say it
    # last: maize is "July and August and January and February".
    if len(runs) > 1 and runs[-1][-1] == 12 and runs[0][0] == 1:
        runs.append(runs.pop() + runs.pop(0))

    def say(r: list[int]) -> str:
        if len(r) == 1:
            return _MONTH_NAMES[r[0] - 1]
        # "May and June" alone; inside a list, "to" keeps the runs apart.
        joiner = " and " if len(r) == 2 and len(runs) == 1 else " to "
        return _MONTH_NAMES[r[0] - 1] + joiner + _MONTH_NAMES[r[-1] - 1]

    words = [say(r) for r in runs]
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " and " + words[-1]


for _item in ctx["AGRICULTURE"]["items"]:
    _best = f", best {month_span(_item['peak'])}" if _item["peak"] else ""
    if _item["basis"] == "unknown":
        _item["when"] = "Season not confirmed"
    elif _item["year"]:
        _item["when"] = "All year" + _best
    else:
        _span = month_span(_item["supply"])
        _item["when"] = _span[:1].upper() + _span[1:] + _best
ctx["month_span"] = month_span
_agri_checked = date.fromisoformat(str(ctx["AGRICULTURE"]["meta"]["compiled"]))
ctx["AGRICULTURE_COMPILED_ON"] = f"{_agri_checked.day} {_agri_checked:%B %Y}"
# What /seasons' script needs to decide "in season" against the reader's own
# clock - months, never words; the words are already in the HTML. Escaped for
# a <script> element: a "</" in the data would end it.
ctx["AGRICULTURE_SEASONS_JSON"] = json.dumps({
    "items": [
        {k: i[k] for k in ("id", "group", "kind", "name", "supply", "peak", "year", "basis")}
        for i in ctx["AGRICULTURE"]["items"]
    ],
    "rains": ctx["AGRICULTURE"]["rains"],
    "calendar": ctx["AGRICULTURE"]["calendar"],
}, separators=(",", ":")).replace("</", "<\\/")
ctx["AGRICULTURE_ITEM"] = {i["id"]: i for i in ctx["AGRICULTURE"]["items"]}


def _agri_build_month(m: int) -> dict:
    """
    The month the build runs in, in Nairobi, so /seasons paints its month
    panel already filled. seasons.mjs redraws it for the reader's own month,
    and changes nothing when the two agree - which the daily rebuild keeps
    true. Painting it empty and filling it later shifted the page by 0.4 on a
    phone (2026-11, after All About Accra).
    """
    names = ["January", "February", "March", "April", "May", "June", "July",
             "August", "September", "October", "November", "December"]
    known = [i for i in ctx["AGRICULTURE"]["items"] if i["basis"] != "unknown"]
    rains = next(r for r in ctx["AGRICULTURE"]["rains"] if r["month"] == m)
    stretch = next((c for c in ctx["AGRICULTURE"]["calendar"] if m in c["months"]), {})
    return {
        "name": names[m - 1],
        "rains": rains,
        "weather": stretch.get("weather", ""),
        "activity": stretch.get("activity", ""),
        "best": [i for i in known if m in i["peak"]],
    }


# Every month, for the notifications' "in season" message.
ctx["AGRICULTURE_MONTHS"] = [{"number": m, **_agri_build_month(m)} for m in range(1, 13)]
ctx["AGRICULTURE_BUILD_MONTH"] = _agri_build_month(datetime.now(ZoneInfo("Africa/Nairobi")).month)

# The home page's seasons card: for each month, up to four foods to show as
# photos - at their best, then in season, then coming within two months, then
# year-round staples to fill the row. The page is built on one day and read on
# another, so all twelve months go to the card and home-seasons.mjs picks the
# reader's; the build month is rendered for a reader without JavaScript.
_HOME_STAPLES = ["kale", "tilapia", "managu", "milk", "banana"]


def _home_tiles(m: int) -> list[dict]:
    known = [i for i in ctx["AGRICULTURE"]["items"] if i["basis"] != "unknown"]
    ahead = [((m - 1 + k) % 12) + 1 for k in (1, 2)]
    tiles: list[dict] = []

    def add(item: dict, status: str, label: str) -> None:
        if len(tiles) < 4 and all(t["id"] != item["id"] for t in tiles):
            thumb = item["photo"]["thumb"]
            tiles.append({"id": item["id"], "name": item["name"], "status": status, "label": label,
                          "w": thumb["width"], "h": thumb["height"], "alt": item["alt"]})

    # Fruit first in each group: it is what a reader looks out for.
    known.sort(key=lambda i: i["kind"] != "Fruit")
    for i in known:
        if m in i["peak"]:
            add(i, "best", "Best now")
    for i in known:
        if not i["year"] and m in i["supply"]:
            add(i, "in", "In season")
    coming = []
    for i in known:
        months = i["peak"] if i["year"] else i["supply"]
        if m not in months:
            nxt = next((n for n in ahead if n in months), None)
            if nxt:
                coming.append((ahead.index(nxt), i, nxt))
    for _, i, nxt in sorted(coming, key=lambda c: c[0]):
        add(i, "soon", ("Best from " if i["year"] else "From ") + _MONTH_NAMES[nxt - 1])
    for sid in _HOME_STAPLES:
        add(ctx["AGRICULTURE_ITEM"][sid], "year", "All year")
    return tiles


ctx["AGRICULTURE_HOME"] = {m: _home_tiles(m) for m in range(1, 13)}
ctx["AGRICULTURE_HOME_JSON"] = json.dumps(
    {"months": ctx["AGRICULTURE_HOME"], "rains": {r["month"]: r["label"] for r in ctx["AGRICULTURE"]["rains"]}},
    separators=(",", ":"),
).replace("</", "<\\/")

# Lost and found's vocabulary - categories, kinds of place, limits. One file,
# api/_lostfound/vocab.mjs, read by both the pages (here) and the serverless
# function that enforces it, so a category the form offers is always one the
# server accepts. Its "districts" are Nairobi's 17 constituencies, from MAP.
# Open since 2026-12-26. LOSTFOUND_LIVE=0 at build time closes it again: the
# pages stay but are noindex and marked "Opening soon" where they are linked.
def _vocab(relative: str) -> dict:
    text = (Path(__file__).parent / "api" / relative).read_text(encoding="utf-8")
    # The code's own line, not the words in the comment above it.
    return json.loads(text.split("\nexport default ", 1)[1].strip().rstrip(";"))


_constituencies = ctx["MAP"].get("constituencies", [])
ctx["LOSTFOUND_LIVE"] = env_str("LOSTFOUND_LIVE", "1") == "1"
ctx["LOSTFOUND"] = {
    **_vocab("_lostfound/vocab.mjs"),
    "districts": sorted(({"id": c["id"], "name": c["name"]} for c in _constituencies), key=lambda d: d["name"]),
}

# Nairobi Pulse. Topics, presets and the threshold below which a
# constituency's answers stay unpublished come from api/_pulse/vocab.mjs, so the
# page explains exactly the rule the function enforces. Open since
# 2026-12-26; PULSE_LIVE=0 at build time closes it again.
ctx["PULSE_LIVE"] = env_str("PULSE_LIVE", "1") == "1"
ctx["PULSE"] = _vocab("_pulse/vocab.mjs")
ctx["PULSE_DISTRICTS"] = {
    c["id"]: {"name": c["name"], "short": c["name"], "population": c.get("population") or 0}
    for c in _constituencies
}

# The feedback board, at /feedback: readers report bugs, suggest features and
# correct guides; the owner publishes what goes on the board and moves it
# through under review, planned, in progress and done. The API rides on
# /api/lost-found. FEEDBACK_LIVE=0 at build time closes it: the pages stay but
# are noindex, and the guides point to /contact again.
ctx["FEEDBACK_LIVE"] = env_str("FEEDBACK_LIVE", "1") == "1"
ctx["FEEDBACK"] = _vocab("_feedback/vocab.mjs")
# Whether the site can send email, by the same test the function makes
# (emailer() in api/_lostfound/http.mjs). Until it can, the form does not ask
# for an address it could never write to. Only a yes or no reaches the pages.
ctx["FEEDBACK_EMAIL"] = bool(env_str("RESEND_API_KEY") and env_str("LOSTFOUND_FROM"))

# Notifications to readers who turn them on, sent from the admin through
# api/push.mjs. The topics and the limits are api/_push/vocab.mjs. They open by
# themselves on the first build after VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are
# set in Vercel, and PUSH_LIVE=0 closes them again. Until then /notifications is
# linked only from /terms and says they are not open yet. Only a yes or no
# reaches the pages.
ctx["PUSH_LIVE"] = (
    env_str("PUSH_LIVE", "1") != "0" and bool(env_str("VAPID_PUBLIC_KEY") and env_str("VAPID_PRIVATE_KEY"))
)
ctx["PUSH"] = _vocab("_push/vocab.mjs")

# The site's own newsletter list (api/news.mjs, sending through Resend, managed
# in the admin). A build-time switch like LOSTFOUND_LIVE; while it is off, the
# NEWSLETTER_ACTION / mailto: sign-up is used instead.
# The bank account finder (/tools/bank-account-finder): accounts, documents
# and the answers that bring each in. Checked here so a typo fails the build.
def _bank_accounts():
    data = yaml.safe_load(
        (config.content_path / "geo" / "bank-accounts.yaml").read_text(encoding="utf-8")
    )
    answers = set()
    for q in data["questions"]:
        q.setdefault("multiple", False)
        q.setdefault("only", {})
        q["default"] = None if q["multiple"] else q["options"][0]["value"]
        for o in q["options"]:
            # An unquoted label with a comma in a flow mapping is split by YAML.
            assert set(o) == {"value", "label"}, f"bank-accounts.yaml: quote the label in {o}"
        answers |= {str(o["value"]) for o in q["options"]}
    ids = set()
    for account in data["accounts"]:
        assert account["id"] not in ids, f"bank-accounts.yaml: duplicate {account['id']}"
        ids.add(account["id"])
        assert account["scope"] in ("kenya", "abroad", "both"), f"bank-accounts.yaml: scope of {account['id']}"
        for value in account["when"]:
            assert value in answers, f"bank-accounts.yaml: {account['id']} waits on unknown answer {value}"
        account.setdefault("docs_abroad", None)
        for key in account["docs"] + (account["docs_abroad"] or []):
            assert key in data["documents"], f"bank-accounts.yaml: {account['id']} needs unknown document {key}"
        page, _, anchor = account["guide"].partition("#")
        assert (config.content_path / page).exists(), f"bank-accounts.yaml: no {page}"
        account["guide_url"] = "/" + page[: -len(".md")] + (f"#{anchor}" if anchor else "")
    return data


ctx["BANK_ACCOUNTS"] = _bank_accounts()


# The insurance checker (/tools/insurance-checker): covers, what the law says
# about each, and the ticks that bring each in, worded from the insurance
# guides. Checked here so a typo is a build error rather than a cover that can
# never be shown.
def _insurance_checker():
    data = yaml.safe_load(
        (config.content_path / "geo" / "insurance-checker.yaml").read_text(encoding="utf-8")
    )
    answers = {}
    for q in data["questions"]:
        for o in q["options"]:
            assert set(o) == {"value", "label"}, f"insurance-checker.yaml: quote the label in {o}"
            assert isinstance(o["value"], str), f"insurance-checker.yaml: quote the value in {o}"
            assert o["value"] not in answers, f"insurance-checker.yaml: answer {o['value']} twice"
            answers[o["value"]] = o["label"]
    ids = set()
    for cover in data["covers"]:
        assert cover["id"] not in ids, f"insurance-checker.yaml: duplicate {cover['id']}"
        ids.add(cover["id"])
        assert cover["kind"] in data["kinds"], f"insurance-checker.yaml: kind of {cover['id']}"
        assert cover["kind"] == "consider" or cover.get("law"), f"insurance-checker.yaml: {cover['id']} needs its law"
        cover.setdefault("law", None)
        assert cover["kind"] != "required" or cover.get("short"), f"insurance-checker.yaml: {cover['id']} needs a short name for the answer"
        cover.setdefault("short", cover["name"])
        cover.setdefault("notes", {})
        for value in list(cover["when"]) + list(cover["notes"]):
            assert value in answers, f"insurance-checker.yaml: {cover['id']} waits on unknown answer {value}"
        for value in cover["notes"]:
            assert value in cover["when"], f"insurance-checker.yaml: {cover['id']} has a note for {value}, which never shows it"
        # Without scripting each cover says which ticks bring it in.
        cover["for"] = [answers[v] for v in cover["when"]]
        page, _, anchor = cover["guide"].partition("#")
        assert (config.content_path / page).exists(), f"insurance-checker.yaml: no {page}"
        cover["guide_url"] = "/" + page[: -len(".md")] + (f"#{anchor}" if anchor else "")
    # Grouped in the order the kinds are declared, so the page reads
    # compulsory first.
    data["groups"] = [
        {"kind": k, **v, "covers": [c for c in data["covers"] if c["kind"] == k]}
        for k, v in data["kinds"].items()
    ]
    return data


ctx["INSURANCE_CHECKER"] = _insurance_checker()


ctx["NEWSLETTER_LIVE"] = env_str("NEWSLETTER_LIVE") == "1"
ctx["API_URL"] = env_str("API_URL", "/api")

ctx["glossary_groups"] = glossary_groups
ctx["random_id"] = random_id
ctx["or_list"] = or_list

commit_id = env_str("VERCEL_GIT_COMMIT_SHA") or env_str("GITHUB_SHA")
if not commit_id:
    try:
        commit_id = subprocess.check_output(["git", "rev-parse", "HEAD"], stderr=subprocess.DEVNULL).decode().strip()
    except Exception:
        commit_id = "development"
ctx["commit_id"] = commit_id


# ==============================================================================
# URSUS
# ==============================================================================

config.site_url = ctx["SITE_URL"]
# Absolute, because Ursus's static renderer rejects a relative output path.
config.output_path = Path(env_str("URSUS_OUTPUT_DIR") or (Path(__file__).parent / "output")).resolve()
config.html_url_extension = ""
config.minify_js = False
config.minify_css = True

config.context_globals = ctx
config.jinja_filters = {
    "ad_breaks": ad_breaks,
    "shillings": to_shillings,
    "usd": to_usd,
    "percent": to_percent,
    "number": to_number,
    "count": to_count,
    "compact": to_compact,
    "slug": slugify_plain,
    "figure_sources": figure_sources,
    "watched_note": watched_note,
}

# CSS is inlined through {% scss %} in _layout.html, so the standalone Sass
# renderer has nothing to do.
config.renderers.remove("ursus.renderers.sass.SassRenderer")

# Ursus hands Jinja backslash-separated template names on Windows, which its
# loader rejects. See extensions/renderers/portable_jinja.py.
config.renderers[config.renderers.index("ursus.renderers.jinja.JinjaRenderer")] = (
    "extensions.renderers.portable_jinja.PortableJinjaRenderer"
)
# The site's copy of static files, without the ones only the build reads. See
# extensions/renderers/static_assets.py.
config.renderers[config.renderers.index("ursus.renderers.static.StaticAssetRenderer")] = (
    "extensions.renderers.static_assets.PublicAssetRenderer"
)
# search-index.json without the Lunr index the search page never loads. See
# extensions/renderers/search_index.py.
config.renderers[config.renderers.index("ursus.renderers.lunr.LunrIndexRenderer")] = (
    "extensions.renderers.search_index.SearchDocumentsRenderer"
)
config.renderers.append("extensions.renderers.glossary_json.GlossaryJsonRenderer")
config.renderers.append("extensions.renderers.feed.AtomFeedRenderer")
# /calendar/*.ics, for readers who subscribe to every event.
config.renderers.append("extensions.renderers.calendar_feed.CalendarFeedRenderer")
# Their posters, cut to fit the cards. See extensions/event_pictures.py.
config.renderers.append("extensions.renderers.event_pictures.EventPicturesRenderer")
# A page for each event, and by day, month and kind. Before the sitemap.
config.renderers.append("extensions.renderers.event_pages.EventPagesRenderer")
# Each published newsletter issue as email, for the admin to send.
config.renderers.append("extensions.renderers.newsletter_issues.NewsletterIssuesRenderer")
# Constants and data files by expiry date, for the admin's Site page.
config.renderers.append("extensions.renderers.site_status.SiteStatusRenderer")
# What there is to tell readers about, for the admin's suggested notifications.
config.renderers.append("extensions.renderers.notify_feed.NotifyFeedRenderer")
# Last but one: it reads the HTML the Jinja renderer just wrote.
config.renderers.append("extensions.renderers.sitemap.SitemapRenderer")
# Dead last: it rewrites files the other renderers have already written,
# stamping a version on every JavaScript URL (vercel.json serves /js/ as
# immutable, so without this a deploy would never reach a returning browser)
# and stripping the modules' comments. See extensions/renderers/asset_version.py.
config.renderers.append("extensions.renderers.asset_version.AssetVersionRenderer")

# libsass emits a BOM that silently kills the first CSS rule. See the class.
config.jinja_extensions[
    config.jinja_extensions.index("ursus.renderers.jinja.ScssLoaderExtension")
] = "extensions.renderers.jinja.PortableScssExtension"
config.jinja_extensions.extend([
    "extensions.renderers.jinja.TableOfContentsExtension",
    "extensions.renderers.jinja.GlossaryExtension",
    "extensions.renderers.jinja.ToolExtension",
])

# Must run before anything reads an entry URI. See the module docstring.
config.context_processors.insert(0, "extensions.context_processors.portable_uris.PortableEntryUrisProcessor")
# Scheduled publishing (extensions/release.py). Straight after Markdown, which
# sets `publish_on` on an entry, and before anything indexes or links entries,
# so a guide that is not out yet has no page, sitemap line or search result.
# New guides go out a few a week this way, not in batches - see seo/README.md.
config.context_processors.insert(
    config.context_processors.index("ursus.context_processors.markdown.MarkdownProcessor") + 1,
    "extensions.release.ReleaseProcessor",
)
config.context_processors.extend([
    "extensions.context_processors.portable_uris.PortableEntryUrlsProcessor",
    "extensions.context_processors.collections.CollectionsProcessor",
    "extensions.context_processors.glossary.GlossaryProcessor",
    "extensions.context_processors.site_dates.SiteDatesProcessor",
    "extensions.context_processors.ratings.RatingsProcessor",
    "extensions.context_processors.events.EventsProcessor",
])

# Markdown links stay root-relative, so local previews work.
del config.markdown_extensions["base_url"]
config.markdown_extensions["toc"]["slugify"] = patched_slugify
config.markdown_extensions["wikilinks"]["base_url"] = f"{config.site_url}/glossary/"
config.markdown_extensions["wikilinks"]["build_url"] = build_wikilinks_url
config.markdown_extensions["wikilinks"]["html_class"] = "glossary-link"
config.markdown_extensions["tasklist"]["list_item_class"] = "checkbox"
config.add_markdown_extension("markdown.extensions.attr_list")
config.add_markdown_extension("markdown.extensions.def_list")
config.add_markdown_extension("markdown.extensions.abbr")
config.add_markdown_extension("extensions.markdown:WrappedTableExtension", {"wrapper_class": "table-wrapper"})
config.add_markdown_extension("extensions.release:ReleaseBlockExtension")
config.add_markdown_extension("extensions.markdown:ArrowLinkIconExtension")
config.add_markdown_extension("markdown.extensions.admonition")
config.add_markdown_extension("extensions.markdown:ExternalLinkExtension")
config.add_markdown_extension("extensions.markdown:ChecklistExtension")

config.linters = [
    "extensions.linters.internal_links.InternalLinksLinter",
    "extensions.linters.glossary.GlossaryLinksLinter",
    "extensions.linters.metadata.DescriptionLinter",
    "extensions.linters.metadata.TitleLengthLinter",
    "extensions.linters.release.ReleaseScheduleLinter",
    "ursus.linters.markdown.MarkdownLinkTextsLinter",
]

config.lunr_indexes = {
    "indexed_fields": ("title", "short_title", "description", "local_term", "english_term", "language"),
    "indexes": [
        {"uri_pattern": "guides/*.md", "returned_fields": ("title", "short_title", "url"), "boost": 2},
        {"uri_pattern": "tools/*.md", "returned_fields": ("title", "short_title", "url"), "boost": 2},
        {"uri_pattern": "glossary/*.md", "returned_fields": ("title", "local_term", "english_term", "url"), "boost": 1},
        {"uri_pattern": "newsletter/*.md", "returned_fields": ("title", "short_title", "url"), "boost": 1},
        {"uri_pattern": "docs/*.md", "returned_fields": ("title", "short_title", "url"), "boost": 1},
    ],
}

config.logging = {
    "level": getattr(logging, env_str("LOG_LEVEL", "INFO").upper(), logging.INFO),
    "format": "%(levelname)s: %(message)s",
    "handlers": [logging.StreamHandler()],
}
