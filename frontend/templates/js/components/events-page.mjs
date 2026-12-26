/**
 * /events alone: the banner that moves through what is next, the strip of
 * days, the filters and search, and the month view. The cards' own behaviour -
 * expiry, "Tomorrow", the calendar, the sheet - is events-filter.mjs, which
 * has already run by the time this does.
 *
 * Everything works from the cards on the page: no request, no index.
 */

import { daysUntil, motionOff, parseISO, relativeLabel, span, startOfToday } from '/js/components/events-filter.mjs';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const pad = (n) => String(n).padStart(2, '0');
const iso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const plus = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const today = startOfToday();
const longDay = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function button(attributes, ...children) {
	const node = document.createElement('button');
	node.type = 'button';
	for (const [name, value] of Object.entries(attributes)) if (value !== null && value !== false) node.setAttribute(name, value === true ? '' : value);
	node.append(...children);
	return node;
}
function tag(name, className, text) {
	const node = document.createElement(name);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

/** The rest of a day's name, after the number everybody can see. */
const more = (day, holiday, n) => tag('span', 'visually-hidden', ` ${day.toLocaleDateString('en-GB', { month: 'long' })}${holiday ? `, ${holiday}` : ''}: ${n ? plural(n, 'event') : 'nothing listed'}`);

// Every dated event, once, with the days it runs.
const events = $$('[data-event-month] .event').map((card) => ({
	card,
	...span(card),
	title: card.dataset.title,
	kind: card.dataset.category,
	words: card.textContent.toLowerCase(),
}));
const yearly = $$('[data-annual] .event').map((card) => ({ card, kind: card.dataset.category, words: card.textContent.toLowerCase() }));
const holidays = new Map($$('[data-holidays] .event').map((card) => [card.dataset.starts, card.dataset.title]));

const on = (event, from, to = from) => event.starts <= to && event.ends >= from;
const eventsOn = (day) => events.filter((event) => on(event, day));

// --- the banner -----------------------------------------------------------------------------

const HOLD = 6500;
const SHOWN = 5;

/**
 * When it starts, as an instant. Nairobi keeps UTC+3 all year, whatever the
 * reader's clock says. Only a time the listing states: the first one in
 * "Gates 6pm, show 7pm" is when to be there.
 */
function startsAt(slide) {
	const said = (slide.dataset.time || '').match(/(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm)/i);
	if (!said) return null;
	const [y, m, d] = slide.dataset.starts.split('-').map(Number);
	const hour = (Number(said[1]) % 12) + (said[3].toLowerCase() === 'pm' ? 12 : 0);
	return Date.UTC(y, m - 1, d, hour - 3, Number(said[2] || 0));
}

function countdown(slide) {
	const starts = parseISO(slide.dataset.starts);
	const at = startsAt(slide);
	const left = at === null ? 0 : at - Date.now();
	if (left > 0 && left < 20 * 60 * 60 * 1000) {
		const minutes = Math.ceil(left / 60000);
		return minutes < 60 ? `Starts in ${plural(minutes, 'minute')}` : `Starts in ${plural(Math.round(minutes / 60), 'hour')}`;
	}
	const label = relativeLabel(starts, parseISO(slide.dataset.ends));
	return daysUntil(starts) > 1 ? `${label} · ${longDay.format(starts)}` : label;
}

function stage() {
	const box = $('[data-stage]');
	if (!box) return;
	const track = $('[data-stage-slides]', box);
	for (const slide of $$('.ev-slide', track)) if (parseISO(slide.dataset.ends) < today) slide.remove();
	for (const slide of $$('.ev-slide', track).slice(SHOWN)) slide.remove();
	const slides = $$('.ev-slide', track);
	if (!slides.length) return box.remove();

	const tick = () => { for (const slide of slides) $('[data-count]', slide).textContent = countdown(slide); };
	tick();
	setInterval(() => { if (!document.hidden) tick(); }, 30000);
	box.classList.add('is-live');
	slides[0].classList.add('is-on');
	if (slides.length < 2) return;

	const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>';
	const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
	let at = 0;
	let playing = !motionOff();
	let seen = false; // on screen
	let held = false; // the pointer or the keyboard is on it
	let timer = 0;

	const dots = slides.map((slide, i) => {
		const dot = button({ class: 'ev-dot', 'aria-label': `${i + 1} of ${slides.length}: ${$('.ev-slide-title', slide).textContent}` }, tag('span'));
		dot.addEventListener('click', () => { stop(); go(i); });
		return dot;
	});
	const toggle = button({ 'aria-label': 'Pause' });
	toggle.addEventListener('click', () => { if (playing) stop(); else { playing = true; run(); } });
	$('[data-stage-controls]', box).append(...dots, toggle);
	box.style.setProperty('--ev-hold', `${HOLD}ms`);

	const show = (i) => {
		at = i;
		slides.forEach((slide, n) => slide.classList.toggle('is-on', n === i));
		dots.forEach((dot, n) => dot.setAttribute('aria-current', String(n === i)));
	};
	const go = (i) => track.scrollTo({ left: slides[i].offsetLeft - slides[0].offsetLeft, behavior: motionOff() ? 'auto' : 'smooth' });
	function run() {
		clearTimeout(timer);
		const moving = playing && seen && !held && !document.hidden;
		box.classList.toggle('is-moving', moving);
		toggle.innerHTML = playing ? PAUSE : PLAY;
		toggle.setAttribute('aria-label', playing ? 'Pause the banner' : 'Play the banner');
		if (moving) timer = setTimeout(() => go((at + 1) % slides.length), HOLD);
	}
	// Somebody chose a slide: it stays where they put it.
	function stop() { playing = false; run(); }

	const each = new IntersectionObserver((entries) => {
		for (const entry of entries) if (entry.isIntersecting) { show(slides.indexOf(entry.target)); run(); }
	}, { root: track, threshold: 0.6 });
	slides.forEach((slide) => each.observe(slide));
	new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; run(); }, { threshold: 0.4 }).observe(box);
	document.addEventListener('visibilitychange', run);
	box.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { held = true; run(); } });
	box.addEventListener('pointerleave', () => { held = false; run(); });
	box.addEventListener('focusin', () => { held = true; run(); });
	box.addEventListener('focusout', () => { held = false; run(); });
	track.addEventListener('touchstart', stop, { passive: true });
	show(0);
	run();
}

