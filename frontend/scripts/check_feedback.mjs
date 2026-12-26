// End-to-end checks of the feedback board: the pieces on their own, then the
// real functions - lost and found's, which carries the public routes, and the
// admin's - against a throwaway file and against the stand-in Firestore.
//
//   node scripts/check_feedback.mjs        (or: mise check-feedback)
//
// What it holds them to: nothing a reader sends is public until the owner
// publishes it; the board never carries an email, a note, a device or who
// sent it; published words carry no long number or email; one vote per
// device, counted once however often it is sent; merging moves the votes;
// the seed is written once and never over the owner's edits; the daily job
// forgets emails on time; only the owner of the site manages any of it.

import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import handler from '../api/lost-found.mjs';
import adminHandler from '../api/admin.mjs';
import { sessionCookie } from '../api/_admin/auth.mjs';
import { configuredStore } from '../api/_lostfound/store.mjs';
import { clean, forgetBoard, forgetVoters, publicItem, publishable, tellReader, vocab } from '../api/_feedback/handlers.mjs';
import { SEED } from '../api/_feedback/seed.mjs';
import { duplicatesOf, pagePoints, scoreOf } from '../api/_feedback/admin.mjs';
import { startFakeFirestore } from './fake_firestore.mjs';

let failures = 0;
const check = (label, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!ok) failures++; };
const code = (fn) => { try { fn(); return ''; } catch (e) { return e.code; } };
const DAY = 86400000;

// --- the pieces --------------------------------------------------------------------------------

check('published words may not carry a long number', code(() => publishable('Call me on 0712 345 678', 'x')) === 'number');
check('...nor an email', code(() => publishable('Write to ama@example.com', 'x')) === 'contact');
check('...but a year or a fee is fine', !code(() => publishable('The fee changed in 2026 to 350', 'x')));
check('too short and too long are refused', code(() => clean('Hi', { max: 100, min: 6, label: 'x' })) === 'short' && code(() => clean('x'.repeat(101), { max: 100, label: 'x' })) === 'long');
const pub = publicItem({ id: 'I-AAAAA', kind: 'idea', title: 't', details: 'd', status: 'review', contact_email: 'a@b.co', note: 'secret', device: 'Android', ip_hash: 'h', created_at: '2026-12-18T00:00:00Z' });
check('the public view of an item carries no email, note, device or connection', !/a@b\.co|secret|Android|"h"/.test(JSON.stringify(pub)));
check('every seeded item is publishable, dated and one of the statuses', SEED.every((s) => !code(() => publishable(s.title, 't')) && !code(() => publishable(s.details, 'd')) && vocab.statuses.some((x) => x.id === s.status) && s.history.at(-1)[0] === s.status));
check('the seed uses each reference once', new Set(SEED.map((s) => s.ref)).size === SEED.length && SEED.every((s) => /^I-[A-Z0-9]{5}$/.test(s.ref)));
const mails = [];
await tellReader({ row: { id: 'I-AAAAA', title: 'A thing', contact_email: 'a@b.co', public: true }, status: 'planned', reply: 'Soon.', notify: async (m) => mails.push(m), base: 'https://x' });
await tellReader({ row: { id: 'I-BBBBB', title: 'No email', contact_email: '' }, status: 'done', reply: '', notify: async (m) => mails.push(m), base: 'https://x' });
check('a reader who left an email hears where it stands, with the reply and the link', mails.length === 1 && /^Planned:/.test(mails[0].subject) && mails[0].text.includes('Soon.') && mails[0].text.includes('#idea=I-AAAAA'));

// The idea manager's arithmetic.
check('an unscored idea has reach but no score', scoreOf({ source: 'reader' }, 4, 0).score === null && scoreOf({ source: 'reader' }, 4, 0).reach === 5);
check('the score is reach x impact x confidence / effort', scoreOf({ source: 'reader', impact: 2, confidence: 1, effort: 4 }, 3, 0).score === 2);
check('confidence counts as fairly sure until set', scoreOf({ source: 'owner', impact: 1, effort: 1 }, 0, 0).score === 0.8);
check('an idea the owner wrote still has a reach of one', scoreOf({ source: 'owner' }, 0, 0).reach === 1);
check('a page\'s traffic counts on a log scale', pagePoints(0) === 0 && pagePoints(90) === 10 && pagePoints(990) === 20);
const dupes = duplicatesOf({ id: 'A', title: 'Audio for the Swahili phrasebook', details: 'Hear each phrase said aloud' }, [
	{ id: 'B', title: 'Sound for the Swahili and Sheng phrasebook', details: 'Recordings of each phrase', status: 'review' },
	{ id: 'C', title: 'Passport fee out of date', details: 'The fee changed', status: 'review' },
	{ id: 'D', title: 'Swahili phrasebook audio please', details: 'Audio', status: 'merged', merged_into: 'B' },
]);
check('a likely repeat is found, an unrelated item and a merged one are not', dupes.length === 1 && dupes[0].ref === 'B');

