// The feedback board, for the admin: an idea manager in the manner of Aha!
// Ideas. Merged into ../_admin/routes.mjs, so every route here runs only
// after requireOwner().
//
// What it adds to reading and publishing:
//
//  - A score for every idea, RICE-style: reach x impact x confidence / effort.
//    Reach is counted, not guessed - the reader who sent it, the votes, the
//    repeats merged in, and the traffic of the page it is about (28 days
//    of views from Google Analytics, when it is connected). Impact, confidence and effort
//    are the owner's, from the scales in vocab.mjs.
//  - Tags, a roadmap horizon (now, next, later) and a target month, related
//    items, and what shipped when it is done.
//  - An activity thread per item: received, every status move, every email,
//    notes, merges, links and what shipped.
//  - Possible duplicates, by the words two items share.
//  - Bulk changes, saved replies and saved filters (lf_settings/feedback).
//  - Insights: what came in each week, votes, response and delivery times,
//    the pages with the most problems, and what is rising.
//
// The admin sees the email a reader left to hear back: replying to someone
// who reported a bug is part of the job. It is never on the board.

import { HttpError } from '../_lostfound/http.mjs';
import { OWNER_EMAIL } from '../_admin/owner.mjs';
import { pageViewList } from '../_admin/analytics.mjs';
import { KINDS, REF, STATUSES, allItems, clean, ensureSeeded, forgetBoard, isoDay, newRef, publishable, readerMessage, rebuildBoard, vocab } from './handlers.mjs';

const fail = (message, code = 'invalid') => { throw new HttpError(400, message, code); };
const nowIso = () => new Date().toISOString();
const DAY = 86400000;
const log = (store, action, target, note = '') => store.insert('lf_admin_log', { action, target, note: String(note).slice(0, 300), by: OWNER_EMAIL });
const { limits } = vocab;
const TAGS = new Set(vocab.tags.map((t) => t.id));
const HORIZONS = new Set(vocab.horizons.map((h) => h.id));
const scale = (list, value) => (list.some((x) => x.value === Number(value)) ? Number(value) : null);
const OPEN = new Set(['new', 'review', 'planned', 'progress']);
const ACTIVITY_MAX = 200;

// --- scoring -----------------------------------------------------------------------------------

/** Readers reached through the page an item is about: 10 points a tenfold of views. */
export const pagePoints = (views) => (views > 0 ? Math.round(10 * Math.log10(1 + views / 10)) : 0);

/**
 * The score: reach x impact x confidence / effort. Reach is one for whoever
 * asked - a reader or the owner - plus the votes, the repeats merged in and
 * the page's points. Null until impact and effort are set; confidence
 * defaults to fairly sure.
 */
export function scoreOf(row, votes, views) {
	const reach = 1 + votes + (row.merged_count || 0) + pagePoints(views);
	if (!row.impact || !row.effort) return { reach, value: null, score: null };
	const value = reach * row.impact * (row.confidence || 0.8);
	return { reach, value: Math.round(value * 10) / 10, score: Math.round((value / row.effort) * 10) / 10 };
}

// --- possible duplicates --------------------------------------------------------------------------

const STOP = new Set('the and for with that this from have has are was were not but you your our can will would could should what when where which who how all any been into about there their them they its it\'s does did get got just more some than then also only very page site guide please thanks thank'.split(' '));
export function wordsOf(text) {
	return new Set((String(text).toLowerCase().match(/[a-z]{3,}/g) || [])
		.filter((w) => !STOP.has(w))
		.map((w) => w.replace(/(ings?|ed|es|s)$/, '')).filter((w) => w.length > 2));
}
function likeness(a, b) {
	const ta = wordsOf(a.title);
	const tb = wordsOf(b.title);
	const da = wordsOf(`${a.title} ${a.details}`);
	const db = wordsOf(`${b.title} ${b.details}`);
	const j = (x, y) => { let n = 0; for (const w of x) if (y.has(w)) n++; return n ? n / (x.size + y.size - n) : 0; };
	return Math.round((0.6 * j(ta, tb) + 0.4 * j(da, db)) * 100) / 100;
}
export function duplicatesOf(row, rows, max = 3) {
	return rows
		.filter((r) => r.id !== row.id && !r.merged_into && r.status !== 'merged')
		.map((r) => ({ ref: r.id, title: r.title, status: r.status, public: Boolean(r.public), likeness: likeness(row, r) }))
		.filter((r) => r.likeness >= 0.18)
		.sort((a, b) => b.likeness - a.likeness)
		.slice(0, max);
}

