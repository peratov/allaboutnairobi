// Notifications to readers' phones and computers, for the reader's side:
// turning them on, choosing topics, turning them off, and the counts.
//
// A subscription is one document, push_subs/<sha256 of its endpoint>:
//
//   endpoint, keys  what the browser gave - where its push service takes
//                   messages for it, and the keys to encrypt them to
//   topics          what the reader chose, from vocab.topics; at least one,
//                   or the subscription is deleted
//   platform        android, ios, desktop or other - the broad family only
//   app             whether it was turned on from the installed app
//   owner           the admin's own test devices
//   list_key        created_at|id, the one field a send pages along
//   fails           sends in a row that failed (not "gone")
//
// Nothing else: no name, no address, nothing about what the reader read. The
// endpoint is a long random address at a push service, and knowing it - with
// its auth secret - is what lets a browser change or end its own
// subscription, so no account is needed.
//
// Counts go to push_days/<YYYY-MM-DD> as increments, like the prompts': who
// turned notifications on and off, by platform and from where; the offers
// the installed app made and what came of them; sends; taps on a
// notification, by send and by hour. Nothing about a reader.

import { createHash } from 'node:crypto';
import { HttpError } from '../_lostfound/http.mjs';
import { localDay, localIso } from './clock.mjs';
import vocab from './vocab.mjs';
import { unb64u, vapidOf } from './webpush.mjs';

export { vocab };
export const TOPICS = vocab.topics.map((t) => t.id);
export const SOURCES = ['app', 'page', 'guide', 'events', 'admin'];
export const EVENTS = ['offer', 'notnow', 'denied', 'tap'];

const fail = (message, code = 'invalid') => { throw new HttpError(400, message, code); };
export const nowIso = () => new Date().toISOString();
// The day in Nairobi: counts and limits turn over at midnight here, not at 3am.
export const isoDay = localDay;
export const subId = (endpoint) => createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 40);
const one = (value, list, fallback) => (list.includes(value) ? value : fallback);

/** Increments into today's document, as a write() op. */
export const countToday = (add) => {
	const day = isoDay(0);
	return { table: 'push_days', id: day, add, merge: { day, updated_at: nowIso() } };
};

/** A push service we will post to, or null. Only https, only the known ones. */
export function cleanEndpoint(value) {
	const text = String(value || '').trim();
	if (text.length > 1000) return null;
	let url;
	try { url = new URL(text); } catch { return null; }
	if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
	const host = url.hostname.toLowerCase();
	const known = vocab.hosts.some((h) => (h.startsWith('.') ? host.endsWith(h) : host === h));
	return known ? url.href : null;
}

/** The browser's subscription, checked, or a 400 saying what is wrong. */
export function cleanSubscription(sub) {
	const endpoint = cleanEndpoint(sub?.endpoint);
	if (!endpoint) fail('That is not a push service this site sends to.', 'endpoint');
	const p256dh = String(sub?.keys?.p256dh || '');
	const auth = String(sub?.keys?.auth || '');
	const key = unb64u(p256dh);
	if (!/^[A-Za-z0-9_-]+=*$/.test(p256dh) || key.length !== 65 || key[0] !== 4) fail('The subscription\'s key is not one this site can use.', 'keys');
	if (!/^[A-Za-z0-9_-]+=*$/.test(auth) || unb64u(auth).length !== 16) fail('The subscription\'s key is not one this site can use.', 'keys');
	return { endpoint, keys: { p256dh: p256dh.replace(/=+$/, ''), auth: auth.replace(/=+$/, '') } };
}

export function cleanTopics(value, { fallback = TOPICS } = {}) {
	if (value === undefined) return [...fallback];
	if (!Array.isArray(value)) fail('Topics are a list.', 'topics');
	return TOPICS.filter((t) => value.includes(t));
}

const subView = (row) => ({ subscribed: true, topics: row.topics || [], since: row.created_at });

// Per connection, per hour, in the warm function's memory - as the prompts'
// and the game's counts are. Turning notifications on is not worth a database
// row a time to count.
const seen = new Map();
function withinLimit(kind, ip, max) {
	const hour = Math.floor(Date.now() / 3600000);
	const key = `${kind}|${ip}`;
	const entry = seen.get(key);
	if (!entry || entry.hour !== hour) {
		if (seen.size > 5000) seen.clear();
		seen.set(key, { hour, n: 1 });
		return true;
	}
	return ++entry.n <= max;
}
export const forgetLimits = () => seen.clear();

/** The subscription a browser says is its own: the endpoint, proved by its auth secret. */
async function own(store, body) {
	const endpoint = cleanEndpoint(body?.endpoint);
	if (!endpoint) return null;
	const row = await store.get('push_subs', subId(endpoint));
	if (!row || row.keys?.auth !== String(body?.auth || '').replace(/=+$/, '')) return null;
	return row;
}

// Send ids already checked, so a tap costs one read the first time only.
const knownSends = new Map();

