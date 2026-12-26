// The feedback board: readers send a bug, an idea or a correction, the owner
// reads each one, and what is published shows on /feedback with where it
// stands - under review, planned, in progress, done or not doing.
//
// It rides on lost and found's function (/api/lost-found?r=feedback...),
// with its database, its write guard and its limits table, rather than
// standing up a function of its own.
//
// The rules:
//
//  - Nothing is public until the owner publishes it. Most reports name a
//    page, a phone or a person, and the owner may tidy the words first.
//    Bugs and corrections stay private unless the owner chooses otherwise.
//  - The email, given only to hear when an item moves, is never public and
//    is blanked keepEmailDays after the item is done, not done or merged.
//  - One vote per device, without accounts: the browser keeps a random id,
//    and a vote is stored under an HMAC of the item and that id, so the same
//    phone voting twice is one vote and the stored key says nothing about
//    the phone. Several browsers are several votes; the page does not claim
//    otherwise.
//  - The board the public reads is two documents - fb_meta/board, rebuilt
//    on every change the owner makes, and fb_meta/votes, the counts, moved
//    in the same commit as each vote - so a busy board costs two reads.
//    Nothing here needs a composite index.

import { createHash, createHmac, randomBytes } from 'node:crypto';
import { HttpError } from '../_lostfound/http.mjs';
import { OWNER_EMAIL } from '../_admin/owner.mjs';
import vocab from './vocab.mjs';
import { SEED, SEED_VERSION } from './seed.mjs';

export { vocab };

const { limits } = vocab;
export const KINDS = new Map(vocab.kinds.map((k) => [k.id, k]));
export const STATUSES = new Map(vocab.statuses.map((s) => [s.id, s]));
const fail = (message, code = 'invalid') => { throw new HttpError(400, message, code); };
const nowIso = () => new Date().toISOString();
export const isoDay = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

// Short references people can say aloud: no 0/O or 1/I/L.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const newRef = () => `I-${Array.from(randomBytes(5), (b) => ALPHABET[b % ALPHABET.length]).join('')}`;
export const REF = /^I-[A-Z0-9]{5}$/;

// --- checking what is sent -----------------------------------------------------------------------

export function clean(value, { max, min = 0, required = false, label, multiline = false }) {
	let text = String(value ?? '');
	text = multiline ? text.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : text.replace(/\s+/g, ' ').trim();
	if (required && !text) fail(`${label} is missing.`, 'missing');
	if (text && text.length < min) fail(`${label} is too short - say a little more.`, 'short');
	if (text.length > max) fail(`${label} is too long - keep it under ${max} characters.`, 'long');
	return text;
}

// What may be published carries no contact details: they would be on the
// board for anyone to copy. A link to a page is fine; the page box takes it.
export function publishable(text, label) {
	if (/\d[\d\s.\-/]{6,}\d/.test(text)) fail(`${label} has a long number in it. Leave out phone, card and account numbers - this may be published.`, 'number');
	if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(text)) fail(`${label} cannot carry an email address - it may be published.`, 'contact');
	return text;
}

function email(value) {
	const text = String(value ?? '').trim().toLowerCase();
	if (!text) return '';
	if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(text) || text.length > 120) fail('That email address does not look right.', 'email');
	return text;
}

// The page a report is about: a path on this site, or a full address of it.
function page(value) {
	let text = String(value ?? '').trim();
	if (!text) return '';
	text = text.replace(/^https?:\/\/(www\.)?allaboutnairobi\.com/i, '');
	if (!/^\/[A-Za-z0-9\-._~/%]*$/.test(text) || text.length > 160) fail('The page should be an address on this site, like /guides/rental-scams-in-nairobi.', 'page');
	return text.replace(/\.html$/, '');
}

// --- the board ---------------------------------------------------------------------------------

