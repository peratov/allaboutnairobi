// The /lost-and-found hub: search, filters, the listings, the places, and a
// sheet for one listing with "this is mine" / "I found this".
//
// A listing opens from #item=REF, so a link to one can be shared - on a
// WhatsApp group, which is where most of these will travel - and opens
// straight onto it.

import {
	ApiError, api, categoryLabel, categoryShort, copy, districtName, districtOptions, districtShort,
	element, field, icon, itemCard, kindBadge, placeIcon, placeKindLabel, say, select, skeletonCards, stagger, unavailable, vocab, whenLabel,
} from '/js/lostfound/common.mjs';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const browse = document.querySelector('[data-lf-hub]');
const placesBox = document.querySelector('[data-lf-places]');
const statsBox = document.querySelector('[data-lf-stats]');

const state = { kind: '', category: '', district: '', q: '', page: 0 };

// The home page's search is a plain GET form, so a search arrives as ?q= and
// starts filled in. The API validates every one of these again.
{
	const given = new URLSearchParams(location.search);
	state.q = (given.get('q') || '').trim().slice(0, 80);
	if (['lost', 'found'].includes(given.get('kind'))) state.kind = given.get('kind');
	for (const key of ['category', 'district']) state[key] = given.get(key) || '';
}
let searchTimer = null;

// --- the listings ---------------------------------------------------------------------

const results = element('div', { class: 'lf-results', 'aria-live': 'polite' });
const more = element('button', { type: 'button', class: 'lf-more', hidden: '', text: 'Show more', onclick: () => load({ append: true }) });

const hasFilters = () => Boolean(state.q || state.category || state.district || state.kind);
let resetFilters = () => {};

function filters() {
	const kinds = element('div', { class: 'lf-segmented', role: 'group', 'aria-label': 'Show' },
		[['', 'Everything'], ['lost', 'Lost'], ['found', 'Found']].map(([value, label]) => element('button', {
			type: 'button',
			'aria-pressed': String(state.kind === value),
			'data-kind': value,
			text: label,
			onclick: () => { state.kind = value; mark(); load(); },
		})));

	const search = element('input', { type: 'search', name: 'q', placeholder: 'Search: Samsung, black wallet, Westlands…', 'aria-label': 'Search the listings', autocomplete: 'off', 'data-clarity-mask': 'true' });
	search.value = state.q;
	search.addEventListener('input', () => {
		clearTimeout(searchTimer);
		searchTimer = setTimeout(() => { state.q = search.value.trim(); mark(); load(); }, 300);
	});

	const district = element('select', { name: 'district', 'aria-label': 'Where', 'data-clarity-mask': 'true' }, [
		element('option', { value: '', text: 'All of Nairobi' }),
		...districtOptions().map(([v]) => element('option', { value: v, text: districtShort(v) })),
	]);
	district.value = state.district;
	state.district = district.value; // drops a ?district= that is not one
	district.addEventListener('change', () => { state.district = district.value; mark(); load(); });

	// What kind of thing: a row of chips, each with its picture. A second tap
	// on the chip that is on goes back to everything.
	const cats = vocab().categories;
	if (!cats.some((c) => c.id === state.category)) state.category = '';
	const catRow = element('div', { class: 'lf-cats', role: 'group', 'aria-label': 'What kind of thing' }, [
		['', 'Everything'], ...cats.map((c) => [c.id, categoryShort(c.id), c.label]),
	].map(([value, label, title]) => element('button', {
		type: 'button',
		class: 'lf-cat',
		'aria-pressed': String(state.category === value),
		'data-category': value,
		...(title ? { title } : {}),
		onclick: () => { state.category = state.category === value ? '' : value; mark(); load(); },
	}, [icon(value || 'search'), element('span', { text: label })])));

	function mark() {
		for (const b of kinds.children) b.setAttribute('aria-pressed', String(b.dataset.kind === state.kind));
		for (const b of catRow.children) b.setAttribute('aria-pressed', String(b.dataset.category === state.category));
	}
	resetFilters = () => {
		Object.assign(state, { kind: '', category: '', district: '', q: '' });
		search.value = '';
		district.value = '';
		mark();
		load();
	};

	return element('div', { class: 'lf-filters' }, [
		element('div', { class: 'lf-filter-bar' }, [
			kinds,
			element('label', { class: 'lf-search' }, [icon('search'), search]),
			element('label', { class: 'lf-where' }, [icon('pin'), district]),
		]),
		catRow,
	]);
}

