// Lost and found: what every page shares.
//
// The API wrapper, the vocabulary (categories, districts, limits - rendered
// into the page from the same JSON the server enforces), item cards, and form
// fields. Every input built here carries data-clarity-mask, because /terms
// promises Clarity cannot see what is typed, and a contact box is the last
// place to break that promise.

import { element } from '/js/utils/format.mjs';

export { element };

let vocabCache = null;

export function vocab() {
	if (!vocabCache) {
		const node = document.getElementById('lf-vocab');
		vocabCache = node ? JSON.parse(node.textContent) : { categories: [], placeKinds: [], districts: [], limits: {} };
	}
	return vocabCache;
}

export const categoryLabel = (id) => vocab().categories.find((c) => c.id === id)?.label || 'Something else';
// Short names, for chips and cards; the full label is the form's. A category
// the vocabulary adds later falls back to its label.
const SHORT = { phone: 'Phones', wallet: 'Wallets', documents: 'ID & papers', keys: 'Keys', bag: 'Bags', electronics: 'Electronics', jewellery: 'Jewellery', clothing: 'Clothes', glasses: 'Glasses', pet: 'Pets', child: 'Children’s', other: 'Other' };
export const categoryShort = (id) => SHORT[id] || categoryLabel(id);
export const districtName = (id) => vocab().districts.find((d) => d.id === id)?.name || '';
export const placeKindLabel = (id) => vocab().placeKinds.find((k) => k.id === id)?.label || '';