// --- reading -----------------------------------------------------------------------------------

async function votesOf(store) {
	return (await store.get('fb_meta', 'votes'))?.counts || {};
}
// Scores work without it: reach is then the readers and the votes alone.
async function pageViews(env) {
	const t = await pageViewList(env || {}).catch(() => null);
	return { map: new Map((t?.pages || []).map((x) => [x.path, x.views])), at: t?.cachedAt || null };
}
async function daysOf(store, n) {
	const list = Array.from({ length: n }, (_, i) => isoDay(i - n + 1));
	const rows = [];
	for (let i = 0; i < list.length; i += 30) rows.push(...(await store.select('fb_days', { filters: [['day', 'in', list.slice(i, i + 30)]] })));
	const byDay = new Map(rows.map((r) => [r.day, r]));
	return list.map((day) => ({ day, ...(byDay.get(day) || {}) }));
}
async function settings(store) {
	const doc = (await store.get('lf_settings', 'feedback')) || {};
	return { replies: Array.isArray(doc.replies) ? doc.replies : vocab.replies, filters: Array.isArray(doc.filters) ? doc.filters : [] };
}
async function saveSettings(store, patch) {
	const doc = (await store.get('lf_settings', 'feedback')) || {};
	const { _version, ...rest } = doc;
	await store.write([{ table: 'lf_settings', id: 'feedback', set: { ...rest, ...patch, updated_at: nowIso() } }]);
}

const view = (row, votes, views, rising = 0) => {
	const v = Math.max(0, Number(votes[row.id]) || 0);
	const pv = row.page ? views.get(row.page) || 0 : 0;
	return {
		ref: row.id,
		kind: row.kind,
		title: row.title,
		details: row.details,
		page: row.page || '',
		page_views: pv,
		device: row.device || '',
		contact_email: row.contact_email || '',
		status: row.status,
		public: Boolean(row.public),
		reply: row.reply || '',
		note: row.note || '',
		source: row.source || 'reader',
		merged_into: row.merged_into || '',
		merged_count: row.merged_count || 0,
		tags: row.tags || [],
		impact: row.impact || null,
		confidence: row.confidence || null,
		effort: row.effort || null,
		horizon: row.horizon || '',
		target: row.target || '',
		related: row.related || [],
		shipped: row.shipped || null,
		history: row.history || [],
		created_at: row.created_at,
		status_at: row.status_at || row.created_at,
		first_response_at: row.first_response_at || null,
		updated_at: row.updated_at || row.created_at,
		votes: v,
		rising,
		...scoreOf(row, v, pv),
	};
};

