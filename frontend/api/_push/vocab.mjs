// Notifications' fixed words and limits, imported by the function
// (handlers.mjs, admin.mjs) and by the site build (ursus_config.py strips the
// `export default` and reads the rest as JSON, so it must stay strict JSON),
// so the page and the server agree on them. An ES module because Vercel's
// file tracer follows `import` and nothing else.
//
// topics       what a reader can choose to hear about. Every notification is
//              sent under one of them, and only to readers who chose it. A
//              topic's `id` is stored on every subscription: never rename one.
//              `since` is the day a topic was added after launch: readers
//              subscribed before it never agreed to it, so it is offered to
//              them (/notifications, and once in the installed app) and never
//              switched on for them.
// kinds        what a suggestion is about (suggest.mjs). `id` is stored on
//              every send, to learn from: never rename one. `value` is how
//              useful it is to a reader, 1 to 5; `hour` the hour in Nairobi it
//              is first suggested for, a starting guess until there are taps
//              to learn from; `urgent` means a day late is too late, so the
//              week's limit does not hold it back.
// suggest      perWeekDefault, perWeekMax: how many a week before the admin
//              warns. quietDays: nothing sent for this long and an older guide
//              is suggested. learnSends, learnDelivered: how much must have
//              gone out before a tap rate means anything. guideDays,
//              updateDays, shippedDays, issueDays: how long each stays news.
//              updateWords, updateShare: how much longer a guide must have
//              grown to count as rewritten rather than corrected.
// limits       titleMax, bodyMax: what a phone shows without cutting it
//              short. ttlHours: how long a push service keeps trying a phone
//              that is off. perDayDefault: notifications the admin may start
//              in a day unless Settings says otherwise; perDayMax its ceiling.
//              subscribesPerHour: per connection. failsToDrop: a subscription
//              that fails this many sends in a row (other than "gone", which
//              drops it at once) is deleted.
// hosts        the push services a subscription may point at. The function
//              posts to whatever a subscription names, so anything else is
//              refused: it would make this site a way to send requests
//              anywhere.

export default {
	"topics": [
		{ "id": "guides", "label": "New guides", "hint": "When a new guide is published" },
		{ "id": "events", "label": "Events this week", "hint": "What is on in Nairobi, now and then" },
		{ "id": "pulse", "label": "New Pulse questions", "hint": "When Nairobi Pulse asks something new" },
		{ "id": "rules", "label": "Rule and fee changes", "hint": "When a tax, fee or law the guides cover changes" },
		{ "id": "site", "label": "New on the site", "hint": "The newsletter, new tools, and what the season brings" }
	],
	"kinds": [
		{ "id": "rules", "label": "Rule or fee change", "value": 5, "hour": 9, "urgent": true },
		{ "id": "guides", "label": "New guides", "value": 4, "hour": 18 },
		{ "id": "updates", "label": "Guide rewritten", "value": 3, "hour": 18 },
		{ "id": "weekend", "label": "This weekend", "value": 4, "hour": 17 },
		{ "id": "event", "label": "Event", "value": 3, "hour": 17 },
		{ "id": "holiday", "label": "Public holiday", "value": 3, "hour": 9 },
		{ "id": "pulse", "label": "Nairobi Pulse", "value": 3, "hour": 12 },
		{ "id": "newsletter", "label": "Newsletter", "value": 4, "hour": 9 },
		{ "id": "features", "label": "Feature or fix", "value": 3, "hour": 17 },
		{ "id": "season", "label": "Food in season", "value": 2, "hour": 9 },
		{ "id": "weather", "label": "Time of year", "value": 3, "hour": 9 },
		{ "id": "lostfound", "label": "Lost and found", "value": 2, "hour": 12 },
		{ "id": "evergreen", "label": "Worth another look", "value": 2, "hour": 18 }
	],
	"suggest": {
		"perWeekDefault": 3,
		"perWeekMax": 14,
		"quietDays": 7,
		"learnSends": 4,
		"learnDelivered": 100,
		"guideDays": 21,
		"updateDays": 14,
		"shippedDays": 21,
		"issueDays": 14,
		"updateWords": 250,
		"updateShare": 0.25
	},
	"limits": {
		"titleMax": 60,
		"bodyMax": 160,
		"ttlHours": 24,
		"perDayDefault": 1,
		"perDayMax": 5,
		"subscribesPerHour": 20,
		"eventsPerHour": 120,
		"failsToDrop": 3
	},
	"hosts": ["fcm.googleapis.com", "android.googleapis.com", "updates.push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"],
	"platforms": ["android", "ios", "desktop", "other"]
}
