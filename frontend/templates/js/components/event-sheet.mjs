/**
 * One event, in full: its poster, when, where, what it costs, and what to do
 * about it - tickets, the calendar, directions, sending it to somebody.
 *
 * Fetched the first time a card is tapped, with its styles inside it, so the
 * pages that show event cards pay nothing for it. Everything shown is already
 * in the card (.event-more and its data attributes); nothing is asked of any
 * server, and Google Maps and WhatsApp hear about it only if their links are
 * pressed.
 *
 * The address becomes /events#<the event>, so Back closes the sheet, and
 * arriving on such a link opens it. What is shared is the event's own page.
 */

import { addToCalendar, motionOff, relativeLabel, span } from '/js/components/events-filter.mjs';

const STYLES = `
html.evs-locked{overflow:hidden}
.evs{width:min(58rem,calc(100vw - 2rem));max-width:none;max-height:min(90vh,46rem);margin:auto;padding:0;overflow:hidden;color:var(--c-text);background:var(--c-bg-page);border:0;border-radius:20px;box-shadow:0 30px 80px -20px #000000b3;opacity:0;transform:translateY(18px) scale(.985);transition:opacity .2s ease,transform .26s cubic-bezier(.2,.7,.2,1)}
.evs.is-open{opacity:1;transform:none}
.evs::backdrop{background:#0c0a08b3}
.evs-in{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);max-height:inherit}
.evs-art{position:relative;display:grid;place-items:center;min-height:0;overflow:hidden;background:#14110d center/cover}
.evs-art::before{content:"";position:absolute;inset:0;background:#0c0a0899}
.evs-art img{position:relative;display:block;width:auto;height:auto;max-width:100%;max-height:min(90vh,46rem);object-fit:contain}
.evs-art.is-drawn img{width:100%;height:100%;object-fit:cover}
.evs-body{min-height:0;padding:1.5rem 1.5rem 1.25rem;overflow-y:auto;overscroll-behavior:contain}
.evs-kind{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .6rem;margin:0 3rem .6rem 0;font-size:.85rem;font-weight:600;color:var(--c-text-light)}
.evs-kind b{padding:.2rem .65rem;color:var(--c-bg-on-accent);background:var(--c-laterite);border-radius:2rem}
.evs h2{margin:0 0 1rem;font-size:1.65rem;line-height:1.2}
.evs-facts{display:grid;gap:.7rem;margin:0 0 1rem;padding:0;list-style:none}
.evs-facts li{display:grid;grid-template-columns:1.4rem minmax(0,1fr);gap:.7rem;margin:0;line-height:1.4}
.evs-facts svg{width:1.4rem;height:1.4rem;fill:none;stroke:var(--c-laterite);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.evs-facts strong{display:block;color:var(--c-text-heading)}
.evs-facts span{font-size:.92rem;color:var(--c-text-light)}
.evs-text{margin:0 0 1.1rem}
.evs-do{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.6rem;margin:0 0 1rem}
.evs-do a,.evs-do button{display:flex;align-items:center;justify-content:center;gap:.45rem;min-height:3rem;padding:.3rem .5rem;font:inherit;font-weight:700;line-height:1.2;text-align:center;color:var(--c-text-heading);text-decoration:none;background:var(--c-bg-page);border:1px solid var(--c-border-strong);border-radius:12px;cursor:pointer}
.evs-do a:hover,.evs-do button:hover{border-color:var(--c-text-heading)}
.evs-do .is-main{grid-column:1/-1;color:var(--c-bg-on-accent);background:var(--c-laterite);border-color:var(--c-laterite)}
.evs-do svg{flex:none;width:1.25rem;height:1.25rem;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.evs a:focus-visible,.evs button:focus-visible{outline:3px solid var(--c-highlight);outline-offset:2px}
.evs-small{margin:.35rem 0 0;font-size:.85rem;color:var(--c-text-light)}
.evs-x{position:absolute;top:.75rem;right:.75rem;z-index:2;display:grid;place-items:center;width:2.75rem;height:2.75rem;padding:0;color:#14110d;background:#fffdf9;border:0;border-radius:50%;box-shadow:0 2px 10px -2px #0000008c;cursor:pointer}
.evs-x svg{width:1.2rem;height:1.2rem;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}
@media (max-width:44rem){
.evs-do a,.evs-do button{font-size:.95rem}
.evs{width:100%;max-height:92vh;max-height:92dvh;margin:auto 0 0;border-radius:20px 20px 0 0;transform:translateY(40px)}
.evs-in{display:block;overflow-y:auto;overscroll-behavior:contain}
.evs-art{height:min(44vh,22rem)}
.evs-art img{max-height:min(44vh,22rem)}
.evs-body{padding:1.1rem 1rem calc(1rem + env(safe-area-inset-bottom,0px));overflow:visible}
.evs-kind{margin-right:0}
.evs h2{font-size:1.4rem}
}
@media (prefers-reduced-motion:reduce){.evs{transition:none;transform:none}}
`;

