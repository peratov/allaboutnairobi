// /lost-and-found/place?p=SLUG: what one place is holding, and how to collect.
//
// The page a mall or a station links to from its own site, its WhatsApp
// status, and the QR sign at its desk: "lost something here? look first".
// Its foot invites the next business, since everyone who reads it is
// standing in, or thinking about, somewhere that could have a page too.

import { api, copy, districtShort, element, icon, itemCard, placeIcon, placeKindLabel, unavailable } from '/js/lostfound/common.mjs';

const root = document.querySelector('[data-lf-place]');
const slug = new URLSearchParams(location.search).get('p') || '';

function share(place, button) {
	const url = `${location.origin}/lost-and-found/place?p=${encodeURIComponent(place.slug)}`;
	const text = `Lost something at ${place.name}? See what has been handed in:`;
	if (navigator.share) navigator.share({ title: `Lost and found at ${place.name}`, text, url }).catch(() => {});
	else copy(url, button);
}

function render({ place, items }) {
	document.title = `${place.name}: lost and found - All About Nairobi`;
	document.querySelector('.lf-page h1').textContent = `Lost and found at ${place.name}`;
	const row = (name, label, value) => (value ? element('li', {}, [icon(name), element('span', {}, [element('small', { text: label }), element('span', { text: value })])]) : null);
	const shareButton = element('button', { type: 'button', class: 'lf-secondary lf-place-share' }, [icon('share'), element('span', { text: 'Share' })]);
	shareButton.addEventListener('click', () => share(place, shareButton));

	root.replaceChildren(
		element('div', { class: 'lf-place-hero' }, [
			element('span', { class: 'lf-place-mark is-large' }, [placeIcon(place.kind)]),
			element('div', {}, [
				element('p', { class: 'lf-place-kind', text: [placeKindLabel(place.kind), districtShort(place.district)].filter(Boolean).join(' · ') }),
				element('p', { class: 'lf-verified' }, [icon('shield'), element('span', { text: 'Checked by All About Nairobi' })]),
			]),
			shareButton,
		]),
		element('div', { class: 'lf-place-top' }, [
			element('ul', { class: 'lf-sheet-facts' }, [
				row('pin', 'Address', place.address),
				row('clock', 'Open', place.hours),
				row('building', 'Collect from', place.collect_note),
				row('message', 'Ask at', place.contact_public),
			]),
			element('div', { class: 'lf-safety' }, [icon('shield'), element('p', { text: 'To collect, describe the item to the staff - what it looks like, what is inside - and bring ID. Nobody here will ask you for money.' })]),
		]),
		element('div', { class: 'lf-count' }, [element('h2', { text: items.length ? `Holding ${items.length} item${items.length === 1 ? '' : 's'}` : 'Holding nothing listed right now' })]),
		items.length
			? element('ul', { class: 'lf-list' }, items.map((item) => element('li', {}, [itemCard(item, { atPlace: true })])))
			: element('p', { class: 'lf-empty', text: 'If you lost something here recently, list it - the staff see lost listings too.' }),
		element('a', { class: 'lf-join-card', href: '/lost-and-found/report?kind=lost' }, [
			element('span', { class: 'lf-join-mark' }, [icon('search')]),
			element('span', {}, [element('strong', { text: 'Not here?' }), element('span', { text: 'List what you lost. Anyone who finds it - here or anywhere in Nairobi - can reply.' })]),
			element('span', { class: 'lf-join-go', text: 'List it ➞' }),
		]),
		element('a', { class: 'lf-join-card lf-join-invite', href: '/lost-and-found/join' }, [
			element('span', { class: 'lf-join-mark' }, [icon('building')]),
			element('span', {}, [
				element('span', { class: 'lf-join-eyebrow', text: 'For businesses · free' }),
				element('strong', { text: 'Run a place like this?' }),
				element('span', { text: 'Get a page like this one for what people leave behind, and a QR sign for your desk.' }),
			]),
			element('span', { class: 'lf-join-go', text: 'List your place free ➞' }),
		]),
	);
}

if (root) {
	if (!slug) root.replaceChildren(element('p', { class: 'lf-notice', text: 'Which place? Pick one on the lost and found page.' }));
	else api('place', { params: { slug } }).then(render).catch((error) => root.replaceChildren(
		error.code === 'gone' ? element('div', { class: 'lf-notice' }, [
			element('p', { text: `${error.message} If it has only just joined, its page goes up once we have checked it.` }),
			element('p', {}, [element('a', { href: '/lost-and-found', text: 'Search everything on lost and found ➞' })]),
		]) : unavailable(error)));
}
