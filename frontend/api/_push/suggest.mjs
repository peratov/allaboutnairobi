// What to tell readers, and when: the suggestions at the top of the admin's
// Notifications view, already written.
//
// Nothing here sends. It reads what the site holds today - the build's
// /api/notify-feed.json, Pulse's index, the feedback board -
// and turns whatever is worth a notification into a candidate: a kind, a
// topic, a page to open, two or three wordings, the days it makes sense
// between, and why. rank() puts them in order, plan() spreads them over two
// weeks, learn() reads what past sends did. All of it is pure, given today's
// date, so it can be driven from Node (scripts/check_push.mjs).
//
// The wordings are filled from the site's own facts. No model writes them, so
// a notification cannot say something the page it opens does not. Where a
// person has written better words, in content/notify.yaml, those are used.
//
// It works from topics readers chose and from totals. It never looks at one
// reader: there is nothing kept about one to look at.

import { createHash } from 'node:crypto';
import vocab from './vocab.mjs';

const { titleMax, bodyMax } = vocab.limits;
export const S = vocab.suggest;
export const KINDS = new Map(vocab.kinds.map((k) => [k.id, k]));
export const STYLES = ['news', 'direct', 'question'];
const DAY = 86400000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const ideaId = (key) => createHash('sha256').update(key).digest('hex').slice(0, 12);
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
const dayName = (day) => WEEKDAYS[weekday(day)];
const longDay = (day) => `${dayName(day)} ${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const length = (text) => [...text].length;
const lower = (text) => (/^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const later = (a, b) => (a > b ? a : b);
const sooner = (a, b) => (a < b ? a : b);

// --- words that fit a phone ----------------------------------------------------------

/** As many whole sentences as fit; else cut at a word, with an ellipsis. */
export function clip(text, max = bodyMax) {
	const t = String(text || '').replace(/\s+/g, ' ').trim();
	if (length(t) <= max) return t;
	const sentences = t.match(/[^.?!]+[.?!]+(?=\s|$)/g) || [];
	let out = '';
	for (const s of sentences) {
		if (length(`${out}${s}`.trim()) > max) break;
		out += s;
	}
	if (length(out.trim()) >= max * 0.35) return out.trim();
	const cut = [...t].slice(0, max - 1).join('');
	return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:.–-]+$/, '')}…`;
}

/** The first of these titles a phone shows whole. */
const title = (...options) => options.find((t) => t && length(t) <= titleMax) || clip(options.filter(Boolean).pop(), titleMax);

const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** "A, B, C and 4 more.", with as many names as fit. */
export function names(list, { max = bodyMax, before = '', after = '.', more = 'more' } = {}) {
	for (let n = list.length; n > 0; n--) {
		const rest = list.length - n;
		const text = `${before}${rest ? `${list.slice(0, n).join(', ')} and ${rest} ${more}` : listed(list)}${after}`;
		if (length(text) <= max) return text;
	}
	return clip(`${before}${list[0]}${after}`, max);
}

/** Two or three wordings, none empty, none too long, no two the same. */
function wordings(...options) {
	const seen = new Set();
	const out = [];
	for (const [style, t, b] of options) {
		if (!t || !b) continue;
		const w = { style, title: clip(t, titleMax), body: clip(b, bodyMax) };
		if (seen.has(w.title)) continue;
		seen.add(w.title);
		out.push(w);
	}
	return out;
}

// --- one source at a time ----------------------------------------------------------------
//
// Each gets { feed, live, today, told, changes } and returns candidates:
//   key       what this is, the same tomorrow; ideaId(key) is its id
//   from      the first day it makes sense, and `until` the last
//   on        the day to prefer, when there is one
//   why       the reason, for the owner
//   needs     something the owner should check first
//   pages     the pages it tells readers about, so none is told twice

const guidesFrom = ({ feed, today, told }) => {
	const since = addDays(today, -S.guideDays);
	const fresh = (feed.pages || []).filter((p) => p.type !== 'tool' && p.created > since && p.created <= today && !told.has(p.path));
	const out = [];
	const written = (feed.written || []).filter((w) => w.collection && w.from <= today && w.until >= today);
	const left = new Map(fresh.map((p) => [p.path, p]));
	const take = (collection, override) => {
		const pages = [...left.values()].filter((p) => p.collections.includes(collection));
		if (!pages.length) return;
		for (const p of pages) left.delete(p.path);
		out.push(groupOf(collection, feed.collections?.[collection] || collection, pages, override));
	};
	// Subjects a person wrote about first, then whichever has most left: a
	// guide in two subjects is announced once, with the bigger group.
	for (const w of written) take(w.collection, w);
	for (;;) {
		const counts = {};
		for (const p of left.values()) for (const c of p.collections) counts[c] = (counts[c] || 0) + 1;
		const [best] = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
		if (!best) break;
		take(best[0]);
	}
	return out;
};