// --- the suite ---------------------------------------------------------------------------------------

async function suite(name, storeEnv) {
	console.log(`\n--- ${name} ---`);
	forgetBoard();
	forgetVoters();
	const env = {
		...storeEnv, LOSTFOUND_SALT: 'check', ADMIN_SESSION_SECRET: 'check-session-secret-that-is-long-enough', GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'y',
		CRON_SECRET: 'check-cron',
	};
	const store = configuredStore(env);
	const server = createServer((req, res) => (req.url.startsWith('/api/admin') ? adminHandler : handler)(req, res, env));
	await new Promise((resolve) => server.listen(0, resolve));
	const base = `http://localhost:${server.address().port}`;
	env.LOSTFOUND_BASE_URL = base;
	const owner = sessionCookie(env).split(';')[0];
	let ip = 0;
	const read = async (res) => ({ status: res.status, body: await res.json().catch(() => ({})), headers: res.headers });
	const post = async (route, body, headers = {}) => read(await fetch(`${base}/api/lost-found?r=${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.0.4.${++ip % 250}`, ...headers }, body: JSON.stringify(body) }));
	const board = async () => { forgetBoard(); return read(await fetch(`${base}/api/lost-found?r=feedback-board`)); };
	const admin = async (route, params = {}, cookie = owner) => read(await fetch(`${base}/api/admin?r=${route}&${new URLSearchParams(params)}`, { headers: cookie ? { Cookie: cookie } : {} }));
	const act = async (body, cookie = owner) => read(await fetch(`${base}/api/admin?r=feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) }));
	const send = (extra = {}, headers = {}) => post('feedback', { kind: 'idea', title: 'A guide to renewing a passport from abroad', details: 'Many readers live abroad and need to renew at an embassy. What do they bring?', contact_email: 'reader@example.com', ...extra }, headers);

	// The seed.
	let b = await board();
	check('the first read of the board seeds it', b.status === 200 && b.body.items.length === SEED.length);
	check('every seeded item starts with no votes', b.body.items.every((i) => i.votes === 0));
	check('the board may be cached at the edge, briefly', /s-maxage=20/.test(b.headers.get('cache-control') || ''));
	check('the board carries the kinds and statuses', b.body.kinds.length === vocab.kinds.length && b.body.statuses.length === vocab.statuses.length);

	// Sending.
	check('the honeypot is refused', (await send({ website: 'x' })).status === 400);
	check('a kind must be one of ours', (await send({ kind: 'spam' })).body.code === 'kind');
	check('a phone number in the words is refused, saying why', (await send({ details: 'Please call me on 0712345678 about this guide, thanks.' })).body.code === 'number');
	check('a bad email is refused', (await send({ contact_email: 'not-an-email' })).body.code === 'email');
	check('a page must be on this site', (await send({ page: 'https://evil.example/x' })).body.code === 'page');
	check('...but our full address is taken as a path', (await send({ title: 'The renting page is out of date', page: 'https://www.allaboutnairobi.com/guides/rental-scams-in-nairobi' })).status === 200);
	const evil = await send({ title: 'From somewhere else entirely' }, { Origin: 'https://evil.example' });
	check('nothing is taken from another site', evil.status === 403);
	const sent = await send();
	check('a good one is taken, with its reference', sent.status === 200 && /^I-[A-Z0-9]{5}$/.test(sent.body.ref));
	const ref = sent.body.ref;
	const row = await store.get('fb_items', ref);
	check('it waits, private, with the email kept for the reply', row.status === 'new' && row.public === false && row.contact_email === 'reader@example.com');
	check('the same words sent again while unread are one item', (await send()).body.ref === ref);
	const bug = await send({ kind: 'bug', title: 'The salary calculator shows nothing', device: 'Android, Chrome, 393 wide', page: '/tools/salary-calculator' });
	check('a bug keeps the device it came from', (await store.get('fb_items', bug.body.ref)).device === 'Android, Chrome, 393 wide');
	const idea = await send({ kind: 'idea', title: 'Sound for each phrase in the phrasebook', device: 'should not be kept' });
	check('an idea does not keep a device', (await store.get('fb_items', idea.body.ref)).device === '');
	check('the page is kept as a path', (await store.select('fb_items', { filters: [['page', 'eq', '/guides/rental-scams-in-nairobi']] })).length === 1);
	b = await board();
	check('nothing a reader sends is on the board until published', !b.body.items.some((i) => [ref, bug.body.ref, idea.body.ref].includes(i.ref)));
	// The limit: three an hour from one connection.
	const same = { 'X-Forwarded-For': '10.9.9.9' };
	const burst = [];
	for (let i = 0; i < vocab.limits.perHour + 1; i++) burst.push((await send({ title: `Burst idea number ${i} for the site` }, same)).status);
	check('one connection may send a few an hour, then waits', burst.slice(0, -1).every((s) => s === 200) && burst.at(-1) === 429);

	// The admin.
	check('nobody but the owner of the site sees or decides', (await admin('feedback', {}, null)).status === 401 && (await act({ action: 'save', ref }, null)).status === 401);
	let view = await admin('feedback');
	check('the admin sees every item, new ones counted', view.status === 200 && view.body.counts.new >= 4 && view.body.items.some((i) => i.ref === ref && i.contact_email === 'reader@example.com'));
	let overview = await admin('overview');
	check('the overview counts them for the badge', overview.body.counts.feedbackNew === view.body.counts.new);
	check('publishing words with a number in them is refused', (await act({ action: 'save', ref, public: true, status: 'review', title: 'Call 0712 345 678', details: row.details })).body.code === 'number');
	let saved = await act({ action: 'save', ref, public: true, status: 'new', title: 'Renewing a passport from abroad', details: row.details, reply: 'A good one. We are looking at it.', note: 'Check the embassy pages' });
	check('published with "new" becomes under review, and the words are tidied', saved.status === 200 && saved.body.item.status === 'review' && saved.body.item.title === 'Renewing a passport from abroad' && saved.body.item.history.length === 1);
	b = await board();
	const onBoard = b.body.items.find((i) => i.ref === ref);
	check('it is on the board, with the reply', onBoard?.reply === 'A good one. We are looking at it.' && onBoard.status === 'review');
	check('the board never carries an email, a note, a device or a connection', !/reader@example\.com|Check the embassy|Android, Chrome|ip_hash|contact_email|"activity"|"impact"|"effort"|"tags"/.test(JSON.stringify(b.body)));
	saved = await act({ action: 'save', ref, public: true, status: 'planned', title: 'Renewing a passport from abroad', details: row.details, reply: 'Planned for January.', note: '' });
	check('moving it adds to its history', saved.body.item.status === 'planned' && saved.body.item.history.map((h) => h.status).join() === 'review,planned');

	// Votes.
	const dev = (n) => `device-${n}-abcdefghijklmnop`;
	let v = await post('feedback-vote', { ref, device: dev(1) });
	check('a vote counts', v.status === 200 && v.body.votes === 1 && v.body.voted === true);
	v = await post('feedback-vote', { ref, device: dev(1) });
	check('the same device voting again is still one vote', v.body.votes === 1);
	await post('feedback-vote', { ref, device: dev(2) });
	await post('feedback-vote', { ref, device: dev(3) });
	b = await board();
	check('the board counts each device once', b.body.items.find((i) => i.ref === ref).votes === 3);
	v = await post('feedback-vote', { ref, device: dev(3), on: false });
	check('a device can take its vote back', v.body.votes === 2);
	v = await post('feedback-vote', { ref, device: dev(3), on: false });
	check('...once', v.body.votes === 2);
	check('a vote on something private is refused', (await post('feedback-vote', { ref: bug.body.ref, device: dev(1) })).status === 404);
	check('a vote needs a device id', (await post('feedback-vote', { ref, device: 'x' })).status === 400);
	check('nothing in a stored vote names the device', !(JSON.stringify(await store.select('fb_votes', {}))).includes('device-1'));
	const done = SEED.find((s) => s.status === 'done').ref;
	check('voting on something done is closed', (await post('feedback-vote', { ref: done, device: dev(1) })).body.code === 'closed');

	// Merging.
	await act({ action: 'save', ref: idea.body.ref, public: true, status: 'review', title: 'Sound for the phrasebook', details: 'Hearing each phrase said would help more than reading it.', reply: '' });
	await post('feedback-vote', { ref: idea.body.ref, device: dev(5) });
	const seededAudio = SEED.find((s) => /phrasebook/i.test(s.title)).ref;
	const merged = await act({ action: 'merge', ref: idea.body.ref, into: seededAudio });
	check('merging opens the item it went into', merged.status === 200 && merged.body.item.ref === seededAudio && merged.body.merged.some((m) => m.ref === idea.body.ref));
	b = await board();
	check('the repeat leaves the board and its votes move', !b.body.items.some((i) => i.ref === idea.body.ref) && b.body.items.find((i) => i.ref === seededAudio).votes === 1 && b.body.items.find((i) => i.ref === seededAudio).merged === 1);
	check('nothing merges into itself, or into something merged', (await act({ action: 'merge', ref, into: ref })).status === 400 && (await act({ action: 'merge', ref, into: idea.body.ref })).status === 400);

	// The seed again.
	await act({ action: 'save', ref: done, public: true, status: 'done', title: 'Edited by the owner', details: SEED.find((s) => s.ref === done).details, reply: '' });
	await store.write([{ table: 'fb_meta', id: 'seeded', remove: true }]);
	await admin('feedback');
	await store.write([{ table: 'fb_meta', id: 'board', set: { items: [], updated_at: new Date().toISOString() } }]);
	check('a board from before the seed\'s version is rebuilt on its next read', (await board()).body.items.length > 0);
	check('seeding again never writes over the owner\'s edits', (await store.get('fb_items', done)).title === 'Edited by the owner');
	const gone = SEED.find((s) => s.status === 'declined').ref;
	check('deleting needs the reference typed', (await act({ action: 'delete', ref: gone, confirm: 'x' })).status === 400);
	check('deleting takes it off the board', (await act({ action: 'delete', ref: gone, confirm: gone })).body.deleted === gone && !(await board()).body.items.some((i) => i.ref === gone));
	const added = await act({ action: 'add', kind: 'idea', status: 'planned', title: 'A guide to the Wills Act', details: 'What a will must have to be valid.', reply: 'Planned.' });
	check('the owner can put an item straight on the board', added.status === 200 && (await board()).body.items.some((i) => i.ref === added.body.item.ref && i.from_us));

	// The idea manager.
	let it = await act({ action: 'save', ref, impact: 2, effort: 2, confidence: 1, tags: ['paperwork', 'nonsense'], tell: false });
	check('scoring an idea gives it a score from its reach', it.status === 200 && it.body.item.score === it.body.item.reach && it.body.item.reach >= 3);
	check('only known tags are kept', it.body.item.tags.join() === 'paperwork');
	check('a scale value that is not a choice is refused', (await act({ action: 'save', ref, effort: 7 })).status === 400);
	it = await act({ action: 'save', ref, horizon: 'later', target: '2027-03', tell: false });
	check('the roadmap keeps a horizon and a month', it.body.item.horizon === 'later' && it.body.item.target === '2027-03');
	check('a month must be a month', (await act({ action: 'save', ref, target: 'soon' })).status === 400);
	b = await board();
	const pubIdea = b.body.items.find((i) => i.ref === ref);
	check('the board says Later on a planned idea, never the month', pubIdea.horizon === 'later' && !JSON.stringify(b.body).includes('2027-03'));
	await act({ action: 'save', ref: bug.body.ref, horizon: 'next', tell: false });
	check('putting an unread item on the roadmap plans it', (await admin('feedback-item', { ref: bug.body.ref })).body.item.status === 'planned');
	check('a note goes in the thread, never on the board', (await act({ action: 'note', ref, text: 'Asked the embassy in London.' })).body.item.activity.at(-1).text === 'Asked the embassy in London.' && !JSON.stringify((await board()).body).includes('Asked the embassy'));
	const pv = await act({ action: 'preview', ref, status: 'progress', reply: 'Being written.' });
	check('a preview shows the email a move would send', /^In progress:/.test(pv.body.preview?.subject || '') && pv.body.preview.text.includes('Being written.'));
	check('...and moves nothing', (await store.get('fb_items', ref)).status === 'planned');
	const linked = await act({ action: 'link', ref, other: added.body.item.ref });
	check('linking relates both ways', linked.body.related.some((r) => r.ref === added.body.item.ref) && (await store.get('fb_items', added.body.item.ref)).related.includes(ref));
	await act({ action: 'unlink', ref, other: added.body.item.ref });
	check('...and unlinking both ways', !(await store.get('fb_items', added.body.item.ref)).related.includes(ref));
	check('a shipped link must be ours or a commit', (await act({ action: 'ship', ref: added.body.item.ref, url: 'https://evil.example/x' })).body.code === 'url');
	const shipped = await act({ action: 'ship', ref: added.body.item.ref, note: 'A guide to the Wills Act', url: 'https://www.allaboutnairobi.com/guides/making-a-will', tell: false });
	check('shipping marks it done with what shipped', shipped.body.item.status === 'done' && shipped.body.item.shipped.url === '/guides/making-a-will' && shipped.body.item.shipped.note === 'A guide to the Wills Act');
	check('the board shows what shipped', (await board()).body.items.find((i) => i.ref === added.body.item.ref)?.shipped?.url === '/guides/making-a-will');
	const bulk = await act({ action: 'bulk', refs: [bug.body.ref, added.body.item.ref, 'I-ZZZZZ'], op: 'tag', tag: 'tools' });
	check('a bulk change reports what it changed and skipped', bulk.body.changed === 2 && bulk.body.skipped.length === 1);
	check('a bulk change is applied', (await store.get('fb_items', bug.body.ref)).tags.includes('tools'));
	const replies = await act({ action: 'replies', replies: [{ label: 'Thanks', text: 'Thank you.', status: 'done' }] });
	check('saved replies are kept', replies.body.replies.length === 1 && (await admin('feedback')).body.replies[0].text === 'Thank you.');
	const view2 = await admin('feedback');
	check('the view carries scores, insights and the week\'s counts', view2.body.items.some((i) => i.score !== null) && Array.isArray(view2.body.insights.weeks) && view2.body.insights.weeks.length === 12 && view2.body.insights.weeks.at(-1).total >= 3);
	check('...and the votes this week', view2.body.insights.votes7 >= 1);
	check('an unread item names its likely repeats', view2.body.items.filter((i) => i.status === 'new').every((i) => Array.isArray(i.duplicates)));

	// Erasing and the daily job.
	check('the admin can erase an email', (await act({ action: 'erase', ref: bug.body.ref })).body.item.contact_email === '');
	await act({ action: 'save', ref, public: true, status: 'done', title: 'Renewing a passport from abroad', details: row.details, reply: 'Done.' });
	await store.update('fb_items', [['id', 'eq', ref]], { status_at: new Date(Date.now() - (vocab.limits.keepEmailDays + 1) * DAY).toISOString() });
	check('the daily job needs its secret', (await read(await fetch(`${base}/api/lost-found?r=purge`))).status === 401);
	const job = await read(await fetch(`${base}/api/lost-found?r=purge`, { headers: { Authorization: 'Bearer check-cron' } }));
	check('it forgets an email after the item has been done a while', job.status === 200 && job.body.feedback?.emails >= 1 && (await store.get('fb_items', ref)).contact_email === '');
	check('...and only then', (await store.get('fb_items', SEED[0].ref)).contact_email === '' && (await store.select('fb_items', { filters: [['status', 'eq', 'new']] })).some((r) => r.contact_email === 'reader@example.com'));

	server.close();
}

const file = path.join(os.tmpdir(), `feedback-check-${process.pid}-${Date.now()}.json`);
await suite('a JSON file', { LOSTFOUND_FILE: file });
const fake = await startFakeFirestore();
await suite('the stand-in Firestore', { FIRESTORE_EMULATOR_HOST: fake.host, FIRESTORE_PROJECT: 'check' });
check('no query needed an index nobody declared', fake.stats.refused === 0, `${fake.stats.refused} refused`);
await fake.close();

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