export const routes = {
	/** What the browser needs to subscribe: the site's public key, and the topics. */
	async key({ env }) {
		const vapid = vapidOf(env);
		if (!vapid) throw new HttpError(503, 'Notifications are not set up yet.', 'not-configured');
		return { key: vapid.publicKey, topics: vocab.topics };
	},

	/**
	 * Turns notifications on for this browser, or changes its subscription:
	 * the browser may hand over a new endpoint (pushsubscriptionchange), and
	 * `old` names the one it replaces, whose topics carry over.
	 */
	async subscribe({ store, env, body, ip }) {
		if (!vapidOf(env)) throw new HttpError(503, 'Notifications are not set up yet.', 'not-configured');
		if (!withinLimit('sub', ip, vocab.limits.subscribesPerHour)) throw new HttpError(429, 'That is a lot from one connection this hour. Try again later.', 'rate');
		const sub = cleanSubscription(body?.subscription);
		const platform = one(body?.platform, vocab.platforms, 'other');
		const from = one(body?.from, SOURCES, 'page');
		const id = subId(sub.endpoint);
		const existing = await store.get('push_subs', id);
		let carried = null;
		const old = body?.old ? cleanEndpoint(body.old) : null;
		if (!existing && old && old !== sub.endpoint) {
			const before = await store.get('push_subs', subId(old));
			if (before && before.keys?.auth === String(body?.oldAuth || '').replace(/=+$/, '')) carried = before;
		}
		const topics = cleanTopics(body?.topics, { fallback: existing?.topics || carried?.topics || TOPICS });
		if (!topics.length) fail('Choose at least one thing to hear about.', 'topics');
		const at = nowIso();
		const created = existing?.created_at || carried?.created_at || at;
		const row = {
			id, endpoint: sub.endpoint, keys: sub.keys, topics, platform,
			app: body?.app === true || Boolean(existing?.app || carried?.app),
			owner: Boolean(existing?.owner || carried?.owner),
			created_at: created, updated_at: at, list_key: `${created}|${id}`, fails: 0,
		};
		const ops = [{ table: 'push_subs', id, set: row }];
		if (carried) ops.push({ table: 'push_subs', id: carried.id, remove: true });
		else if (!existing) ops.push(countToday({ [`on.${platform}`]: 1, [`from.${from}`]: 1 }));
		await store.write(ops);
		return subView(row);
	},

	/**
	 * What this browser is subscribed to, if anything. The installed app says
	 * so when it asks: somebody who turned notifications on in the browser and
	 * installed the app later has the app too.
	 */
	async mine({ store, body }) {
		const row = await own(store, body);
		if (row && body?.app === true && !row.app) {
			const { _version, ...rest } = row;
			// Lost to another change, it is said again next week.
			await store.write([{ table: 'push_subs', id: row.id, set: { ...rest, app: true, updated_at: nowIso() }, expect: _version }]).catch((error) => { if (!error.conflict) throw error; });
		}
		return row ? subView(row) : { subscribed: false, topics: [] };
	},

	/** Changes the topics; none at all turns notifications off. */
	async topics({ store, body }) {
		const row = await own(store, body);
		if (!row) throw new HttpError(404, 'This browser has no notifications turned on here.', 'missing');
		const topics = cleanTopics(body?.topics, { fallback: row.topics });
		if (!topics.length) return routes.unsubscribe({ store, body });
		await store.write([{ table: 'push_subs', id: row.id, set: { ...row, topics, updated_at: nowIso() } }]);
		return subView({ ...row, topics });
	},

	/** Turns notifications off: the subscription is deleted, not kept. */
	async unsubscribe({ store, body }) {
		const row = await own(store, body);
		if (row) await store.write([{ table: 'push_subs', id: row.id, remove: true }, countToday({ [`off.${row.platform || 'other'}`]: 1 })]);
		return { subscribed: false, topics: [] };
	},

	/**
	 * Counts only: the installed app's offer was shown, put off, or refused by
	 * the browser's own prompt; or a notification was tapped (from the
	 * service worker), by which send.
	 */
	async event({ store, body, ip }) {
		const action = one(body?.action, EVENTS, null);
		if (!action) fail('Not something this counts.', 'kind');
		if (!withinLimit('event', ip, vocab.limits.eventsPerHour)) throw new HttpError(429, 'Too many.', 'rate');
		let add;
		if (action === 'tap') {
			const send = String(body?.send || '');
			if (!/^[a-f0-9]{12}$/.test(send)) return { ok: true };
			if (!knownSends.has(send)) {
				const row = await store.get('push_sends', send);
				if (!row || row.status === 'draft') return { ok: true };
				if (knownSends.size > 500) knownSends.clear();
				knownSends.set(send, true);
			}
			// The hour in Nairobi says when readers look at their phones.
			add = { 'tap.total': 1, [`taps.${send}`]: 1, [`taphour.${localIso().slice(11, 13)}`]: 1 };
		} else {
			const where = one(body?.where, ['app', 'page'], 'app');
			add = { [`${action}.${where}`]: 1 };
		}
		await store.write([countToday(add)]);
		return { ok: true };
	},
};