// In a list, a name with a comma in it reads as two, and a long one crowds out
// the rest: those go last.
const awkward = (p) => (p.short.includes(',') || p.short.includes(':') ? 2 : 0) + (length(p.short) > 34 ? 1 : 0);

function groupOf(collection, label, found, override) {
	const pages = [...found].sort((a, b) => awkward(a) - awkward(b));
	const newest = pages.reduce((a, p) => later(a, p.created), '');
	const shorts = pages.map((p) => p.short);
	const base = {
		key: `guides:${collection}:${newest}`, kind: 'guides', topic: 'guides', pages: pages.map((p) => p.path),
		from: newest, until: addDays(newest, S.guideDays - 1),
		why: `${plural(pages.length, 'new guide')} on ${label} since ${longDay(pages.reduce((a, p) => sooner(a, p.created), newest))}, not announced yet: ${names(shorts, { max: 220 })}`,
	};
	if (override) return { ...base, key: `written:${override.id}`, topic: override.topic, url: override.url, until: override.until, byHand: true, why: `${override.why} Covers ${plural(pages.length, 'guide')} on ${label}.`, needs: override.needs, wordings: override.wordings };
	if (pages.length === 1) {
		const [p] = pages;
		return {
			...base, url: p.path,
			why: `A new guide from ${longDay(p.created)}, not announced yet.`,
			wordings: wordings(
				['news', title(`New guide: ${p.short}`, `New: ${p.short}`, p.short), p.description],
				['direct', title(p.title, p.short), p.description],
			),
		};
	}
	return {
		...base, url: `/collections/${collection}`,
		wordings: wordings(
			['news', title(`${pages.length} new guides: ${label}`, `New guides: ${label}`), names(shorts)],
			['direct', title(`New: ${shorts[0]}, and ${pages.length - 1} more`, `New: ${shorts[0]}`, `New guides: ${label}`), clip(pages[0].description)],
		),
	};
}

const toolsFrom = ({ feed, today, told }) => (feed.pages || [])
	.filter((p) => p.type === 'tool' && p.created > addDays(today, -S.shippedDays) && p.created <= today && !told.has(p.path))
	.map((p) => ({
		key: `tool:${p.path}`, kind: 'features', topic: 'site', url: p.path, pages: [p.path],
		from: p.created, until: addDays(p.created, S.shippedDays),
		why: `A new tool from ${longDay(p.created)}, not announced yet.`,
		wordings: wordings(['news', title(`New tool: ${p.short}`, `New: ${p.short}`), p.description], ['direct', title(p.title, p.short), p.description]),
	}));

const updatesFrom = ({ changes, feed, today, told }) => {
	const pages = new Map((feed.pages || []).map((p) => [p.path, p]));
	const seen = (changes.pages || []).filter((c) => c.day > addDays(today, -S.updateDays) && !told.has(`${c.path}@${c.day}`) && pages.has(c.path));
	if (!seen.length) return [];
	if (seen.length <= 2) {
		return seen.map((c) => {
			const p = pages.get(c.path);
			return {
				key: `update:${c.path}:${c.day}`, kind: 'updates', topic: 'guides', url: c.path, pages: [`${c.path}@${c.day}`],
				from: c.day, until: addDays(c.day, S.updateDays - 1),
				why: `Rewritten on ${longDay(c.day)}: it grew from ${c.before} words to ${c.after}.`,
				wordings: wordings(['news', title(`Fuller now: ${p.short}`, p.short), p.description], ['direct', title(p.title, p.short), p.description]),
			};
		});
	}
	const day = seen.reduce((a, c) => later(a, c.day), '');
	const shorts = seen.map((c) => pages.get(c.path).short);
	const biggest = [...seen].sort((a, b) => (b.after - b.before) - (a.after - a.before))[0];
	return [{
		key: `updates:${day}`, kind: 'updates', topic: 'guides', url: '/guides', pages: seen.map((c) => `${c.path}@${c.day}`),
		from: day, until: addDays(day, S.updateDays - 1),
		why: `${seen.length} guides were rewritten: ${names(shorts, { max: 400 })}`,
		wordings: wordings(
			['news', `${seen.length} guides have been rewritten`, names(shorts, { before: 'More detail on ', after: '.' })],
			['direct', title(`Fuller now: ${pages.get(biggest.path).short}, and more`, 'Some guides say a lot more now'), names(shorts, { before: 'Also ' })],
		),
	}];
};