const median = (list) => {
	if (!list.length) return null;
	const s = [...list].sort((a, b) => a - b);
	const m = Math.floor(s.length / 2);
	return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function insightsOf(rows, items, days) {
	const weeks = [];
	for (let w = 0; w < 12; w++) {
		const slice = days.slice(w * 7, w * 7 + 7);
		const counts = Object.fromEntries(vocab.kinds.map((k) => [k.id, slice.reduce((a, d) => a + (Number(d.received?.[k.id]) || 0), 0)]));
		weeks.push({ week: slice[0].day, ...counts, total: Object.values(counts).reduce((a, n) => a + n, 0), votes: slice.reduce((a, d) => a + Object.values(d.votes || {}).reduce((x, n) => x + (Number(n) || 0), 0), 0) });
	}
	const now = Date.now();
	const readers = rows.filter((r) => r.source !== 'owner');
	const firstHours = readers.filter((r) => r.first_response_at).map((r) => (Date.parse(r.first_response_at) - Date.parse(r.created_at)) / 3600000);
	const doneDays = readers.filter((r) => r.status === 'done').map((r) => (Date.parse(r.status_at || r.created_at) - Date.parse(r.created_at)) / DAY);
	const taken = readers.filter((r) => ['planned', 'progress', 'done'].includes(r.status)).length;
	const declined = readers.filter((r) => r.status === 'declined').length;
	const pages = new Map();
	for (const i of items) {
		if (!['bug', 'content'].includes(i.kind) || !i.page || !OPEN.has(i.status)) continue;
		pages.set(i.page, (pages.get(i.page) || 0) + 1 + i.merged_count);
	}
	const tags = new Map();
	for (const i of items) if (OPEN.has(i.status)) for (const t of i.tags) tags.set(t, (tags.get(t) || 0) + 1);
	const last4 = weeks.slice(8).reduce((a, w) => a + w.total, 0);
	const prev4 = weeks.slice(4, 8).reduce((a, w) => a + w.total, 0);
	return {
		weeks,
		received4: last4,
		received4_before: prev4,
		votes7: weeks[11].votes,
		votes7_before: weeks[10].votes,
		first_response_hours: firstHours.length ? Math.round(median(firstHours) * 10) / 10 : null,
		done_days: doneDays.length ? Math.round(median(doneDays) * 10) / 10 : null,
		acceptance: taken + declined ? Math.round((taken / (taken + declined)) * 100) : null,
		stale: rows.filter((r) => r.status === 'new' && now - Date.parse(r.created_at) > limits.staleDays * DAY).length,
		problem_pages: [...pages].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([page, n]) => ({ page, n })),
		tags: [...tags].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, n })),
		rising: items.filter((i) => i.rising > 0 && OPEN.has(i.status)).sort((a, b) => b.rising - a.rising).slice(0, 8).map((i) => ({ ref: i.ref, title: i.title, rising: i.rising, votes: i.votes })),
		shipped: items.filter((i) => i.status === 'done').sort((a, b) => String(b.status_at).localeCompare(String(a.status_at))).slice(0, 8).map((i) => ({ ref: i.ref, title: i.title, at: i.status_at, note: i.shipped?.note || i.reply })),
	};
}

async function oneItem(store, ref) {
	ref = String(ref || '').toUpperCase();
	if (!REF.test(ref)) fail('No such item.', 'ref');
	const row = await store.get('fb_items', ref);
	if (!row) throw new HttpError(404, 'No such item.', 'missing');
	return row;
}

const act = (row, type, text) => ({ activity: [...(row.activity || []), { at: nowIso(), type, text: String(text).slice(0, 600) }].slice(-ACTIVITY_MAX) });

// --- one change, the way every route makes it ---------------------------------------------------

/**
 * Apply a change to an item: whatever of status, publishing, words, tags,
 * scores, horizon and target the change carries. Records each move in the
 * history and the activity thread, stamps the first response, emails the
 * reader when the status moves (unless told not to), and returns the patch.
 */
