"""
Turns kenya-suggest-<month>.json (autocomplete_kenya.py) into a backlog CSV.

Each suggestion is matched to the existing guide, tool or glossary page that
shares most of its words. A close match means the demand is already ours to
win by deepening that page; no match means a gap a new guide could fill.

    python -I seo/build_kenya_backlog.py seo/kenya-suggest-2026-12.json

Writes seo/kenya-backlog-<month>.csv, best demand first:
  demand   lower is stronger: a shorter prefix and a higher place in the list
  hits     how many prefixes surfaced it
  kind     gap | deepen
  page     the closest existing page, and its overlap
"""
import csv, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent
CONTENT = ROOT.parent / "frontend" / "content"
STOP = set("""a an and are as at be by can do does for from get how i in is it kenya kenyan kenyans
nairobi of on or the to what when where which who why with my you your me 2026 2027 2025 near""".split())


def words(text):
	return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in STOP and len(w) > 1}


pages = []
for section in ("guides", "tools", "glossary"):
	for p in (CONTENT / section).glob("*.md"):
		head = p.read_text(encoding="utf-8").split("---")[1]
		title = re.search(r"^title:\s*(.+)$", head, re.M)
		aliases = " ".join(re.findall(r"^-\s*(.+)$", head, re.M))
		pages.append((f"{section}/{p.stem}", words(p.stem.replace("-", " ") + " " + (title.group(1) if title else "") + " " + aliases)))

src = pathlib.Path(sys.argv[1])
data = json.loads(src.read_text(encoding="utf-8"))
rows = []
for q, e in data.items():
	qw = words(q)
	if not qw:
		continue
	best, page = 0.0, ""
	for url, pw in pages:
		if not pw:
			continue
		score = len(qw & pw) / len(qw)
		if score > best:
			best, page = score, url
	rows.append({
		"suggestion": q, "demand": e["best"], "hits": e["hits"], "stem": e["stem"],
		"kind": "deepen" if best >= 0.67 else "gap",
		"page": page if best >= 0.34 else "", "overlap": round(best, 2),
	})

rows.sort(key=lambda r: (r["demand"], -r["hits"]))
out = ROOT / src.name.replace("suggest", "backlog").replace(".json", ".csv")
with out.open("w", newline="", encoding="utf-8") as f:
	w = csv.DictWriter(f, fieldnames=list(rows[0]))
	w.writeheader()
	w.writerows(rows)
print(len(rows), "rows;", sum(r["kind"] == "gap" for r in rows), "gaps ->", out)