async function load({ append = false } = {}) {
	state.page = append ? state.page + 1 : 0;
	if (!append) {
		results.setAttribute('aria-busy', 'true');
		// Grey cards only if the answer is slow: a flash of them is worse than none.
		clearTimeout(load.slow);
		load.slow = setTimeout(() => { if (results.getAttribute('aria-busy')) results.replaceChildren(skeletonCards(3)); }, 180);
	}
	try {
		const params = { page: String(state.page) };
		for (const key of ['kind', 'category', 'district', 'q']) if (state[key]) params[key] = state[key];
		const { items, more: hasMore } = await api('items', { params });
		const cards = items.map((item) => element('li', {}, [itemCard(item)]));
		const filtered = hasFilters();
		if (append) {
			const list = results.querySelector('ul');
			list?.append(...cards);
			cards.forEach((li, i) => { li.classList.add('lf-in'); li.style.setProperty('--i', String(i)); });
		} else {
			results.replaceChildren(items.length
				? element('div', {}, [
					element('div', { class: 'lf-count' }, [
						element('span', { text: `${hasMore ? `${items.length}+` : items.length} ${items.length === 1 && !hasMore ? 'listing' : 'listings'}${filtered ? ' match' : ', newest first'}` }),
						filtered ? element('button', { type: 'button', class: 'lf-link', text: 'Clear filters', onclick: () => resetFilters() }) : null,
					]),
					stagger(element('ul', { class: 'lf-list' }, cards)),
				])
				: element('div', { class: 'lf-empty-state' }, [
					icon(state.category || 'search', 'lf-empty-mark'),
					element('p', { class: 'lf-empty', text: filtered
						? 'Nothing matches that yet. Listings arrive every day - or list yours, and anyone who finds it can reply.'
						: 'Nothing listed yet. Be the first.' }),
					element('div', { class: 'lf-share' }, [
						element('a', { class: 'lf-primary', href: '/lost-and-found/report?kind=lost', text: 'List what I lost' }),
						element('a', { class: 'lf-secondary', href: '/lost-and-found/report?kind=found', text: 'List what I found' }),
					]),
					filtered ? element('button', { type: 'button', class: 'lf-link', text: 'Clear filters and see everything', onclick: () => resetFilters() }) : null,
				]));
		}
		more.hidden = !hasMore;
	} catch (error) {
		if (!append) browse.replaceChildren(unavailable(error));
	} finally {
		clearTimeout(load.slow);
		results.removeAttribute('aria-busy');
		browse.classList.add('is-drawn'); // lets go of the height held for the first answer
	}
}

// --- places -------------------------------------------------------------------------------
//
// With none yet the box stays empty: the invitation under it says the rest,
// and 'no places have joined' was the worst advert for joining.

async function loadPlaces() {
	if (!placesBox) return;
	try {
		const { places } = await api('places');
		placesBox.replaceChildren(places.length
			? stagger(element('ul', { class: 'lf-places' }, places.map((place) => element('li', {}, [
				element('a', { class: 'lf-place', href: `/lost-and-found/place?p=${encodeURIComponent(place.slug)}` }, [
					element('span', { class: 'lf-place-mark' }, [placeIcon(place.kind)]),
					element('span', { class: 'lf-place-text' }, [
						element('strong', { text: place.name }),
						element('span', { text: [placeKindLabel(place.kind), districtShort(place.district)].filter(Boolean).join(' · ') }),
					]),
					element('span', { class: `lf-place-count${place.holding ? '' : ' is-none'}` }, [
						element('strong', { text: String(place.holding) }),
						element('span', { text: place.holding === 1 ? 'item' : 'items' }),
					]),
				]),
			]))))
			: '');
		placesBox.closest('section, article')?.classList.toggle('has-no-places', !places.length);
	} catch {
		placesBox.replaceChildren();
	}
}