// --- filtering -------------------------------------------------------------------------------

const state = { day: 'all', kind: 'all', words: '' };
const status = $('[data-status]');
const strip = $('[data-days]');
const month = $('[data-month]');
let monthShown = new Date(today.getFullYear(), today.getMonth(), 1);

/** Friday to Sunday; from Friday on, what is left of this one. */
function weekend() {
	const day = today.getDay();
	const from = day === 0 || day >= 5 ? today : plus(today, 5 - day);
	const sunday = plus(from, (7 - from.getDay()) % 7);
	return [from, sunday];
}

function range() {
	if (state.day === 'all') return null;
	if (state.day === 'today') return [today, today];
	if (state.day === 'tomorrow') return [plus(today, 1), plus(today, 1)];
	if (state.day === 'weekend') return weekend();
	const day = parseISO(state.day);
	return [day, day];
}

const matches = (event) => (state.kind === 'all' || event.kind === state.kind) && state.words.split(/\s+/).every((word) => event.words.includes(word));

/** Move what stays to its new place, rather than letting it jump there. */
function glide(change) {
	if (motionOff()) return change();
	const near = (box) => box.bottom > -200 && box.top < innerHeight + 200;
	const before = new Map(events.filter((e) => !e.card.hidden).map((e) => [e.card, e.card.getBoundingClientRect()]));
	change();
	let entered = 0;
	for (const { card } of events) {
		if (card.hidden) continue;
		const now = card.getBoundingClientRect();
		const was = before.get(card);
		if (!near(now) || !card.animate) continue;
		if (was && near(was)) {
			const x = was.left - now.left;
			const y = was.top - now.top;
			if (x || y) card.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.7,.2,1)' });
		} else {
			card.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: Math.min(entered++, 8) * 35, easing: 'ease-out', fill: 'backwards' });
		}
	}
}

