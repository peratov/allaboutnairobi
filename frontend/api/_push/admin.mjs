// Notifications, for the admin: who has them on, writing one, testing it on
// the owner's own device, and sending it. Merged into ../_admin/routes.mjs,
// so every route here runs only after requireOwner() has said yes.
//
// A notification is push_sends/<12 hex>: a title, a line, a link on this
// site, and the topic it goes under - only readers who chose that topic get
// it. It is a draft until it starts; a test to the owner's own devices
// (subscriptions marked `owner`, from "Use this device for tests") must come
// first, as with the newsletter.
//
// Sending pages along push_subs by `list_key`, newest first, from the moment
// it started, so nobody who turns notifications on afterwards gets it. Each
// step claims the next fifty by moving the cursor first, with a precondition
// on the send's version, and only then posts to them: a second tab, or a
// retried step, cannot claim the same fifty, so nobody is notified twice. The
// price is that a step that dies halfway leaves the rest of its fifty
// unnotified; for a notification, missing one is better than two.
//
// What the push services answer decides what happens to each subscription:
// taken, counted as sent; 404 or 410, gone - the reader turned them off or
// cleared the site - and deleted at once; anything else counted as failed,
// and a subscription that fails vocab.limits.failsToDrop sends in a row is
// deleted too.
//
// At most `perDay` notifications may start in a day (Settings, at the top of
// the view; vocab.limits.perDayDefault otherwise): a site that notifies too
// often is one readers turn off.
//
// What to send is suggested, already written, by ideas.mjs and suggest.mjs. A
// suggestion taken up becomes an ordinary draft here, carrying what it was
// about (`kind`), how it was worded (`style`) and which pages it told readers
// of (`idea`), and goes through the same test and the same send. The morning's
// job, daily(), looks for what changed and may tell the owner's own test
// devices, once a day, that something should go today. It never writes to a
// reader.

import { randomBytes } from 'node:crypto';
import { HttpError } from '../_lostfound/http.mjs';
import { OWNER_EMAIL } from '../_admin/owner.mjs';
import { sum } from '../_shared/counters.mjs';
import { dayOf } from './clock.mjs';
import { decide, dueToday, handled, suggestions } from './ideas.mjs';
import { KINDS, STYLES } from './suggest.mjs';
import { TOPICS, cleanSubscription, countToday, isoDay, nowIso, subId, vocab } from './handlers.mjs';
import { push, vapidOf } from './webpush.mjs';

const fail = (message, code = 'invalid') => { throw new HttpError(400, message, code); };
const log = (store, action, target, note = '') => store.insert('lf_admin_log', { action, target, note: String(note).slice(0, 300), by: OWNER_EMAIL });
const BATCH = 50;

// Sent to in place of a topic: everyone with the installed app, whatever
// topics they chose. /notifications and /terms say this happens now and then.
export const APP = 'app';
const reaches = (s, r) => (s.topic === APP ? Boolean(r.app) : (r.topics || []).includes(s.topic));
const PARALLEL = 10;
const STEP_MS = 4000;
const SITE = /^https:\/\/(www\.)?allaboutnairobi\.com(?=\/|$)/i;