// The counts under the intro. Lost and found each filter the list below.
async function loadStats() {
	if (!statsBox) return;
	try {
		const s = await api('summary');
		// Two noughts say nothing a reader wants to know: the row waits for a listing.
		if (!s.lost && !s.found && !s.returned) return statsBox.remove();
		const show = (kind) => () => {
			browse.querySelector(`.lf-segmented [data-kind="${kind}"]`)?.click();
			browse.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
		};
		// A long label, and a short one for a phone, where the three sit side by side.
		const stat = (n, [label, short], tone, onclick) => {
			const inner = [element('strong', { text: String(n) }), element('span', { class: 'lf-stat-long', text: label }), element('span', { class: 'lf-stat-short', text: short })];
			return element('li', { class: `lf-stat is-${tone}` }, [onclick ? element('button', { type: 'button', onclick }, inner) : element('span', {}, inner)]);
		};
		statsBox.replaceChildren(...[
			stat(s.lost, ['lost, still looking', 'lost'], 'lost', show('lost')),
			stat(s.found, ['found, waiting for owners', 'found'], 'found', show('found')),
			s.returned ? stat(s.returned, [s.returned === 1 ? 'back with its owner' : 'back with their owners', 'back home'], 'home') : null,
		].filter(Boolean));
		statsBox.classList.add('is-ready');
	} catch {
		statsBox.remove();
	}
}

// --- one listing, in a sheet -------------------------------------------------------------------

const sheet = element('dialog', { class: 'lf-sheet', 'aria-labelledby': 'lf-sheet-title' });
document.body.append(sheet);
sheet.addEventListener('click', (event) => { if (event.target === sheet) closeSheet(); });
sheet.addEventListener('cancel', (event) => { event.preventDefault(); closeSheet(); });

// It slides up on a phone and settles in on a wide screen, and leaves the
// same way: the class drives the CSS, and the dialog only closes once the
// motion has finished.
function closeSheet() {
	if (!sheet.open) return;
	sheet.classList.remove('is-open');
	document.documentElement.classList.remove('lf-sheet-open');
	if (location.hash.startsWith('#item=')) history.replaceState(history.state, '', location.pathname + location.search);
	setTimeout(() => { if (!sheet.classList.contains('is-open')) sheet.close(); }, reduceMotion.matches ? 0 : 220);
}