function say(shown) {
	const days = range();
	const kind = state.kind === 'all' ? '' : $(`[data-filter="${state.kind}"]`).dataset.label.toLowerCase();
	const parts = [];
	const count = tag('strong', '', shown ? plural(shown, 'event') : 'Nothing listed');
	parts.push(count);
	let words = '';
	if (days) {
		const [from, to] = days;
		if (+from === +to) words += ` ${+from === +today ? 'today, ' : +from === +plus(today, 1) ? 'tomorrow, ' : 'on '}${longDay.format(from)}`;
		else words += ` this weekend, ${longDay.format(from)} to ${longDay.format(to)}`;
		const holiday = holidays.get(iso(from));
		if (holiday && +from === +to) words += ` (${holiday}, a public holiday)`;
	} else words += shown ? ' coming up' : '';
	if (kind) words += ` in ${kind}`;
	if (state.words) words += ` for “${state.words}”`;
	const line = tag('span');
	line.append(count, `${words}.`);
	const again = yearly.filter((event) => !days && !event.card.hidden).length;
	if (!shown && again) line.append(` ${plural(again, 'yearly event')} further down.`);
	status.replaceChildren(line);
	if (days || kind || state.words) {
		const clear = button({}, 'Show everything');
		clear.addEventListener('click', () => {
			state.day = 'all'; state.kind = 'all'; state.words = '';
			$('[data-search]').value = '';
			apply();
			status.setAttribute('tabindex', '-1');
			status.focus({ preventScroll: true });
		});
		status.append(clear);
	}
}

function press(nodes, chosen) {
	for (const node of nodes) {
		const is = chosen(node);
		node.classList.toggle('is-on', is);
		node.setAttribute('aria-pressed', String(is));
	}
}

function apply({ still = false } = {}) {
	const days = range();
	const change = () => {
		for (const event of events) event.card.hidden = !(matches(event) && (!days || on(event, days[0], days[1])));
		for (const group of $$('[data-event-month]')) group.hidden = !$('.event:not([hidden])', group);
		for (const event of yearly) event.card.hidden = !matches(event);
		const annual = $('[data-annual]');
		if (annual) annual.hidden = Boolean(days) || !$('.event:not([hidden])', annual);
		const off = $('[data-holidays]');
		if (off) off.hidden = Boolean(days) || state.kind !== 'all' || Boolean(state.words);
	};
	if (still) change();
	else glide(change);
	press($$('[data-day]'), (node) => node.dataset.day === state.day);
	press($$('[data-filter]'), (node) => node.dataset.filter === state.kind);
	if (month.childElementCount) drawMonth();
	say(events.filter((event) => !event.card.hidden).length);
}

/** After a choice made from the pinned strip, the top of the list, not the middle of it. */
function toList() {
	const bar = $('[data-days-bar]');
	const top = status.getBoundingClientRect().top;
	const under = (bar.hidden ? 0 : bar.offsetHeight) + ($('header')?.offsetHeight || 56);
	if (top < under) scrollTo({ top: scrollY + top - under - 8, behavior: motionOff() ? 'auto' : 'smooth' });
}

function pick(day) {
	state.day = state.day === day ? 'all' : day;
	apply();
	toList();
}

// --- the strip of days ----------------------------------------------------------------------

