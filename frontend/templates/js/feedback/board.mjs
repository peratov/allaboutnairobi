// The feedback board (/feedback): the published items as one list, filtered
// by where they stand, kind and words, sorted and voted on; the same items as
// a roadmap (Now, Next, Later, Shipped); and the counts in the hero. An item
// opens in a sheet at #idea=<ref>; #roadmap opens the roadmap. One vote per device: a
// random id kept on this device, which the server turns into an HMAC it cannot turn back.
//
// Lazy, on [data-feedback-board]; the default export starts it.

const API = '/api/lost-found';
const KEY = 'aan:feedback';

function element(tag, attrs = {}, children = []) {
	const node = document.createElement(tag);
	for (const [key, value] of Object.entries(attrs)) {
		if (value === null || value === undefined || value === false) continue;
		if (key === 'text') node.textContent = value;
		else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
		else node.setAttribute(key, value === true ? '' : value);
	}
	node.append(...[].concat(children).filter(Boolean));
	return node;
}

function local() {
	let value = {};
	try { value = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* private mode */ }
	if (!value.device) {
		const bytes = crypto.getRandomValues(new Uint8Array(18));
		value.device = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	}
	value.votes = Array.isArray(value.votes) ? value.votes : [];
	return value;
}
function keep(value) {
	try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* fine */ }
}

const HORIZON = { next: 'Next', later: 'Later' };
const OPEN = new Set(['review', 'planned', 'progress']);
const STEPS = ['review', 'planned', 'progress', 'done'];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const dayOf = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
function ago(iso) {
	const days = Math.floor((Date.now() - new Date(iso)) / 86400000);
	if (days < 1) return 'today';
	if (days === 1) return 'yesterday';
	if (days < 14) return `${days} days ago`;
	if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
	return dayOf(iso);
}

const thumb = () => {
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('viewBox', '0 0 24 24');
	svg.setAttribute('aria-hidden', 'true');
	const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
	path.setAttribute('d', 'M12 5l6 7h-4v7h-4v-7H6z');
	svg.append(path);
	return svg;
};

