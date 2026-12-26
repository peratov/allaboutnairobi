// /lost-and-found/portal#t=KEY: a place's own desk.
//
// Built for whoever is behind a customer service counter with a box of
// phones: logging an item is four fields and a button, replies arrive with
// the owner's description so staff can check it before anyone turns up, and
// an item is marked collected in one tap.
//
// A place gets its portal the moment it joins. Until a person has checked
// it, the portal says plainly that nothing is public yet, and what it logs
// waits; approval puts the page and all of it up at once. Once live, the
// portal carries the two things that bring people to the page: the link to
// share, and an A4 sign with a QR code to print for the desk.

import {
	api, categoryOptions, chips, copy, element, field, icon, keyFromHash, placeIcon, placeKindLabel, districtShort, say, todayIso, unavailable, vocab, whenLabel,
} from '/js/lostfound/common.mjs';
import { qrSvg } from '/js/utils/qr.mjs';

const root = document.querySelector('[data-lf-portal]');
const key = keyFromHash();

function addForm(refresh, pending) {
	const { limits } = vocab();
	const category = chips({ name: 'category', label: 'What kind of thing?', options: categoryOptions(), variant: 'tiles', icons: true });
	const title = field({ name: 'title', label: 'What is it?', required: true, max: limits.titleMax, placeholder: 'e.g. Brown leather handbag' });
	const details = field({ name: 'details', label: 'Describe it', multiline: true, max: limits.detailsMax, hint: 'Keep one detail back - what is inside, a mark - and ask anyone who claims it. Never a card or phone number.' });
	const where = field({ name: 'place_text', label: 'Where in the building?', max: limits.placeTextMax, placeholder: 'e.g. Food court, level 1' });
	const when = field({ name: 'happened_on', label: 'Handed in on', type: 'date', value: todayIso() });
	when.input.max = todayIso();
	const out = element('div');
	const submit = element('button', { type: 'submit', class: 'lf-primary', text: 'Log it' });
	const form = element('form', { class: 'lf-form', novalidate: '' }, [
		category.node, title.node, details.node,
		element('div', { class: 'lf-pair' }, [where.node, when.node]),
		submit, out,
	]);
	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		say(out, '');
		if (!category.value()) return say(out, 'Pick what kind of thing it is.');
		submit.disabled = true;
		try {
			refresh(await api('portal', { key, body: {
				action: 'add', category: category.value(), title: title.input.value, details: details.input.value,
				place_text: where.input.value, happened_on: when.input.value,
			} }), pending ? 'Logged. It goes up with your page once we have checked your place.' : 'Logged. It is on your page and in every search now.');
		} catch (error) {
			say(out, error.message);
			submit.disabled = false;
		}
	});
	return form;
}

function detailsForm(place, refresh) {
	const pending = place.status === 'pending';
	const name = pending ? field({ name: 'name', label: 'Name of the place', max: 80, value: place.name || '' }) : null;
	const address = pending ? field({ name: 'address', label: 'Address', max: 140, value: place.address || '' }) : null;
	const hours = field({ name: 'hours', label: 'When people can collect', max: 100, value: place.hours || '' });
	const collect = field({ name: 'collect_note', label: 'Where to collect', max: 200, value: place.collect_note || '' });
	const contact = field({ name: 'contact_public', label: 'Desk contact', max: 60, value: place.contact_public || '' });
	const out = element('div');
	const submit = element('button', { type: 'submit', class: 'lf-secondary', text: 'Save' });
	const form = element('form', { class: 'lf-form', novalidate: '' }, [
		element('p', { class: 'lf-hint', text: pending
			? 'All of this is shown on your page.'
			: 'All of this is shown on your page. To change the name or address, write to us from the contact page - they are what we checked.' }),
		name?.node, address?.node, hours.node, collect.node, contact.node, submit, out,
	]);
	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		submit.disabled = true;
		try {
			refresh(await api('portal', { key, body: {
				action: 'details', hours: hours.input.value, collect_note: collect.input.value, contact_public: contact.input.value,
				...(pending ? { name: name.input.value, address: address.input.value } : {}),
			} }), 'Saved.');
		} catch (error) { say(out, error.message); submit.disabled = false; }
	});
	return form;
}

// --- the sign for the desk ---

const shortUrl = (url) => url.replace(/^https?:\/\/(www\.)?/, '');

