/**
 * The event cards, enhanced, on /events and in the home page's "Coming up".
 *
 * 1. Re-check expiry against the reader's clock. This is a static site: the
 *    build dropped everything that had finished on the day it ran, and from
 *    then on that judgement ages. Every card carries its own ISO dates, so the
 *    browser can settle it locally with no network and no API.
 *
 * 2. Say how far away each date is - "Tomorrow", "This Sunday", "In 3 weeks" -
 *    which a static page cannot.
 *
 * 3. Add to calendar (calendar-sheet.mjs) and the event's own sheet
 *    (event-sheet.mjs), both fetched after the page.
 *
 * With no JavaScript the page is already correct as at the last build, and
 * everything the sheet would show is under each card. What only /events has -
 * the banner, the days, the filters, the month - is events-page.mjs.
 */

/** Today at midnight, so an event finishing today still counts as on. */
export function startOfToday() {
	const now = new Date();
	return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Parse `2026-09-21` as a LOCAL date.
 *
 * `new Date('2026-09-21')` parses as UTC, which in a timezone behind UTC
 * lands on the 20th and expires an event a day early for a reader in a
 * timezone behind UTC - someone planning a Nairobi trip from New York, say.
 */
export function parseISO(value) {
	const [year, month, day] = value.split('-').map(Number);
	return new Date(year, month - 1, day);
}

const DAY = 24 * 60 * 60 * 1000;

/** Whole days from today to a date, by calendar day rather than by hours. */
export function daysUntil(date) {
	return Math.round((date - startOfToday()) / DAY);
}

export const motionOff = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * "Today", "Tomorrow", "This Saturday", "In 9 days", "In 3 weeks", "In 4 months".
 * A multi-day event says where in its run it is - "Starts today", "On now",
 * "Last day today" - so two of them on the same day never read differently
 * for the same reason; a one-day event is "Today".
 */
export function relativeLabel(starts, ends) {
	const days = daysUntil(starts);
	const multi = ends && daysUntil(ends) > days;
	if (days <= 0 && multi) {
		if (daysUntil(ends) === 0) return 'Last day today';
		return days === 0 ? 'Starts today' : 'On now';
	}
	if (days <= 0) return 'Today';
	if (days === 1) return 'Tomorrow';
	if (days < 7) {
		return `This ${starts.toLocaleDateString('en-GB', { weekday: 'long' })}`;
	}
	if (days < 14) return `In ${days} days`;
	if (days < 60) return `In ${Math.round(days / 7)} weeks`;
	return `In ${Math.round(days / 30.4)} months`;
}

export const span = (card) => ({
	starts: parseISO(card.dataset.starts),
	ends: parseISO(card.dataset.ends || card.dataset.starts),
});

/** Drop anything that finished before today, whatever the build thought. */
function removeExpired() {
	const today = startOfToday();
	let removed = 0;
	for (const card of document.querySelectorAll('.event[data-starts]')) {
		if (span(card).ends < today) {
			card.remove();
			removed += 1;
		}
	}
	return removed;
}

function labelDates() {
	for (const card of document.querySelectorAll('.event[data-starts]:not(.event-holiday)')) {
		const { starts, ends } = span(card);
		const pill = document.createElement('span');
		pill.className = 'event-relative';
		if (daysUntil(starts) < 7) pill.classList.add('is-soon');
		pill.textContent = relativeLabel(starts, ends);
		if (daysUntil(starts) <= 0) pill.classList.add('is-now');
		card.querySelector('.event-pic')?.append(pill);
	}
}

// --- add to calendar ---------------------------------------------------------------

/*
 * The sheet that asks which calendar and says what happened is its own module,
 * calendar-sheet.mjs, fetched once the page has settled rather than with it:
 * most readers never press Add. A remembered calendar opens straight from the
 * tap, which a pop-up blocker allows only while the tap is fresh - so the
 * module is held once loaded and used without waiting whenever it can be.
 */
let calendarModule = null;
let calendarLoading = null;
const loadCalendar = () => (calendarLoading ||= import('/js/components/calendar-sheet.mjs').then((m) => (calendarModule = m)));

export function addToCalendar(card, button) {
	if (calendarModule) calendarModule.openEvent(card, button);
	else loadCalendar().then((m) => m.openEvent(card, button));
}

function wireCalendar() {
	const buttons = [...document.querySelectorAll('[data-event-calendar]')];
	const all = document.querySelector('[data-calendar-all]');
	if (!buttons.length && !all) return;
	for (const button of buttons) {
		const card = button.closest('.event');
		if (!card?.dataset.starts) continue;
		button.hidden = false;
		button.setAttribute('aria-label', `Add ${card.dataset.title} to your calendar`);
		button.setAttribute('aria-haspopup', 'dialog');
		button.addEventListener('click', () => addToCalendar(card, button));
	}
	if (all) {
		// A plain link to the feed without scripting; the sheet with it.
		all.addEventListener('click', (e) => {
			e.preventDefault();
			if (calendarModule) calendarModule.openAll(all);
			else loadCalendar().then((m) => m.openAll(all));
		});
	}
	const ready = () => loadCalendar().then((m) => {
		m.markButtons();
		// /events#calendar, from the home page: open the subscribe sheet.
		if (all && location.hash === '#calendar') m.openAll(all);
	});
	if (document.readyState === 'complete') setTimeout(ready, 0);
	else addEventListener('load', ready, { once: true });
}

// --- the event's own sheet -----------------------------------------------------------

const loadEvent = () => import('/js/components/event-sheet.mjs');

/** Open an event by its id. Its link is its id, so Back closes it and it can be sent. */
export function openEventSheet(id, opener) {
	const card = document.getElementById(id);
	if (!card?.classList.contains('event')) return;
	loadEvent().then((m) => m.open(card, opener));
}

function wireSheets() {
	document.addEventListener('click', (e) => {
		// A new tab, a new window: leave the link to do what it was asked.
		if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		const link = e.target.closest('a.event-open, a[data-open]');
		// The pages under /events are pages: a card there opens the event's own.
		if (!link || link.closest('[data-event-links="page"]')) return;
		const id = link.dataset.open || link.closest('.event')?.id;
		if (!id) return;
		e.preventDefault();
		openEventSheet(id, link);
	});
	// Arriving on a link somebody sent.
	const asked = decodeURIComponent(location.hash.slice(1));
	if (asked && document.getElementById(asked)?.classList.contains('event')) openEventSheet(asked);
}

const removed = removeExpired();
if (removed) {
	// Worth saying out loud: it means the deploy is behind, and the page is
	// carrying the difference rather than the reader.
	console.info(`Events: hid ${removed} listing(s) that ended before today.`);
}

labelDates();
wireCalendar();
wireSheets();
