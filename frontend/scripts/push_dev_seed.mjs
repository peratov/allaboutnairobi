// Fills the local dev server's file with invented subscribers and three months
// of past notifications, so Admin -> Notifications has something to rank and
// learn from while it is being worked on.
//
//   node scripts/push_dev_seed.mjs            then: mise lostfound-dev
//   node scripts/push_dev_seed.mjs --clear    takes it all out again
//
// It writes only to frontend/.lostfound-dev.json, which is git-ignored, and
// refuses any other store. Stop the dev server first: two processes saving one
// file write over each other. Every address is at .invalid, a name that can
// never exist, so pressing Send here reaches nobody.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configuredStore } from '../api/_lostfound/store.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const store = configuredStore({ LOSTFOUND_FILE: path.resolve(here, '..', '.lostfound-dev.json') });
if (store.kind !== 'file') throw new Error('file store only');

const HOST = 'https://seed.invalid/';
const old = [
	...(await store.select('push_subs', {})).filter((s) => s.endpoint.startsWith(HOST)).map((s) => ({ table: 'push_subs', id: s.id, remove: true })),
	...(await store.select('push_sends', {})).filter((s) => s.seed).map((s) => ({ table: 'push_sends', id: s.id, remove: true })),
	...(await store.select('push_days', {})).filter((d) => d.seed).map((d) => ({ table: 'push_days', id: d.id || d.day, remove: true })),
	...(await store.get('push_meta', 'seen') ? [{ table: 'push_meta', id: 'seen', remove: true }] : []),
	...(await store.get('push_meta', 'ideas') ? [{ table: 'push_meta', id: 'ideas', remove: true }] : []),
];
if (old.length) await store.write(old);
if (process.argv.includes('--clear')) { console.log(`Removed ${old.length} rows.`); process.exit(0); }

const now = Date.now();
const DAY = 86400000;
const hex = (n) => (n + 0xabc000000000).toString(16).padStart(12, '0');
const pick = (i, list) => list[i % list.length];
const at = (daysAgo, hour) => `${new Date(now - daysAgo * DAY).toISOString().slice(0, 10)}T${String(hour).padStart(2, '0')}:05:00.000Z`;

const subs = Array.from({ length: 214 }, (_, i) => {
	const created = at(80 - Math.floor(i / 3), 12);
	const topics = ['guides', 'events', 'pulse', 'rules'].filter((_, t) => (i * 7 + t * 3) % 10 > t);
	return { table: 'push_subs', id: `seed${hex(i)}`, set: { id: `seed${hex(i)}`, endpoint: `${HOST}${i}`, keys: { p256dh: 'x', auth: 'x' }, topics: [...(topics.length ? topics : ['guides']), ...(i > 190 ? ['site'] : [])], platform: pick(i, ['android', 'android', 'android', 'ios', 'desktop']), app: i % 3 === 0, created_at: created, updated_at: created, list_key: `${created}|seed${hex(i)}`, fails: 0 } };
});

// kind, wording, topic, days ago, hour, title, share tapped
const past = [
	['guides', 'news', 'guides', 76, 18, 'New: how to reverse a wrong M-Pesa payment', 0.09],
	['weekend', 'question', 'events', 73, 17, 'Plans for the weekend?', 0.12],
	['guides', 'question', 'guides', 69, 18, 'Are you covered by SHA today?', 0.15],
	['pulse', 'question', 'pulse', 65, 12, 'How is the power this week?', 0.17],
	['weekend', 'news', 'events', 59, 17, 'This weekend in Nairobi: 6 things on', 0.08],
	['guides', 'news', 'guides', 55, 10, 'New guide: Renting a shop', 0.04],
	['rules', 'news', 'rules', 51, 9, 'Electricity prices have changed', 0.21],
	['weekend', 'question', 'events', 45, 17, 'Anything on this weekend?', 0.13],
	['guides', 'direct', 'guides', 41, 18, 'Check a used car before you pay', 0.1],
	['weekend', 'news', 'events', 38, 17, 'This weekend in Nairobi: 9 things on', 0.09],
	['guides', 'question', 'guides', 31, 18, 'Lost your ID?', 0.16],
	['guides', 'news', 'guides', 24, 10, 'New guide: Water tankers', 0.03],
	['weekend', 'question', 'events', 17, 17, 'Free on Saturday?', 0.14],
	['pulse', 'question', 'pulse', 9, 12, 'Should boda bodas be allowed in the CBD?', 0.18],
];
const days = new Map();
const day = (iso) => {
	if (!days.has(iso)) days.set(iso, { day: iso, seed: true, on: {}, off: {} });
	return days.get(iso);
};
for (let d = 80; d >= 0; d--) {
	const row = day(at(d, 0).slice(0, 10));
	row.on = { android: 1 + (d % 3), ios: d % 4 === 0 ? 1 : 0 };
	row.off = { android: d % 5 === 0 ? 1 : 0 };
}
const sends = past.map(([kind, style, topic, ago, hour, title, share], i) => {
	const sent = 90 + i * 5;
	const taps = Math.round(sent * share);
	const id = hex(1000 + i);
	const row = day(at(ago, 0).slice(0, 10));
	row.sent = (row.sent || 0) + sent;
	row.tap = { total: (row.tap?.total || 0) + taps };
	row.taps = { [id]: taps };
	row.taphour = { [String(hour).padStart(2, '0')]: Math.round(taps * 0.6), [String(hour + 2).padStart(2, '0')]: taps - Math.round(taps * 0.6) };
	if (i === 5) row.off = { android: 9 };
	return { table: 'push_sends', id, set: { id, seed: true, title, body: 'Invented, for working on the page.', url: '/guides', topic, kind, style, status: 'sent', created_at: at(ago, hour), started_at: at(ago, hour), finished_at: at(ago, hour), test_sent_at: at(ago, hour), total: sent + 2, sent, gone: 2, failed: 0, cursor: null } };
});
await store.write([...subs, ...sends, ...[...days].map(([id, set]) => ({ table: 'push_days', id, set: { id, ...set } }))]);
console.log(`${subs.length} invented subscribers, ${sends.length} past notifications, ${days.size} days.`);
