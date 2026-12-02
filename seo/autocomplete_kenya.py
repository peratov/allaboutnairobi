"""
What people in Kenya type into Google, from its autocomplete (gl=ke).

After All About Accra's seo/autocomplete_crawl_wide.py (2026-11), which found
the guide ideas behind Accra's November climb. Autocomplete shows only what
people actually type, so every suggestion is real demand, though not its size.

Writes seo/kenya-suggest-<date>.json: {suggestion: {stem, best, hits}}. "best"
is lower for a shorter prefix and a higher place in the list, so a rough
measure of demand; "hits" is how many prefixes led to it.

    python seo/autocomplete_kenya.py
"""
import datetime, json, os, string, sys, time, urllib.parse, urllib.request

A = list(string.ascii_lowercase)
OPEN_STEMS = [
	"kenya {}", "nairobi {}", "how to {}", "how to {} in kenya", "how to {} kenya",
	"how much is {} in kenya", "how much does {} cost in kenya", "where to {} in nairobi",
	"where can i {} in nairobi", "is {} in kenya", "what is {} in kenya", "list of {} in kenya",
	"best {} in kenya", "best {} in nairobi", "cheapest {} in nairobi", "cheapest {} in kenya",
	"requirements for {} in kenya", "how to apply for {} in kenya", "how to register {} in kenya",
	"how to check {} in kenya", "how to get {} in kenya", "how to pay {} in kenya",
	"kenya {} 2026", "kenya {} 2027", "kenya {} requirements", "kenya {} portal", "kenya {} online",
	"kenya {} fees", "kenya {} form", "kenya {} number", "kenya {} price", "kenya {} list",
	"ecitizen {}", "kra {}", "nhif {}", "sha {}", "nssf {}", "ntsa {}", "helb {}", "kplc {}",
	"can a foreigner {} in kenya", "can i {} in kenya", "do i need {} in kenya",
	"how long does {} take in kenya", "how many {} in kenya", "when is {} in kenya",
	"difference between {} kenya", "{} meaning in kenya", "{} in swahili",
]
TWO_LETTER = ["kenya {}", "nairobi {}", "how to {} in kenya"]

out = {}


def ask(q, stem, depth):
	url = "https://suggestqueries.google.com/complete/search?client=firefox&hl=en&gl=ke&q=" + urllib.parse.quote(q)
	for _ in range(3):
		try:
			with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=10) as r:
				data = json.loads(r.read().decode("utf-8", "replace"))
			for i, s in enumerate(data[1]):
				e = out.setdefault(s, {"stem": stem, "best": 99, "hits": 0})
				e["hits"] += 1
				e["best"] = min(e["best"], depth * 10 + i)
			return
		except Exception:
			time.sleep(2)
	print("err", q, file=sys.stderr)


for stem in OPEN_STEMS:
	ask(stem.format("").strip(), stem, 0)
	time.sleep(0.2)
	for ch in A:
		ask(stem.format(ch), stem, 1)
		time.sleep(0.2)
for stem in TWO_LETTER:
	for a in A:
		for b in A:
			ask(stem.format(a + b), stem, 2)
			time.sleep(0.2)

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), f"kenya-suggest-{datetime.date.today():%Y-%m}.json")
json.dump(out, open(path, "w", encoding="utf-8"), indent=0, ensure_ascii=False)
print(len(out), path)