function replyForm(item) {
	const mine = item.kind === 'found';
	const box = element('div', { class: 'lf-reply' });
	const message = field({
		name: 'message', multiline: true, required: true, max: 600,
		label: mine ? 'What makes it yours?' : 'Where did you find it, and where is it now?',
		hint: mine
			? 'Describe something only the owner would know - what is inside, a mark, the lock screen. The finder will ask.'
			: 'Say where you found it and how they can get it back.',
	});
	const name = field({ name: 'contact_name', label: 'Your name', autocomplete: 'name', max: 60 });
	const phone = field({ name: 'contact_phone', label: 'Phone or WhatsApp', type: 'tel', inputmode: 'tel', autocomplete: 'tel' });
	const email = field({ name: 'contact_email', label: 'Or email', type: 'email', autocomplete: 'email' });
	const out = element('div');
	const send = element('button', { type: 'submit', class: 'lf-primary', text: mine ? 'Send to the finder' : 'Send to the owner' });

	const form = element('form', { class: 'lf-form', novalidate: '' }, [
		message.node, name.node,
		element('div', { class: 'lf-pair' }, [phone.node, email.node]),
		element('p', { class: 'lf-hint', text: 'Only the person who listed this sees your number or email.' }),
		send, out,
	]);
	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		send.disabled = true;
		say(out, '');
		try {
			await api('claim', { body: {
				ref: item.ref, message: message.input.value,
				contact_name: name.input.value, contact_phone: phone.input.value, contact_email: email.input.value,
			} });
			box.replaceChildren(element('div', { class: 'lf-done' }, [
				element('strong', { text: 'Sent.' }),
				element('p', { text: mine
					? 'If it is yours, the finder will contact you. Never pay anyone before you see your item, and meet somewhere busy.'
					: 'The owner will see your message and how to reach you. Thank you.' }),
			]));
		} catch (error) {
			say(out, error.message);
			send.disabled = false;
		}
	});

	const open = element('button', { type: 'button', class: 'lf-primary', text: mine ? 'This is mine' : 'I found this', onclick: () => {
		form.classList.add('lf-fade');
		open.replaceWith(form);
		message.input.focus();
	} });
	box.append(open);
	return box;
}

function flagLink(item) {
	const wrap = element('div', { class: 'lf-flag' });
	const button = element('button', { type: 'button', class: 'lf-link', text: 'Report this listing', onclick: () => {
		const reason = select({ name: 'reason', label: 'What is wrong with it?', options: [
			['scam', 'Looks like a scam'], ['personal', 'Shows someone’s personal details'],
			['offensive', 'Offensive or not a real listing'], ['other', 'Something else'],
		] });
		const out = element('div');
		const go = element('button', { type: 'button', class: 'lf-secondary', text: 'Report it', onclick: async () => {
			go.disabled = true;
			try {
				await api('flag', { body: { ref: item.ref, reason: reason.input.value } });
				wrap.replaceChildren(element('p', { class: 'lf-hint', text: 'Thank you. Three reports take a listing down until it is checked.' }));
			} catch (error) { say(out, error.message); go.disabled = false; }
		} });
		wrap.replaceChildren(reason.node, go, out);
	} });
	wrap.append(button);
	return wrap;
}

