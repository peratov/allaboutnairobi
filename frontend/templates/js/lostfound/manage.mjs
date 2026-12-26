// /lost-and-found/manage#t=KEY: the private page for one listing.
//
// The key is in the #fragment, which browsers never send to any server, and
// travels to the API in a header. Replies are shown with how to reach each
// person; the owner of the listing decides who to call.
//
// The page leads with where the listing stands and the one thing to do next,
// then the replies - the reason anyone comes back here - each with buttons to
// call, WhatsApp or email rather than a line of links.

import { api, categoryShort, copy, element, icon, itemCard, kindBadge, keyFromHash, say, unavailable, whenLabel } from '/js/lostfound/common.mjs';

const root = document.querySelector('[data-lf-manage]');
const key = keyFromHash();

const STATE = {
	open: ['is-open', 'Open', 'Showing to everyone on lost and found.'],
	returned: ['is-home', 'Sorted', 'Back with its owner. Thank you for listing it.'],
	closed: ['is-closed', 'Closed', 'Nobody can see it or reply to it now.'],
	hidden: ['is-hidden', 'Taken down', 'Reports took it down until it is checked. Nothing for you to do.'],
};

const REPLY = { new: ['New', 'is-new'], accepted: ['The one', 'is-good'], declined: ['Not a match', 'is-muted'] };

function reach(c) {
	const digits = String(c.contact_phone || '').replace(/\D/g, '');
	// A Kenyan number typed as 0712... is +254 712... to WhatsApp.
	const wa = digits.startsWith('0') ? `254${digits.slice(1)}` : digits;
	return element('div', { class: 'lf-reach' }, [
		c.contact_phone ? element('a', { class: 'lf-secondary', href: `tel:${c.contact_phone}` }, [icon('phone'), element('span', { text: `Call ${c.contact_phone}` })]) : null,
		c.contact_phone ? element('a', { class: 'lf-secondary', href: `https://wa.me/${wa}`, target: '_blank', rel: 'noopener' }, [icon('whatsapp'), element('span', { text: 'WhatsApp' })]) : null,
		c.contact_email ? element('a', { class: 'lf-secondary', href: `mailto:${c.contact_email}` }, [icon('message'), element('span', { text: c.contact_email })]) : null,
	]);
}