function sign(place) {
	const qr = element('div', { class: 'lf-sign-qr' });
	qr.innerHTML = qrSvg(place.page, { label: `QR code: ${shortUrl(place.page)}` });
	const row = (label, value) => (value ? [element('dt', { text: label }), element('dd', { text: value })] : []);
	return element('div', { class: 'lf-sign' }, [
		element('span', { class: 'lf-sign-stripe', 'aria-hidden': 'true' }),
		element('p', { class: 'lf-sign-eyebrow', text: `Lost and found · ${place.name}` }),
		element('p', { class: 'lf-sign-title', text: 'Lost something here?' }),
		element('p', { class: 'lf-sign-lede', text: 'Look first. Scan with your phone camera to see everything handed in here.' }),
		qr,
		element('p', { class: 'lf-sign-url', text: shortUrl(place.page) }),
		element('dl', { class: 'lf-sign-facts' }, [...row('Collect from', place.collect_note), ...row('Open', place.hours)]),
		element('p', { class: 'lf-sign-foot' }, [element('strong', { text: 'All About Nairobi' }), element('span', { text: ' · free lost and found for Nairobi · allaboutnairobi.com/lost-and-found' })]),
	]);
}

// Prints the sign alone: a copy goes into its own box under <body>, and the
// print stylesheet hides everything else while it is there.
function printSign(place) {
	const holder = element('div', { class: 'lf-print-root' }, [sign(place)]);
	document.body.append(holder);
	document.documentElement.classList.add('lf-print-sign');
	const cleanup = () => {
		document.documentElement.classList.remove('lf-print-sign');
		holder.remove();
		window.removeEventListener('afterprint', cleanup);
	};
	window.addEventListener('afterprint', cleanup);
	window.print();
	// Some mobile browsers never send afterprint.
	setTimeout(cleanup, 60000);
}

function promote(place) {
	const live = place.status === 'active';
	const shareText = `Lost something at ${place.name}? See what has been handed in, and how to collect it: ${place.page}`;
	return element('section', { class: 'lf-promote' }, [
		element('div', { class: 'lf-promote-text' }, [
			element('h2', { text: 'Bring people to your page' }),
			element('p', { text: live
				? 'Put the link on your website and your WhatsApp status, and the sign by your desk. People who lose something here can check before they call.'
				: 'Your link and your sign are ready, and start working the moment your place is approved. Print the sign now if you like.' }),
			element('div', { class: 'lf-key' }, [
				element('code', { text: place.page }),
				element('div', { class: 'lf-share' }, [
					element('button', { type: 'button', class: 'lf-secondary', text: 'Copy the link', onclick: (event) => copy(place.page, event.currentTarget) }),
					live ? element('a', { class: 'lf-secondary', href: `https://wa.me/?text=${encodeURIComponent(shareText)}`, target: '_blank', rel: 'noopener' }, [icon('whatsapp'), element('span', { text: 'Share on WhatsApp' })]) : null,
					live ? element('a', { class: 'lf-secondary', href: place.page, text: 'See your page' }) : null,
				]),
			]),
			element('button', { type: 'button', class: 'lf-primary lf-print', onclick: () => printSign(place) }, [icon('printer'), element('span', { text: 'Print the sign for your desk' })]),
			element('p', { class: 'lf-hint', text: 'A4, black and white is fine. Put it where people ask about lost things.' }),
		]),
		element('div', { class: 'lf-sign-preview', 'aria-hidden': 'true' }, [sign(place)]),
	]);
}

// --- the page ---