/** The private key a manage link, portal link or admin page carries in its #fragment. */
export function keyFromHash() {
	const match = /[#&]t=([A-Za-z0-9_-]+)/.exec(location.hash);
	return match ? match[1] : '';
}

export class ApiError extends Error {
	constructor(message, status, code) {
		super(message);
		this.status = status;
		this.code = code;
	}
}

export async function api(route, { params = {}, body, key } = {}) {
	const query = new URLSearchParams({ r: route, ...params });
	const headers = {};
	if (key) headers['X-LostFound-Key'] = key;
	if (body) headers['Content-Type'] = 'application/json';
	let response;
	try {
		response = await fetch(`/api/lost-found?${query}`, {
			method: body ? 'POST' : 'GET',
			headers,
			body: body ? JSON.stringify(body) : undefined,
			cache: 'no-store',
		});
	} catch {
		throw new ApiError('No connection. Check your data or wifi and try again.', 0, 'offline');
	}
	let payload = {};
	try { payload = await response.json(); } catch { /* not JSON: a 404 page, say */ }
	if (!response.ok) {
		throw new ApiError(payload.error || 'Something went wrong. Try again in a minute.', response.status, payload.code || (response.status === 404 ? 'route' : 'server'));
	}
	return payload;
}

/** Shown in place of a form while the owner has paused lost and found. */
export function pausedNotice(message) {
	return element('div', { class: 'lf-notice' }, [
		element('strong', { text: 'Lost and found is paused for now.' }),
		element('p', { text: message }),
	]);
}

/** The panel shown instead of a page that needs the service, when it cannot be reached. */
export function unavailable(error) {
	const notReady = error.code === 'not-configured' || error.code === 'route';
	return element('div', { class: 'lf-notice' }, [
		element('strong', { text: notReady ? 'Lost and found is opening soon.' : 'Lost and found could not load.' }),
		element('p', { text: notReady
			? 'The listings are not live yet. Check back shortly.'
			: error.message }),
	]);
}

// --- dates -----------------------------------------------------------------------

const DAY = 86400000;
const parseDay = (iso) => {
	const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
	return new Date(y, m - 1, d);
};

export function whenLabel(iso) {
	const today = new Date();
	const days = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - parseDay(iso)) / DAY);
	if (days <= 0) return 'today';
	if (days === 1) return 'yesterday';
	if (days < 7) return `${days} days ago`;
	return parseDay(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

// Listed well after it went missing: the list is newest listed first, so a
// card saying "Lost 24 Aug" near the top read as out of order, and as a
// listing past its sixty days. Saying when it was listed answers both.
const listedLate = (item) => Boolean(item.created_at && item.happened_on) && (Date.parse(item.created_at.slice(0, 10)) - Date.parse(item.happened_on)) / DAY > 7;

export const todayIso = () => {
	const d = new Date();
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// --- icons ----------------------------------------------------------------------------
//
// Line drawings on a 24-unit grid, stroked in currentColor, so a card, a chip
// or the admin can tint them. Inline, because the CSP allows no image host and
// a sprite file would be one more request for a dozen small shapes.

const PATHS = {
	phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18h2"/>',
	wallet: '<path d="M4 7.5h14a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 7.5 15 4.5v3"/><path d="M15.5 13.75h.01"/>',
	documents: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.8-1.6 5.2-1.6 6 0M14.5 10h3.5M14.5 13.5h2.5"/>',
	keys: '<circle cx="8" cy="15.5" r="4"/><path d="m11 12.5 9-9M16.5 7l2.5 2.5M14.5 9 17 11.5"/>',
	bag: '<rect x="4" y="7" width="16" height="13.5" rx="2"/><path d="M9 7V5.5a3 3 0 0 1 6 0V7M4 12h16"/>',
	electronics: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19.5h20"/>',
	jewellery: '<circle cx="12" cy="12" r="4.5"/><path d="m9 8 .8-4.5h4.4L15 8M9 16l.8 4.5h4.4L15 16M12 10v2l1.2 1"/>',
	clothing: '<path d="M8.5 3.5 3 6.5l2 4.5 3-1.2V20.5h8V9.8l3 1.2 2-4.5-5.5-3c-.3 1.7-1.8 2.8-3.5 2.8S8.8 5.2 8.5 3.5z"/>',
	glasses: '<circle cx="6.5" cy="14" r="3.5"/><circle cx="17.5" cy="14" r="3.5"/><path d="M10 14h4M3.2 13 5 7.5M20.8 13 19 7.5"/>',
	pet: '<circle cx="5.5" cy="10.5" r="1.8"/><circle cx="9.5" cy="6" r="1.8"/><circle cx="14.5" cy="6" r="1.8"/><circle cx="18.5" cy="10.5" r="1.8"/><path d="M7.5 17.5c0-3.2 2.2-5.5 4.5-5.5s4.5 2.3 4.5 5.5c0 2.3-2.2 2.5-4.5 1.6-2.3.9-4.5.7-4.5-1.6z"/>',
	child: '<circle cx="9" cy="8.5" r="5"/><path d="m12.6 12 6.4 6.4M17 21l4-4M6.5 8.5h.01M11.5 8.5h.01"/>',
	other: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.6M12 17h.01"/>',
	pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
	calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
	building: '<path d="M4 21V5.5l8-2.5v18M12 9h8v12M3 21h18M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2"/>',
	shield: '<path d="m12 3 8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>',
	eye: '<path d="M3 3l18 18M10.6 6.1A9 9 0 0 1 12 6c5 0 9 6 9 6a16 16 0 0 1-2.4 3M6.6 6.6C4.2 8.1 3 12 3 12s4 6 9 6a9 9 0 0 0 4.4-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
	hash: '<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>',
	cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/>',
	clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
	search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
	link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
	message: '<path d="M4 5h16v11H9l-5 4z"/>',
	flag: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',
	check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
	whatsapp: '<path d="M4 20l1.3-4A8 8 0 1 1 8.2 19z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.4-2-1-.9.8a4 4 0 0 1-2.2-2.2l.8-.9-1-2z"/>',
	printer: '<path d="M7 9V3.5h10V9M7 17H4.5v-6.5A1.5 1.5 0 0 1 6 9h12a1.5 1.5 0 0 1 1.5 1.5V17H17"/><rect x="7" y="14" width="10" height="7"/>',
	share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4M8.2 13.2l7.6 4"/>',
	lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5v-3a4 4 0 0 1 8 0v3"/>',
	globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.5 5.7 3.5 9s-1 6.3-3.5 9c-2.5-2.7-3.5-5.7-3.5-9s1-6.3 3.5-9z"/>',
	// Kinds of place, for the places' own marks.
	'place-mall': '<path d="M5 8h14l-1 12.5H6z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/>',
	'place-transport': '<rect x="4" y="3.5" width="16" height="14" rx="2.5"/><path d="M4 11h16M8 21v-3.5M16 21v-3.5M7.5 14.5h.01M16.5 14.5h.01"/>',
	'place-market': '<path d="M3 9.5 5 4h14l2 5.5M3 9.5a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M5 12.5v8h14v-8M10 20.5v-5h4v5"/>',
	'place-hospital': '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M12 8v8M8 12h8"/>',
	'place-school': '<path d="M2.5 9 12 4.5 21.5 9 12 13.5z"/><path d="M6.5 11v4.5c0 1.5 2.5 3 5.5 3s5.5-1.5 5.5-3V11M21.5 9v5"/>',
	'place-worship': '<path d="M4 21V11l8-6 8 6v10M3 21h18M10 21v-5a2 2 0 0 1 4 0v5M12 5V2.5"/>',
	'place-venue': '<path d="M7 3v5a2 2 0 0 0 4 0V3M9 10v11M16.5 3C14.9 4 14 6 14 9h3v12"/>',
	'place-office': '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2M3 12.5h18"/>',
	'place-other': '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
};

/** A kind of place's mark: a bag for a mall, a bus for a station, and so on. */
export const placeIcon = (kind, cls = '') => icon(PATHS[`place-${kind}`] ? `place-${kind}` : 'building', cls);

/** An icon by name, or a category's icon by its id. Decorative: aria-hidden. */
export function icon(name, cls = '') {
	const span = document.createElement('span');
	span.className = `lf-icon${cls ? ` ${cls}` : ''}`;
	span.setAttribute('aria-hidden', 'true');
	span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PATHS[name] || PATHS.other}</svg>`;
	return span;
}

// The constituency's name on its own.
export const districtShort = (id) => districtName(id);

// --- items ----------------------------------------------------------------------------

export function kindBadge(kind) {
	return element('span', { class: `lf-kind lf-kind-${kind}`, text: kind === 'lost' ? 'Lost' : 'Found' });
}

const STATUS = { returned: 'Back with its owner', closed: 'Closed', hidden: 'Taken down' };

/** One listing as a card linking to its detail. */
export function itemCard(item, { href, atPlace = false } = {}) {
	// A place's item says where it is waiting, which is the thing to know.
	// On the place's own page, where in the building is the useful part.
	const spot = item.place && !atPlace ? `Held at ${item.place.name}` : item.place_text;
	const area = districtShort(item.district);
	const where = [spot, area && !String(spot || '').includes(area) ? area : ''].filter(Boolean).join(' · ');
	const verb = item.kind === 'lost' ? 'Lost' : 'Found';
	return element('a', {
		class: `lf-card lf-card-${item.kind}${item.status !== 'open' ? ' is-done' : ''}`,
		href: href || `/lost-and-found#item=${item.ref}`,
	}, [
		element('span', { class: 'lf-card-art' }, [icon(item.category)]),
		element('span', { class: 'lf-card-body' }, [
			element('span', { class: 'lf-card-top' }, [
				kindBadge(item.kind),
				element('span', { class: 'lf-card-cat', text: categoryShort(item.category) }),
			]),
			element('strong', { class: 'lf-card-title', text: item.title }),
			element('span', { class: `lf-card-line${item.place && !atPlace ? ' is-held' : ''}` }, [icon(item.place && !atPlace ? 'building' : 'pin'), element('span', { text: where })]),
			element('span', { class: 'lf-card-foot' }, [
				element('span', { class: 'lf-card-when' }, [icon('clock'), element('span', { text: `${verb} ${whenLabel(item.happened_on)}${listedLate(item) ? ` · listed ${whenLabel(item.created_at.slice(0, 10))}` : ''}` })]),
				item.status !== 'open' ? element('span', { class: 'lf-card-status', text: STATUS[item.status] || item.status }) : null,
			]),
		]),
	]);
}