/** A link on this site, as a path. Anything else is refused. */
export function cleanLink(value, base = '') {
	let text = String(value || '').trim();
	if (!text) return '/';
	if (base) text = text.replace(new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=/|$)`, 'i'), '');
	text = text.replace(SITE, '');
	if (!text) return '/';
	if (!text.startsWith('/') || text.startsWith('//') || /\s|\\/.test(text) || text.length > 300) fail('The link must be a page on this site, such as /guides/paye-and-taxes.', 'url');
	return text;
}

const clip = (text, max, what) => {
	const t = String(text || '').replace(/\s+/g, ' ').trim();
	if (!t) fail(`Write the ${what}.`, what);
	if ([...t].length > max) fail(`The ${what} is ${[...t].length} characters; a phone shows about ${max}.`, what);
	return t;
};

export const payloadOf = (s, { test = false } = {}) => JSON.stringify({
	title: test ? `[Test] ${s.title}` : s.title,
	body: s.body,
	url: s.url,
	id: test ? 'test' : s.id,
	tag: test ? 'aan-test' : `aan-${s.id}`,
});

const sendView = (s, taps = 0) => ({
	id: s.id, title: s.title, body: s.body, url: s.url, topic: s.topic, status: s.status,
	created_at: s.created_at, updated_at: s.updated_at, test_sent_at: s.test_sent_at || null,
	started_at: s.started_at || null, finished_at: s.finished_at || null,
	total: s.total || 0, sent: s.sent || 0, failed: s.failed || 0, gone: s.gone || 0, taps, error: s.error || null,
	kind: s.kind || '', style: s.style || '', idea: s.idea?.id || null,
});

async function settingsOf(store) {
	const row = await store.get('lf_settings', 'push');
	const number = (value, max, usual) => { const n = Math.round(Number(value)); return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : usual; };
	return {
		perDay: number(row?.perDay, vocab.limits.perDayMax, vocab.limits.perDayDefault),
		perWeek: number(row?.perWeek, vocab.suggest.perWeekMax, vocab.suggest.perWeekDefault),
		// Tell the owner's own phone when something should go today.
		nudge: row?.nudge !== false,
	};
}

/** Every subscription, a page at a time. */
async function* everyone(store, { after = null, size = 500 } = {}) {
	for (;;) {
		const rows = await store.select('push_subs', { filters: [['list_key', 'gt', ''], ['list_key', 'lt', after || '~']], order: ['list_key', 'desc'], limit: size });
		yield* rows;
		if (rows.length < size) return;
		after = rows[rows.length - 1].list_key;
	}
}

/** Who has notifications on: in all, by device, by topic, from the app. */
async function audience(store) {
	const out = { total: 0, app: 0, owner: 0, platform: {}, topic: Object.fromEntries(TOPICS.map((t) => [t, 0])) };
	for await (const r of everyone(store)) {
		out.total++;
		if (r.app) out.app++;
		if (r.owner) out.owner++;
		out.platform[r.platform || 'other'] = (out.platform[r.platform || 'other'] || 0) + 1;
		for (const t of r.topics || []) if (t in out.topic) out.topic[t]++;
	}
	out.topic[APP] = out.app;
	return out;
}

/** Posts to each, a few at a time; deletes the gone and counts the rest. */
async function deliver(store, vapid, rows, payload, fetcher) {
	const tally = { sent: 0, failed: 0, gone: 0 };
	const ops = [];
	const errors = [];
	let next = 0;
	const worker = async () => {
		while (next < rows.length) {
			const r = rows[next++];
			let answer;
			try {
				answer = await push(vapid, r, payload, { ttl: vocab.limits.ttlHours * 3600, fetcher });
			} catch (error) {
				answer = { result: 'failed', status: 0, detail: error.message };
			}
			if (answer.result === 'ok') {
				tally.sent++;
				if (r.fails) ops.push({ table: 'push_subs', id: r.id, set: { ...r, fails: 0 } });
			} else if (answer.result === 'gone') {
				tally.gone++;
				ops.push({ table: 'push_subs', id: r.id, remove: true });
			} else {
				tally.failed++;
				errors.push(`${new URL(r.endpoint).hostname} ${answer.status || ''} ${answer.detail || ''}`.trim());
				const fails = (r.fails || 0) + 1;
				ops.push(fails >= vocab.limits.failsToDrop ? { table: 'push_subs', id: r.id, remove: true } : { table: 'push_subs', id: r.id, set: { ...r, fails } });
			}
		}
	};
	await Promise.all(Array.from({ length: Math.min(PARALLEL, rows.length) }, worker));
	// Firestore takes up to 500 writes in one commit.
	for (let i = 0; i < ops.length; i += 400) await store.write(ops.slice(i, i + 400).map(({ set, ...op }) => (set ? { ...op, set: stripVersion(set) } : op)));
	return { ...tally, error: errors[0] || null };
}

const stripVersion = ({ _version, ...row }) => row;

/** Claims and sends batches for up to STEP_MS. */
async function step(store, env, id, fetcher) {
	const vapid = vapidOf(env);
	if (!vapid) fail('Notifications are not set up: VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are needed in Vercel.', 'not-configured');
	const started = Date.now();
	while (Date.now() - started < STEP_MS) {
		const s = await store.get('push_sends', id);
		if (!s || s.status !== 'sending') return;
		const rows = await store.select('push_subs', { filters: [['list_key', 'gt', ''], ['list_key', 'lt', s.cursor]], order: ['list_key', 'desc'], limit: BATCH });
		if (!rows.length) {
			try {
				await store.write([{ table: 'push_sends', id, set: { ...stripVersion(s), status: 'sent', finished_at: nowIso(), updated_at: nowIso() }, expect: s._version }]);
				await log(store, 'push.sent', id, `${s.title} - ${s.sent || 0} sent, ${s.gone || 0} gone`);
			} catch (error) {
				if (!error.conflict) throw error;
			}
			return;
		}
		// Claim the batch before sending it, so nobody gets it twice.
		try {
			await store.write([{ table: 'push_sends', id, set: { ...stripVersion(s), cursor: rows[rows.length - 1].list_key, updated_at: nowIso() }, expect: s._version }]);
		} catch (error) {
			if (error.conflict) continue;
			throw error;
		}
		const audienceRows = rows.filter((r) => reaches(s, r));
		if (!audienceRows.length) continue;
		const done = await deliver(store, vapid, audienceRows, payloadOf(s), fetcher);
		await store.write([
			{ table: 'push_sends', id, add: { sent: done.sent, failed: done.failed, gone: done.gone }, merge: { updated_at: nowIso(), error: done.failed && done.error ? done.error : null } },
			countToday({ sent: done.sent, failed: done.failed, gone: done.gone }),
		]);
	}
}

async function sendById(store, id) {
	if (!/^[a-f0-9]{12}$/.test(String(id || ''))) fail('No such notification.', 'missing');
	return (await store.get('push_sends', id)) || fail('No such notification.', 'missing');
}

/**
 * What a suggestion says about itself, checked: what it was about and how it
 * was worded, to learn from, and the pages it covers, so none is told twice.
 */
function cleanIdea(body) {
	const id = String(body.idea?.id || '');
	if (!/^[a-f0-9]{12}$/.test(id)) return {};
	const pages = (Array.isArray(body.idea.pages) ? body.idea.pages : []).map(String).filter((p) => /^\/[A-Za-z0-9/._~#@?=&%+-]{0,160}$/.test(p)).slice(0, 300);
	return { idea: { id, pages }, kind: KINDS.has(body.idea.kind) ? body.idea.kind : '', style: STYLES.includes(body.idea.style) ? body.idea.style : '' };
}

/** Every send, newest first, with its taps. */
async function sendsWithTaps(store, dayRows) {
	const rows = await store.select('push_sends', { order: ['created_at', 'desc'], limit: 300 });
	const taps = sum(dayRows).taps || {};
	return rows.map((s) => ({ ...s, taps: taps[s.id] || 0 }));
}

const startedToday = (sends) => sends.filter((s) => dayOf(s.started_at) === isoDay(0)).length;

export const pushRoutes = {
	async pushView({ store, env, base, query }) {
		const days = [7, 28, 90].includes(Number(query.days)) ? Number(query.days) : 28;
		const [who, dayRows, settings] = await Promise.all([
			audience(store),
			store.select('push_days', { order: ['day', 'asc'] }),
			settingsOf(store),
		]);
		const sends = await sendsWithTaps(store, dayRows);
		// A suggestion that cannot be worked out must not hide the rest.
		const suggest = await suggestions({ store, env, base, sends, who, settings }).catch((error) => { console.error('push suggestions:', error); return { ready: false }; });
		const from = isoDay(-(days - 1));
		const before = isoDay(-(2 * days - 1));
		const byDay = new Map(dayRows.map((r) => [r.day, r]));
		const total = (m) => Object.values(m || {}).reduce((a, n) => a + (typeof n === 'number' ? n : 0), 0);
		const daily = [];
		for (let i = days - 1; i >= 0; i--) {
			const date = isoDay(-i);
			const r = byDay.get(date) || {};
			daily.push({ date, on: total(r.on), off: total(r.off), gone: r.gone || 0, sent: r.sent || 0, taps: r.tap?.total || 0 });
		}
		const allTime = sum(dayRows);
		// Turned off on the day it went or the day after, beside what two days
		// usually lose. A day is as fine as the counts are, and a reader who
		// turned them off for another reason is in here too.
		const offOn = (day) => total(byDay.get(day)?.off);
		const usualOff = daily.length ? (daily.reduce((n, d) => n + d.off, 0) / daily.length) * 2 : 0;
		const view = (s) => {
			const at = dayOf(s.started_at);
			return { ...sendView(s, s.taps), ...(at ? { offs: offOn(at) + offOn(new Date(Date.parse(at) + 86400000).toISOString().slice(0, 10)) } : {}) };
		};
		return {
			ready: Boolean(vapidOf(env)),
			live: env.PUSH_LIVE !== '0',
			audience: who,
			settings,
			startedToday: startedToday(sends),
			days, from, to: isoDay(0),
			current: sum(dayRows.filter((r) => r.day >= from)),
			previous: sum(dayRows.filter((r) => r.day >= before && r.day < from)),
			allTime,
			daily,
			sends: sends.slice(0, 40).map(view),
			usualOff,
			suggest,
			hours: Array.from({ length: 24 }, (_, h) => allTime.taphour?.[String(h).padStart(2, '0')] || 0),
			topics: vocab.topics,
			limits: vocab.limits,
		};
	},

	async pushAction({ store, env, base, body, fetcher }) {
		const op = String(body?.op || '');

		if (op === 'settings') {
			const now = await settingsOf(store);
			const perDay = body.perDay === undefined ? now.perDay : Math.round(Number(body.perDay));
			const perWeek = body.perWeek === undefined ? now.perWeek : Math.round(Number(body.perWeek));
			const nudge = body.nudge === undefined ? now.nudge : body.nudge === true;
			if (!(perDay >= 1 && perDay <= vocab.limits.perDayMax)) fail(`Between 1 and ${vocab.limits.perDayMax} a day.`, 'perDay');
			if (!(perWeek >= 1 && perWeek <= vocab.suggest.perWeekMax)) fail(`Between 1 and ${vocab.suggest.perWeekMax} a week.`, 'perWeek');
			await store.write([{ table: 'lf_settings', id: 'push', set: { id: 'push', perDay, perWeek, nudge, updated_at: nowIso() } }]);
			await log(store, 'push.settings', 'push', `${perDay} a day, ${perWeek} a week, phone alert ${nudge ? 'on' : 'off'}`);
			return { ok: true, settings: { perDay, perWeek, nudge } };
		}

		if (op === 'device') {
			// The owner's own browser, for tests. Subscribed to every topic, so
			// the owner also sees what readers see.
			const sub = cleanSubscription(body.subscription);
			const id = subId(sub.endpoint);
			const existing = await store.get('push_subs', id);
			const at = nowIso();
			const created = existing?.created_at || at;
			const platform = vocab.platforms.includes(body.platform) ? body.platform : 'other';
			await store.write([
				{ table: 'push_subs', id, set: { ...(existing ? stripVersion(existing) : {}), id, endpoint: sub.endpoint, keys: sub.keys, topics: existing?.topics?.length ? existing.topics : [...TOPICS], platform, app: body.app === true || Boolean(existing?.app), owner: true, created_at: created, updated_at: at, list_key: `${created}|${id}`, fails: 0 } },
				...(existing ? [] : [countToday({ [`on.${platform}`]: 1, 'from.admin': 1 })]),
			]);
			await log(store, 'push.device', id.slice(0, 12), `test device added (${platform})`);
			return { ok: true, device: id };
		}

		if (op === 'undevice') {
			const owned = await store.select('push_subs', { filters: [['owner', 'eq', true]] });
			for (const r of owned) await store.write([{ table: 'push_subs', id: r.id, set: { ...stripVersion(r), owner: false } }]);
			await log(store, 'push.undevice', 'push', `${owned.length} test device(s) forgotten`);
			return { ok: true };
		}

		// What to do with a suggestion short of sending it.
		if (op === 'later' || op === 'dismiss' || op === 'restore') {
			const id = String(body.idea?.id || '');
			if (!/^[a-f0-9]{12}$/.test(id)) fail('No such suggestion.', 'missing');
			const { idea } = cleanIdea(body);
			const words = String(body.idea?.title || '').slice(0, 80);
			if (op === 'later') {
				const days = Math.round(Number(body.days));
				if (!(days >= 1 && days <= 30)) fail('Between 1 and 30 days.', 'days');
				await decide(store, id, { state: 'later', until: isoDay(days) });
			} else await decide(store, id, op === 'dismiss' ? { state: 'dismissed', pages: idea.pages } : null);
			await log(store, `push.idea.${op}`, id, words);
			return { ok: true };
		}

		if (op === 'create' || op === 'update') {
			const fields = {
				title: clip(body.title, vocab.limits.titleMax, 'title'),
				body: clip(body.body, vocab.limits.bodyMax, 'line'),
				url: cleanLink(body.url, base),
				topic: body.topic === APP || TOPICS.includes(body.topic) ? body.topic : fail('Choose who it goes to.', 'topic'),
				updated_at: nowIso(),
			};
			let s;
			if (op === 'create') {
				// A suggestion's send takes the suggestion's own id, so there is only
				// ever one of it: a second press or a second tab finds it there.
				const from = cleanIdea(body);
				const id = from.idea?.id || randomBytes(6).toString('hex');
				s = { id, ...fields, ...from, status: 'draft', created_at: nowIso(), sent: 0, failed: 0, gone: 0, cursor: null };
				try {
					await store.write([{ table: 'push_sends', id, set: s, expect: 'missing' }]);
				} catch (error) {
					if (error.conflict) throw new HttpError(409, 'This suggestion has already been taken up. Refresh to see it.', 'exists');
					throw error;
				}
			} else {
				const old = await sendById(store, body.id);
				if (old.status !== 'draft') fail('A notification that has started sending cannot be changed.', 'locked');
				// Changed words need a new test.
				s = { ...stripVersion(old), ...fields, ...(old.idea && body.idea ? { style: cleanIdea(body).style || '' } : {}), test_sent_at: null };
				await store.write([{ table: 'push_sends', id: old.id, set: s, expect: old._version }]);
			}
			await log(store, `push.${op}`, s.id, fields.title);
			return { send: sendView(s) };
		}

		const s = await sendById(store, body.id);

		if (op === 'test') {
			const vapid = vapidOf(env) || fail('Notifications are not set up: VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are needed in Vercel.', 'not-configured');
			const devices = await store.select('push_subs', { filters: [['owner', 'eq', true]] });
			if (!devices.length) fail('No test device yet. Press "Use this device for tests" on your phone first.', 'no-device');
			const done = await deliver(store, vapid, devices, payloadOf(s, { test: true }), fetcher);
			if (!done.sent) fail(done.gone ? 'Your test device has turned notifications off. Use this device for tests again.' : `The push service refused it: ${done.error || 'no reason given'}.`, 'test-failed');
			await store.write([{ table: 'push_sends', id: s.id, set: { ...stripVersion(s), test_sent_at: nowIso(), updated_at: nowIso() } }]);
			await log(store, 'push.test', s.id, `test to ${done.sent} device(s)`);
			return { ok: true, devices: done.sent };
		}

		if (op === 'start') {
			if (s.status !== 'draft') fail('This one has already started.', 'started');
			if (!vapidOf(env)) fail('Notifications are not set up: VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are needed in Vercel.', 'not-configured');
			if (!s.test_sent_at) fail('Send it to your own device first, and look at it there.', 'test');
			const { perDay } = await settingsOf(store);
			const recent = await store.select('push_sends', { order: ['created_at', 'desc'], limit: 50 });
			if (startedToday(recent) >= perDay) fail(`${perDay} a day is the limit you set. It can go tomorrow, or raise the limit.`, 'per-day');
			let total = 0;
			for await (const r of everyone(store)) if (reaches(s, r)) total++;
			if (!total) fail(s.topic === APP ? 'Nobody with the app has notifications on yet.' : 'Nobody has that topic turned on yet.', 'empty');
			const at = nowIso();
			await store.write([{ table: 'push_sends', id: s.id, set: { ...stripVersion(s), status: 'sending', started_at: at, total, cursor: `${at}|~`, sent: 0, failed: 0, gone: 0, error: null, updated_at: at }, expect: s._version }]);
			await log(store, 'push.start', s.id, `${s.title} - to ${total}`);
			if (s.idea?.id) await handled(store, s.idea.id);
			return { send: sendView({ ...s, status: 'sending', started_at: at, total }) };
		}

		if (op === 'step') {
			if (s.status === 'sending') await step(store, env, s.id, fetcher);
			return { send: sendView(await store.get('push_sends', s.id)) };
		}

		if (op === 'stop') {
			if (s.status !== 'sending') fail('It is not sending.');
			await store.write([{ table: 'push_sends', id: s.id, set: { ...stripVersion(s), status: 'stopped', updated_at: nowIso() } }]);
			await log(store, 'push.stop', s.id, `${s.title} - stopped at ${s.sent || 0}`);
			return { send: sendView({ ...s, status: 'stopped' }) };
		}

		if (op === 'resume') {
			if (s.status !== 'stopped') fail('Only a stopped notification can carry on.');
			await store.write([{ table: 'push_sends', id: s.id, set: { ...stripVersion(s), status: 'sending', updated_at: nowIso() } }]);
			return { send: sendView({ ...s, status: 'sending' }) };
		}

		if (op === 'delete') {
			if (s.status !== 'draft') fail('A notification that went out stays in the record.');
			await store.write([{ table: 'push_sends', id: s.id, remove: true }]);
			await log(store, 'push.discard', s.id, s.title);
			return { ok: true };
		}

		fail('Unknown action.');
	},
};

/**
 * The morning's look, from Vercel's daily cron at /api/push?r=daily: notice
 * what changed since yesterday, note what should go today for the Overview,
 * and tell the owner's own test devices if anything cannot wait. At most one
 * alert a day, and never twice about the same thing. No reader hears from it.
 */
export async function daily({ store, env, base, fetcher }) {
	const [who, dayRows, settings] = await Promise.all([audience(store), store.select('push_days', { order: ['day', 'asc'] }), settingsOf(store)]);
	const s = await suggestions({ store, env, base, who, settings, sends: await sendsWithTaps(store, dayRows) });
	if (!s.ready) return { ok: false, reason: 'the site\'s feed could not be read' };
	const due = dueToday(s);
	const before = await store.get('push_meta', 'today');
	const told = Object.fromEntries(Object.entries(before?.told || {}).filter(([, day]) => day > isoDay(-60)));
	const fresh = due.filter((i) => !told[i.id]);
	const vapid = vapidOf(env);
	const devices = settings.nudge && fresh.length && vapid && before?.nudged !== s.today ? await store.select('push_subs', { filters: [['owner', 'eq', true]] }) : [];
	if (devices.length) for (const i of fresh) told[i.id] = s.today;
	try {
		// Noted before it is sent, so a job run twice alerts once.
		await store.write([{ table: 'push_meta', id: 'today', set: { day: s.today, ids: due.map((i) => i.id), told, nudged: devices.length ? s.today : before?.nudged || null, updated_at: nowIso() }, expect: before ? before._version : 'missing' }]);
	} catch (error) {
		if (error.conflict) return { ok: true, due: due.length, alerted: 0 };
		throw error;
	}
	let alerted = 0;
	if (devices.length) {
		const words = `"${fresh[0].wordings[0].title}"`;
		const payload = JSON.stringify({
			title: fresh.length === 1 ? 'One notification to send today' : `${fresh.length} notifications to look at today`,
			body: `${words}${fresh.length > 1 ? ` and ${fresh.length - 1} more.` : fresh[0].until <= isoDay(1) ? ' will soon be out of date.' : ' is ready.'} Written for you: read it, test it, send it.`,
			url: '/admin#push', id: 'owner', tag: 'aan-owner',
		});
		alerted = (await deliver(store, vapid, devices, payload, fetcher)).sent;
	}
	return { ok: true, due: due.length, alerted };
}