const figuresFrom = ({ changes, feed, today }) => {
	const watched = new Map((feed.figures || []).map((f) => [f.name, f]));
	const groups = new Map();
	for (const c of changes.figures || []) {
		const f = watched.get(c.name);
		// Changed and changed back, or changed again since: only what stands now.
		if (!f || c.day <= addDays(today, -S.updateDays) || c.after !== f.value || c.before === c.after) continue;
		groups.set(`${f.group}:${c.day}`, [...(groups.get(`${f.group}:${c.day}`) || []), { ...f, ...c }]);
	}
	return [...groups].map(([key, list]) => {
		const [f] = list;
		const single = list.length === 1;
		const moved = list.map((x) => `${x.label}: ${x.before} to ${x.after}`);
		const body = single ? `${f.label} is now ${f.after}. It was ${f.before}. ${f.tail}` : names(moved, { after: '.' });
		return {
			key: `figure:${key}`, kind: 'rules', topic: 'rules', url: f.url,
			from: f.day, until: addDays(f.day, S.updateDays - 1),
			why: `The site's ${single ? 'figure' : 'figures'} changed on ${longDay(f.day)}: ${moved.join('; ')}.`,
			needs: 'Make sure the rule itself changed. If we were only correcting our own mistake, dismiss this.',
			wordings: wordings(
				['news', title(`${f.group_label} ${f.plural ? 'have' : 'has'} changed`), body],
				single ? ['direct', title(`${f.label} is now ${f.after}`, `${f.group_label}: now ${f.after}`), `It was ${f.before}. ${f.tail}`] : [],
			),
		};
	});
};

const issuesFrom = ({ feed, today, told }) => (feed.live?.newsletter === false && !feed.issues?.length ? [] : (feed.issues || []))
	.filter((i) => i.date > addDays(today, -S.issueDays) && i.date <= today && !told.has(i.path))
	.map((i) => ({
		key: `issue:${i.issue}`, kind: 'newsletter', topic: 'site', url: i.path, pages: [i.path],
		from: i.date, until: addDays(i.date, S.issueDays - 1),
		why: `Issue ${i.issue} of the newsletter came out on ${longDay(i.date)}.`,
		wordings: wordings(
			['news', title(`The newsletter is out: ${i.title}`, `Newsletter: ${i.title}`, i.title), i.description],
			['direct', i.title, i.description],
		),
	}));

const STANDOUT = /festival|marathon|carnival|concert|fair|expo|final|parade|opening|derby|sevens|safari rally/i;
// A night that ends at 5am is one night.
const runsOn = (e) => e.starts !== e.ends && !/next morning/i.test(e.time || '');
const standsOut = (e) => (e.picture ? 1 : 0) + (runsOn(e) ? 1 : 0) + (STANDOUT.test(e.title) ? 1 : 0);

const eventsFrom = ({ feed, today }) => {
	const out = [];
	const events = (feed.events || []).filter((e) => !e.holiday);
	// This weekend and the two after: Friday to Sunday, told from the Thursday.
	const toFriday = (5 - weekday(today) + 7) % 7;
	const firstFriday = [6, 0].includes(weekday(today)) ? addDays(today, toFriday - 7) : addDays(today, toFriday);
	for (let w = 0; w < 3; w++) {
		const friday = addDays(firstFriday, w * 7);
		const sunday = addDays(friday, 2);
		const on = events.filter((e) => e.starts <= sunday && e.ends >= friday && e.ends >= today);
		if (on.length < 2 || addDays(friday, 1) < today) continue;
		// The ones with a picture and a name people know lead the line.
		const best = [...on].sort((a, b) => standsOut(b) - standsOut(a) || a.starts.localeCompare(b.starts));
		out.push({
			key: `weekend:${friday}`, kind: 'weekend', topic: 'events', url: w ? '/events' : '/events/this-weekend',
			from: addDays(friday, -1), until: addDays(friday, 1), on: addDays(friday, -1),
			why: `${on.length} events in the calendar between ${longDay(friday)} and ${longDay(sunday)}.`,
			wordings: wordings(
				['news', `This weekend in Nairobi: ${on.length} things on`, names(best.map((e) => e.title))],
				['direct', title(`${best[0].title}, and ${on.length - 1} more this weekend`, 'What is on in Nairobi this weekend'), names(best.slice(1).map((e) => e.title), { before: 'Also ' })],
				['question', 'Plans for the weekend?', names(best.map((e) => e.title), { before: 'On in Nairobi: ' })],
			),
		});
	}
	// One event that stands out, told the day before - unless a weekend's
	// message already covers its day.
	const covered = (day) => out.some((w) => day >= addDays(w.on, 1) && day <= addDays(w.on, 3));
	const soon = events.filter((e) => e.starts > today && standsOut(e) >= 2 && !covered(e.starts)).slice(0, 6);
	for (const e of soon) {
		const before = addDays(e.starts, -1);
		const where = [e.where, e.time].filter(Boolean).join(', ');
		out.push({
			key: `event:${e.url}`, kind: 'event', topic: 'events', url: e.url,
			from: addDays(e.starts, -2), until: before, on: before,
			why: `${e.title} starts on ${longDay(e.starts)}${runsOn(e) ? ` and runs to ${longDay(e.ends)}` : ''}.`,
			needs: 'Check that it is still going ahead.',
			wordings: wordings(
				['news', title(`${dayName(e.starts)}: ${e.title}`, e.title), `${where ? `${where}. ` : ''}The details, and how to add it to your calendar.`],
				['question', title(`Going to ${e.title}?`, `Free on ${dayName(e.starts)}?`), `It ${runsOn(e) ? 'starts' : 'is'} on ${longDay(e.starts)}${e.where ? `, at ${e.where}` : ''}.`],
			),
		});
	}
	return out;
};