// --- form fields ----------------------------------------------------------------------------

let uidCounter = 0;
const uid = (name) => `lf-${name}-${++uidCounter}`;

/** A labelled input. Returns { node, input }. */
export function field({ name, label, hint, type = 'text', value = '', required, max, multiline, inputmode, autocomplete, placeholder }) {
	const id = uid(name);
	const input = element(multiline ? 'textarea' : 'input', {
		id, name,
		...(multiline ? { rows: '4' } : { type }),
		...(required ? { required: '' } : {}),
		...(max ? { maxlength: String(max) } : {}),
		...(inputmode ? { inputmode } : {}),
		...(autocomplete ? { autocomplete } : {}),
		...(placeholder ? { placeholder } : {}),
		'data-clarity-mask': 'true',
	});
	input.value = value;
	return {
		input,
		node: element('div', { class: 'lf-field' }, [
			element('label', { for: id, text: label }),
			input,
			hint ? element('span', { class: 'lf-hint', text: hint }) : null,
		]),
	};
}

/** A select. Options are [value, label] pairs. */
export function select({ name, label, options, value = '', hint, blank }) {
	const id = uid(name);
	const input = element('select', { id, name, 'data-clarity-mask': 'true' }, [
		blank ? element('option', { value: '', text: blank }) : null,
		...options.map(([v, l]) => element('option', { value: v, text: l })),
	]);
	input.value = value;
	return {
		input,
		node: element('div', { class: 'lf-field' }, [
			element('label', { for: id, text: label }),
			input,
			hint ? element('span', { class: 'lf-hint', text: hint }) : null,
		]),
	};
}