function render(data, flash) {
	const { place, items, claims } = data;
	const pending = place.status === 'pending';
	const refresh = (next, message) => render(next, message);
	const act = async (body, button) => {
		button.disabled = true;
		try { render(await api('portal', { key, body })); }
		catch (error) { button.disabled = false; alert(error.message); }
	};

	document.querySelector('.lf-page h1').textContent = `Your portal: ${place.name}`;
	document.title = `Portal: ${place.name} - All About Nairobi`;
	const open = items.filter((i) => i.status === 'open' || i.status === 'waiting');
	const done = items.filter((i) => !['open', 'waiting'].includes(i.status));
	const newClaims = claims.filter((c) => c.status === 'new');

	const itemRow = (item) => element('li', { class: 'lf-portal-item' }, [
		element('span', { class: 'lf-portal-art' }, [icon(item.category)]),
		element('div', {}, [
			element('strong', { text: item.title }),
			element('span', { class: 'lf-hint', text: [item.ref, item.place_text, `handed in ${whenLabel(item.happened_on)}`].filter(Boolean).join(' · ') }),
			item.status === 'waiting' ? element('span', { class: 'lf-portal-waiting', text: 'Goes up when your place is approved' }) : null,
		]),
		element('div', { class: 'lf-share' }, item.status === 'open' || item.status === 'waiting'
			? [
				element('button', { type: 'button', class: 'lf-secondary', text: 'Collected', onclick: (e) => act({ action: 'returned', ref: item.ref }, e.currentTarget) }),
				element('button', { type: 'button', class: 'lf-link', text: 'Remove', onclick: (e) => act({ action: 'close', ref: item.ref }, e.currentTarget) }),
			]
			: [element('span', { class: 'lf-hint', text: item.status === 'returned' ? 'Collected' : item.status === 'hidden' ? 'Taken down after reports' : 'Removed' }),
				item.status === 'hidden' ? null : element('button', { type: 'button', class: 'lf-link', text: 'Put back', onclick: (e) => act({ action: 'reopen', ref: item.ref }, e.currentTarget) })]),
	]);

	root.replaceChildren(
		flash ? element('p', { class: 'lf-say lf-say-ok', role: 'status', text: flash }) : '',
		element('div', { class: 'lf-portal-head' }, [
			element('span', { class: 'lf-place-mark' }, [placeIcon(place.kind)]),
			element('div', {}, [
				element('p', { class: 'lf-hint', text: [placeKindLabel(place.kind), districtShort(place.district)].filter(Boolean).join(' · ') }),
				element('span', { class: `lf-status ${pending ? 'is-pending' : 'is-live'}`, text: pending ? 'Waiting to be checked' : 'Live' }),
			]),
			element('dl', { class: 'lf-portal-stats' }, [
				element('div', {}, [element('dt', { text: 'Holding' }), element('dd', { text: String(open.length) })]),
				element('div', {}, [element('dt', { text: 'Replies to check' }), element('dd', { text: String(newClaims.length) })]),
				element('div', {}, [element('dt', { text: 'Collected' }), element('dd', { text: String(items.filter((i) => i.status === 'returned').length) })]),
			]),
		]),
		pending ? element('div', { class: 'lf-pending' }, [
			icon('lock'),
			element('div', {}, [
				element('strong', { text: 'Your page is not public yet.' }),
				element('p', { text: `We will call the number you gave to check ${place.name} is yours. Meanwhile, log what you are holding: it all goes up the moment your place is approved.` }),
			]),
		]) : null,
		element('div', { class: 'lf-portal-grid' }, [
			element('section', { class: 'lf-portal-log' }, [element('h2', { text: 'Log something handed in' }), addForm(refresh, pending)]),
			element('section', { class: 'lf-claims' }, [
				element('h2', { text: newClaims.length ? `Replies to check (${newClaims.length})` : 'Replies' }),
				element('p', { class: 'lf-hint', text: 'Owners describe the item here. Check it against what you are holding before you call them.' }),
				claims.length ? element('ul', {}, claims.map((c) => element('li', { class: `lf-claim lf-claim-${c.status}` }, [
					element('p', { class: 'lf-claim-meta', text: `${c.ref} · ${c.contact_name || 'Someone'} · ${whenLabel(c.created_at)}${c.status !== 'new' ? ` · ${c.status}` : ''}` }),
					element('p', { class: 'lf-claim-message', text: c.message }),
					element('p', { class: 'lf-reach', text: [c.contact_phone, c.contact_email].filter(Boolean).join(' · ') }),
					c.status === 'new' ? element('div', { class: 'lf-share' }, [
						element('button', { type: 'button', class: 'lf-secondary', text: 'Matches - we will call', onclick: (e) => act({ action: 'accept', claim: c.id }, e.currentTarget) }),
						element('button', { type: 'button', class: 'lf-link', text: 'Does not match', onclick: (e) => act({ action: 'decline', claim: c.id }, e.currentTarget) }),
					]) : null,
				]))) : element('p', { class: 'lf-empty', text: pending ? 'Replies arrive once your page is live.' : 'No replies yet.' }),
			]),
		]),
		element('section', {}, [
			element('h2', { text: `Holding (${open.length})` }),
			open.length ? element('ul', { class: 'lf-portal-items' }, open.map(itemRow)) : element('p', { class: 'lf-empty', text: 'Nothing logged yet. The first thing someone hands in goes above.' }),
			done.length ? element('details', {}, [element('summary', { text: `Collected or removed (${done.length})` }), element('ul', { class: 'lf-portal-items' }, done.map(itemRow))]) : null,
		]),
		promote(place),
		element('details', { class: 'lf-portal-details' }, [element('summary', { text: pending ? 'Your place\'s details' : 'Opening hours and where to collect' }), detailsForm(place, refresh)]),
		element('p', { class: 'lf-hint lf-portal-key' }, [icon('lock'), element('span', { text: 'This page\'s link is the only key to your portal. Keep it to the staff who handle lost property; if it gets out, ask us for a new one from the contact page.' })]),
	);
}

if (root) {
	if (!key) root.replaceChildren(element('p', { class: 'lf-notice', text: 'This portal opens from the private link you got when your place joined. Lost it? Write to us from the contact page.' }));
	else api('portal', { key }).then((data) => render(data)).catch((error) => {
		root.replaceChildren(error.code === 'auth' ? element('p', { class: 'lf-notice', text: error.message }) : unavailable(error));
	});
}