// The calendar marks two kinds of day: "Idd-ul-Fitr (estimated)", which waits
// for the moon and a gazette notice, and "Labour Day (observed)", the Monday
// off when the day itself is a Sunday.
const holidaysFrom = ({ feed, today }) => (feed.events || []).filter((e) => e.holiday && e.starts > today && ![0, 6].includes(weekday(e.starts))).map((e) => {
	const name = e.title.replace(/\s*\((estimated|observed)\)/gi, '');
	const estimated = /\(estimated\)/i.test(e.title);
	const observed = /\(observed\)/i.test(e.title);
	const closed = 'Banks and government offices close, so plan around it.';
	return {
		key: `holiday:${e.title}:${e.starts}`, kind: 'holiday', topic: 'events', url: '/guides/public-holidays-in-kenya',
		from: addDays(e.starts, -4), until: addDays(e.starts, -1), on: addDays(e.starts, -2),
		why: `${name} is ${estimated ? 'expected' : observed ? 'observed' : ''} on ${longDay(e.starts)}.`.replace('is  on', 'is on'),
		needs: estimated ? 'Look for the Interior Ministry\'s gazette notice first: it sets the day.' : undefined,
		wordings: estimated ? wordings(
			['news', title(`${name} is expected on ${dayName(e.starts)}`), 'The day depends on the moon and is confirmed by gazette notice. Banks and government offices close.'],
		) : wordings(
			['news', observed ? `Public holiday on ${dayName(e.starts)}` : title(`${name} is on ${dayName(e.starts)}`, `Public holiday on ${dayName(e.starts)}`), observed ? `${name} falls on a Sunday, so the day off is ${dayName(e.starts)}. ${closed}` : 'A public holiday: banks and government offices close. Every date for the year is in the guide.'],
			['direct', title(`Public holiday on ${longDay(e.starts)}`), `${name}. ${closed}`],
		),
	};
});

