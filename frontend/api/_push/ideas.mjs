// Where suggest.mjs gets its facts, and what the owner has decided about each
// suggestion. suggest.mjs thinks; this reads and remembers.
//
//   push_meta/seen    what the site held when it was last looked at: each
//                     watched figure, each page's length, and the changes
//                     noticed since
//   push_meta/ideas   suggestions put off or dismissed, by id. One that was
//                     sent needs no note: the send itself says so
//   push_meta/today   what the morning's job thought should go today, for the
//                     Overview, and what the owner's phone has been told about
//
// Nothing here is about a reader.

import { localDay, localIso } from './clock.mjs';
import { S, addDays, candidates, daysBetween, KINDS, learn, plan, rank } from './suggest.mjs';

const nowIso = () => new Date().toISOString();
const isoDay = localDay;
const bare = ({ _version, ...row }) => row;

// --- the build's side ------------------------------------------------------------------

const SITE = 'https://www.allaboutnairobi.com';
let feedCache = { at: 0, from: '', value: null };

/** /api/notify-feed.json, read from the site itself: a function cannot see the build. */
export async function feedOf(env, base) {
	const from = env.PUSH_FEED_BASE || base;
	if (feedCache.value && feedCache.from === from && Date.now() - feedCache.at < 300000) return feedCache.value;
	let value = null;
	// The morning's cron may call a deployment by its own address, which can be
	// behind a sign-in; the site's address never is.
	for (const at of /^https:/.test(from) && from !== SITE ? [from, SITE] : [from]) {
		try {
			const res = await fetch(`${at}/api/notify-feed.json`, { signal: AbortSignal.timeout(6000) });
			value = res.ok ? await res.json() : null;
		} catch { value = null; }
		if (Array.isArray(value?.pages) && value.words) break;
		value = null;
	}
	if (!value) return feedCache.from === from ? feedCache.value : null;
	feedCache = { at: Date.now(), from, value };
	return value;
}
export const forgetFeed = () => { feedCache = { at: 0, from: '', value: null }; };

/** A guide that grew enough to have been rewritten, not corrected. */
const rewritten = (before, after) => after - before >= S.updateWords && after - before >= before * S.updateShare;

/**
 * What is different from last time, added to what was noticed before. The
 * first look only takes note: with nothing to compare, nothing has changed.
 * A page's length is kept from when it was last announced or first seen, so
 * a guide that grows a little every day is noticed in the end.
 */
export function compare(seen, feed, today) {
	const figures = Object.fromEntries((feed.figures || []).map((f) => [f.name, f.value]));
	if (!seen) return { figures, words: { ...feed.words }, changes: { figures: [], pages: [] } };
	const keep = (list) => (list || []).filter((c) => c.day > addDays(today, -45));
	const changes = { figures: keep(seen.changes?.figures), pages: keep(seen.changes?.pages) };
	for (const [name, after] of Object.entries(figures)) {
		const before = seen.figures?.[name];
		if (before !== undefined && before !== after) changes.figures.push({ name, before, after, day: today });
	}
	const words = {};
	for (const [path, after] of Object.entries(feed.words || {})) {
		const before = seen.words?.[path];
		if (before === undefined) { words[path] = after; continue; }
		if (rewritten(before, after)) {
			changes.pages = changes.pages.filter((c) => c.path !== path);
			changes.pages.push({ path, before, after, day: today });
			words[path] = after;
		} else words[path] = Math.min(before, after);
	}
	return { figures, words, changes };
}

/** Compares when there is a new build to compare, and remembers. */
export async function look(store, feed) {
	const seen = await store.get('push_meta', 'seen');
	if (seen && seen.commit === feed.commit && seen.built_for === feed.built_for) return seen.changes || {};
	const next = compare(seen ? bare(seen) : null, feed, isoDay());
	try {
		await store.write([{ table: 'push_meta', id: 'seen', set: { ...next, commit: feed.commit, built_for: feed.built_for, updated_at: nowIso() }, expect: seen ? seen._version : 'missing' }]);
	} catch (error) {
		// Someone else looked at the same moment, and theirs is kept.
		if (!error.conflict) throw error;
		return (await store.get('push_meta', 'seen'))?.changes || {};
	}
	return next.changes;
}

/** What the live features hold. One that cannot be read is left out. */
async function liveOf(store, feed) {
	const quietly = (promise) => promise.catch(() => null);
	const on = feed.live || {};
	const [pulse, board, votes, found] = await Promise.all([
		on.pulse ? quietly(store.get('pulse_meta', 'index')) : null,
		on.feedback ? quietly(store.get('fb_meta', 'board')) : null,
		on.feedback ? quietly(store.get('fb_meta', 'votes')) : null,
		on.lostfound ? quietly(store.count('lf_items', [['kind', 'eq', 'found'], ['status', 'eq', 'open'], ['expires_at', 'gt', nowIso()]])) : null,
	]);
	return {
		pulse, found: found || 0,
		board: board ? { items: (board.items || []).map((i) => ({ ...i, votes: votes?.counts?.[i.ref] || 0 })) } : null,
	};
}

// --- the owner's side ---------------------------------------------------------------------

