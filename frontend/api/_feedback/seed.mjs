// The board's first items, written by the site itself so readers arriving at
// an empty board see what has been done and what is coming. Each is true on
// the day it was written (2026-12-26) and comes from the site's own record of
// its work; none carries a vote. They are written once, the first time the
// board is read (ensureSeeded() in handlers.mjs), under fixed references, so
// writing them twice changes nothing - and once written they are the owner's
// to edit, move or delete like any other item.

// Raise it only to add entries, or to fill tags, horizons and what shipped
// into items already written where the owner has not set them.
export const SEED_VERSION = 1;

export const SEED = [
	{
		ref: 'I-SPLSE',
		tags: ['community'], shipped: { url: '/pulse', note: 'Nairobi Pulse: a question at a time, answered by constituency' },
		kind: 'idea',
		status: 'done',
		title: 'Ask Nairobi a question and see the answers on a map',
		details: 'A quick question about life in the city, open to anyone in Nairobi, with the answers shown for each constituency.',
		reply: 'Live since 26 December 2026 at allaboutnairobi.com/pulse. One vote for each phone, no account, and a constituency is shown only once enough people there have answered.',
		history: [['review', '2026-10-14'], ['progress', '2026-12-26'], ['done', '2026-12-26']],
	},
	{
		ref: 'I-SLFND',
		tags: ['community'], shipped: { url: '/lost-and-found', note: 'A free lost and found for Nairobi, for people and for places' },
		kind: 'idea',
		status: 'done',
		title: 'A lost and found for the whole city',
		details: 'One place to say you lost an ID, a phone or keys, or that you found them, instead of asking in ten groups.',
		reply: 'Live since 26 December 2026 at allaboutnairobi.com/lost-and-found. Free, with no account. Malls, saccos and offices can list what is handed in to them, once a person has checked the place.',
		history: [['review', '2026-10-14'], ['progress', '2026-12-26'], ['done', '2026-12-26']],
	},
	{
		ref: 'I-SEVNT',
		tags: ['events'], shipped: { url: '/events', note: 'A page for every event, day, month and kind, and dates through 2027' },
		kind: 'idea',
		status: 'done',
		title: 'A proper events calendar, with a page for each event',
		details: 'What is on in Nairobi by day, month and kind, with the date, the place and a way to add it to your own calendar.',
		reply: 'Live since 26 December 2026. Every event has its own page, the calendar runs through 2027, and organisers can list an event free.',
		history: [['review', '2026-12-23'], ['progress', '2026-12-23'], ['done', '2026-12-26']],
	},
	{
		ref: 'I-SFACT',
		tags: ['guides'], shipped: { url: '/guides', note: 'School, health, legal, money and daily life guides checked against sources' },
		kind: 'content',
		status: 'done',
		title: 'Check the newer guides again against their sources',
		details: 'Fees, deadlines and rules move. The guides added in December needed a second check against the office, the Act or the published notice.',
		reply: 'Done on 22 December 2026. What had changed was corrected, including instant traffic fines, the shisha ban, the 30 April tax deadline from 2027 and the new education laws. If you see something we missed, tell us.',
		history: [['review', '2026-12-22'], ['progress', '2026-12-22'], ['done', '2026-12-22']],
	},
	{
		ref: 'I-SGDES',
		tags: ['guides'], horizon: 'now',
		kind: 'idea',
		status: 'progress',
		title: 'New guides every week',
		details: 'More of the questions people ask about living in Nairobi, each answered in a guide of its own.',
		reply: 'About a dozen new guides come out each week until the middle of April 2027. If one you need is missing, send it here.',
		history: [['review', '2026-12-22'], ['progress', '2026-12-22']],
	},
	{
		ref: 'I-SNEWS',
		tags: ['guides', 'events'], horizon: 'next',
		kind: 'idea',
		status: 'planned',
		title: 'The newsletter by email',
		details: 'New guides, changed fees and what is on, sent to your inbox instead of only on the site.',
		reply: 'Planned. The list and the sending are built; the email service still has to be connected before the first issue goes out.',
		history: [['review', '2026-12-26'], ['planned', '2026-12-26']],
	},
	{
		ref: 'I-SAUDI',
		tags: ['language'],
		kind: 'idea',
		status: 'review',
		title: 'Sound for the Swahili phrasebook',
		details: 'Hearing each phrase said would help far more than a written guess at how it sounds.',
		reply: 'We have not found recordings we are free to use. If you know of some, or speak Swahili and would record them, tell us.',
		history: [['review', '2026-12-26']],
	},
	{
		ref: 'I-SWATR',
		tags: ['tools', 'housing'],
		kind: 'idea',
		status: 'review',
		title: 'A water bill calculator',
		details: 'Type the units on the meter and see what the bill should be, with the sewer charge, so a landlord or an estimate can be checked.',
		reply: 'We are looking at it. The water part is already worked out in the guide to water bills. Before building a calculator we want to test the sewer and fixed charges against a real bill from 2026.',
		history: [['review', '2026-12-26']],
	},
	{
		ref: 'I-SNTFY',
		tags: ['app'],
		kind: 'idea',
		status: 'review',
		title: 'Notifications for new guides and events',
		details: 'A note on the phone when a new guide is out, something is on this week, or a fee or rule has changed.',
		reply: 'We are looking at this. Back it if you would turn it on.',
		history: [['review', '2026-12-26']],
	},
	{
		ref: 'I-SACCT',
		tags: ['app'],
		kind: 'idea',
		status: 'declined',
		title: 'Accounts and signing in',
		details: 'An account to keep checklists and settings across phones.',
		reply: 'Not planned. Nothing on the site needs an account: what you tick or save stays on your phone, and lost and found uses private links instead. Fewer passwords, and less of your data held anywhere.',
		history: [['review', '2026-12-26'], ['declined', '2026-12-26']],
	},
];
