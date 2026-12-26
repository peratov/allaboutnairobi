// The feedback board's words and limits. Imported by the function and read
// by ursus_config.py as FEEDBACK (strict JSON after `export default`), so the
// form offers exactly the kinds the server accepts.
//
// A kind's, status's, tag's or horizon's `id` is stored on every item: never
// rename one. The scales' values are what the score is worked out from (see
// scoreOf() in admin.mjs): change one and every score moves with it.

export default {
	"kinds": [
		{ "id": "bug", "label": "Something is broken", "short": "Bug", "hint": "A page, a calculator or a button that does not work." },
		{ "id": "idea", "label": "An idea or a feature", "short": "Idea", "hint": "Something the site could do, or a guide it should have." },
		{ "id": "content", "label": "A guide is wrong or out of date", "short": "Correction", "hint": "A fee, a rule, an address or a step that has changed." },
		{ "id": "other", "label": "Something else", "short": "Other", "hint": "Anything that is not one of these." }
	],
	"statuses": [
		{ "id": "review", "label": "Under review", "short": "Under review" },
		{ "id": "planned", "label": "Planned", "short": "Planned" },
		{ "id": "progress", "label": "In progress", "short": "In progress" },
		{ "id": "done", "label": "Done", "short": "Done" },
		{ "id": "declined", "label": "Not doing", "short": "Not doing" }
	],
	"privateKinds": ["bug", "content"],
	"tags": [
		{ "id": "guides", "label": "A new guide" },
		{ "id": "money", "label": "Money and tax" },
		{ "id": "paperwork", "label": "Paperwork" },
		{ "id": "housing", "label": "Housing" },
		{ "id": "tools", "label": "Calculators and tools" },
		{ "id": "maps", "label": "Maps and data" },
		{ "id": "events", "label": "Events" },
		{ "id": "app", "label": "The app" },
		{ "id": "community", "label": "Pulse, lost and found, newsletter" },
		{ "id": "ads", "label": "Ads and pop-ups" },
		{ "id": "speed", "label": "Speed and data use" },
		{ "id": "access", "label": "Accessibility" },
		{ "id": "language", "label": "Languages" }
	],
	"impact": [
		{ "value": 0.5, "label": "Minimal" },
		{ "value": 1, "label": "Low" },
		{ "value": 2, "label": "Medium" },
		{ "value": 3, "label": "High" }
	],
	"confidence": [
		{ "value": 0.5, "label": "A hunch" },
		{ "value": 0.8, "label": "Fairly sure" },
		{ "value": 1, "label": "Certain" }
	],
	"effort": [
		{ "value": 1, "label": "Hours" },
		{ "value": 2, "label": "A day or two" },
		{ "value": 3, "label": "A week" },
		{ "value": 5, "label": "Weeks" },
		{ "value": 8, "label": "A month or more" }
	],
	"horizons": [
		{ "id": "now", "label": "Now" },
		{ "id": "next", "label": "Next" },
		{ "id": "later", "label": "Later" }
	],
	"replies": [
		{ "id": "fixed", "label": "Fixed", "status": "done", "text": "Fixed - thank you for telling us." },
		{ "id": "corrected", "label": "Guide corrected", "status": "done", "text": "The guide is corrected. Thank you for checking it." },
		{ "id": "planned", "label": "Planned", "status": "planned", "text": "A good idea, and it is on our list." },
		{ "id": "looking", "label": "Looking at it", "status": "review", "text": "We are looking at this, and will say here when we decide." },
		{ "id": "cannot", "label": "Could not reproduce", "status": "review", "text": "We could not make this happen ourselves. If it happens again, tell us the phone and browser, and what you pressed." },
		{ "id": "declined", "label": "Not planned", "status": "declined", "text": "Not planned for now. Thank you for the idea." }
	],
	"limits": {
		"perHour": 3,
		"titleMin": 6,
		"titleMax": 100,
		"detailsMin": 20,
		"detailsMax": 1500,
		"replyMax": 800,
		"noteMax": 1000,
		"votesPerHour": 60,
		"keepEmailDays": 90,
		"tagsMax": 5,
		"staleDays": 7
	}
};