async function change(store, row, c, { notify, base, tell = true } = {}) {
	if (row.status === 'merged') fail('This was merged into another. Open that one instead.', 'merged');
	const patch = { updated_at: nowIso() };
	let thread = row.activity || [];
	const note = (type, text) => { thread = [...thread, { at: nowIso(), type, text: String(text).slice(0, 600) }].slice(-ACTIVITY_MAX); };

	if (c.kind !== undefined && KINDS.has(c.kind) && c.kind !== row.kind) { patch.kind = c.kind; note('edit', `Kind: ${KINDS.get(c.kind).short}`); }
	if (c.title !== undefined) {
		const title = clean(c.title, { max: limits.titleMax, min: 4, required: true, label: 'The title' });
		if (title !== row.title) { patch.title = title; note('edit', 'Title edited'); }
	}
	if (c.details !== undefined) {
		const details = clean(c.details, { max: limits.detailsMax, required: true, label: 'The details', multiline: true });
		if (details !== row.details) { patch.details = details; note('edit', 'Details edited'); }
	}
	if (c.reply !== undefined) {
		const reply = clean(c.reply, { max: limits.replyMax, label: 'The reply', multiline: true });
		if (reply !== (row.reply || '')) { patch.reply = reply; note('reply', reply ? `Public reply: ${reply}` : 'Public reply removed'); }
	}
	if (c.note !== undefined) patch.note = clean(c.note, { max: limits.noteMax, label: 'The note', multiline: true });
	if (c.tags !== undefined) {
		const tags = [...new Set((Array.isArray(c.tags) ? c.tags : []).filter((t) => TAGS.has(t)))].slice(0, limits.tagsMax);
		if (tags.join() !== (row.tags || []).join()) patch.tags = tags;
	}
	for (const [key, list] of [['impact', vocab.impact], ['confidence', vocab.confidence], ['effort', vocab.effort]]) {
		if (c[key] === undefined) continue;
		const value = c[key] === null || c[key] === '' ? null : scale(list, c[key]);
		if (value === null && c[key] !== null && c[key] !== '') fail(`That ${key} is not one of the choices.`);
		if (value !== (row[key] || null)) patch[key] = value;
	}
	if (c.horizon !== undefined) {
		const h = HORIZONS.has(c.horizon) ? c.horizon : '';
		if (h !== (row.horizon || '')) { patch.horizon = h; note('roadmap', h ? `Roadmap: ${vocab.horizons.find((x) => x.id === h).label}` : 'Taken off the roadmap'); }
	}
	if (c.target !== undefined) {
		const t = String(c.target || '');
		if (t && !/^20\d\d-(0[1-9]|1[0-2])$/.test(t)) fail('The target is a month, like 2027-03.');
		if (t !== (row.target || '')) patch.target = t;
	}

	let status = c.status === 'new' || STATUSES.has(c.status) ? c.status : row.status;
	// A horizon puts an idea still being considered onto the plan.
	if (patch.horizon && ['new', 'review'].includes(status)) status = 'planned';
	let isPublic = c.public === undefined ? Boolean(row.public) : c.public === true;
	// Published means on the board, and the board has no "new".
	if (isPublic && status === 'new') status = 'review';
	if (isPublic !== Boolean(row.public)) { patch.public = isPublic; note('publish', isPublic ? 'Put on the public board' : 'Taken off the public board'); }
	if (isPublic) {
		publishable(patch.title ?? row.title, 'The title');
		publishable(patch.details ?? row.details, 'The details');
	}
	if (status !== row.status) {
		const at = nowIso();
		Object.assign(patch, { status, status_at: at, history: [...(row.history || []), { status, at }] });
		note('status', `Now: ${STATUSES.get(status)?.label || 'New, unread'}`);
		if (status === 'done' && !row.shipped) patch.shipped = { at, note: '', url: '' };
	}
	// The first time anything is done about it, for the response time.
	if (!row.first_response_at && row.source !== 'owner' && (patch.status || patch.public || patch.reply)) patch.first_response_at = nowIso();

	const after = { ...row, ...patch };
	if (patch.status && status !== 'new' && tell && notify) {
		const message = readerMessage({ row: after, status, reply: after.reply, base });
		if (message) { await notify(message); note('email', `Emailed the reader: ${message.subject}`); }
	}
	if (thread !== (row.activity || [])) patch.activity = thread;
	await store.update('fb_items', [['id', 'eq', row.id]], patch);
	return patch;
}

const touchesBoard = (patch) => ['status', 'public', 'title', 'details', 'reply', 'kind', 'horizon', 'shipped'].some((k) => k in patch);

// --- routes -------------------------------------------------------------------------------------