const ICON = {
	close: '<path d="M6 6l12 12M18 6L6 18"/>',
	day: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
	place: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
	price: '<path d="M4 8.5V6h16v2.5a3.5 3.5 0 0 0 0 7V18H4v-2.5a3.5 3.5 0 0 0 0-7z"/><path d="M13.5 6v12" stroke-dasharray="2 2.5"/>',
	who: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20c.8-4 3.8-6 7.5-6s6.7 2 7.5 6"/>',
	add: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M12 12.5v5M9.5 15h5"/>',
	send: '<path d="M4 12v7h16v-7M12 15V4M8 7.5L12 3.5l4 4"/>',
	chat: '<path d="M4 20l1.3-4.2A8 8 0 1 1 8.4 19z"/><path d="M9 9.5c.3 2.8 2.7 5.2 5.5 5.5"/>',
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

function el(tag, attributes = {}, children = []) {
	const node = document.createElement(tag);
	for (const [name, value] of Object.entries(attributes)) {
		if (value === null || value === undefined || value === false) continue;
		if (name === 'text') node.textContent = value;
		else if (name === 'html') node.innerHTML = value; // the icons above, never the calendar's words
		else node.setAttribute(name, value);
	}
	for (const child of [].concat(children)) if (child) node.append(child);
	return node;
}

const long = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const short = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

let dialog = null;
let returnTo = null;
let pushed = false; // whether opening it added the history entry Back should undo

function build() {
	if (dialog) return dialog;
	document.head.append(el('style', { text: STYLES }));
	dialog = el('dialog', { class: 'evs', 'aria-labelledby': 'evs-title' });
	dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
	dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
	dialog.addEventListener('close', () => {
		document.documentElement.classList.remove('evs-locked');
		returnTo?.focus?.({ preventScroll: true });
		returnTo = null;
	});
	addEventListener('popstate', () => { if (dialog.open) shut(); });
	document.body.append(dialog);
	return dialog;
}

/** Take the sheet away; the address is somebody else's job. */
function shut() {
	if (!dialog.open) return;
	dialog.classList.remove('is-open');
	const done = () => dialog.open && dialog.close();
	if (motionOff()) done();
	else setTimeout(done, 200);
}

function close() {
	if (pushed) {
		pushed = false;
		history.back(); // popstate shuts it
	} else {
		history.replaceState(history.state, '', location.pathname + location.search);
		shut();
	}
}

const fact = (icon, title, note) => {
	const row = el('li', { html: svg(icon) });
	row.append(el('div', {}, [el('strong', { text: title }), note ? el('span', { text: note }) : null]));
	return row;
};

const action = (tag, icon, label, attributes) => {
	const node = el(tag, { ...attributes, html: icon ? svg(icon) : '' });
	node.append(label);
	return node;
};

const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

export function open(card, opener) {
	const d = card.dataset;
	const sheet = build();
	const dated = Boolean(d.starts);
	const place = card.querySelector('[data-fact="place"]')?.textContent.trim() || '';
	const facts = {};
	for (const row of card.querySelectorAll('.event-facts div')) facts[row.querySelector('dt').textContent] = row.querySelector('dd').textContent;
	const pic = card.querySelector('.event-pic img');
	const address = `${location.origin}${d.page || `/events#${card.id}`}`; // its own page, which shows its picture when it is sent

	let when = card.querySelector('.event-line')?.textContent.trim() || '';
	let label = 'Every year';
	if (dated) {
		const { starts, ends } = span(card);
		label = relativeLabel(starts, ends);
		when = +starts === +ends ? long.format(starts) : `${short.format(starts)} to ${short.format(ends)} ${ends.getFullYear()}`;
	}

	const add = dated ? action('button', 'add', 'Add to calendar', { type: 'button' }) : null;
	add?.addEventListener('click', () => addToCalendar(card, add));

	const words = `${d.title}${dated ? `, ${when}` : ''}${place ? `, ${place}` : ''}`;
	const send = action('button', 'send', navigator.share ? 'Share' : 'Copy link', { type: 'button' });
	send.addEventListener('click', async () => {
		if (navigator.share) {
			try { await navigator.share({ title: d.title, text: words, url: address }); } catch { /* they changed their mind */ }
			return;
		}
		try {
			await navigator.clipboard.writeText(address);
			send.lastChild.textContent = 'Copied';
		} catch {
			send.lastChild.textContent = 'Copy it from the address bar';
		}
	});

	const from = host(d.posterFrom);
	const credit = 'posterFrom' in d && (d.posterCredit || from)
		? el('p', { class: 'evs-small' }, [
			d.posterCredit ? `Picture: ${d.posterCredit}` : 'Picture: the organiser’s, from ',
			d.posterCredit && from ? ', from ' : null,
			from ? el('a', { href: d.posterFrom, rel: 'noopener', text: from }) : null,
			'.',
		])
		: null;

	const x = el('button', { type: 'button', class: 'evs-x', 'aria-label': 'Close', html: svg('close') });
	x.addEventListener('click', close);

	const art = el('div', { class: `evs-art${d.poster ? '' : ' is-drawn'}`, style: d.poster ? card.querySelector('.event-pic').getAttribute('style') : null }, [
		el('img', { src: d.poster || pic?.getAttribute('src'), width: d.posterW, height: d.posterH, alt: '' }),
	]);

	sheet.replaceChildren(x, el('div', { class: 'evs-in' }, [
		art,
		el('div', { class: 'evs-body' }, [
			el('p', { class: 'evs-kind' }, [el('b', { text: label }), card.querySelector('.event-tag')?.textContent.trim()]),
			el('h2', { id: 'evs-title', text: d.title }),
			el('ul', { class: 'evs-facts' }, [
				fact('day', when, d.time || (dated ? 'We have no time for it: check with the organiser' : 'Next dates not announced yet')),
				place ? fact('place', place) : null,
				facts.Entry ? fact('price', facts.Entry) : null,
				facts.Organiser ? fact('who', facts.Organiser, 'Organiser') : null,
			]),
			el('p', { class: 'evs-text', text: card.querySelector('.event-description')?.textContent.trim() || '' }),
			el('div', { class: 'evs-do' }, [
				d.url ? action('a', '', 'Tickets and details ↗', { class: 'is-main', href: d.url, target: '_blank', rel: 'noopener' }) : null,
				add,
				place ? action('a', 'place', 'Directions', { href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place}${/nairobi|naivasha/i.test(place) ? '' : ', Nairobi'}, Kenya`)}`, target: '_blank', rel: 'noopener' }) : null,
				action('a', 'chat', 'WhatsApp', { href: `https://wa.me/?text=${encodeURIComponent(`${words}\n${address}`)}`, target: '_blank', rel: 'noopener' }),
				send,
				d.page ? action('a', '', 'Full page', { href: d.page }) : null,
			]),
			el('p', { class: 'evs-small', text: `${facts.Checked ? `Checked ${facts.Checked}. ` : ''}Dates in Nairobi move: look at the organiser’s own page before you travel.` }),
			credit,
		]),
	]));

	if (sheet.open) return;
	returnTo = opener || null;
	pushed = false;
	if (location.hash.slice(1) !== card.id) {
		// On another page (the home page) the address stays that page's.
		const here = location.pathname.replace(/\/$/, '') === '/events' ? `#${card.id}` : location.pathname + location.search;
		history.pushState({ event: card.id }, '', here);
		pushed = true;
	}
	sheet.showModal();
	document.documentElement.classList.add('evs-locked');
	x.focus({ preventScroll: true });
	// Two frames, so the closed state paints first; a timer, because a tab that
	// is not painting never gets a frame.
	const show = () => sheet.classList.add('is-open');
	requestAnimationFrame(() => requestAnimationFrame(show));
	setTimeout(show, 60);
}