/** What the public sees of an item. Never its email, note, device or who sent it. */
export function publicItem(row) {
	return {
		ref: row.id,
		kind: row.kind,
		title: row.title,
		details: row.details,
		reply: row.reply || '',
		status: row.status,
		page: row.page || '',
		created_at: row.created_at,
		status_at: row.status_at || row.created_at,
		history: (row.history || []).map((h) => ({ status: h.status, at: h.at })),
		merged: row.merged_count || 0,
		from_us: row.source === 'owner',
		// The roadmap, said loosely: Next or Later on a planned item, never a
		// month, so nothing on the board reads as a promise.
		horizon: row.status === 'planned' && ['next', 'later'].includes(row.horizon) ? row.horizon : '',
		// What shipped: the date and a line, and the page when it is one of ours.
		shipped: row.status === 'done' && row.shipped ? {
			at: row.shipped.at,
			note: row.shipped.note || '',
			url: /^\/[A-Za-z0-9\-._~/%#?=&]*$/.test(row.shipped.url || '') ? row.shipped.url : '',
		} : null,
	};
}

/** The day's counts document: what came in and what was voted, for the admin's trends. */
export const dayOp = (add) => ({ table: 'fb_days', id: isoDay(), add, merge: { day: isoDay() } });

const BOARD_TTL = 15000;
let boardCache = { at: 0, value: null, name: null };
export const forgetBoard = () => { boardCache = { at: 0, value: null, name: null }; };

export async function allItems(store) {
	return store.select('fb_items', { order: ['created_at', 'desc'], limit: 2000 });
}

export async function rebuildBoard(store, rows = null) {
	rows = rows || await allItems(store);
	const items = rows.filter((r) => r.public && !r.merged_into && STATUSES.has(r.status)).map(publicItem);
	// The seed version it was built under: a board from before a seed change
	// is rebuilt on its next read, after the seed fills in what it adds.
	const value = { items, seed_version: SEED_VERSION, updated_at: nowIso() };
	await store.write([{ table: 'fb_meta', id: 'board', set: value }]);
	boardCache = { at: 0, value: null, name: null };
	return value;
}

/**
 * The first items on an empty board, written once under fixed references.
 * See seed.mjs. A later seed version only fills in what an item lacks - tags,
 * a horizon, what shipped - so it never undoes the owner's edits.
 */
export async function ensureSeeded(store) {
	const marker = await store.get('fb_meta', 'seeded');
	if (marker && marker.version >= SEED_VERSION) return false;
	const now = nowIso();
	for (const s of SEED) {
		const history = s.history.map(([status, day]) => ({ status, at: `${day}T12:00:00.000Z`}));
		const last = history[history.length - 1].at;
		const shipped = s.status === 'done' && s.shipped ? { at: last, note: s.shipped.note || '', url: s.shipped.url || '' } : null;
		const existing = await store.get('fb_items', s.ref);
		if (existing) {
			const fill = {};
			if (!existing.tags?.length && s.tags) fill.tags = s.tags;
			if (!existing.horizon && s.horizon && existing.status === s.status) fill.horizon = s.horizon;
			if (!existing.shipped?.note && shipped && existing.status === 'done') fill.shipped = shipped;
			if (Object.keys(fill).length) await store.update('fb_items', [['id', 'eq', s.ref]], fill);
			continue;
		}
		if (marker) continue; // written before and deleted by the owner since: leave it gone
		try {
			await store.write([{
				table: 'fb_items',
				id: s.ref,
				set: {
					kind: s.kind, title: s.title, details: s.details, reply: s.reply, status: s.status,
					public: true, source: 'owner', page: '', contact_email: '', note: '', device: '',
					tags: s.tags || [], horizon: s.horizon || '', ...(shipped ? { shipped } : {}),
					history, status_at: last, created_at: history[0].at, updated_at: now,
					activity: history.map((h) => ({ at: h.at, type: 'status', text: `Now: ${STATUSES.get(h.status)?.label || h.status}` })),
				},
				expect: 'missing',
			}]);
		} catch (error) { if (!error.conflict) throw error; }
	}
	await store.write([{ table: 'fb_meta', id: 'seeded', set: { version: SEED_VERSION, at: now } }]);
	await rebuildBoard(store);
	return true;
}

async function board(store) {
	if (boardCache.name === store.name && Date.now() - boardCache.at < BOARD_TTL) return boardCache.value;
	let value = await store.get('fb_meta', 'board');
	if (!value || value.seed_version !== SEED_VERSION) {
		await ensureSeeded(store);
		value = await rebuildBoard(store);
	}
	const votes = (await store.get('fb_meta', 'votes'))?.counts || {};
	const result = {
		items: (value.items || []).map((item) => ({ ...item, votes: Math.max(0, Number(votes[item.ref]) || 0) })),
		updated_at: value.updated_at,
	};
	boardCache = { at: Date.now(), value: result, name: store.name };
	return result;
}

// --- limits --------------------------------------------------------------------------------------

async function limitSubmissions(store, ip) {
	const since = new Date(Date.now() - 3600000).toISOString();
	const used = await store.count('lf_events', [['ip_hash', 'eq', ip], ['action', 'eq', 'feedback'], ['created_at', 'gte', since]]);
	if (used >= limits.perHour) throw new HttpError(429, 'That is a lot in one hour. Try again a little later.', 'rate');
	await store.insert('lf_events', { action: 'feedback', ip_hash: ip });
}

// Votes are cheap and many, so their hourly limit is kept in the warm
// function's memory.
const voters = new Map();
function voteAllowed(ip) {
	const hour = Math.floor(Date.now() / 3600000);
	const entry = voters.get(ip);
	if (!entry || entry.hour !== hour) {
		if (voters.size > 5000) voters.clear();
		voters.set(ip, { hour, n: 1 });
		return true;
	}
	return ++entry.n <= limits.votesPerHour;
}
export const forgetVoters = () => voters.clear();

const voteKey = (env, ref, device) => createHmac('sha256', `${env.LOSTFOUND_SALT || 'feedback'}|feedback-vote`).update(`${ref}|${device}`).digest('hex').slice(0, 40);

// --- emails ---------------------------------------------------------------------------------------

/** The note a reader asked for when their item moves, as it would be sent - or null. */
export function readerMessage({ row, status, reply, base, mergedInto = null }) {
	if (!row.contact_email) return null;
	const label = STATUSES.get(status)?.label || status;
	const link = row.public && !mergedInto ? `${base}/feedback#idea=${row.id}` : mergedInto ? `${base}/feedback#idea=${mergedInto}` : `${base}/feedback`;
	return {
		to: row.contact_email,
		subject: mergedInto ? `Your feedback joined another: ${row.title}` : `${label}: ${row.title}`,
		text: [
			mergedInto
				? `Thank you for "${row.title}". Someone had asked for the same thing, so we have put the two together (${mergedInto}); your vote counts there.`
				: `Thank you for "${row.title}" (${row.id}). It is now: ${label}.`,
			reply ? `From us: ${reply}` : '',
			link,
			'You asked to hear when this changes, so you get one email each time it does. Your address is deleted ninety days after it is done.',
		].filter(Boolean).join('\n\n'),
	};
}

/** Send that note. Returns the message sent, or null when there was no one to tell. */
export async function tellReader({ notify, ...rest }) {
	const message = readerMessage(rest);
	if (message) await notify(message);
	return message;
}

// --- the routes -----------------------------------------------------------------------------------

export const feedbackRoutes = {
	async 'feedback-board'({ store }) {
		return { ...(await board(store)), kinds: vocab.kinds, statuses: vocab.statuses };
	},

	async feedback({ store, body, ip, notify, env, base }) {
		if (body.website) fail('Something went wrong.'); // the honeypot
		const kind = KINDS.has(body.kind) ? body.kind : fail('Choose what kind of feedback this is.', 'kind');
		const title = publishable(clean(body.title, { max: limits.titleMax, min: limits.titleMin, required: true, label: 'The summary' }), 'The summary');
		const details = publishable(clean(body.details, { max: limits.detailsMax, min: limits.detailsMin, required: true, label: 'The details', multiline: true }), 'The details');
		const row = {
			kind,
			title,
			details,
			page: page(body.page),
			// For a bug: the broad device and browser, as the page worked it out.
			device: kind === 'bug' ? clean(body.device, { max: 80, label: 'The device' }) : '',
			contact_email: email(body.contact_email),
			status: 'new',
			public: false,
			source: 'reader',
			reply: '',
			note: '',
			history: [],
			ip_hash: ip,
			updated_at: nowIso(),
		};

		// The same words sent twice while the first is still unread are one item.
		const key = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '');
		const waiting = await store.select('fb_items', { filters: [['status', 'eq', 'new']], limit: 500 });
		const twin = waiting.find((r) => key(r.title) === key(title));
		if (twin) return { ok: true, ref: twin.id, duplicate: true };

		await limitSubmissions(store, ip);
		let ref = newRef();
		for (let i = 0; i < 3 && await store.get('fb_items', ref); i++) ref = newRef();
		await store.write([
			{ table: 'fb_items', id: ref, set: { ...row, activity: [{ at: nowIso(), type: 'received', text: 'Sent in' }], created_at: nowIso() }, expect: 'missing' },
			dayOp({ [`received.${kind}`]: 1 }),
		]);
		await notify({
			to: env.LOSTFOUND_ADMIN_EMAIL || OWNER_EMAIL,
			subject: `Feedback (${KINDS.get(kind).short}): ${title}`,
			text: `${details}\n\n${row.page ? `Page: ${row.page}\n` : ''}Read it: ${base}/admin#feedback=${ref}`,
		});
		if (row.contact_email) {
			await notify({
				to: row.contact_email,
				subject: `We have your feedback: ${title}`,
				text: `Thank you. We have "${title}" (${ref}), and a person reads every one.\n\nYou will get an email when it moves - planned, in progress, done - or if we decide not to do it, and why.\n\n${base}/feedback`,
			});
		}
		return { ok: true, ref };
	},

	async 'feedback-vote'({ store, body, ip, env }) {
		const ref = String(body.ref || '').toUpperCase();
		if (!REF.test(ref)) fail('No such idea.', 'ref');
		const device = String(body.device || '');
		if (!/^[A-Za-z0-9_-]{16,64}$/.test(device)) fail('Something went wrong.', 'device');
		if (!voteAllowed(ip)) throw new HttpError(429, 'That is a lot of votes from one connection this hour.', 'rate');
		const item = (await board(store)).items.find((i) => i.ref === ref);
		if (!item) throw new HttpError(404, 'That idea is not on the board.', 'missing');
		if (item.status === 'done' || item.status === 'declined') fail('Voting has closed on this one.', 'closed');

		const id = voteKey(env, ref, device);
		const on = body.on !== false;
		const existing = await store.get('fb_votes', id);
		let changed = false;
		try {
			if (on && !existing) {
				await store.write([
					{ table: 'fb_votes', id, set: { ref, at: nowIso() }, expect: 'missing' },
					{ table: 'fb_meta', id: 'votes', add: { [`counts.${ref}`]: 1 }, merge: { updated_at: nowIso() } },
					dayOp({ [`votes.${ref}`]: 1 }),
				]);
				changed = true;
			} else if (!on && existing) {
				await store.write([
					{ table: 'fb_votes', id, remove: true },
					{ table: 'fb_meta', id: 'votes', add: { [`counts.${ref}`]: -1 }, merge: { updated_at: nowIso() } },
					dayOp({ [`votes.${ref}`]: -1 }),
				]);
				changed = true;
			}
		} catch (error) {
			// Two taps at once from one phone: the other one counted.
			if (!error.conflict) throw error;
		}
		if (changed) forgetBoard();
		const votes = Math.max(0, Number((await store.get('fb_meta', 'votes'))?.counts?.[ref]) || 0);
		return { ok: true, ref, voted: on, votes };
	},
};

// --- the daily purge -----------------------------------------------------------------------------

export async function purgeFeedback(store) {
	const cutoff = new Date(Date.now() - limits.keepEmailDays * 86400000).toISOString();
	const ended = await store.update('fb_items', [['status', 'in', ['done', 'declined', 'merged']], ['status_at', 'lt', cutoff]], { contact_email: '' });
	const month = new Date(Date.now() - 30 * 86400000).toISOString();
	const ips = await store.update('fb_items', [['created_at', 'lt', month]], { ip_hash: null });
	return { emails: ended.length, ips: ips.length };
}

export const hashOf = (value) => createHash('sha256').update(String(value)).digest('hex');