function days() {
	if (!events.length) { $('[data-days-bar]').hidden = true; return; }
	// To the last day anything is on, and no further than ten weeks.
	const last = events.reduce((max, event) => (event.ends > max ? event.ends : max), today);
	const count = Math.min(70, Math.max(14, daysUntil(last) + 1));
	let named = -1;
	for (let i = 0; i < count; i += 1) {
		const day = plus(today, i);
		if (day.getMonth() !== named) {
			named = day.getMonth();
			strip.append(tag('span', 'ev-day-month', day.toLocaleDateString('en-GB', { month: 'short' })));
		}
		const n = eventsOn(day).length;
		const holiday = holidays.get(iso(day));
		const cell = button({
			class: `ev-day${i === 0 ? ' is-today' : ''}${[0, 6].includes(day.getDay()) ? ' is-weekend' : ''}`,
			'data-day': iso(day),
			'aria-pressed': 'false',
			disabled: !n,
		});
		const dots = tag('span', 'ev-day-dots');
		dots.append(...Array.from({ length: Math.min(3, n) }, () => tag('i')));
		cell.append(tag('small', '', i === 0 ? 'Today' : day.toLocaleDateString('en-GB', { weekday: 'short' })), ' ', tag('b', '', String(day.getDate())), more(day, holiday, n), dots);
		strip.append(cell);
	}
	strip.addEventListener('click', (e) => {
		const cell = e.target.closest('[data-day]');
		if (cell) pick(cell.dataset.day);
	});
	// A mouse has no swipe: its wheel moves the strip along.
	strip.addEventListener('wheel', (e) => {
		if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || strip.scrollWidth <= strip.clientWidth) return;
		const end = strip.scrollWidth - strip.clientWidth;
		if ((e.deltaY < 0 && strip.scrollLeft <= 0) || (e.deltaY > 0 && strip.scrollLeft >= end - 1)) return;
		e.preventDefault();
		strip.scrollLeft += e.deltaY;
	}, { passive: false });
}

// --- the month view ---------------------------------------------------------------------------

function drawMonth() {
	const focused = month.contains(document.activeElement) ? document.activeElement.dataset : null;
	const first = monthShown;
	const last = events.reduce((max, event) => (event.ends > max ? event.ends : max), today);
	const back = button({ 'data-step': '-1', 'aria-label': 'The month before', disabled: first <= today }, '←');
	const ahead = button({ 'data-step': '1', 'aria-label': 'The month after', disabled: new Date(first.getFullYear(), first.getMonth() + 1, 1) > last }, '→');
	const heading = tag('h2', '', monthName.format(first));
	heading.setAttribute('aria-live', 'polite');
	const top = tag('div', 'ev-month-top');
	top.append(back, heading, ahead);
	const grid = tag('div', 'ev-month-grid');
	for (const name of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) grid.append(tag('span', 'ev-month-name', name));
	// From this week: the rows before it are over, and were three empty ones at Christmas.
	const monday = plus(today, -((today.getDay() + 6) % 7));
	const from = first < monday ? monday : first;
	for (let i = 0; i < (from.getDay() + 6) % 7; i += 1) grid.append(tag('span'));
	for (let day = from; day.getMonth() === first.getMonth(); day = plus(day, 1)) {
		const there = day < today ? [] : eventsOn(day).filter(matches);
		const holiday = holidays.get(iso(day));
		const cell = button({
			class: `ev-cell${+day === +today ? ' is-today' : ''}${holiday ? ' is-holiday' : ''}${state.day === iso(day) ? ' is-on' : ''}`,
			'data-cell': iso(day),
			'aria-pressed': String(state.day === iso(day)),
			disabled: !there.length,
		}, tag('b', '', String(day.getDate())), more(day, holiday, there.length));
		const total = tag('span', 'ev-cell-count', there.length ? String(there.length) : '');
		const names = tag('span', 'ev-cell-names');
		total.setAttribute('aria-hidden', 'true');
		names.setAttribute('aria-hidden', 'true');
		cell.append(total);
		// What starts that day before what is still running.
		const order = there.slice().sort((a, b) => (+b.starts === +day) - (+a.starts === +day));
		for (const event of order.slice(0, there.length > 3 ? 2 : 3)) {
			const name = tag('span', '', event.title);
			name.dataset.category = event.kind;
			names.append(name);
		}
		if (there.length > 3) names.append(tag('em', '', `+ ${there.length - 2} more`));
		cell.append(names);
		grid.append(cell);
	}
	month.replaceChildren(top, grid, tag('p', 'ev-month-key', 'Pick a day to see what is on. A green date is a public holiday.'));
	if (focused?.cell) $(`[data-cell="${focused.cell}"]`, month)?.focus({ preventScroll: true });
	if (focused?.step) $(`[data-step="${focused.step}"]`, month)?.focus({ preventScroll: true });
}