async function openItem(ref) {
	sheet.replaceChildren(element('div', { class: 'lf-sheet-inner' }, [element('span', { class: 'lf-grip', 'aria-hidden': 'true' }), skeletonCards(1)]));
	if (!sheet.open) {
		if (typeof sheet.showModal === 'function') sheet.showModal();
		else sheet.setAttribute('open', '');
	}
	// Every time, not only the first: a listing opened while the last one was
	// still sliding away has to come back.
	document.documentElement.classList.add('lf-sheet-open');
	// Two frames so the closed state paints first and the slide is seen; a
	// timer as well, because a tab that is not painting never gets a frame.
	const show = () => sheet.classList.add('is-open');
	requestAnimationFrame(() => requestAnimationFrame(show));
	setTimeout(show, 120);
	try {
		const { item, matches } = await api('item', { params: { ref } });
		const link = `${location.origin}/lost-and-found#item=${item.ref}`;
		const verb = item.kind === 'lost' ? 'Lost' : 'Found';
		const share = `${verb} in Nairobi: ${item.title}. ${link}`;
		const where = item.place
			? element('a', { href: `/lost-and-found/place?p=${encodeURIComponent(item.place.slug)}`, text: item.place.name })
			: document.createTextNode(item.place_text || '');

		const longDay = new Date(`${String(item.happened_on).slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
		const ago = whenLabel(item.happened_on);
		const row = (name, label, value) => element('li', {}, [icon(name), element('span', {}, [element('small', { text: label }), value])]);
		sheet.replaceChildren(element('div', { class: `lf-sheet-inner lf-fade lf-sheet-${item.kind}` }, [
			element('span', { class: 'lf-grip', 'aria-hidden': 'true' }),
			element('div', { class: 'lf-sheet-head' }, [
				element('span', { class: 'lf-sheet-art' }, [icon(item.category)]),
				element('div', { class: 'lf-sheet-name' }, [
					element('span', { class: 'lf-sheet-top' }, [kindBadge(item.kind), element('span', { text: categoryLabel(item.category) })]),
					element('h2', { id: 'lf-sheet-title', text: item.title }),
				]),
				element('button', { type: 'button', class: 'lf-close', 'aria-label': 'Close', text: '×', onclick: closeSheet }),
			]),
			element('ul', { class: 'lf-sheet-facts' }, [
				row('calendar', verb, element('span', { text: /\d/.test(ago) && !ago.includes('ago') ? longDay : `${ago[0].toUpperCase()}${ago.slice(1)} · ${longDay}` })),
				row('pin', 'Where', element('span', {}, [where, districtName(item.district) ? document.createTextNode(` · ${districtShort(item.district)}`) : null])),
				item.place ? row('building', 'Held at', element('span', {}, [
					element('a', { href: `/lost-and-found/place?p=${encodeURIComponent(item.place.slug)}`, text: item.place.name }),
					document.createTextNode(' - describe it at the desk to collect it'),
				])) : null,
			]),
			item.details ? element('p', { class: 'lf-details', text: item.details }) : null,
			item.status === 'open'
				? element('div', { class: 'lf-safety' }, [icon(item.kind === 'found' ? 'cash' : 'eye'), element('p', { text: item.kind === 'found'
					? 'The finder will ask for something only the owner would know. Never pay a "fee" before you see it, and meet somewhere busy.'
					: 'Before you hand anything over, ask them to describe what is not in this listing - what is inside, a mark, the lock screen.' })])
				: null,
			item.status === 'open'
				? replyForm(item)
				: element('p', { class: 'lf-done', text: item.status === 'returned' ? 'This one is back with its owner.' : 'This listing is closed.' }),
			element('div', { class: 'lf-share' }, [
				element('a', { class: 'lf-secondary', href: `https://wa.me/?text=${encodeURIComponent(share)}`, target: '_blank', rel: 'noopener' }, [icon('whatsapp'), element('span', { text: 'Share on WhatsApp' })]),
				element('button', { type: 'button', class: 'lf-secondary', onclick: (event) => copyLink(link, event.currentTarget) }, [icon('link'), element('span', { text: 'Copy link' })]),
			]),
			matches.length ? element('section', { class: 'lf-matches' }, [
				element('h3', { text: item.kind === 'lost' ? 'Found items that could be this' : 'Lost items that could be this' }),
				stagger(element('ul', { class: 'lf-list is-compact' }, matches.map((m) => element('li', {}, [itemCard(m)])))),
			]) : null,
			element('p', { class: 'lf-sheet-ref' }, [`Reference ${item.ref}`]),
			flagLink(item),
		]));
	} catch (error) {
		sheet.replaceChildren(element('div', { class: 'lf-sheet-inner' }, [
			element('button', { type: 'button', class: 'lf-close', 'aria-label': 'Close', text: '×', onclick: closeSheet }),
			element('p', { class: 'lf-notice', text: error instanceof ApiError ? error.message : 'That listing could not load.' }),
		]));
	}
}

function applyHash() {
	const match = /^#item=([A-Z]-[A-Z0-9]{5})$/i.exec(location.hash);
	if (match) openItem(match[1].toUpperCase());
	else closeSheet();
}

/** Copy, keeping the button's icon: copy() rewrites the text of what it is given. */
function copyLink(link, button) {
	copy(link, button.querySelector('span:last-child'));
}

// --- start -----------------------------------------------------------------------------------

if (browse) {
	browse.replaceChildren(filters(), results, more);
	load();
	loadPlaces();
	loadStats();
	window.addEventListener('hashchange', applyHash);
	applyHash();
}
