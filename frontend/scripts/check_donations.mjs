// End-to-end checks of the admin's Donations view: what a record must be,
// then the real admin function against a throwaway file and the stand-in
// Firestore - adding, changing, deleting, the totals and the funnel beside
// them - and that only the owner gets in.
//
//   node scripts/check_donations.mjs        (or: mise check-donations)

import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import promptsHandler from '../api/prompts.mjs';
import adminHandler from '../api/admin.mjs';
import { sessionCookie } from '../api/_admin/auth.mjs';
import { configuredStore } from '../api/_lostfound/store.mjs';
import { forgetLimits, forgetSummaries } from '../api/_prompts/handlers.mjs';
import { clean } from '../api/_admin/donations.mjs';
import { startFakeFirestore } from './fake_firestore.mjs';

let failures = 0;
const check = (label, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!ok) failures++; };
const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

// --- what a record must be ----------------------------------------------------------------------

const ok = { date: today, coffees: 3, amount: 30, source: 'bmc' };
check('a plain record is accepted', clean(ok).row?.coffees === 3 && clean(ok).row.amount === 30);
check('dollars are kept to the cent', clean({ ...ok, amount: 29.999 }).row.amount === 30 && clean({ ...ok, amount: 12.345 }).row.amount === 12.35);
check('a day in the future is refused', Boolean(clean({ ...ok, date: '2999-01-01' }).error));
check('a day that is not a day is refused', Boolean(clean({ ...ok, date: '2026-02-31x' }).error) && Boolean(clean({ ...ok, date: '' }).error));
check('Coffees must be a whole number from 1', Boolean(clean({ ...ok, coffees: 0 }).error) && Boolean(clean({ ...ok, coffees: 1.5 }).error) && Boolean(clean({ ...ok, coffees: 'x' }).error));
check('dollars must be more than nothing', Boolean(clean({ ...ok, amount: 0 }).error) && Boolean(clean({ ...ok, amount: -5 }).error));
check('an unknown source becomes Buy Me a Coffee', clean({ ...ok, source: '<script>' }).row.source === 'bmc');
check('a phone number in the note is refused', Boolean(clean({ ...ok, note: 'from 0712 345 678' }).error));
check('an email in the note is refused', Boolean(clean({ ...ok, note: 'kofi@example.com paid' }).error));
check('an ordinary note is kept', clean({ ...ok, note: '  after   the newsletter ' }).row.note === 'after the newsletter');

// --- the function -------------------------------------------------------------------------------

const common = { LOSTFOUND_SALT: 'check', ADMIN_SESSION_SECRET: 'check-session-secret-that-is-long-enough', GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'y' };

async function suite(name, env) {
	console.log(`\n--- ${name} ---`);
	forgetLimits();
	forgetSummaries();
	const store = configuredStore(env);
	const server = createServer((req, res) => (req.url.startsWith('/api/admin') ? adminHandler : promptsHandler)(req, res, env));
	await new Promise((resolve) => server.listen(0, resolve));
	const base = `http://localhost:${server.address().port}`;
	const owner = sessionCookie(env).split(';')[0];
	const read = async (res) => ({ status: res.status, body: await res.json() });
	const view = async (days = 28, cookie = owner) => read(await fetch(`${base}/api/admin?r=donations&days=${days}`, { headers: cookie ? { Cookie: cookie } : {} }));
	const act = async (body, cookie = owner) => read(await fetch(`${base}/api/admin?r=donations`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) }));
	const report = (body) => fetch(`${base}/api/prompts?r=report`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

	check('the view needs the owner', (await view(28, '')).status === 401);
	check('a record needs the owner', (await act({ action: 'add', ...ok }, '')).status === 401);

	const empty = (await view()).body;
	check('with nothing recorded the totals are nothing, and it says so', empty.allTime.amount === 0 && empty.last === null && empty.daysSinceLast === null && empty.months.length === 12);

	check('a record is added', (await act({ action: 'add', ...ok, note: 'after the newsletter' })).status === 200);
	check('a second, a week ago', (await act({ action: 'add', date: daysAgo(7), coffees: 1, amount: 10, source: 'mpesa' })).status === 200);
	check('an old one, outside a 7-day period', (await act({ action: 'add', date: daysAgo(10), coffees: 2, amount: 20 })).status === 200);
	check('a bad record is refused with a reason', (await act({ action: 'add', ...ok, amount: 0 })).status === 400);

	for (const where of ['guide', 'guide', 'rating', 'footer']) await report({ kind: 'support', action: 'seen', where });
	for (const where of ['guide', 'footer']) await report({ kind: 'support', action: 'click', where });
	forgetSummaries();

	const v = (await view(7)).body;
	check('the period counts only its own days', v.current.records === 1 && v.current.coffees === 3 && v.current.amount === 30, JSON.stringify(v.current));
	check('the period before holds the rest of its window', v.previous.coffees === 3 && v.previous.amount === 30, JSON.stringify(v.previous));
	check('all time adds everything', v.allTime.coffees === 6 && v.allTime.amount === 60);
	check('the newest record is first, and the last day is today', v.rows[0].date === today && v.last === today && v.daysSinceLast === 0);
	check('this month is in the months', v.months.at(-1).month === today.slice(0, 7) && v.months.at(-1).amount >= 30);
	check('the funnel counts seen, pressed and recorded', v.funnel.seen === 4 && v.funnel.pressed === 2 && v.funnel.coffees === 3, JSON.stringify(v.funnel));
	check('paid through is split by source', v.bySource.some((s) => s.id === 'mpesa' && s.amount === 10));

	const id = v.rows[0].id;
	check('a record is changed', (await act({ action: 'edit', id, date: today, coffees: 4, amount: 40, source: 'bmc' })).status === 200);
	check('the change shows', (await view(7)).body.current.amount === 40);
	check('changing a record that is not there is a 404', (await act({ action: 'edit', id: 'nope', ...ok })).status === 404);
	check('a record is deleted', (await act({ action: 'delete', id })).status === 200);
	check('and is gone', (await view(7)).body.current.records === 0);
	check('deleting it again is a 404', (await act({ action: 'delete', id })).status === 404);
	const logged = await store.select('lf_admin_log', {});
	check('every change is in the activity log', ['donation.add', 'donation.edit', 'donation.delete'].every((a) => logged.some((l) => l.action === a)));
	check('nothing about a supporter is stored', (await store.select('coffee_donations', {})).every((r) => Object.keys(r).every((k) => ['id', 'created_at', 'date', 'coffees', 'amount', 'source', 'note'].includes(k))));
	await new Promise((resolve) => server.close(resolve));
}

const file = path.join(os.tmpdir(), `donations-check-${process.pid}-${Date.now()}.json`);
await suite('a JSON file', { ...common, LOSTFOUND_FILE: file });
const fake = await startFakeFirestore();
await suite('the stand-in Firestore', { ...common, FIRESTORE_EMULATOR_HOST: fake.host, FIRESTORE_PROJECT: 'check' });
check('no query needed an index nobody declared', fake.stats.refused === 0);
await fake.close();

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