function views() {
	const buttons = $$('[data-view]');
	for (const node of buttons) {
		node.addEventListener('click', () => {
			const asMonth = node.dataset.view === 'month';
			press(buttons, (other) => other === node);
			$('[data-days-bar]').hidden = asMonth;
			month.hidden = !asMonth;
			if (asMonth) {
				const days = range();
				if (days) monthShown = new Date(days[0].getFullYear(), days[0].getMonth(), 1);
				drawMonth();
				if (!motionOff()) month.animate?.([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
			}
		});
	}
	month.addEventListener('click', (e) => {
		const step = e.target.closest('[data-step]');
		if (step) {
			monthShown = new Date(monthShown.getFullYear(), monthShown.getMonth() + Number(step.dataset.step), 1);
			return drawMonth();
		}
		const cell = e.target.closest('[data-cell]');
		if (!cell) return;
		state.day = state.day === cell.dataset.cell ? 'all' : cell.dataset.cell;
		apply();
		status.scrollIntoView({ block: 'center', behavior: motionOff() ? 'auto' : 'smooth' });
	});
}

// --- wiring ---------------------------------------------------------------------------------------

function filters() {
	const when = $('[data-when]');
	const counts = { all: events.length, today: eventsOn(today).length, tomorrow: eventsOn(plus(today, 1)).length };
	const [from, to] = weekend();
	counts.weekend = events.filter((event) => on(event, from, to)).length;
	// The night Nairobi plans hardest, while it is near.
	const eve = new Date(today.getFullYear(), 11, 31);
	if (daysUntil(eve) > 1 && daysUntil(eve) < 21 && eventsOn(eve).length) {
		when.append(button({ class: 'event-chip', 'data-day': iso(eve), 'aria-pressed': 'false' }, 'New Year’s Eve'));
		counts[iso(eve)] = eventsOn(eve).length;
	}
	for (const chip of $$('[data-day]', when)) {
		if (chip.dataset.day !== 'all') chip.append(tag('span', 'event-chip-count', String(counts[chip.dataset.day])));
		chip.disabled = !counts[chip.dataset.day];
		chip.addEventListener('click', () => { state.day = chip.dataset.day; apply(); });
	}
	for (const chip of $$('[data-filter]')) {
		const kind = chip.dataset.filter;
		chip.dataset.label = chip.textContent.trim();
		if (kind !== 'all') {
			const n = [...events, ...yearly].filter((event) => event.kind === kind).length;
			if (!n) { chip.remove(); continue; }
			chip.append(tag('span', 'event-chip-count', String(n)));
		}
		chip.addEventListener('click', () => { state.kind = kind; apply(); });
	}
	let wait = 0;
	$('[data-search]').addEventListener('input', (e) => {
		clearTimeout(wait);
		wait = setTimeout(() => { state.words = e.target.value.trim().toLowerCase(); apply(); }, 140);
	});
}

/** Cards further down come up as they are reached. Never hidden first, so nothing depends on it. */
function rise() {
	if (motionOff() || !('IntersectionObserver' in window) || !Element.prototype.animate) return;
	// The first report on a card says where it started. One already on screen is
	// left alone; asking each for its place instead laid out the whole page.
	const below = new WeakSet();
	const watch = new IntersectionObserver((entries) => {
		let n = 0;
		for (const entry of entries) {
			if (!entry.isIntersecting) { below.add(entry.target); continue; }
			watch.unobserve(entry.target);
			if (!below.has(entry.target)) continue;
			entry.target.animate([{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: (n++ % 4) * 60, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
		}
	});
	for (const card of $$('.event')) watch.observe(card);
}

stage();
if (strip) {
	days();
	filters();
	views();
	apply({ still: true });
	rise();
}