function render({ item, claims, matches }) {
	const out = element('div');
	const act = async (body, button) => {
		button.disabled = true;
		try { render(await api('manage', { key, body })); }
		catch (error) { say(out, error.message); button.disabled = false; }
	};
	const button = (label, action, cls = 'lf-secondary') => element('button', { type: 'button', class: cls, text: label, onclick: (e) => act({ action }, e.currentTarget) });

	const [tone, word, line] = STATE[item.status] || ['', item.status, ''];
	const closes = new Date(item.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
	const fresh = claims.filter((c) => c.status === 'new').length;
	const link = `${location.origin}/lost-and-found#item=${item.ref}`;
	const share = `${item.kind === 'lost' ? 'Lost' : 'Found'} in Nairobi: ${item.title}. ${link}`;

	const actions = item.status === 'open'
		? [button(item.kind === 'lost' ? 'I got it back' : 'It is back with its owner', 'returned', 'lf-primary'), button('Close the listing', 'close')]
		: item.status === 'hidden' ? [] : [button('Open it again', 'reopen')];

	root.replaceChildren(
		element('section', { class: `lf-manage-head lf-sheet-${item.kind}` }, [
			element('div', { class: 'lf-sheet-head' }, [
				element('span', { class: 'lf-sheet-art' }, [icon(item.category)]),
				element('div', { class: 'lf-sheet-name' }, [
					element('span', { class: 'lf-sheet-top' }, [kindBadge(item.kind), element('span', { text: `${categoryShort(item.category)} · ${item.ref}` })]),
					element('h2', { text: item.title }),
					element('p', { class: 'lf-manage-sub', text: `${item.kind === 'lost' ? 'Lost' : 'Found'} ${whenLabel(item.happened_on)}${item.place_text ? ` · ${item.place_text}` : ''}` }),
				]),
			]),
			element('div', { class: `lf-state ${tone}` }, [
				element('span', { class: 'lf-state-dot', 'aria-hidden': 'true' }),
				element('span', {}, [
					element('strong', { text: word }),
					element('span', { text: item.status === 'open' ? `${line} It closes by itself on ${closes}.` : line }),
				]),
			]),
			actions.length ? element('div', { class: 'lf-share lf-manage-actions' }, actions) : null,
			out,
		]),
		element('section', { class: 'lf-claims' }, [
			element('h2', {}, [document.createTextNode('Replies'), claims.length ? element('span', { class: 'lf-claims-count', text: fresh ? `${fresh} new` : String(claims.length) }) : null]),
			claims.length
				? element('ul', {}, claims.map((c) => {
					const [label, cls] = REPLY[c.status] || [c.status, ''];
					const name = c.contact_name || 'Someone';
					return element('li', { class: `lf-claim lf-claim-${c.status}` }, [
						element('div', { class: 'lf-claim-head' }, [
							element('span', { class: 'lf-claim-avatar', 'aria-hidden': 'true', text: name.trim()[0]?.toUpperCase() || '?' }),
							element('span', { class: 'lf-claim-who' }, [element('strong', { text: name }), element('span', { text: whenLabel(c.created_at) })]),
							element('span', { class: `lf-claim-status ${cls}`, text: label }),
						]),
						element('p', { class: 'lf-claim-message', text: c.message }),
						reach(c),
						c.status === 'new' ? element('div', { class: 'lf-claim-decide' }, [
							element('button', { type: 'button', class: 'lf-secondary', onclick: (e) => act({ action: 'accept', claim: c.id }, e.currentTarget) }, [icon('check'), element('span', { text: 'This is the one' })]),
							element('button', { type: 'button', class: 'lf-link', text: 'Not a match', onclick: (e) => act({ action: 'decline', claim: c.id }, e.currentTarget) }),
						]) : null,
					]);
				}))
				: element('div', { class: 'lf-claims-empty' }, [icon('message'), element('p', { text: 'No replies yet. When someone replies, it appears here with how to reach them - and we email you, if you left an email.' })]),
			element('div', { class: 'lf-safety' }, [icon(item.kind === 'found' ? 'eye' : 'cash'), element('p', { text: item.kind === 'found'
				? 'Ask anyone who says it is theirs for the detail you kept back. Never hand it over to someone who cannot describe it, and meet somewhere busy.'
				: 'Never pay anyone before you see your item. A real finder does not need money up front.' })]),
		]),
		item.status === 'open' ? element('section', { class: 'lf-manage-share' }, [
			element('div', {}, [
				element('strong', { text: 'Share it where people will see it' }),
				element('p', { text: 'Most things come home because somebody saw a link - a church group, an estate group, your matatu station.' }),
			]),
			element('div', { class: 'lf-share' }, [
				element('a', { class: 'lf-secondary', href: `https://wa.me/?text=${encodeURIComponent(share)}`, target: '_blank', rel: 'noopener' }, [icon('whatsapp'), element('span', { text: 'Share on WhatsApp' })]),
				element('button', { type: 'button', class: 'lf-secondary', onclick: (e) => copy(link, e.currentTarget.querySelector('span:last-child')) }, [icon('link'), element('span', { text: 'Copy the public link' })]),
				element('a', { class: 'lf-link', href: `/lost-and-found#item=${item.ref}`, text: 'See it as everyone does' }),
			]),
		]) : element('p', {}, [element('a', { href: `/lost-and-found#item=${item.ref}`, text: 'See it as everyone does' })]),
		matches.length ? element('section', { class: 'lf-matches' }, [
			element('h2', { text: item.kind === 'lost' ? 'Found items that could be yours' : 'Lost items this could be' }),
			element('ul', { class: 'lf-list is-compact' }, matches.map((m) => element('li', {}, [itemCard(m)]))),
		]) : null,
	);
}

if (root) {
	if (!key) {
		root.replaceChildren(element('p', { class: 'lf-notice', text: 'This page opens from the private link you were given when you listed your item. That link is the only key to it.' }));
	} else {
		api('manage', { key }).then(render).catch((error) => {
			root.replaceChildren(error.code === 'auth' ? element('p', { class: 'lf-notice', text: error.message }) : unavailable(error));
		});
	}
}