const pulseFrom = ({ live, today }) => {
	const p = live.pulse;
	if (!p) return [];
	const out = [];
	const open = (p.live || []).filter((q) => !q.closes_at || q.closes_at >= today);
	const fresh = open.filter((q) => String(q.opened_at || '').slice(0, 10) > addDays(today, -7));
	const ask = (q) => ({
		key: `pulse-open:${q.id}`, url: `/pulse#q=${q.id}`,
		why: `A new Pulse question opened on ${longDay(String(q.opened_at).slice(0, 10))}.`,
		wordings: wordings(
			['question', title(q.text, 'Nairobi Pulse has a new question'), length(q.text) <= titleMax ? 'One tap to answer, then see how each constituency feels about it.' : `${q.text} One tap to answer.`],
			['news', 'A new question for Nairobi', `${q.text} Answer it, then see it on the map.`],
		),
	});
	if (fresh.length) {
		const from = fresh.reduce((a, q) => later(a, String(q.opened_at).slice(0, 10)), '');
		const base = { kind: 'pulse', topic: 'pulse', from, until: addDays(from, 7) };
		out.push(fresh.length === 1 ? { ...base, ...ask(fresh[0]) } : {
			...base, key: `pulse-open:${fresh.map((q) => q.id).sort().join('+')}`, url: '/pulse',
			why: `${fresh.length} Pulse questions opened in the last week.`,
			wordings: wordings(
				['news', `${fresh.length} new questions for Nairobi`, names([...fresh].sort((a, b) => a.text.length - b.text.length).map((q) => q.text), { after: '', more: 'more' }).replace(/\?,/g, '?')],
				['question', title(fresh[0].text, 'What does your part of Nairobi think?'), `One of ${fresh.length} new questions. One tap each, and a map of what each constituency says.`],
			),
		});
	}
	for (const q of open) {
		if (!q.closes_at || q.closes_at < today || q.closes_at > addDays(today, 14)) continue;
		out.push({
			key: `pulse-close:${q.id}`, kind: 'pulse', topic: 'pulse', url: `/pulse#q=${q.id}`,
			from: addDays(q.closes_at, -2), until: q.closes_at, on: addDays(q.closes_at, -1),
			why: `This question closes on ${longDay(q.closes_at)}.`,
			wordings: wordings(
				['news', `Last chance to answer: closes ${dayName(q.closes_at)}`, q.text],
				['question', title(q.text, 'Have you had your say?'), `Voting closes on ${longDay(q.closes_at)}. One tap to answer.`],
			),
		});
	}
	for (const q of p.closed || []) {
		const day = String(q.closed_at || '').slice(0, 10);
		const total = q.final?.total || 0;
		if (day <= addDays(today, -10) || total < 30) continue;
		const top = [...q.options].map((o) => ({ ...o, n: q.final.options?.[o.id] || 0 })).sort((a, b) => b.n - a.n);
		const share = Math.round((top[0].n / total) * 100);
		if (top[0].n - (top[1]?.n || 0) < total * 0.15) continue;
		out.push({
			key: `pulse-result:${q.id}`, kind: 'pulse', topic: 'pulse', url: `/pulse#q=${q.id}`,
			from: day, until: addDays(day, 10),
			why: `This question closed with ${total} answers and a clear leader: ${share}% said "${top[0].label}".`,
			wordings: wordings(
				['news', 'Nairobi has answered', `${q.text} ${share}% said "${top[0].label}". See how your constituency compares.`],
				['direct', title(`${share}% of answers: ${top[0].label}`), `${q.text} ${total} people answered. See it constituency by constituency.`],
			),
		});
	}
	return out;
};

// One a person has already written a message for is left to it.
const shippedFrom = ({ feed, live, today, told }) => (live.board?.items || [])
	.filter((i) => i.status === 'done' && i.shipped?.at && String(i.shipped.at).slice(0, 10) > addDays(today, -S.shippedDays))
	.filter((i) => !told.has(i.shipped.url || `/feedback#${i.ref}`) && !(feed.written || []).some((w) => w.url === i.shipped.url))
	.map((i) => {
		const day = String(i.shipped.at).slice(0, 10);
		const url = i.shipped.url || '/feedback';
		const fixed = i.kind !== 'idea';
		const note = i.shipped.note || i.reply || i.details || i.title;
		return {
			key: `shipped:${i.ref}`, kind: 'features', topic: 'site', url, pages: [i.shipped.url || `/feedback#${i.ref}`],
			from: day, until: addDays(day, S.shippedDays),
			why: `"${i.title}" was marked done on the ideas board on ${longDay(day)}${i.votes ? `, with ${plural(i.votes, 'vote')}` : ''}.`,
			small: fixed,
			wordings: wordings(
				['news', title(`${fixed ? 'Fixed' : 'New'}: ${lower(i.title)}`, i.title), `${note.replace(/[.\s]+$/, '')}.`],
				['direct', i.from_us ? '' : title('You asked, it is done', i.title), `${i.title.replace(/[.\s]+$/, '')}. ${note}`],
			),
		};
	});

const seasonFrom = ({ feed, today }) => {
	const out = [];
	for (const k of [0, 1]) {
		const first = `${addDays(`${today.slice(0, 7)}-01`, k * 32).slice(0, 7)}-01`;
		const m = (feed.season || []).find((x) => x.month === Number(first.slice(5, 7)));
		const list = m?.best?.length ? m.best : [];
		if (list.length < 2) continue;
		out.push({
			key: `season:${first.slice(0, 7)}`, kind: 'season', topic: 'site', url: '/seasons',
			from: first, until: addDays(first, 9), on: addDays(first, 1),
			why: `A new month: ${list.length} foods are at their best in ${m.name}.`,
			wordings: wordings(
				['news', `At its best in ${m.name}`, names(list.map((n, i) => (i ? lower(n) : n)))],
				['question', 'What is worth buying this month?', names(list.map((n, i) => (i ? lower(n) : n)), { after: ' are at their best now.' })],
			),
		});
	}
	return out;
};

