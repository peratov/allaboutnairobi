// The feedback form (/feedback/new): three steps in one form - what kind,
// what it is, and an email to hear back - sent as JSON to
// /api/lost-found?r=feedback. A link from a page carries ?kind= and ?page=,
// which choose the kind and fill the page; for a problem, the device and
// browser are worked out here, roughly, and shown before they are sent.
// While the reader types, anything on the board that sounds the same is
// listed, so they can back it rather than send it twice; the last step
// previews the card as the board would draw it.
//
// Lazy, on [data-feedback-form]; the default export starts it.

const API = '/api/lost-found?r=feedback';
const OPEN = new Set(['review', 'planned', 'progress']);
const STATUS = { review: 'Under review', planned: 'Planned', progress: 'In progress', done: 'Done', declined: 'Not doing' };
const SHORT = { bug: 'Bug', idea: 'Idea', content: 'Correction', other: 'Other' };
// Words too common to say two items are alike.
const STOP = new Set('a an and are at be but by can do for from guide guides has have how i in is it its me my no not of on or page please site that the this to was what when where which with would you your nairobi kenya'.split(' '));
const wordsOf = (text) => new Set((String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ing|es|s)$/, '')));

function el(tag, attrs = {}, children = []) {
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

const WORDS = {
	bug: { title: 'What went wrong, in a line', details: 'What you did, what you expected, and what happened instead', placeholder: 'The salary calculator shows nothing on my phone', more: 'I typed my salary and the answer stayed blank' },
	idea: { title: 'Your idea, in a line', details: 'What would help, and why', placeholder: 'A guide to renewing a passport from abroad', more: 'What would help, and why' },
	content: { title: 'What is wrong, in a line', details: 'What the guide says, what it should say, and where you saw that', placeholder: 'The passport fee on this page has changed', more: 'The guide says one thing; the office now says another' },
	other: { title: 'In a line', details: 'The details', placeholder: '', more: '' },
};

// A rough description of the device: enough to reproduce a bug, nothing that
// tells one phone from another.
function device() {
	const ua = navigator.userAgent;
	const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iPhone or iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Other';
	const browser = /FBAN|FBAV|Instagram/.test(ua) ? 'Facebook or Instagram' : /WhatsApp/.test(ua) ? 'WhatsApp' : /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'another browser';
	const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone ? ', the installed app' : '';
	return `${os}, ${browser}${app}, ${innerWidth} wide`;
}

export default function initializeFeedbackForm() {
	const form = document.querySelector('[data-feedback-form]');
	if (!form || form.dataset.ready) return;
	form.dataset.ready = '1';

	const steps = [...form.querySelectorAll('[data-step]')];
	const back = form.querySelector('[data-fb-back]');
	const next = form.querySelector('[data-fb-next]');
	const rail = document.querySelector('[data-fb-rail]');
	const stepN = document.querySelector('[data-fb-stepn]');
	const similar = form.querySelector('[data-fb-similar]');
	let board = null;
	const error = form.querySelector('[data-fb-error]');
	const done = document.querySelector('[data-fb-done]');
	const deviceLine = form.querySelector('[data-fb-device]');
	const left = form.querySelector('[data-fb-left]');
	let step = 1;
	let sending = false;

	const params = new URLSearchParams(location.search);
	const kindBox = (id) => form.querySelector(`input[name=kind][value="${id}"]`);
	if (params.get('kind') && kindBox(params.get('kind'))) kindBox(params.get('kind')).checked = true;
	if (params.get('page')) form.elements.page.value = params.get('page').slice(0, 160);
	const kind = () => form.elements.kind.value || 'idea';

	function words() {
		const w = WORDS[kind()] || WORDS.other;
		form.querySelector('[data-fb-title-label]').textContent = w.title;
		form.querySelector('[data-fb-details-label]').textContent = w.details;
		form.elements.title.placeholder = w.placeholder;
		form.elements.details.placeholder = w.more;
		const bug = kind() === 'bug';
		deviceLine.hidden = !bug;
		deviceLine.textContent = bug ? `We will send your device with it, to help us see the problem: ${device()}.` : '';
		const label = form.querySelector('input[name=kind]:checked')?.closest('label')?.querySelector('b')?.textContent || '';
		form.querySelector('[data-fb-kindline]').replaceChildren(
			el('span', { class: 'fb-kind', 'data-kind': kind(), text: SHORT[kind()] || kind() }), ` ${label} `,
			el('button', { type: 'button', class: 'fb-link', text: 'Change', onclick: () => { clearErrors(); show(1); form.querySelector('input[name=kind]:checked')?.focus(); } }),
		);
	}

	// --- already on the board? ---------------------------------------------------------

	async function loadBoard() {
		if (board) return board;
		board = [];
		try {
			const response = await fetch('/api/lost-found?r=feedback-board', { credentials: 'same-origin' });
			if (response.ok) board = (await response.json()).items || [];
		} catch { /* the form works without it */ }
		return board;
	}
	let timer = 0;
	function lookAlike() {
		clearTimeout(timer);
		timer = setTimeout(async () => {
			const mine = wordsOf(`${form.elements.title.value} ${form.elements.title.value} ${form.elements.details.value}`);
			if (mine.size < 2 || !(await loadBoard()).length) { similar.hidden = true; return; }
			const scored = board.filter((i) => i.status !== 'declined').map((i) => {
				const theirs = wordsOf(`${i.title} ${i.title} ${i.details}`);
				let shared = 0;
				for (const w of mine) if (theirs.has(w)) shared++;
				return { i, shared, score: shared / Math.min(mine.size, theirs.size || 1) };
			}).filter((x) => x.shared >= 2 && x.score >= 0.25).sort((a, b) => b.score - a.score).slice(0, 3);
			similar.hidden = !scored.length;
			similar.querySelector('ul').replaceChildren(...scored.map(({ i }) => el('li', {}, [
				el('a', { href: `/feedback#idea=${i.ref}`, target: '_blank', rel: 'noopener' }, [
					el('strong', { text: i.title }),
					el('span', { class: 'fb-similar-meta' }, [
						el('span', { class: 'fb-status-chip', 'data-status': i.status }, [el('i', { 'aria-hidden': 'true' }), STATUS[i.status] || i.status]),
						OPEN.has(i.status) ? el('span', { text: `${i.votes} vote${i.votes === 1 ? '' : 's'} · back it ➞` }) : el('span', { text: 'see it ➞' }),
					]),
				]),
			])));
		}, 350);
	}
	form.elements.title.addEventListener('input', lookAlike);
	form.elements.details.addEventListener('input', lookAlike);

	function clearErrors() {
		error.hidden = true;
		for (const e of form.querySelectorAll('[data-error]')) { e.hidden = true; e.textContent = ''; }
		for (const f of form.querySelectorAll('[aria-invalid]')) f.removeAttribute('aria-invalid');
	}

	function flag(name, message) {
		const slot = form.querySelector(`[data-error="${name}"]`);
		const field = form.elements[name];
		if (slot && field) {
			slot.textContent = message;
			slot.hidden = false;
			field.setAttribute('aria-invalid', 'true');
			const where = steps.findIndex((s) => s.contains(field)) + 1;
			if (where && where !== step) show(where);
			field.focus();
		} else {
			error.textContent = message;
			error.hidden = false;
		}
	}

	// The same checks the server makes, so most mistakes are caught here.
	function check(n) {
		if (n !== 2) return true;
		const title = form.elements.title.value.trim();
		const details = form.elements.details.value.trim();
		const long = /\d[\d\s.\-/]{6,}\d/;
		const mail = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
		if (title.length < 6) return flag('title', 'Say a little more - a short line is enough.'), false;
		if (long.test(title) || mail.test(title)) return flag('title', 'Leave out phone and card numbers and emails - this may be published.'), false;
		if (details.length < 20) return flag('details', 'Say a little more, so we can act on it.'), false;
		if (long.test(details) || mail.test(details)) return flag('details', 'Leave out phone and card numbers and emails - this may be published.'), false;
		return true;
	}

	function review() {
		const box = form.querySelector('[data-fb-review]');
		const k = kind();
		const title = form.elements.title.value.trim();
		const details = form.elements.details.value.trim();
		const page = form.elements.page.value.trim();
		const quiet = k === 'bug' || k === 'content';
		const extra = [
			page ? ['Page', page] : null,
			k === 'bug' ? ['Device', device()] : null,
		].filter(Boolean);
		box.replaceChildren(...[
			el('p', { class: 'fb-review-note', text: quiet
				? 'Problems and corrections are usually fixed without going on the board. This is what we will read:'
				: 'Once a person has read it, it could go on the board like this:' }),
			el('div', { class: 'fb-card fb-preview', 'data-status': 'review' }, [
				el('span', { class: 'fb-votes is-closed', 'aria-hidden': 'true' }, [el('b', { text: '0' })]),
				el('div', { class: 'fb-card-main' }, [
					el('span', { class: 'fb-card-title', text: title }),
					el('p', { class: 'fb-card-text', text: details }),
					el('div', { class: 'fb-card-meta' }, [
						el('span', { class: 'fb-status-chip', 'data-status': 'review' }, [el('i', { 'aria-hidden': 'true' }), 'Under review']),
						el('span', { class: 'fb-kind', 'data-kind': k, text: SHORT[k] || k }),
						el('span', { class: 'fb-when', text: 'sent today' }),
					]),
				]),
			]),
			extra.length ? el('dl', {}, extra.map(([dt, dd]) => el('div', {}, [el('dt', { text: dt }), el('dd', { text: dd })]))) : null,
			el('p', {}, [el('button', { type: 'button', class: 'fb-link', text: 'Change the words', onclick: () => { show(2); form.elements.title.focus(); } })]),
		].filter(Boolean));
	}

	function show(n) {
		step = n;
		steps.forEach((s, i) => { s.hidden = i + 1 !== n; });
		back.hidden = n === 1;
		next.textContent = n === steps.length ? 'Send' : 'Next';
		stepN.textContent = `Step ${n} of ${steps.length}`;
		for (const li of rail.querySelectorAll('[data-rail]')) {
			const i = Number(li.dataset.rail);
			li.className = i < n ? 'is-done' : i === n ? 'is-now' : '';
			const b = li.querySelector('button');
			b.disabled = i > n;
			if (i === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
		}
		if (n === 2) words();
		if (n === 3) review();
	}

	form.addEventListener('change', (event) => {
		if (event.target.name === 'kind' && step === 1) setTimeout(() => { show(2); form.elements.title.focus(); }, 150);
	});
	back.addEventListener('click', () => { clearErrors(); show(step - 1); });
	rail.addEventListener('click', (event) => {
		const b = event.target.closest('[data-fb-goto]');
		const n = Number(b?.dataset.fbGoto);
		if (!n || n >= step) return;
		clearErrors();
		show(n);
	});
	const count = () => {
		const box = form.elements.details;
		left.textContent = `${box.value.length} / ${box.maxLength}`;
		left.classList.toggle('is-near', box.maxLength - box.value.length < 100);
	};
	count();
	form.elements.details.addEventListener('input', count);

	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		clearErrors();
		if (!check(step)) return;
		if (step < steps.length) {
			show(step + 1);
			steps[step - 1].querySelector('input, textarea')?.focus();
			return;
		}
		if (sending) return;
		sending = true;
		next.disabled = true;
		next.textContent = 'Sending…';
		try {
			const response = await fetch(API, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				credentials: 'same-origin',
				body: JSON.stringify({
					kind: kind(),
					title: form.elements.title.value,
					details: form.elements.details.value,
					page: form.elements.page.value,
					device: kind() === 'bug' ? device() : '',
					// The box is there only when the site can send email.
					contact_email: form.elements.contact_email?.value || '',
					website: form.elements.website.value,
				}),
			});
			const data = await response.json().catch(() => ({}));
			if (!response.ok) {
				const field = { title: 'title', short: 'details', long: 'details', number: 'details', contact: 'details', email: 'contact_email', page: 'page', missing: 'details', kind: '' }[data.code];
				const named = data.error && /^The summary/.test(data.error) ? 'title' : field;
				throw Object.assign(new Error(data.error || 'That did not go through. Try again.'), { field: named });
			}
			form.hidden = true;
			rail.hidden = true;
			stepN.textContent = '';
			done.querySelector('[data-fb-done-text]').textContent = form.elements.contact_email?.value.trim()
				? `We have it, and a person will read it. We will email you when it moves. Its reference is ${data.ref}.`
				: kind() === 'bug' || kind() === 'content'
					? `We have it, and a person will read it. Most problems are simply fixed. Its reference is ${data.ref}.`
					: `We have it, and a person will read it. Ideas we take on go up on the board. Its reference is ${data.ref}.`;
			done.hidden = false;
			done.focus();
		} catch (failure) {
			flag(failure.field || '', failure.message);
			next.textContent = 'Send';
		} finally {
			sending = false;
			next.disabled = false;
		}
	});

	// Arriving from a "Report a problem" link, the kind is already chosen.
	show(params.get('kind') && kindBox(params.get('kind')) ? 2 : 1);
}
