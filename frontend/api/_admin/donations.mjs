// Donations: what "Buy me a coffee" brought in.
//
// The site is told nothing when someone pays on Buy Me a Coffee. The owner
// records each one from its dashboard - the day, how many coffees, the dollars
// that reached the account - and this puts it beside what the site does count:
// how often the ask was seen and pressed (/api/prompts, kind "support").
//
// Nothing about a supporter is kept: no name, number or email. A note is
// checked like lost and found's public text, so a phone number or address
// pasted from a notification is refused rather than stored.

import { summary as promptSummary } from '../_prompts/handlers.mjs';

const TABLE = 'coffee_donations';
export const SOURCES = { bmc: 'Buy Me a Coffee', mpesa: 'M-Pesa', cash: 'Cash', other: 'Other' };
const MAX_COFFEES = 1000;
const MAX_DOLLARS = 100000;

const isoDay = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const month = (iso) => iso.slice(0, 7);
const round2 = (n) => Math.round(n * 100) / 100;

/** A record from the admin, checked; an error message when it will not do. */
export function clean(body) {
	const date = String(body?.date || '');
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00Z`))) return { error: 'Give the day it came in.' };
	if (date > isoDay(0)) return { error: 'That day has not happened yet.' };
	if (date < '2026-01-01') return { error: 'That is before the site took donations.' };
	const coffees = Number(body?.coffees);
	if (!Number.isInteger(coffees) || coffees < 1 || coffees > MAX_COFFEES) return { error: `Coffees is a whole number from 1 to ${MAX_COFFEES}.` };
	const amount = Number(body?.amount);
	if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_DOLLARS) return { error: `Dollars received is more than 0 and at most ${MAX_DOLLARS.toLocaleString('en-GB')}.` };
	const source = Object.hasOwn(SOURCES, body?.source) ? body.source : 'bmc';
	const note = String(body?.note || '').replace(/\s+/g, ' ').trim().slice(0, 200);
	if (/\d[\d\s.\-/]{6,}\d/.test(note) || /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(note)) {
		return { error: 'The note has a phone number, account number or email in it. Keep supporters’ details out of it.' };
	}
	return { row: { date, coffees, amount: round2(amount), source, note } };
}

const totals = (rows) => ({
	records: rows.length,
	coffees: rows.reduce((a, r) => a + r.coffees, 0),
	amount: round2(rows.reduce((a, r) => a + r.amount, 0)),
});

const supportTotal = (map = {}) => Object.values(map).reduce((a, n) => a + (Number(n) || 0), 0);

/** Everything the Donations view draws. */
export async function view(store, days) {
	const [rows, prompts] = await Promise.all([
		store.select(TABLE, { order: ['date', 'desc'], limit: 2000 }),
		promptSummary(store, days),
	]);
	const from = isoDay(-(days - 1));
	const before = isoDay(-(2 * days - 1));
	const current = rows.filter((r) => r.date >= from);
	const previous = rows.filter((r) => r.date >= before && r.date < from);

	// The last twelve months, oldest first, every month present.
	const months = [];
	const now = new Date();
	for (let i = 11; i >= 0; i--) {
		const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
		const key = d.toISOString().slice(0, 7);
		months.push({ month: key, ...totals(rows.filter((r) => month(r.date) === key)) });
	}

	const s = prompts.current.support || {};
	const funnel = {
		seen: supportTotal(s.seen),
		pressed: supportTotal(s.click),
		coffees: totals(current).coffees,
	};
	const last = rows[0]?.date || null;
	return {
		days,
		from,
		to: isoDay(0),
		current: totals(current),
		previous: totals(previous),
		allTime: totals(rows),
		thisMonth: totals(rows.filter((r) => month(r.date) === isoDay(0).slice(0, 7))),
		months,
		funnel,
		bySource: Object.entries(SOURCES).map(([id, label]) => ({ id, label, ...totals(rows.filter((r) => r.source === id)) })).filter((x) => x.records),
		rows: rows.slice(0, 500),
		last,
		daysSinceLast: last ? Math.round((Date.parse(`${isoDay(0)}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / 86400000) : null,
		sources: SOURCES,
	};
}

/** Add, change or delete a record. `log` writes to the activity log. */
export async function action(store, body, log) {
	if (body?.action === 'add' || body?.action === 'edit') {
		const { row, error } = clean(body);
		if (error) return { error };
		if (body.action === 'add') {
			const saved = await store.insert(TABLE, row);
			await log('donation.add', saved.id, `${row.date}: ${row.coffees} coffees, $${row.amount}`);
			return { ok: true };
		}
		const id = String(body.id || '');
		const found = await store.get(TABLE, id);
		if (!found) return { error: 'No such record.', missing: true };
		await store.update(TABLE, [['id', 'eq', id]], row);
		await log('donation.edit', id, `${row.date}: ${row.coffees} coffees, $${row.amount}`);
		return { ok: true };
	}
	if (body?.action === 'delete') {
		const id = String(body.id || '');
		const n = await store.remove(TABLE, [['id', 'eq', id]]);
		if (!n) return { error: 'No such record.', missing: true };
		await log('donation.delete', id);
		return { ok: true };
	}
	return { error: 'Not an action this knows.' };
}