const yearlyFrom = ({ feed, today }) => {
	const out = [];
	for (const y of feed.yearly || []) {
		for (const year of [Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1]) {
			const from = `${year}-${y.from}`;
			const until = `${y.until < y.from ? year + 1 : year}-${y.until}`;
			if (until < today) continue;
			out.push({ key: `yearly:${y.id}:${year}`, kind: y.kind, topic: y.topic, url: y.url, from, until, why: y.why, needs: y.needs, wordings: y.wordings });
			break;
		}
	}
	return out;
};

const writtenFrom = ({ feed }) => (feed.written || []).filter((w) => !w.collection)
	.map((w) => ({ key: `written:${w.id}`, byHand: true, kind: w.kind, topic: w.topic, url: w.url, from: w.from, until: w.until, why: w.why, needs: w.needs, wordings: w.wordings }));

const lostFoundFrom = ({ live, today }) => {
	const n = live.found;
	if (!(n >= 5)) return [];
	const month = today.slice(0, 7);
	return [{
		key: `found:${month}`, kind: 'lostfound', topic: 'site', url: '/lost-and-found',
		from: `${month}-01`, until: addDays(`${addDays(`${month}-01`, 32).slice(0, 7)}-01`, -1),
		why: `${n} found things are listed and waiting for their owners.`,
		wordings: wordings(
			['news', `${n} found things are waiting for their owners`, 'Handed in or picked up around Nairobi. Look through them, or list what you lost. It is free.'],
			['question', 'Lost something lately?', `${n} found things are listed right now. Look through them, or list yours free.`],
		),
	}];
};

const anytimeFrom = ({ feed, today, lastSent }) => {
	// Only when it has gone quiet: these fill a gap, they never make a crowd.
	if (lastSent && daysBetween(lastSent, today) < S.quietDays) return [];
	const month = Number(today.slice(5, 7));
	return (feed.anytime || []).filter((a) => a.months.includes(month))
		.filter((a) => (a.kind === 'lostfound' ? feed.live?.lostfound : true))
		.map((a) => ({
			// Offered again next year, not next month.
			key: `anytime:${a.id}:${today.slice(0, 4)}`, kind: a.kind, topic: a.topic, url: a.url, filler: true,
			from: today, until: addDays(today, 13),
			why: `${lastSent ? `Nothing has gone out since ${longDay(lastSent)}.` : 'Nothing has gone out yet.'} ${a.why}`,
			needs: a.needs, wordings: a.wordings,
		}));
};

const SOURCES = [writtenFrom, guidesFrom, toolsFrom, updatesFrom, figuresFrom, issuesFrom, eventsFrom, holidaysFrom, pulseFrom, shippedFrom, seasonFrom, yearlyFrom, lostFoundFrom, anytimeFrom];

/**
 * Everything worth suggesting between today and two weeks from now.
 * A source that breaks is left out, and said, rather than taking the rest down.
 */
export function candidates(context) {
	const out = new Map();
	const broken = [];
	const horizon = addDays(context.today, 13);
	const full = { changes: {}, live: {}, told: new Set(), lastSent: null, ...context };
	for (const source of SOURCES) {
		let found = [];
		try { found = source(full); } catch (error) { broken.push(`${source.name}: ${error.message}`); }
		for (const c of found) {
			if (!c.wordings?.length || !KINDS.has(c.kind) || c.until < context.today || c.from > horizon) continue;
			const id = ideaId(c.key);
			if (!out.has(id)) out.set(id, { id, ...c });
		}
	}
	// An older guide fills a gap. With three things to say already there is none.
	const ideas = [...out.values()];
	const news = ideas.filter((i) => !i.filler && i.from <= context.today).length;
	return { ideas: news >= 3 ? ideas.filter((i) => !i.filler) : ideas, broken };
}

// --- learning from what was sent ------------------------------------------------------------

const PARTS = [['early', 'Before 9am', 0, 9], ['morning', '9am to noon', 9, 12], ['afternoon', 'Noon to 4pm', 12, 16], ['evening', '4pm to 7pm', 16, 19], ['night', 'After 7pm', 19, 24]];
export const partOfDay = (hour) => (PARTS.find((p) => hour >= p[2] && hour < p[3]) || PARTS[4])[0];

/**
 * Tap rates by what a send was about, how it was worded and when it went.
 * `sends` are the finished ones: { kind, style, started_at, sent, taps }.
 * A group speaks only once it has enough behind it (vocab.suggest): four taps
 * in nine is a coincidence, not a finding. `started_at` arrives on Nairobi's
 * clock (ideas.mjs), so the hour of the string is the hour here.
 */