export const feedbackRoutes = {
	async feedbackView({ store, env }) {
		await ensureSeeded(store);
		const [rows, votes, views, days, prefs] = await Promise.all([allItems(store), votesOf(store), pageViews(env), daysOf(store, 84), settings(store)]);
		const rising = new Map();
		for (const d of days.slice(-7)) for (const [ref, n] of Object.entries(d.votes || {})) rising.set(ref, (rising.get(ref) || 0) + (Number(n) || 0));
		const items = rows.map((r) => view(r, votes, views.map, Math.max(0, rising.get(r.id) || 0)));
		// Possible repeats, for what is waiting to be read.
		const open = rows.filter((r) => !r.merged_into && r.status !== 'merged');
		for (const i of items) if (i.status === 'new') i.duplicates = duplicatesOf(rows.find((r) => r.id === i.ref), open, 2);
		const counts = { new: 0, merged: 0, public: 0, unscored: 0 };
		for (const i of items) {
			counts[i.status] = (counts[i.status] || 0) + 1;
			if (i.public && !i.merged_into) counts.public += 1;
			if (OPEN.has(i.status) && i.status !== 'new' && i.score === null && i.kind !== 'bug') counts.unscored += 1;
		}
		return {
			items, counts,
			insights: insightsOf(rows, items, days),
			replies: prefs.replies, filters: prefs.filters,
			traffic_at: views.at,
			vocab: { kinds: vocab.kinds, statuses: vocab.statuses, tags: vocab.tags, impact: vocab.impact, confidence: vocab.confidence, effort: vocab.effort, horizons: vocab.horizons, staleDays: limits.staleDays },
		};
	},

	async feedbackItem({ store, query, env }) {
		const row = await oneItem(store, query.ref);
		const [votes, views, rows, prefs] = await Promise.all([votesOf(store), pageViews(env), allItems(store), settings(store)]);
		const open = rows.filter((r) => !r.merged_into && r.status !== 'merged');
		const brief = (r) => ({ ref: r.id, title: r.title, status: r.status });
		return {
			item: { ...view(row, votes, views.map), activity: row.activity || [] },
			merged: rows.filter((r) => r.merged_into === row.id).map((r) => view(r, votes, views.map)),
			duplicates: row.status === 'merged' ? [] : duplicatesOf(row, open),
			related: (row.related || []).map((ref) => rows.find((r) => r.id === ref)).filter(Boolean).map(brief),
			others: open.filter((r) => r.id !== row.id).map(brief),
			replies: prefs.replies,
			preview: OPEN.has(row.status) && row.contact_email ? readerMessage({ row, status: row.status === 'new' ? 'review' : row.status, reply: row.reply, base: '' }) : null,
			vocab: { kinds: vocab.kinds, statuses: vocab.statuses, tags: vocab.tags, impact: vocab.impact, confidence: vocab.confidence, effort: vocab.effort, horizons: vocab.horizons },
		};
	},

	async feedbackAction({ store, body, notify, base, env }) {
		const action = String(body.action || '');
		const again = (ref) => feedbackRoutes.feedbackItem({ store, query: { ref }, env });

		if (action === 'add') {
			// An item written by the owner, straight onto the board.
			const kind = KINDS.has(body.kind) ? body.kind : 'idea';
			const status = STATUSES.has(body.status) ? body.status : 'review';
			const at = nowIso();
			const ref = newRef();
			const row = {
				kind,
				title: clean(body.title, { max: limits.titleMax, min: 4, required: true, label: 'The title' }),
				details: clean(body.details, { max: limits.detailsMax, required: true, label: 'The details', multiline: true }),
				reply: clean(body.reply, { max: limits.replyMax, label: 'The reply', multiline: true }),
				status, public: body.public !== false, source: 'owner', page: '', device: '', contact_email: '', note: '',
				tags: [...new Set((body.tags || []).filter((t) => TAGS.has(t)))].slice(0, limits.tagsMax),
				horizon: HORIZONS.has(body.horizon) ? body.horizon : '',
				history: [{ status, at }], status_at: at, created_at: at, updated_at: at,
				activity: [{ at, type: 'received', text: 'Written by you' }],
				...(status === 'done' ? { shipped: { at, note: '', url: '' } } : {}),
			};
			if (row.public) { publishable(row.title, 'The title'); publishable(row.details, 'The details'); }
			await store.write([{ table: 'fb_items', id: ref, expect: 'missing', set: row }]);
			await log(store, 'feedback.add', ref);
			await rebuildBoard(store);
			return again(ref);
		}

		if (action === 'replies') {
			const replies = (Array.isArray(body.replies) ? body.replies : []).slice(0, 30).map((r, i) => ({
				id: String(r.id || `r${i}`).replace(/[^a-z0-9-]/gi, '').slice(0, 30) || `r${i}`,
				label: clean(r.label, { max: 40, required: true, label: 'A saved reply\'s name' }),
				text: clean(r.text, { max: limits.replyMax, required: true, label: 'A saved reply', multiline: true }),
				status: STATUSES.has(r.status) ? r.status : '',
			}));
			await saveSettings(store, { replies });
			await log(store, 'feedback.replies', 'settings', `${replies.length} saved replies`);
			return { ok: true, replies };
		}

		if (action === 'filters') {
			const filters = (Array.isArray(body.filters) ? body.filters : []).slice(0, 20).map((f, i) => ({
				id: String(f.id || `f${i}`).replace(/[^a-z0-9-]/gi, '').slice(0, 30) || `f${i}`,
				name: clean(f.name, { max: 40, required: true, label: 'A filter\'s name' }),
				q: Object.fromEntries(Object.entries(f.q || {}).filter(([k, v]) => ['status', 'kind', 'tag', 'horizon', 'text', 'sort', 'scored', 'public'].includes(k) && typeof v === 'string' && v.length < 80)),
			}));
			await saveSettings(store, { filters });
			return { ok: true, filters };
		}

		if (action === 'bulk') {
			const refs = [...new Set((Array.isArray(body.refs) ? body.refs : []).map((r) => String(r).toUpperCase()).filter((r) => REF.test(r)))].slice(0, 100);
			if (!refs.length) fail('Choose some items first.');
			const op = String(body.op || '');
			let changed = 0;
			const skipped = [];
			for (const ref of refs) {
				const row = await store.get('fb_items', ref);
				if (!row || row.status === 'merged') { skipped.push(ref); continue; }
				const c = {};
				if (op === 'publish') c.public = true;
				else if (op === 'unpublish') c.public = false;
				else if (op === 'status') c.status = body.status;
				else if (op === 'horizon') c.horizon = body.horizon;
				else if (op === 'tag') c.tags = [...new Set([...(row.tags || []), body.tag])];
				else if (op === 'untag') c.tags = (row.tags || []).filter((t) => t !== body.tag);
				else fail('No such change.', 'op');
				if (body.reply !== undefined && body.reply !== '') c.reply = body.reply;
				try {
					await change(store, row, c, { notify, base, tell: body.tell !== false });
					changed++;
				} catch (error) {
					if (!(error instanceof HttpError)) throw error;
					skipped.push(`${ref}: ${error.message}`);
				}
			}
			await log(store, 'feedback.bulk', `${changed} items`, `${op}${body.status ? ` ${body.status}` : ''}${body.tag ? ` ${body.tag}` : ''}${body.horizon !== undefined ? ` ${body.horizon || 'none'}` : ''}`);
			await rebuildBoard(store);
			return { ok: true, changed, skipped };
		}

		const row = await oneItem(store, body.ref);

		if (action === 'save' || action === 'move') {
			const c = {};
			for (const key of ['kind', 'title', 'details', 'reply', 'note', 'tags', 'impact', 'confidence', 'effort', 'horizon', 'target', 'status', 'public']) if (body[key] !== undefined) c[key] = body[key];
			const patch = await change(store, row, c, { notify, base, tell: body.tell !== false });
			if ('status' in patch || 'public' in patch) await log(store, 'feedback.save', row.id, patch.status ? `now ${STATUSES.get(patch.status)?.label || patch.status}` : (patch.public ? 'published' : 'unpublished'));
			if (touchesBoard(patch)) await rebuildBoard(store);
			return again(row.id);
		}

		if (action === 'preview') {
			// The email a move would send, without moving or sending anything.
			const status = body.status === 'new' || STATUSES.has(body.status) ? body.status : row.status;
			const reply = body.reply !== undefined ? String(body.reply) : row.reply;
			return { preview: status === 'new' ? null : readerMessage({ row: { ...row, public: body.public ?? row.public }, status, reply, base }) };
		}

		if (action === 'note') {
			const text = clean(body.text, { max: limits.noteMax, required: true, label: 'The note', multiline: true });
			await store.update('fb_items', [['id', 'eq', row.id]], { ...act(row, 'note', text), updated_at: nowIso() });
			return again(row.id);
		}

		if (action === 'ship') {
			let url = String(body.url || '').trim().replace(/^https?:\/\/(www\.)?allaboutnairobi\.com/i, '');
			if (url && !/^\/[A-Za-z0-9\-._~/%#?=&]*$/.test(url) && !/^https:\/\/github\.com\//.test(url)) fail('The link is a page on this site, like /guides/rental-scams-in-nairobi, or a commit on GitHub.', 'url');
			const shipNote = clean(body.note, { max: 300, label: 'What shipped' });
			if (row.public && shipNote) publishable(shipNote, 'What shipped');
			const at = nowIso();
			const patch = await change(store, row, { status: 'done', ...(body.reply !== undefined ? { reply: body.reply } : {}) }, { notify, base, tell: body.tell !== false });
			const fresh = await store.get('fb_items', row.id);
			await store.update('fb_items', [['id', 'eq', row.id]], { shipped: { at: fresh.shipped?.at || at, note: shipNote, url }, ...act(fresh, 'ship', `Shipped${shipNote ? `: ${shipNote}` : ''}${url ? ` (${url})` : ''}`) });
			await log(store, 'feedback.ship', row.id, shipNote || url);
			if (touchesBoard({ ...patch, shipped: 1 })) await rebuildBoard(store);
			return again(row.id);
		}

		if (action === 'link' || action === 'unlink') {
			const other = await oneItem(store, body.other);
			if (other.id === row.id) fail('An item cannot be related to itself.');
			const on = action === 'link';
			const edit = (r, ref) => ({ related: on ? [...new Set([...(r.related || []), ref])].slice(0, 20) : (r.related || []).filter((x) => x !== ref) });
			await store.update('fb_items', [['id', 'eq', row.id]], { ...edit(row, other.id), ...act(row, 'link', `${on ? 'Related to' : 'No longer related to'} ${other.id}`) });
			await store.update('fb_items', [['id', 'eq', other.id]], { ...edit(other, row.id), ...act(other, 'link', `${on ? 'Related to' : 'No longer related to'} ${row.id}`) });
			return again(row.id);
		}

		if (action === 'merge') {
			const into = await oneItem(store, body.into);
			if (into.id === row.id) fail('Choose another item to merge into.');
			if (into.merged_into || into.status === 'merged') fail('That one was itself merged. Choose the one it went into.');
			const votes = await votesOf(store);
			const n = Math.max(0, Number(votes[row.id]) || 0);
			const at = nowIso();
			const history = [...(row.history || []), { status: 'merged', at }];
			await store.write([
				{ table: 'fb_items', id: row.id, set: { ...row, merged_into: into.id, public: false, status: 'merged', status_at: at, history, updated_at: at, first_response_at: row.first_response_at || at, ...act(row, 'merge', `Merged into ${into.id}`) } },
				{ table: 'fb_items', id: into.id, set: { ...into, merged_count: (into.merged_count || 0) + 1 + (row.merged_count || 0), updated_at: at, ...act(into, 'merge', `${row.id} merged in${n ? `, with ${n} vote${n === 1 ? '' : 's'}` : ''}: ${row.title}`) } },
				...(n ? [{ table: 'fb_meta', id: 'votes', add: { [`counts.${into.id}`]: n, [`counts.${row.id}`]: -n }, merge: { updated_at: at } }] : []),
			]);
			// What had been merged into this one follows it.
			const children = (await allItems(store)).filter((r) => r.merged_into === row.id);
			for (const child of children) await store.update('fb_items', [['id', 'eq', child.id]], { merged_into: into.id });
			if (body.tell !== false) {
				const message = readerMessage({ row, status: 'merged', reply: '', base, mergedInto: into.id });
				if (message) await notify(message);
			}
			await log(store, 'feedback.merge', row.id, `into ${into.id}`);
			await rebuildBoard(store);
			return again(into.id);
		}

		if (action === 'erase') {
			await store.update('fb_items', [['id', 'eq', row.id]], { contact_email: '', updated_at: nowIso(), ...act(row, 'edit', 'Email erased') });
			await log(store, 'feedback.erase', row.id);
			return again(row.id);
		}

		if (action === 'delete') {
			if (String(body.confirm || '').toUpperCase() !== row.id) fail(`Type ${row.id} to delete it.`, 'confirm');
			const n = Math.max(0, Number((await votesOf(store))[row.id]) || 0);
			await store.write([
				{ table: 'fb_items', id: row.id, remove: true },
				...(n ? [{ table: 'fb_meta', id: 'votes', add: { [`counts.${row.id}`]: -n }, merge: { updated_at: nowIso() } }] : []),
			]);
			for (const ref of row.related || []) {
				const other = await store.get('fb_items', ref);
				if (other) await store.update('fb_items', [['id', 'eq', ref]], { related: (other.related || []).filter((x) => x !== row.id) });
			}
			await log(store, 'feedback.delete', row.id, row.title);
			await rebuildBoard(store);
			forgetBoard();
			return { ok: true, deleted: row.id };
		}

		fail('No such action.', 'action');
	},
};

