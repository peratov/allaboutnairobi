/**
 * Add to calendar, as a sheet that asks which calendar and says what happened.
 *
 * Until 2026-12 the card's button downloaded a .ics file and did nothing else.
 * That failed most readers without a word: Android has no app that opens a
 * calendar file from Downloads (Google Calendar imports one only on a
 * computer), the browsers inside Facebook and Instagram ignore downloads
 * altogether, and nothing on the page changed, so a reader tapped again or
 * gave up. Now a tap opens this sheet:
 *
 *   - the event, so the reader sees what is being added;
 *   - Google Calendar, a phone or Apple calendar (the file), and Outlook,
 *     ordered by device. Google and Outlook open their own "new event" page
 *     already filled in, which works on Android and inside other apps; the
 *     file opens straight into "Add to Calendar" on an iPhone;
 *   - after a choice, what happened and the one step left. No calendar tells
 *     a web page whether the reader pressed Save, so the sheet never claims
 *     the event is in the calendar - it says what to press;
 *   - the card's button then reads "Added" on this device, and a second tap
 *     says so before adding it again.
 *
 * openAll() is the other sheet: subscribe to every event at once, through the
 * feeds renderers/calendar_feed.py writes. Subscribing rather than
 * downloading, so the reader's calendar keeps itself up to date.
 *
 * Every option is a real link, not window.open(): a pop-up blocker cannot
 * stop a link, and inside an app's browser a link is the one thing that
 * reliably opens. The click is let through and the sheet moves on beside it.
 *
 * Kept on this device as `aan:calendar`: the calendar chosen when "use it
 * next time" is ticked, which events were sent to a calendar and when, and
 * the subscription. Nothing is sent but a count of which option was used
 * (kind "calendar" to /api/prompts), with nothing about the reader.
 */

const KEY = 'aan:calendar';

function load() {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
		return { pref: saved.pref || null, added: saved.added || {}, sub: saved.sub || null };
	} catch {
		return { pref: null, added: {}, sub: null };
	}
}

function save(state) {
	try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: it just will not remember */ }
}

// --- the device -----------------------------------------------------------------------

const ua = navigator.userAgent || '';
const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(ua);
// The browsers inside other apps, where a download goes nowhere. WhatsApp
// opens links in the phone's own browser (Chrome's custom tabs, Safari's
// view), so it is not one of them.
const inApp = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Snapchat|musical_ly|TikTok|Line\/|LinkedInApp|; wv\)/.test(ua);
const platform = isIOS ? 'ios' : isAndroid ? 'android' : /Mobi/i.test(ua) ? 'other' : 'desktop';