export function learn(sends) {
	const usable = sends.filter((s) => s.sent > 0 && s.started_at);
	const group = (pick) => {
		const rows = new Map();
		for (const s of usable) {
			const id = pick(s);
			if (!id) continue;
			const r = rows.get(id) || { id, sends: 0, delivered: 0, taps: 0 };
			r.sends++;
			r.delivered += s.sent;
			r.taps += s.taps || 0;
			rows.set(id, r);
		}
		return [...rows.values()].map((r) => ({ ...r, rate: r.taps / r.delivered, enough: r.sends >= S.learnSends && r.delivered >= S.learnDelivered }))
			.sort((a, b) => Number(b.enough) - Number(a.enough) || b.rate - a.rate);
	};
	const delivered = usable.reduce((n, s) => n + s.sent, 0);
	const taps = usable.reduce((n, s) => n + (s.taps || 0), 0);
	const labels = (rows, of) => rows.map((r) => ({ ...r, label: of(r.id) }));
	return {
		sends: usable.length, delivered, taps, rate: delivered ? taps / delivered : 0,
		need: { sends: S.learnSends, delivered: S.learnDelivered },
		kind: labels(group((s) => s.kind), (id) => KINDS.get(id)?.label || id),
		style: labels(group((s) => s.style), (id) => ({ news: '"New: ..."', direct: 'Says it straight', question: 'Asks a question' })[id] || id),
		weekday: labels(group((s) => String(weekday(s.started_at.slice(0, 10)))), (id) => WEEKDAYS[id]),
		part: labels(group((s) => partOfDay(Number(s.started_at.slice(11, 13)))), (id) => PARTS.find((p) => p[0] === id)[1]),
	};
}

/** The hour to suggest: the kind's own, unless one part of the day has clearly done better. */
export function hourFor(kind, learnt) {
	const usual = KINDS.get(kind).hour;
	const known = (learnt?.part || []).filter((p) => p.enough);
	if (known.length < 2) return { hour: usual, learnt: false };
	const mine = known.find((p) => p.id === partOfDay(usual));
	if (mine && known[0].rate < mine.rate * 1.25) return { hour: usual, learnt: false };
	const part = PARTS.find((p) => p[0] === known[0].id);
	return { hour: { early: 8, morning: 10, afternoon: 13, evening: 17, night: 19 }[part[0]], learnt: true };
}

// --- ranking -------------------------------------------------------------------------------------

/**
 * A score out of 100 and what it is made of, each part with its reason: how
 * soon it goes stale (35), how useful it is (30), how much of the audience
 * chose the topic (15), how such messages have done (20), less whatever makes
 * it one too many. The weights are a judgement, which is why they are shown.
 */
export function score(idea, { today, audience, learnt, sends = [] }) {
	const kind = KINDS.get(idea.kind);
	const parts = [];
	const add = (label, points, max, why) => parts.push({ label, points: Math.round(points), max, why });

	const left = daysBetween(today, idea.until);
	const [urgency, urgencyWhy] = idea.filler ? [4, 'keeps for any day'] : kind.urgent ? [32, 'readers need to know soon']
		: left <= 1 ? [35, left <= 0 ? 'out of date after today' : 'out of date after tomorrow'] : left <= 3 ? [27, `${left} days left`] : left <= 7 ? [18, `${left} days left`] : [10, `good for ${left} more days`];
	add('Urgency', urgency, 35, urgencyWhy);

	const value = Math.max(1, kind.value - (idea.small ? 1 : 0));
	const bonus = idea.byHand ? 1 : idea.pages?.length >= 5 ? 0.5 : 0;
	add('Usefulness', (Math.min(5, value + bonus) / 5) * 30, 30, idea.byHand ? 'a launch, written for it' : bonus ? `covers ${idea.pages.length} pages` : idea.small ? 'a small fix' : `${kind.label.toLowerCase()}: ${value} of 5`);

	const total = audience?.total || 0;
	const n = audience?.topic?.[idea.topic] || 0;
	add('Audience', total ? (n / total) * 15 : 0, 15, total ? `${n} of ${total} chose this topic` : 'nobody has notifications on yet');

	const past = (learnt?.kind || []).find((k) => k.id === idea.kind);
	if (past?.enough && learnt.rate > 0) add('Past taps', Math.max(0, Math.min(20, (past.rate / learnt.rate) * 10)), 20, `${(past.rate * 100).toFixed(1)}% tapped, against ${(learnt.rate * 100).toFixed(1)}% for all`);
	else add('Past taps', 10, 20, 'too few sent to say, so counted as average');

	const recent = sends.filter((s) => s.started_at && !kind.urgent);
	// Counted from the first day this one could go: next weekend's message is
	// not a repeat of the one that went out today.
	const goes = later(idea.from, today);
	const same = recent.find((s) => s.kind === idea.kind && daysBetween(s.started_at.slice(0, 10), goes) < 6);
	if (same) add('Said lately', -15, 0, `one like it went out ${ago(same.started_at, today)}`);
	else {
		const topic = recent.find((s) => s.topic === idea.topic && daysBetween(s.started_at.slice(0, 10), goes) < 2);
		if (topic) add('Said lately', -8, 0, `the same readers heard from you ${ago(topic.started_at, today)}`);
	}
	return { score: Math.max(0, Math.min(100, parts.reduce((a, p) => a + p.points, 0))), parts };
}