/**
 * One-of-many as tappable chips (radios). Returns { node, value() }.
 * `variant` lays them out differently: 'tiles' for an even grid, 'kinds' for
 * the two big lost-or-found choices in their own colours.
 */
export function chips({ name, label, options, value = '', variant, icons = false }) {
	const group = uid(name);
	const node = element('fieldset', { class: `lf-chips${variant ? ` is-${variant}` : ''}` }, [
		element('legend', { text: label }),
		element('div', { class: 'lf-chip-row' }, options.map(([v, l]) => {
			const id = `${group}-${v}`;
			const radio = element('input', { type: 'radio', name: group, id, value: v, 'data-clarity-mask': 'true' });
			if (v === value) radio.checked = true;
			return element('label', { class: `lf-chip lf-chip-${v}`, for: id }, [radio, element('span', {}, [icons ? icon(v) : null, element('span', { class: 'lf-chip-text', text: l })])]);
		})),
	]);
	return { node, value: () => node.querySelector('input:checked')?.value || '' };
}

export const districtOptions = () => vocab().districts.map((d) => [d.id, d.name]);
export const categoryOptions = () => vocab().categories.map((c) => [c.id, c.label]);

/** Grey stand-ins for cards while listings load, so the page does not jump. */
export function skeletonCards(n = 3) {
	return element('ul', { class: 'lf-list', 'aria-hidden': 'true' }, Array.from({ length: n }, () => element('li', {}, [
		element('div', { class: 'lf-card lf-card-skeleton' }, [
			element('span', { class: 'lf-skel is-short' }), element('span', { class: 'lf-skel is-title' }), element('span', { class: 'lf-skel' }), element('span', { class: 'lf-skel is-mid' }),
		]),
	])));
}

/** Cards arrive one after another rather than all at once. */
export function stagger(list) {
	[...list.children].forEach((li, i) => { li.classList.add('lf-in'); li.style.setProperty('--i', String(Math.min(i, 12))); });
	return list;
}

/** A message under a form: error, or success. */
export function say(target, message, tone = 'error') {
	target.replaceChildren(message ? element('p', { class: `lf-say lf-say-${tone}`, role: tone === 'error' ? 'alert' : 'status', text: message }) : '');
}

/** Copy to the clipboard, with a fallback for browsers that refuse. */
export async function copy(text, button) {
	try {
		await navigator.clipboard.writeText(text);
		const was = button.textContent;
		button.textContent = 'Copied ✓';
		button.classList.add('is-copied');
		setTimeout(() => { button.textContent = was; button.classList.remove('is-copied'); }, 1800);
	} catch {
		window.prompt('Copy this link:', text);
	}
}