function report(action) {
	const body = JSON.stringify({ kind: 'calendar', action, platform, inapp: inApp });
	try {
		if (navigator.sendBeacon?.('/api/prompts?r=report', new Blob([body], { type: 'application/json' }))) return;
	} catch { /* fall back to fetch */ }
	fetch('/api/prompts?r=report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

// --- dates ------------------------------------------------------------------------------

/** `YYYY-MM-DD` as a local date. Not new Date(string), which reads it as UTC. */
function parseISO(value) {
	const [y, m, d] = value.split('-').map(Number);
	return new Date(y, m - 1, d);
}
const pad = (n) => String(n).padStart(2, '0');
const compact = (date) => `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
const dashed = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const dayAfter = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);

const long = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const short = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const plain = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });

function when(event) {
	if (+event.starts === +event.ends) return long.format(event.starts);
	return `${short.format(event.starts)} to ${short.format(event.ends)} ${event.ends.getFullYear()}`;
}

// --- the event, from its card ------------------------------------------------------------------

function fromCard(card) {
	const starts = parseISO(card.dataset.starts);
	const ends = parseISO(card.dataset.ends || card.dataset.starts);
	const title = card.dataset.title;
	const slug = title.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
	return {
		title,
		starts,
		ends,
		slug,
		// The build gives every card its uid; the fallback is the same spelling.
		uid: card.dataset.uid || `${slug}-${card.dataset.starts}@allaboutnairobi.com`,
		place: card.dataset.place || '',
		url: card.dataset.url || '',
		time: card.dataset.time || '',
		organiser: card.dataset.organiser || '',
		page: card.dataset.page || '/events',
		description: card.querySelector('.event-description')?.textContent.trim().replace(/\s+/g, ' ') || '',
	};
}

function details(event, max = Infinity) {
	const parts = [];
	if (event.description) parts.push(event.description.length > max ? `${event.description.slice(0, max - 1)}…` : event.description);
	if (event.time) parts.push(`Time: ${event.time}`);
	if (event.organiser) parts.push(`Organiser: ${event.organiser}`);
	if (event.url) parts.push(`More: ${event.url}`);
	parts.push(`Check the organiser's own page before travelling: dates in Nairobi move. ${location.origin}${event.page}`);
	return parts.join('\n\n');
}

// --- the three ways in ---------------------------------------------------------------------

function googleLink(event) {
	const url = new URL('https://calendar.google.com/calendar/render');
	url.searchParams.set('action', 'TEMPLATE');
	url.searchParams.set('text', event.title);
	url.searchParams.set('dates', `${compact(event.starts)}/${compact(dayAfter(event.ends))}`);
	url.searchParams.set('details', details(event, 600));
	if (event.place) url.searchParams.set('location', event.place);
	return url.href;
}

function outlookLink(event) {
	const url = new URL('https://outlook.live.com/calendar/0/action/compose');
	url.searchParams.set('rru', 'addevent');
	url.searchParams.set('path', '/calendar/action/compose');
	url.searchParams.set('allday', 'true');
	url.searchParams.set('subject', event.title);
	url.searchParams.set('startdt', dashed(event.starts));
	url.searchParams.set('enddt', dashed(dayAfter(event.ends)));
	url.searchParams.set('body', details(event, 600));
	if (event.place) url.searchParams.set('location', event.place);
	return url.href;
}

/** Escape a value for an iCalendar text property (RFC 5545 3.3.11). */
function icsText(value) {
	return String(value).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold at 75 octets, never inside a character (an accented letter is two bytes). */
function fold(line) {
	const encoder = new TextEncoder();
	const out = [];
	let current = '';
	let size = 0;
	for (const char of line) {
		const width = encoder.encode(char).length;
		if (size + width > (out.length ? 74 : 75)) {
			out.push(current);
			current = '';
			size = 0;
		}
		current += char;
		size += width;
	}
	out.push(current);
	return out.join('\r\n ');
}

function icsFile(event) {
	const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//All About Nairobi//Events//EN',
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		'BEGIN:VEVENT',
		`UID:${event.uid}`,
		`DTSTAMP:${stamp}`,
		`DTSTART;VALUE=DATE:${compact(event.starts)}`,
		`DTEND;VALUE=DATE:${compact(dayAfter(event.ends))}`,
		`SUMMARY:${icsText(event.title)}`,
		event.place ? `LOCATION:${icsText(event.place)}` : null,
		`DESCRIPTION:${icsText(details(event))}`,
		event.url ? `URL:${event.url}` : null,
		'TRANSP:TRANSPARENT',
		// A reminder at 9am the day before: all-day events start at midnight,
		// so fifteen hours before it.
		'BEGIN:VALARM',
		'ACTION:DISPLAY',
		`DESCRIPTION:${icsText(`Tomorrow: ${event.title}`)}`,
		'TRIGGER:-PT15H',
		'END:VALARM',
		'END:VEVENT',
		'END:VCALENDAR',
	].filter(Boolean);
	return new Blob([lines.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
}

// --- the sheet ------------------------------------------------------------------------------

const ICONS = {
	google: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M10 13.2h4l-2.6 4.3"/></svg>',
	file: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3M9 8.5h6M9 11.5h6"/></svg>',
	outlook: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7.5l9 6 9-6"/></svg>',
	copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
	download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/></svg>',
	apple: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M9 15h6"/></svg>',
	done: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>',
	close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};

function el(tag, attrs = {}, children = []) {
	const node = document.createElement(tag);
	for (const [key, value] of Object.entries(attrs)) {
		if (value == null || value === false) continue;
		if (key === 'text') node.textContent = value;
		else if (key === 'html') node.innerHTML = value; // only ever ICONS, written above
		else node.setAttribute(key, value === true ? '' : value);
	}
	for (const child of [].concat(children)) if (child) node.append(child);
	return node;
}

let dialog = null;
let returnTo = null;

function sheet() {
	if (dialog) return dialog;
	dialog = el('dialog', { class: 'cal-sheet', 'aria-labelledby': 'cal-sheet-title' });
	dialog.addEventListener('click', (e) => {
		// A tap on the dimmed page closes it: this sheet asks nothing of anyone.
		if (e.target === dialog) close();
	});
	dialog.addEventListener('close', () => {
		document.documentElement.classList.remove('cal-locked');
		returnTo?.focus?.();
		returnTo = null;
	});
	document.body.append(dialog);
	return dialog;
}

function close() {
	if (!dialog?.open) return;
	dialog.classList.remove('is-open');
	const done = () => dialog.open && dialog.close();
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) done();
	else setTimeout(done, 180);
}

function show(content, opener) {
	const d = sheet();
	// Where focus goes back to when it closes: what opened it, not anything
	// inside it, which a second step replaces.
	if (!d.open) returnTo = opener || document.activeElement;
	d.replaceChildren(
		el('div', { class: 'cal-sheet-grip', 'aria-hidden': 'true' }),
		el('button', { type: 'button', class: 'cal-sheet-close', 'aria-label': 'Close', html: ICONS.close }),
		el('div', { class: 'cal-sheet-body' }, content),
	);
	d.querySelector('.cal-sheet-close').addEventListener('click', close);
	if (!d.open) {
		d.showModal();
		document.documentElement.classList.add('cal-locked');
		// Two frames, so the closed state paints and the slide is seen; and a
		// timer, because a tab that is not painting never gets a frame.
		const open = () => d.classList.add('is-open');
		requestAnimationFrame(() => requestAnimationFrame(open));
		setTimeout(open, 60);
	}
	d.querySelector('[data-cal-focus]')?.focus();
}

/** One choice, as a full-width row that is a real link. */
function option({ id, label, hint, href, download, sameTab, icon, usual, onPick }) {
	const away = !download && !sameTab;
	const row = el('a', {
		class: `cal-option${usual ? ' is-usual' : ''}`,
		href,
		download,
		target: away ? '_blank' : null,
		rel: away ? 'noopener' : null,
		'data-cal-option': id,
	}, [
		el('span', { class: 'cal-option-icon', html: ICONS[icon || id] }),
		el('span', { class: 'cal-option-words' }, [
			el('span', { class: 'cal-option-label', text: label }),
			usual ? el('span', { class: 'cal-option-usual', text: 'Your usual' }) : null,
			hint ? el('span', { class: 'cal-option-hint', text: hint }) : null,
		]),
	]);
	row.addEventListener('click', (e) => onPick(e, row));
	return row;
}

function inAppNote() {
	if (!inApp) return null;
	return el('p', { class: 'cal-note is-warning' }, [
		el('strong', { text: 'You are in another app\'s browser. ' }),
		'Downloads often do nothing here. Google Calendar and Outlook still work - or open this page in Chrome or Safari from the menu (⋮ or ···).',
	]);
}

// --- one event ------------------------------------------------------------------------------

const EVENT_LABELS = {
	google: ['Google Calendar', 'Opens Google Calendar with the event filled in'],
	file: isIOS
		? ['iPhone or iPad calendar', 'Opens "Add to Calendar", with a reminder the day before']
		: isAndroid
			? ['Calendar file (.ics)', 'For Samsung Calendar and other apps that open one']
			: ['Apple Calendar or Outlook app', 'A calendar file to open, with a reminder the day before'],
	outlook: ['Outlook.com', 'Opens Outlook in the browser with the event filled in'],
};
const EVENT_ORDER = isIOS ? ['file', 'google', 'outlook'] : isAndroid ? ['google', 'file', 'outlook'] : ['google', 'file', 'outlook'];

function eventDone(event, how, card) {
	const steps = {
		google: ['Google Calendar opened in a new tab', 'Check the date there and tap Save. Then come back to this tab.'],
		outlook: ['Outlook opened in a new tab', 'Check the date there and select Save. Then come back to this tab.'],
		file: isIOS
			? ['The calendar file is open', 'Tap Add to Calendar (or Add All) at the top of the screen that opened. If Safari asked about a download instead, tap Download, then open the file from the downloads arrow.']
			: isAndroid
				? ['The calendar file downloaded', `Open ${event.slug}.ics from the notification or your Downloads, and choose your calendar app. If nothing offers to open it, use Google Calendar instead.`]
				: ['The calendar file downloaded', `Open ${event.slug}.ics from your downloads, and your calendar app adds the event.`],
	};
	const [head, text] = steps[how];
	show([
		el('div', { class: 'cal-done' }, [
			el('span', { class: 'cal-done-icon', html: ICONS.done }),
			el('h2', { id: 'cal-sheet-title', class: 'cal-sheet-title', text: head }),
			el('p', { class: 'cal-done-event', text: `${event.title} · ${when(event)}` }),
			el('p', { class: 'cal-done-step', text }),
			how === 'file' ? null : el('p', { class: 'cal-note' }, [
				'Nothing opened? ',
				el('a', { href: how === 'google' ? googleLink(event) : outlookLink(event), target: '_blank', rel: 'noopener', text: `Open ${how === 'google' ? 'Google Calendar' : 'Outlook'} here` }),
				'.',
			]),
			el('p', { class: 'cal-note', text: 'Dates in Nairobi move. The organiser\'s own page has the last word.' }),
		]),
		el('div', { class: 'cal-actions' }, [
			el('button', { type: 'button', class: 'cal-button is-primary', 'data-cal-focus': true, 'data-cal-close': true, text: 'Done' }),
			// On Android the file is the likeliest to go nowhere, so the way out
			// is Google itself, one tap, not another list.
			how === 'file' && isAndroid
				? el('a', { class: 'cal-button', href: googleLink(event), target: '_blank', rel: 'noopener', 'data-cal-google': true, text: 'Use Google Calendar instead' })
				: el('button', { type: 'button', class: 'cal-button', 'data-cal-other': true, text: 'Use another calendar' }),
		]),
	]);
	dialog.querySelector('[data-cal-close]').addEventListener('click', close);
	dialog.querySelector('[data-cal-google]')?.addEventListener('click', () => picked(event, card, 'google', false));
	dialog.querySelector('[data-cal-other]')?.addEventListener('click', () => {
		const state = load();
		state.pref = null;
		save(state);
		openEvent(card, returnTo, { choose: true });
	});
}

function picked(event, card, how, remember) {
	const state = load();
	state.added[event.uid] = dashed(new Date());
	if (remember) state.pref = how;
	save(state);
	report(how);
	markButtons();
	// The link opens in the click's own turn; the sheet changes beside it.
	setTimeout(() => eventDone(event, how, card), 0);
}

/**
 * The sheet for one card. With a calendar remembered, it goes straight there
 * - still inside the tap, so nothing blocks it - and shows what happened.
 */
export function openEvent(card, opener, { choose = false } = {}) {
	const event = fromCard(card);
	const state = load();
	const fileUrl = URL.createObjectURL(icsFile(event));
	setTimeout(() => URL.revokeObjectURL(fileUrl), 10 * 60 * 1000);
	const hrefs = { google: googleLink(event), outlook: outlookLink(event), file: fileUrl };

	// Not for an event already added: that tap is a question, and the sheet
	// says when it was added before anything makes a second copy.
	if (state.pref && hrefs[state.pref] && !choose && !state.added[event.uid]) {
		// A link clicked inside the reader's own tap, which a pop-up blocker
		// lets through; the sheet that follows has a link of its own in case.
		report('open');
		const file = state.pref === 'file';
		const link = el('a', { href: hrefs[state.pref], download: file ? `${event.slug}.ics` : null, target: file ? null : '_blank', rel: 'noopener' });
		document.body.append(link);
		link.click();
		link.remove();
		show([], opener);
		picked(event, card, state.pref, false);
		return;
	}

	report('open');
	const before = state.added[event.uid];
	const remember = el('input', { type: 'checkbox', id: 'cal-remember' });
	const options = EVENT_ORDER
		.filter((id) => !(inApp && id === 'file' && !isIOS))
		.map((id) => option({
			id,
			label: EVENT_LABELS[id][0],
			hint: EVENT_LABELS[id][1],
			href: hrefs[id],
			download: id === 'file' ? `${event.slug}.ics` : null,
			usual: state.pref === id,
			onPick: () => picked(event, card, id, remember.checked),
		}));

	show([
		el('h2', { id: 'cal-sheet-title', class: 'cal-sheet-title', text: 'Add to your calendar' }),
		el('div', { class: 'cal-event' }, [
			el('p', { class: 'cal-event-title', text: event.title }),
			el('p', { class: 'cal-event-when', text: when(event) + (event.time ? ` · ${event.time}` : '') }),
			event.place ? el('p', { class: 'cal-event-where', text: event.place }) : null,
		]),
		before
			? el('p', { class: 'cal-note is-done' }, [
				el('strong', { text: `You added this on ${plain.format(parseISO(before))}. ` }),
				'Adding it again from the calendar file updates that entry; Google and Outlook would make a second copy.',
			])
			: null,
		inAppNote(),
		el('div', { class: 'cal-options', role: 'list' }, options.map((o) => el('div', { role: 'listitem' }, o))),
		el('label', { class: 'cal-remember', for: 'cal-remember' }, [remember, ' Use this calendar next time']),
		el('div', { class: 'cal-actions' }, [
			el('button', { type: 'button', class: 'cal-button', 'data-cal-close': true, text: 'Cancel' }),
		]),
	], opener);
	dialog.querySelector('[data-cal-close]').addEventListener('click', close);
	dialog.querySelector('[data-cal-option]')?.focus();
}

// --- every event ----------------------------------------------------------------------------

function feeds(root) {
	const holidays = root.querySelector('#cal-holidays')?.checked;
	const https = holidays ? feedConfig.withHolidays : feedConfig.events;
	return {
		https,
		webcal: https.replace(/^https?:/, 'webcal:'),
		local: new URL(https).pathname,
		name: holidays ? 'Nairobi events and holidays' : 'Nairobi events',
	};
}

let feedConfig = null;

const ALL_ORDER = isIOS ? ['apple', 'google', 'outlook', 'copy', 'download'] : isAndroid ? ['google', 'outlook', 'copy', 'download', 'apple'] : ['google', 'apple', 'outlook', 'copy', 'download'];

function allDone(how, name, { address, copied = true } = {}) {
	const steps = {
		google: ['Google Calendar opened in a new tab', 'Choose Add there. On a phone, if Google Calendar opens without asking, do this once on a computer - the calendar then shows on your phone too.'],
		apple: ['Your device is asking to subscribe', 'Tap Subscribe, then Add (or Done). On a Mac, Calendar opens and asks the same.'],
		outlook: ['Outlook opened in a new tab', 'Check the name and select Import there. It can take a few hours for the first events to show.'],
		copy: copied
			? ['The address is copied', 'Paste it into your calendar app where it says "Subscribe", "Add by URL" or "From URL".']
			: ['Copy the address below', 'This browser would not copy it for you. Hold on the address to select it, copy it, and paste it into your calendar app where it says "Subscribe" or "From URL".'],
		download: ['The calendar file downloaded', 'Open it to add every event on the list today. It will not update: subscribe instead to keep up.'],
	};
	const [head, text] = steps[how];
	show([
		el('div', { class: 'cal-done' }, [
			el('span', { class: 'cal-done-icon', html: ICONS.done }),
			el('h2', { id: 'cal-sheet-title', class: 'cal-sheet-title', text: head }),
			el('p', { class: 'cal-done-event', text: name }),
			el('p', { class: 'cal-done-step', text }),
			how === 'copy' ? el('input', { class: 'cal-address', type: 'text', readonly: true, value: address, 'aria-label': 'The calendar\'s address' }) : null,
			how === 'download' ? null : el('p', { class: 'cal-note', text: 'New events appear by themselves, usually within a day of being listed here. To stop, remove the calendar in your calendar app.' }),
		]),
		el('div', { class: 'cal-actions' }, [
			el('button', { type: 'button', class: 'cal-button is-primary', 'data-cal-focus': true, 'data-cal-close': true, text: 'Done' }),
			el('button', { type: 'button', class: 'cal-button', 'data-cal-back': true, text: 'Use another calendar' }),
		]),
	]);
	dialog.querySelector('[data-cal-close]').addEventListener('click', close);
	dialog.querySelector('[data-cal-back]').addEventListener('click', () => openAll(returnTo));
}

export function openAll(opener) {
	const bar = document.querySelector('[data-calendar-all]');
	feedConfig ||= {
		events: bar?.dataset.feed || `${location.origin}/calendar/events.ics`,
		withHolidays: bar?.dataset.feedHolidays || `${location.origin}/calendar/events-and-holidays.ics`,
	};
	report('all-open');
	const state = load();
	const holidays = el('input', { type: 'checkbox', id: 'cal-holidays' });
	const labels = {
		google: ['Google Calendar', 'Android phones and Gmail'],
		apple: ['iPhone, iPad or Mac', 'Subscribes in Apple Calendar'],
		outlook: ['Outlook', 'Outlook.com and Outlook with a Microsoft account'],
		copy: ['Copy the calendar\'s address', 'For any other calendar app that can subscribe by URL'],
		download: ['Download today\'s list as one file', 'A one-off copy - it will not update'],
	};
	const list = el('div', { class: 'cal-options', role: 'list' });

	const draw = () => {
		const f = feeds(dialog);
		const hrefs = {
			google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(f.webcal)}`,
			apple: f.webcal,
			outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(f.https)}&name=${encodeURIComponent(f.name)}`,
			copy: f.https,
			download: f.local,
		};
		list.replaceChildren(...ALL_ORDER
			.filter((id) => !(inApp && id === 'download'))
			.map((id) => el('div', { role: 'listitem' }, option({
				id,
				icon: id,
				label: labels[id][0],
				hint: labels[id][1],
				href: hrefs[id],
				download: id === 'download' ? (f.name === 'Nairobi events' ? 'nairobi-events.ics' : 'nairobi-events-and-holidays.ics') : null,
				// webcal: hands over to the calendar app; a new tab would be left blank.
				sameTab: id === 'apple',
				usual: state.sub?.how === id,
				onPick: async (e) => {
					let copied = true;
					if (id === 'copy') {
						e.preventDefault();
						try { await navigator.clipboard.writeText(f.https); } catch { copied = false; }
					}
					const s = load();
					if (id !== 'download' && id !== 'copy') s.sub = { how: id, on: dashed(new Date()), holidays: f.name !== 'Nairobi events' };
					save(s);
					report(`all-${id}`);
					setTimeout(() => allDone(id, f.name, { address: f.https, copied }), 0);
				},
			}))));
	};

	show([
		el('h2', { id: 'cal-sheet-title', class: 'cal-sheet-title', text: 'Every event in your calendar' }),
		el('p', { class: 'cal-lede', text: 'Subscribe once. New events appear in your calendar by themselves and cancelled ones go - the list is updated every day. Nothing about you is sent to us.' }),
		state.sub
			? el('p', { class: 'cal-note is-done' }, [el('strong', { text: `You subscribed on ${plain.format(parseISO(state.sub.on))}. ` }), 'There is no need to again unless you removed it.'])
			: null,
		inAppNote(),
		el('label', { class: 'cal-remember', for: 'cal-holidays' }, [holidays, ' Include Kenya\'s public holidays']),
		list,
		el('div', { class: 'cal-actions' }, [
			el('button', { type: 'button', class: 'cal-button', 'data-cal-close': true, text: 'Cancel' }),
		]),
	], opener);
	draw();
	holidays.addEventListener('change', draw);
	dialog.querySelector('[data-cal-close]').addEventListener('click', close);
	dialog.querySelector('[data-cal-option]')?.focus();
}

// --- the buttons ----------------------------------------------------------------------------

/** "Added" on every card this device has sent to a calendar. */
export function markButtons() {
	const { added } = load();
	for (const button of document.querySelectorAll('[data-event-calendar]')) {
		const card = button.closest('.event');
		if (!card?.dataset.starts) continue;
		const uid = card.dataset.uid || '';
		const done = Boolean(added[uid]);
		button.classList.toggle('is-added', done);
		const word = button.querySelector('[data-event-calendar-word]');
		if (word) word.textContent = done ? 'Added' : 'Add';
		button.setAttribute('aria-label', done
			? `${card.dataset.title}: added to your calendar from this device. Add again`
			: `Add ${card.dataset.title} to your calendar`);
	}
}