const ago = (at, today) => {
	const n = daysBetween(String(at).slice(0, 10), today);
	return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
};

/** Scored, the wording that has been tapped most put first, best idea first. */
export function rank(ideas, context) {
	const styles = (context.learnt?.style || []).filter((s) => s.enough);
	const order = styles.length > 1 ? styles.map((s) => s.id) : [];
	const place = (w) => (order.includes(w.style) ? order.indexOf(w.style) : order.length);
	return ideas.map((idea) => ({
		...idea, ...score(idea, context), ...hourFor(idea.kind, context.learnt),
		wordings: order.length ? [...idea.wordings].sort((a, b) => place(a) - place(b)) : idea.wordings,
	})).sort((a, b) => b.score - a.score || a.until.localeCompare(b.until) || a.key.localeCompare(b.key));
}

// --- two weeks --------------------------------------------------------------------------------------

/**
 * A day for each idea, best first: no more than one a day, no more than
 * `perWeek` in any seven, and a day between two where there is room. A rule
 * change and anything tied to a date get the day they need first, since a guide
 * can go any day; and one topic takes at most two thirds of a week, or readers
 * of the others hear nothing. What does not fit has no day, and waits.
 */
export function plan(ideas, { today, perWeek, perDay = 1, sends = [], hour = 0 }) {
	const taken = new Map();
	const given = new Set();
	const topics = sends.filter((s) => s.started_at).map((s) => [s.topic, s.started_at.slice(0, 10)]);
	const share = Math.max(1, Math.ceil((perWeek * 2) / 3));
	for (const s of sends) if (s.started_at) taken.set(s.started_at.slice(0, 10), (taken.get(s.started_at.slice(0, 10)) || 0) + 1);
	const horizon = addDays(today, 13);
	/** The busiest seven days that have `day` in them, of whatever is counted. */
	const inWeek = (day, on = (d) => taken.get(d) || 0) => {
		let worst = 0;
		for (let start = -6; start <= 0; start++) {
			let n = 0;
			for (let i = 0; i < 7; i++) n += on(addDays(day, start + i));
			worst = Math.max(worst, n);
		}
		return worst;
	};
	const dated = new Map();
	const urgent = (i) => KINDS.get(i.kind).urgent;
	const first = (i) => i.score + (i.kind === 'weekend' ? 20 : i.on ? 10 : 0);
	const inOrder = [...ideas].sort((a, b) => Number(Boolean(a.filler)) - Number(Boolean(b.filler)) || Number(Boolean(urgent(b))) - Number(Boolean(urgent(a))) || first(b) - first(a));
	for (const idea of inOrder) {
		const start = later(idea.from, today);
		const last = sooner(idea.until, horizon);
		const days = [];
		for (let d = start; d <= last; d = addDays(d, 1)) if (!(d === today && hour >= 21)) days.push(d);
		if (idea.on && days.includes(idea.on)) days.sort((a, b) => Math.abs(daysBetween(idea.on, a)) - Math.abs(daysBetween(idea.on, b)));
		const free = days.filter((d) => !given.has(d) && (urgent(idea) ? (taken.get(d) || 0) < perDay : !taken.get(d) && inWeek(d) < perWeek
			&& inWeek(d, (x) => topics.filter(([t, at]) => t === idea.topic && at === x).length) < share));
		const apart = (d) => !taken.get(addDays(d, -1)) && !taken.get(addDays(d, 1));
		const day = (idea.on || urgent(idea) ? free[0] : free.find(apart) || free[0]) || null;
		if (day) {
			taken.set(day, (taken.get(day) || 0) + 1);
			given.add(day);
			topics.push([idea.topic, day]);
			dated.set(idea.id, day);
		}
	}
	return dated;
}