/** Puts off, dismisses or brings back one suggestion. */
export async function decide(store, id, decision) {
	for (let attempt = 0; attempt < 4; attempt++) {
		const row = await store.get('push_meta', 'ideas');
		const items = { ...(row?.items || {}) };
		if (decision) items[id] = { ...decision, at: nowIso() };
		else delete items[id];
		// A year on, whatever it was about is long over.
		for (const [k, v] of Object.entries(items)) if (String(v.at) < addDays(isoDay(), -400)) delete items[k];
		try {
			await store.write([{ table: 'push_meta', id: 'ideas', set: { items, updated_at: nowIso() }, expect: row ? row._version : 'missing' }]);
			break;
		} catch (error) {
			if (!error.conflict || attempt === 3) throw error;
		}
	}
	await handled(store, id);
}

/** Takes one off the Overview's list for today: it has been dealt with. */
export async function handled(store, id) {
	const row = await store.get('push_meta', 'today');
	if (!row?.ids?.includes(id)) return;
	await store.write([{ table: 'push_meta', id: 'today', set: { ...bare(row), ids: row.ids.filter((x) => x !== id) }, expect: row._version }]).catch((error) => { if (!error.conflict) throw error; });
}

/**
 * The suggestions, ranked and placed over two weeks, with what past sends
 * taught and how often readers have been written to. `sends` are the rows with
 * their taps; `who` is the audience.
 */
export async function suggestions({ store, env, base, sends, who, settings, now = new Date() }) {
	const feed = await feedOf(env, base);
	if (!feed) return { ready: false };
	const today = localIso(now).slice(0, 10);
	const [changes, live, decided] = await Promise.all([look(store, feed), liveOf(store, feed), store.get('push_meta', 'ideas')]);
	const decisions = decided?.items || {};
	// On Nairobi's clock from here on, so suggest.mjs can read a day or an hour
	// straight off the string.
	const started = sends.filter((s) => s.started_at).map((s) => ({ ...s, started_at: localIso(s.started_at) }));
	const drafts = new Map(sends.filter((s) => s.status === 'draft' && s.idea?.id).map((s) => [s.idea.id, s]));
	const done = new Set(started.map((s) => s.idea?.id).filter(Boolean));
	// A page already told about, by a suggestion or by hand, is not told again.
	const told = new Set();
	for (const s of started) {
		if (daysBetween(s.started_at.slice(0, 10), today) < 120) told.add(s.url);
		for (const p of s.idea?.pages || []) told.add(p);
	}
	for (const d of Object.values(decisions)) if (d.state === 'dismissed') for (const p of d.pages || []) told.add(p);

	const lastSent = started.reduce((a, s) => (s.started_at > a ? s.started_at : a), '').slice(0, 10) || null;
	const { ideas, broken } = candidates({ feed, live, changes, today, told, lastSent });
	const open = ideas.filter((i) => !done.has(i.id));
	const learnt = learn(started.map((s) => ({ kind: s.kind, style: s.style, started_at: s.started_at, sent: s.sent, taps: s.taps })));
	const context = { today, audience: who, learnt, sends: started };
	const ranked = rank(open.filter((i) => !decisions[i.id] || (decisions[i.id].state === 'later' && decisions[i.id].until <= today)), context);
	const days = plan(ranked, { today, perWeek: settings.perWeek, perDay: settings.perDay, sends: started, hour: Number(localIso(now).slice(11, 13)) });
	const card = (i) => {
		const { key, small, filler, byHand, pages, ...rest } = i;
		const draft = drafts.get(i.id);
		return {
			...rest, pages: pages || [], day: days.get(i.id) || null,
			// On the Saturday itself, five o'clock is half the weekend gone.
			...(i.kind === 'weekend' && [0, 6].includes(new Date(`${days.get(i.id) || today}T00:00:00Z`).getUTCDay()) ? { hour: 9 } : {}),
			label: KINDS.get(i.kind).label, urgent: Boolean(KINDS.get(i.kind).urgent) || (i.from <= today && daysBetween(today, i.until) <= 1),
			...(draft ? { draft: { id: draft.id, title: draft.title, body: draft.body, url: draft.url, topic: draft.topic, style: draft.style || '', test_sent_at: draft.test_sent_at || null } } : {}),
		};
	};
	const week = started.filter((s) => daysBetween(s.started_at.slice(0, 10), today) < 7).map((s) => s.started_at.slice(0, 10)).sort();
	const over = week.length >= settings.perWeek;
	return {
		ready: true, today, built_for: feed.built_for, broken,
		now: ranked.filter((i) => i.from <= today).map(card),
		coming: ranked.filter((i) => i.from > today).map(card),
		later: open.filter((i) => decisions[i.id]?.state === 'later' && decisions[i.id].until > today).map((i) => ({ id: i.id, title: i.wordings[0].title, until: decisions[i.id].until })),
		dismissed: open.filter((i) => decisions[i.id]?.state === 'dismissed').map((i) => ({ id: i.id, title: i.wordings[0].title, at: decisions[i.id].at })),
		pace: { week: week.length, perWeek: settings.perWeek, over, free: over ? addDays(week[week.length - settings.perWeek], 7) : today, lastSent },
		learnt,
	};
}

/** What ought to go today: on today's page of the plan, and either urgent or about to go stale. */
export const dueToday = (s) => s.now.filter((i) => i.day === s.today && i.urgent);