export default function initializeFeedbackBoard() {
	const root = document.querySelector('[data-feedback-board]');
	if (!root || root.dataset.ready) return;
	root.dataset.ready = '1';
	const page = root.closest('main') || document;

	const me = local();
	let items = [];
	let kinds = new Map();
	let statuses = new Map();
	let kind = '';
	let status = 'open';
	let words = [];
	let sort = 'votes';
	let view = 'ideas';
	let sheet = null;

	const q = root.querySelector('[data-fb-q]');
	const sortBox = root.querySelector('[data-fb-sort]');
	const kindBox = root.querySelector('[data-fb-kind]');
	const count = root.querySelector('[data-fb-count]');
	const list = root.querySelector('[data-fb-list]');

	const params = new URLSearchParams(location.search);
	if (params.get('kind')) kind = params.get('kind');
	if (params.get('q')) { q.value = params.get('q'); words = q.value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []; }
	if (params.get('status')) status = params.get('status');
	kindBox.value = kind;

	const label = (id) => statuses.get(id)?.label || id;

	async function vote(item, button) {
		const on = !me.votes.includes(item.ref);
		button.disabled = true;
		try {
			const response = await fetch(`${API}?r=feedback-vote`, {
				method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
				body: JSON.stringify({ ref: item.ref, device: me.device, on }),
			});
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'That did not go through. Try again.');
			me.votes = on ? [...new Set([...me.votes, item.ref])] : me.votes.filter((r) => r !== item.ref);
			keep(me);
			item.votes = data.votes;
			draw();
			if (sheet?.open && sheet.dataset.ref === item.ref) openSheet(item.ref, { replace: true });
		} catch (error) {
			button.disabled = false;
			button.title = error.message;
			const note = button.parentElement.querySelector('.fb-vote-error') || element('small', { class: 'fb-vote-error', role: 'alert' });
			note.textContent = error.message;
			button.after(note);
		}
	}

	function voteButton(item, big = false) {
		const closed = !OPEN.has(item.status);
		const mine = me.votes.includes(item.ref);
		const n = element('b', { text: String(item.votes) });
		if (closed) {
			return element('span', { class: `fb-votes is-closed${big ? ' is-big' : ''}`, title: 'Voting has closed' }, [
				thumb(), big ? element('span', { text: plural(item.votes, 'vote') }) : n,
			]);
		}
		return element('button', {
			type: 'button',
			class: `fb-votes${big ? ' is-big' : ''}`,
			'aria-pressed': String(mine),
			'aria-label': `${mine ? 'You want this' : 'I want this too'}: ${plural(item.votes, 'vote')}`,
			onclick: (event) => { event.stopPropagation(); vote(item, event.currentTarget); },
		}, [thumb(), n, big ? element('span', { text: mine ? 'You want this' : 'I want this too' }) : null]);
	}

	const statusChip = (id) => element('span', { class: 'fb-status-chip', 'data-status': id }, [element('i', { 'aria-hidden': 'true' }), label(id)]);
	const kindChip = (item) => element('span', { class: 'fb-kind', 'data-kind': item.kind, text: kinds.get(item.kind)?.short || item.kind });

	function card(item) {
		const excerpt = item.reply
			? element('p', { class: 'fb-card-text is-reply' }, [element('b', { text: 'Our reply: ' }), item.reply])
			: element('p', { class: 'fb-card-text', text: item.details });
		const when = item.status === 'review' ? `sent ${ago(item.created_at)}` : `${label(item.status).toLowerCase()} ${ago(item.status_at)}`;
		return element('li', { class: 'fb-card', 'data-status': item.status }, [
			voteButton(item),
			element('div', { class: 'fb-card-main' }, [
				element('a', { class: 'fb-card-title', href: `#idea=${item.ref}`, text: item.title }),
				excerpt,
				element('div', { class: 'fb-card-meta' }, [
					statusChip(item.status),
					item.horizon ? element('span', { class: 'fb-horizon', 'data-horizon': item.horizon, text: HORIZON[item.horizon] }) : null,
					kindChip(item),
					item.from_us ? element('span', { class: 'fb-us', text: 'From us' }) : null,
					item.merged ? element('span', { class: 'fb-merged', text: `+${plural(item.merged, 'reader')} asked` }) : null,
					element('span', { class: 'fb-when', text: when }),
				]),
			]),
		]);
	}

	function laneCard(item) {
		return element('li', { class: 'fb-lane-card' }, [
			element('a', { href: `#idea=${item.ref}` }, [
				element('strong', { text: item.title }),
				element('span', { class: 'fb-lane-meta' }, [
					kindChip(item),
					item.status === 'done' ? element('span', { text: `Shipped ${dayOf(item.shipped?.at || item.status_at)}` }) : item.votes ? element('span', { text: plural(item.votes, 'vote') }) : null,
				]),
			]),
		]);
	}

	function matches(item, withStatus = true) {
		if (kind && item.kind !== kind) return false;
		if (withStatus) {
			if (status === 'open' ? !OPEN.has(item.status) : item.status !== status) return false;
		}
		if (!words.length) return true;
		const text = `${item.title} ${item.details} ${item.reply}`.toLowerCase();
		return words.every((w) => text.includes(w));
	}

	const order = {
		votes: (a, b) => b.votes - a.votes || String(b.status_at).localeCompare(String(a.status_at)),
		new: (a, b) => String(b.created_at).localeCompare(String(a.created_at)),
		moved: (a, b) => String(b.status_at).localeCompare(String(a.status_at)),
	};
	const shippedOrder = (a, b) => String(b.shipped?.at || b.status_at).localeCompare(String(a.shipped?.at || a.status_at));

	function empty() {
		const filtered = kind || words.length;
		return element('li', { class: 'fb-empty' }, [
			element('b', { text: filtered ? 'Nothing here matches.' : status === 'done' ? 'Nothing shipped yet.' : 'Nothing here yet.' }),
			filtered
				? element('button', { type: 'button', class: 'fb-secondary', text: 'Clear the search', onclick: () => { q.value = ''; words = []; kind = ''; kindBox.value = ''; draw(); } })
				: element('a', { class: 'fb-secondary', href: '/feedback/new', text: 'Be the first: send an idea' }),
		]);
	}

	// The counts, in the hero and on every filter, follow the search and the kind.
	function counts() {
		const pool = items.filter((i) => matches(i, false));
		const n = { open: pool.filter((i) => OPEN.has(i.status)).length };
		for (const id of [...STEPS, 'declined']) n[id] = pool.filter((i) => i.status === id).length;
		for (const el of page.querySelectorAll('[data-fb-n]')) el.textContent = String(n[el.dataset.fbN] ?? 0);
		return n;
	}

	function drawStats() {
		const stat = (k, v) => { const el = page.querySelector(`[data-fb-stat="${k}"]`); if (el) el.textContent = String(v); };
		stat('open', items.filter((i) => OPEN.has(i.status)).length);
		stat('votes', items.reduce((sum, i) => sum + (i.votes || 0), 0));
		stat('done', items.filter((i) => i.status === 'done').length);
		const mine = root.querySelector('[data-fb-mine]');
		const backed = me.votes.filter((r) => items.some((i) => i.ref === r && OPEN.has(i.status))).length;
		mine.hidden = !backed;
		mine.textContent = backed ? `You have backed ${plural(backed, 'idea')} on this device.` : '';
		const recent = root.querySelector('[data-fb-shipped]');
		const done = items.filter((i) => i.status === 'done').sort(shippedOrder).slice(0, 3);
		recent.hidden = !done.length;
		recent.querySelector('ol').replaceChildren(...done.map((i) => element('li', {}, [
			element('a', { href: `#idea=${i.ref}` }, [
				element('span', { text: dayOf(i.shipped?.at || i.status_at) }),
				element('strong', { text: i.title }),
			]),
		])));
	}

	function drawRoadmap() {
		const pool = items.filter((i) => matches(i, false));
		const lanes = {
			now: pool.filter((i) => i.status === 'progress').sort(order.votes),
			next: pool.filter((i) => i.status === 'planned' && i.horizon !== 'later').sort(order.votes),
			later: pool.filter((i) => i.status === 'planned' && i.horizon === 'later').sort(order.votes),
			shipped: pool.filter((i) => i.status === 'done').sort(shippedOrder),
		};
		for (const [id, rows] of Object.entries(lanes)) {
			root.querySelector(`[data-fb-lane-n="${id}"]`).textContent = String(rows.length);
			root.querySelector(`[data-fb-lane="${id}"]`).replaceChildren(...(rows.length ? rows.map(laneCard) : [element('li', { class: 'fb-lane-empty', text: 'Nothing here right now.' })]));
		}
	}

	function draw() {
		const n = counts();
		drawStats();
		drawRoadmap();
		const shown = items.filter((i) => matches(i)).sort(status === 'done' && sort === 'votes' ? shippedOrder : order[sort] || order.votes);
		list.replaceChildren(...(shown.length ? shown.map(card) : [empty()]));
		const declined = root.querySelector('[data-fb-declined]');
		declined.hidden = !n.declined;
		declined.querySelector('[data-fb-list-declined]').replaceChildren(...items.filter((i) => i.status === 'declined' && matches(i, false)).map(card));
		const what = status === 'open' ? 'open' : label(status).toLowerCase();
		count.textContent = kind || words.length
			? `${shown.length} ${what} of ${items.length} on the board match`
			: status === 'open' ? `${plural(shown.length, 'idea')} open, most wanted first` : `${shown.length} ${what}`;
		for (const b of root.querySelectorAll('[data-fb-statuses] button')) b.setAttribute('aria-pressed', String(b.dataset.status === status));
	}

	function showView(next, { focus = false } = {}) {
		view = next;
		for (const t of root.querySelectorAll('[data-fb-view]')) t.setAttribute('aria-selected', String(t.dataset.fbView === view));
		for (const panel of root.querySelectorAll('[data-fb-panel]')) panel.hidden = panel.dataset.fbPanel !== view;
		root.classList.toggle('is-roadmap', view === 'roadmap');
		if (focus) root.querySelector(`[data-fb-view="${view}"]`).focus();
	}

	// --- one item, in a sheet ---------------------------------------------------------

	function tracker(item) {
		if (item.status === 'declined') {
			return element('p', { class: 'fb-declined-note' }, [element('b', { text: 'Not doing. ' }), `Decided ${dayOf(item.status_at)}.`]);
		}
		const when = new Map();
		for (const h of item.history || []) if (!when.has(h.status)) when.set(h.status, h.at);
		if (!when.has(item.status)) when.set(item.status, item.status_at);
		const reached = STEPS.indexOf(item.status);
		return element('ol', { class: 'fb-tracker', 'aria-label': 'How far it has got' }, STEPS.map((id, i) => element('li', {
			class: i < reached ? 'is-past' : i === reached ? 'is-now' : '',
			'data-status': id,
			'aria-current': i === reached ? 'step' : null,
		}, [
			element('i', { 'aria-hidden': 'true' }),
			element('b', { text: label(id) }),
			element('span', { text: when.has(id) && i <= reached ? dayOf(when.get(id)) : '' }),
		])));
	}

	function openSheet(ref, { replace = false } = {}) {
		const item = items.find((i) => i.ref === ref);
		if (!item) return;
		if (!sheet) {
			sheet = element('dialog', { class: 'fb-sheet', 'aria-labelledby': 'fb-sheet-title' });
			sheet.addEventListener('close', () => {
				if (location.hash.startsWith('#idea=')) history.replaceState(history.state, '', location.pathname + location.search);
			});
			sheet.addEventListener('click', (event) => { if (event.target === sheet) sheet.close(); });
			document.body.append(sheet);
		}
		sheet.dataset.ref = ref;
		const share = element('button', {
			type: 'button', class: 'fb-secondary', text: 'Copy link',
			onclick: async (event) => {
				const url = `${location.origin}/feedback#idea=${item.ref}`;
				const button = event.currentTarget;
				try {
					if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: item.title, url });
					else { await navigator.clipboard.writeText(url); button.textContent = 'Copied'; }
				} catch { /* cancelled */ }
			},
		});
		sheet.replaceChildren(...[
			element('div', { class: 'fb-sheet-head' }, [
				element('span', { class: 'fb-card-meta' }, [
					statusChip(item.status),
					item.horizon ? element('span', { class: 'fb-horizon', 'data-horizon': item.horizon, text: HORIZON[item.horizon] }) : null,
					kindChip(item),
					item.from_us ? element('span', { class: 'fb-us', text: 'From us' }) : null,
				]),
				element('button', { type: 'button', class: 'fb-close', 'aria-label': 'Close', text: '×', onclick: () => sheet.close() }),
			]),
			element('h2', { id: 'fb-sheet-title', text: item.title }),
			tracker(item),
			element('p', { class: 'fb-sheet-details', text: item.details }),
			item.page ? element('p', { class: 'fb-muted' }, ['About ', element('a', { href: item.page, text: item.page })]) : null,
			item.reply ? element('div', { class: 'fb-reply' }, [element('b', { text: 'From All About Nairobi' }), element('p', { text: item.reply })]) : null,
			item.horizon ? element('p', { class: 'fb-muted', text: item.horizon === 'next' ? 'Planned next: after what is being built now.' : 'Planned for later: wanted, and waiting its turn.' }) : null,
			item.shipped && (item.shipped.note || item.shipped.url) ? element('div', { class: 'fb-shipped-note' }, [
				element('b', { text: `Shipped ${dayOf(item.shipped.at)}` }),
				item.shipped.note && item.shipped.note.toLowerCase() !== item.title.toLowerCase() ? element('p', { text: item.shipped.note }) : null,
				item.shipped.url ? element('a', { class: 'fb-primary', href: item.shipped.url, text: 'See it ➞' }) : null,
			].filter(Boolean)) : null,
			item.merged ? element('p', { class: 'fb-muted', text: `${plural(item.merged, 'more reader')} asked for the same thing.` }) : null,
			element('p', { class: 'fb-sheet-sent fb-muted', text: `${item.from_us ? 'Added by us' : 'Sent by a reader'} ${dayOf(item.created_at)}` }),
			element('div', { class: 'fb-sheet-foot' }, [voteButton(item, true), share]),
		].filter(Boolean));
		if (!sheet.open) sheet.showModal();
		const hash = `#idea=${ref}`;
		if (location.hash !== hash) history[replace ? 'replaceState' : 'pushState'](history.state, '', hash);
	}

	function fromHash() {
		const m = location.hash.match(/^#idea=(I-[A-Z0-9]{5})$/i);
		if (m) openSheet(m[1].toUpperCase(), { replace: true });
		else if (sheet?.open) sheet.close();
		if (location.hash === '#roadmap') showView('roadmap');
	}
	addEventListener('hashchange', fromHash);
	addEventListener('popstate', fromHash);
	page.addEventListener('click', (event) => {
		const link = event.target.closest('a[href^="#idea="]');
		if (!link) return;
		event.preventDefault();
		openSheet(link.getAttribute('href').slice(6));
	});
	// A card is one big target; the title is the link, the vote its own button.
	root.addEventListener('click', (event) => {
		const c = event.target.closest('.fb-card');
		if (!c || event.target.closest('a, button')) return;
		if (getSelection()?.toString()) return;
		c.querySelector('.fb-card-title')?.click();
	});

	// --- controls ---------------------------------------------------------------------

	q.addEventListener('input', () => { words = q.value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []; draw(); });
	sortBox.addEventListener('change', () => { sort = sortBox.value; draw(); });
	kindBox.addEventListener('change', () => { kind = kindBox.value; draw(); });
	root.querySelector('[data-fb-statuses]').addEventListener('click', (event) => {
		const b = event.target.closest('button');
		if (!b) return;
		status = b.dataset.status;
		draw();
	});
	// The hero's rows open the list on that status.
	for (const a of page.querySelectorAll('[data-fb-goto]')) {
		a.addEventListener('click', (event) => {
			event.preventDefault();
			status = a.dataset.fbGoto;
			showView('ideas');
			draw();
			root.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
		});
	}
	const viewTabs = [...root.querySelectorAll('[data-fb-view]')];
	for (const tab of viewTabs) {
		tab.addEventListener('click', () => {
			showView(tab.dataset.fbView);
			history.replaceState(history.state, '', location.pathname + location.search + (view === 'roadmap' ? '#roadmap' : ''));
		});
		tab.addEventListener('keydown', (event) => {
			if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
			event.preventDefault();
			showView(view === 'ideas' ? 'roadmap' : 'ideas', { focus: true });
		});
	}

	(async () => {
		try {
			const response = await fetch(`${API}?r=feedback-board`, { credentials: 'same-origin' });
			const data = await response.json();
			if (!response.ok) throw new Error(data.error || 'The board did not load.');
			kinds = new Map(data.kinds.map((k) => [k.id, k]));
			statuses = new Map(data.statuses.map((s) => [s.id, s]));
			items = data.items;
			draw();
			root.classList.add('is-ready');
			fromHash();
		} catch (error) {
			list.replaceChildren(element('li', { class: 'fb-empty', role: 'alert' }, [element('b', { text: `${error.message} Try again in a minute.` })]));
			count.textContent = '';
		}
	})();
}
