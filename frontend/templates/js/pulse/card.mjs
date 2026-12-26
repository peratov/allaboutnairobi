// Nairobi Pulse's question card: the one place a vote is cast, on any page.
//
// Opened by pulse-prompt.mjs when it is time to ask a reader, and by the map
// at /pulse when someone presses "Add your answer". It asks one question, does
// the location check the first time (explained before the browser asks), casts
// the vote, shows how Nairobi answered, and offers the next question at random.
//
// Fetched only when a card is about to open, with its styles inside it, added
// to the page the first time it does: a reader who is never asked downloads
// none of this.

import { element } from '/js/utils/format.mjs';
import { checkLocation, chooseDistrict, currentPass, districts, myVotes, vote } from '/js/pulse/client.mjs';
import { snooze, unanswered } from '/js/components/pulse-prompt.mjs';

const count = (n) => Number(n || 0).toLocaleString('en-GB');
const pct = (x) => `${Math.round((x || 0) * 100)}%`;
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- the card ---------------------------------------------------------------------------------

// A pop-up over a dimmed page, a native <dialog> opened with showModal() - so
// the page behind is inert and the focus stays inside. It used to be a small
// card in a corner, and most readers neither answered nor closed it: it sat
// there. Now answering is the obvious thing - big buttons the width of the
// card - and leaving is a quiet "Skip" under them. There is no x in the
// corner and a tap on the dimmed page does nothing; Escape still closes it,
// because a keyboard or screen reader user must always have a way out. On a
// phone it rises from the bottom as a sheet, where a thumb is.
const STYLES = `
html.pp-locked{overflow:hidden}
.pp{box-sizing:border-box;width:min(30rem,calc(100vw - 2rem));max-width:none;max-height:min(90vh,44rem);margin:auto;padding:0;overflow:auto;overscroll-behavior:contain;color:var(--c-text);background:var(--c-bg-page);border:0;border-radius:22px;box-shadow:0 30px 80px -20px rgba(0,0,0,.6);opacity:0;transform:translateY(1.5rem) scale(.98);transition:opacity .22s ease,transform .28s cubic-bezier(.2,.8,.2,1)}
.pp.is-open{opacity:1;transform:none}
.pp::backdrop{background:rgba(12,9,6,.62);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
@media (max-width:40rem){.pp{width:100vw;max-height:92vh;margin:auto 0 0;border-radius:22px 22px 0 0;padding-bottom:env(safe-area-inset-bottom,0px);transform:translateY(100%)}.pp.is-open{transform:none}}
.pp-head{display:flex;align-items:center;justify-content:center;gap:.6rem;padding:1.1rem 1.25rem 0}
.pp-grip{display:none}
@media (max-width:40rem){.pp-head{padding-top:.6rem;flex-direction:column}.pp-grip{display:block;width:2.5rem;height:.3rem;border-radius:1rem;background:var(--c-border)}}
.pp-eyebrow{display:inline-flex;align-items:center;gap:.5em;font-size:.75rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--c-highlight)}
.pp-eyebrow::before{content:"";width:.5rem;height:.5rem;border-radius:50%;background:currentColor}
.pp-body{padding:.6rem 1.25rem 1.1rem;text-align:center}
.pp-kicker{margin:0 0 .4rem;font-size:.9rem;color:var(--c-text-light)}
.pp-q{margin:0 auto .5rem;max-width:24rem;font-family:var(--font-heading);font-size:1.45rem;line-height:1.25;color:var(--c-text-heading);outline:none}
.pp-context{margin:0 auto .6rem;max-width:24rem;font-size:.95rem;line-height:1.5;color:var(--c-text-light)}
.pp-options{display:grid;gap:.55rem;margin:1rem 0 .4rem;text-align:left}
.pp-options.is-pair{grid-template-columns:1fr 1fr}
.pp-option{display:flex;align-items:center;justify-content:center;gap:.65rem;min-height:3.4rem;padding:.5rem 1rem;font:inherit;font-size:1.05rem;font-weight:700;text-align:center;color:var(--c-text-heading);background:var(--c-bg-widget);border:1.5px solid var(--c-border-strong);border-radius:14px;cursor:pointer;transition:border-color .15s,background-color .15s,transform .1s}
.pp-option:hover{border-color:var(--c-highlight);background:var(--c-highlight-soft)}
.pp-option:active{transform:scale(.98)}
.pp-option[aria-pressed=true]{border-color:var(--c-highlight);background:var(--c-highlight-soft);box-shadow:inset 0 0 0 1px var(--c-highlight)}
.pp-option:disabled{cursor:progress;opacity:.7}
.pp-option:focus-visible,.pp-button:focus-visible,.pp-link:focus-visible{outline:3px solid var(--c-highlight);outline-offset:2px}
.pp-note{margin:.6rem auto 0;max-width:24rem;font-size:.8rem;line-height:1.45;color:var(--c-text-light)}
.pp-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:.5rem 1rem;margin-top:.9rem}
.pp-row:empty{display:none}
.pp-button{display:inline-flex;align-items:center;justify-content:center;min-height:3.1rem;padding:0 1.4rem;font:inherit;font-weight:700;color:var(--c-text-heading);text-decoration:none;background:var(--c-bg-widget);border:1.5px solid var(--c-border-strong);border-radius:999px;cursor:pointer}
.pp-button.is-primary{min-width:min(100%,16rem);color:var(--c-bg-on-accent);background:var(--c-highlight);border-color:var(--c-highlight)}
.pp-button:disabled{cursor:progress;opacity:.7}
.pp-link{display:inline-flex;align-items:center;min-height:2.5rem;padding:0 .25rem;font:inherit;font-size:.9rem;font-weight:600;color:var(--c-text-link);text-decoration:underline;text-underline-offset:.15em;background:none;border:0;cursor:pointer}
.pp-link.is-quiet{font-size:.82rem;font-weight:500;color:var(--c-text-light);text-decoration-color:transparent}
.pp-link.is-quiet:hover{text-decoration-color:currentColor}
.pp-foot{display:flex;flex-wrap:wrap;justify-content:center;gap:0 1.25rem;margin-top:.5rem}
.pp-bars{display:grid;gap:.6rem;margin:.9rem 0 0;padding:0;list-style:none;text-align:left}
.pp-bars li{margin:0}
.pp-bar{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.25rem .6rem;font-size:.95rem}
.pp-track{grid-column:1/-1;height:.6rem;overflow:hidden;background:var(--c-bg-widget);border-radius:1rem}
.pp-fill{display:block;height:100%;background:var(--c-border-strong);border-radius:1rem}
.pp-bar.is-yours{font-weight:700}
.pp-bar.is-yours .pp-fill{background:var(--c-highlight)}
.pp-message{margin:.7rem 0 0;padding:.6rem .8rem;font-size:.9rem;line-height:1.45;text-align:left;background:var(--c-warning-bg,var(--c-bg-widget));border-left:3px solid var(--c-warning-border,var(--c-highlight));border-radius:0 10px 10px 0}
.pp-or{display:flex;align-items:center;gap:.75rem;margin:1.1rem 0 .7rem;font-size:.8rem;font-weight:600;color:var(--c-text-light);text-transform:uppercase;letter-spacing:.06em}
.pp-or::before,.pp-or::after{content:"";flex:1;height:1px;background:var(--c-border)}
.pp-pick{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.5rem;text-align:left}
.pp-pick label{grid-column:1/-1;font-size:.9rem;font-weight:600;color:var(--c-text-heading)}
.pp-pick select{min-width:0;min-height:3.1rem;padding:0 .8rem;font:inherit;font-size:1rem;color:var(--c-text-heading);background:var(--c-bg-widget);border:1.5px solid var(--c-border-strong);border-radius:12px}
.pp-pick select:focus-visible{outline:3px solid var(--c-highlight);outline-offset:2px}
.pp-pick .pp-button{min-width:0}
.pp-share{display:flex;flex-wrap:wrap;justify-content:center;gap:.5rem;margin-top:1rem;padding-top:.9rem;border-top:1px solid var(--c-border)}
.pp-share p{flex-basis:100%;margin:0 0 .2rem;font-size:.9rem;color:var(--c-text-light)}
.pp-button.is-whatsapp{color:#fff;background:#1a7f4b;border-color:#1a7f4b}
.pp-busy{display:flex;align-items:center;justify-content:center;gap:.6rem;margin:.8rem 0}
.pp-busy::before{content:"";flex:none;width:1.2rem;height:1.2rem;border:3px solid var(--c-border);border-top-color:var(--c-highlight);border-radius:50%;animation:pp-spin .8s linear infinite}
@keyframes pp-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.pp,.pp-option{transition:none}.pp-busy::before{animation:none}}
@media print{.pp{display:none}}
`;

let card = null;

function addStyles() {
	if (document.getElementById('pulse-prompt-styles')) return;
	document.head.append(element('style', { id: 'pulse-prompt-styles', text: STYLES }));
}

function results(question, answer, min) {
	const tally = answer?.results;
	const total = tally?.total || 0;
	return {
		total,
		shown: total >= min,
		rows: question.options.map((o) => {
			const n = tally?.options?.find((x) => x.id === o.id)?.count || 0;
			return { id: o.id, label: o.label, n, share: total ? n / total : 0 };
		}),
	};
}

/**
 * Opens the card. `question` is the one to ask, or none to ask where the
 * reader is (`checkIn`); `option` an answer already chosen on the page; `pool`
 * the open questions "Next" picks from; `onShow`
 * hears each question the card moves to, `onClose` whether it was answered.
 */
// --- what happened, counted -----------------------------------------------------------------
//
// Each card reports once, when it closes or when the reader leaves with it
// open: what opened it and what the reader did - answered, how many in a row,
// "Not now", closed, "Don't ask me again", or nothing at all - and how the
// location check went. Counts only, added up by day; see _prompts/handlers.mjs.

function report(story) {
	if (story.sent) return;
	story.sent = true;
	const { sent, ...fields } = story;
	const body = JSON.stringify({ kind: 'pulse', ...fields });
	try {
		if (navigator.sendBeacon?.('/api/prompts?r=report', new Blob([body], { type: 'application/json' }))) return;
	} catch { /* fall back to fetch */ }
	fetch('/api/prompts?r=report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

window.addEventListener('pagehide', () => {
	if (!card) return;
	card.story.answers = card.answered;
	card.story.outcome = card.answered ? 'answered' : 'ignored';
	report(card.story);
});

export function openPulseCard({ question = null, option = null, pool = [], min = 10, why = 'page', paused = null, districts: list = null, onShow, onClose } = {}) {
	addStyles();
	if (card) closeCard({ quiet: true });
	const root = element('dialog', { class: 'pp', 'aria-labelledby': 'pp-q', 'data-clarity-mask': 'true' });
	const body = element('div', { class: 'pp-body' });
	root.append(element('div', { class: 'pp-head' }, [element('span', { class: 'pp-grip', 'aria-hidden': 'true' }), element('span', { class: 'pp-eyebrow', text: 'Nairobi Pulse' })]), body);
	document.body.append(root);
	card = {
		root, body, question, pool, min, why, paused, list, onShow, onClose, answered: 0, returnTo: document.activeElement,
		story: { why: question ? why : 'checkin', outcome: 'ignored', answers: 0, asked: false, located: '', map: false },
	};
	// Escape is the dialog's "cancel": the one way out besides Skip, kept for
	// keyboards and screen readers. A tap on the dimmed page does nothing.
	root.addEventListener('cancel', (event) => { event.preventDefault(); closeCard({ dismissed: true, how: 'close' }); });
	if (question) ask(question);
	else checkIn();
	// An answer tapped on the page itself (/pulse): the card opens already past
	// the question - straight to the count, or to where the reader is.
	if (question && option && !paused) choose(question, option);
	document.documentElement.classList.add('pp-locked');
	try { root.showModal(); } catch { root.setAttribute('open', ''); }
	// The closed position paints first, so the rise is seen; the timer is for a
	// tab that is not painting, which never gets the frame.
	requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('is-open')));
	setTimeout(() => root.classList.add('is-open'), 80);
	// The question is what is read first, not the first answer button, which
	// is where showModal() would otherwise put the focus.
	body.querySelector('.pp-q')?.focus({ preventScroll: true });
	return card;
}

export function closeCard({ dismissed = false, quiet = false, how = 'close' } = {}) {
	if (!card) return;
	const { root, onClose, answered, returnTo, story } = card;
	card = null;
	story.answers = answered;
	story.outcome = answered ? 'answered' : how;
	report(story);
	document.documentElement.classList.remove('pp-locked');
	root.classList.remove('is-open');
	setTimeout(() => { try { root.close(); } catch { /* fine */ } root.remove(); }, quiet || reduceMotion() ? 0 : 260);
	if (root.contains(document.activeElement)) returnTo?.focus?.({ preventScroll: true });
	onClose?.({ dismissed: dismissed && !answered, answered });
}

const heading = (text) => element('h2', { class: 'pp-q', id: 'pp-q', tabindex: '-1', text });
const mapLink = (q) => (location.pathname.startsWith('/pulse') ? null : element('a', {
	class: 'pp-link',
	href: `/pulse#q=${q.id}`,
	text: 'See how Nairobi answered',
	onclick: () => { if (card) card.story.map = true; },
}));

function ask(q, note = '') {
	if (!card) return;
	card.question = q;
	card.onShow?.(q);
	const mine = myVotes()[q.id];
	const pass = currentPass();
	card.body.replaceChildren(...[
		element('p', { class: 'pp-kicker', text: card.answered ? `Thank you. Here is another - ${card.answered} answered` : card.why === 'leaving' || card.why === 'back' ? 'Before you go: one question for Nairobi' : 'A quick question for Nairobi' }),
		heading(q.text),
		q.context ? element('p', { class: 'pp-context', text: q.context }) : null,
		card.paused ? element('p', { class: 'pp-message', text: card.paused }) : null,
		// Every answer a big button the width of the card - two short ones
		// side by side - so answering is the obvious thing to do.
		element('div', { class: `pp-options${q.options.length === 2 && q.options.every((o) => o.label.length <= 14) ? ' is-pair' : ''}`, role: 'group', 'aria-label': 'Answers' }, q.options.map((o) => element('button', {
			type: 'button',
			class: 'pp-option',
			'aria-pressed': String(mine === o.id),
			...(card.paused ? { disabled: '' } : {}),
			text: o.label,
			onclick: () => choose(q, o),
		}))),
		note ? element('p', { class: 'pp-message', role: 'alert', text: note }) : null,
		element('p', { class: 'pp-note', text: pass
			? `Counted in ${pass.district.name}${pass.how === 'self' ? ', the constituency you chose' : ', where you checked in'}. Only votes from inside Nairobi count.`
			: 'Only votes from inside Nairobi count, each in its own constituency.' }),
		element('div', { class: 'pp-row' }, [mapLink(q)].filter(Boolean)),
		// The way out, quiet and under everything else.
		element('div', { class: 'pp-foot' }, [
			element('button', { type: 'button', class: 'pp-link is-quiet', text: card.why === 'page' ? 'Close' : 'Skip', onclick: () => closeCard({ dismissed: true, how: card.why === 'page' ? 'close' : 'notnow' }) }),
			card.why === 'page' || card.why === 'test' ? null : element('button', { type: 'button', class: 'pp-link is-quiet', text: "Don't ask me again", onclick: () => { snooze(); closeCard({ dismissed: true, how: 'never' }); } }),
		].filter(Boolean)),
	].filter(Boolean));
}

function choose(q, option) {
	if (!currentPass()) return locateFor(q, option);
	return send(q, option);
}

function busy(text) {
	card.body.querySelectorAll('button').forEach((b) => { b.disabled = true; });
	card.body.append(element('p', { class: 'pp-busy', role: 'status', text }));
}

// A first vote: where the reader is, asked once a week. The phone's location
// is the quick way and comes first; a reader who will not or cannot share it
// - many refuse, and the browsers inside WhatsApp and Facebook often cannot -
// chooses their district from the list instead, and the vote counts there.
function locateFor(q, option, problem = '', { focusPick = false } = {}) {
	card.story.asked = true;
	const select = element('select', { id: 'pp-district', name: 'district' }, [
		element('option', { value: '', text: 'Choose your constituency' }),
	]);
	districts(card.list).then((list) => {
		select.append(...list.map((d) => element('option', { value: d.id, text: d.name })));
		select.append(element('option', { value: 'outside', text: "I'm not in Nairobi" }));
		// The area a reader chose in the installed app (js/app/store.mjs), chosen
		// for them here; they still press the button.
		try {
			const mine = JSON.parse(localStorage.getItem('aaa:area'));
			if (mine && list.some((d) => d.id === mine.id)) select.value = mine.id;
		} catch { /* no area */ }
	}).catch(() => {});
	const pick = element('form', { class: 'pp-pick', onsubmit: (event) => { event.preventDefault(); picked(q, option, select.value); } }, [
		element('label', { for: 'pp-district', text: 'Choose the constituency you live or work in' }),
		select,
		element('button', { type: 'submit', class: 'pp-button', text: option ? 'Vote' : 'Done' }),
	]);
	card.body.replaceChildren(...[
		element('p', { class: 'pp-kicker', text: option ? `Your answer: ${option.label}` : '' }),
		heading('Which part of Nairobi are you in?'),
		element('p', { class: 'pp-context', text: 'Votes are counted by constituency, so we ask once a week. Your exact position is never kept.' }),
		problem ? element('p', { class: 'pp-message', role: 'alert', text: problem }) : null,
		element('div', { class: 'pp-row' }, [
			element('button', { type: 'button', class: 'pp-button is-primary', text: option ? 'Use my location and vote' : 'Use my location', onclick: () => locateNow(q, option) }),
		]),
		element('p', { class: 'pp-or', text: 'or' }),
		pick,
		element('div', { class: 'pp-foot' }, [
			element('button', { type: 'button', class: 'pp-link is-quiet', text: q ? 'Back' : 'Not now', onclick: () => (q ? ask(q) : closeCard({ dismissed: true, how: 'notnow' })) }),
		]),
	].filter(Boolean));
	(focusPick ? select : card.body.querySelector('.pp-button'))?.focus({ preventScroll: true });
}

async function picked(q, option, value) {
	if (!value) {
		card.body.querySelector('#pp-district')?.focus();
		return;
	}
	if (value === 'outside') {
		card.story.located = 'outside';
		return outside(q, 'Only people in Nairobi can vote - but the results are open to everyone.');
	}
	busy('Saving your constituency…');
	try {
		await chooseDistrict(value);
		if (!card) return;
		card.story.located = 'self';
		if (q && option) return send(q, option);
		located();
	} catch (error) {
		if (!card) return;
		if (error.code === 'country') {
			card.story.located = 'outside';
			return outside(q, error.message);
		}
		locateFor(q, option, error.message, { focusPick: true });
	}
}

function located() {
	const pass = currentPass();
	card.body.replaceChildren(
		heading(`You're in ${pass?.district.name || 'Nairobi'}`),
		element('p', { class: 'pp-context', text: 'Your answers count there for the next week, on this browser.' }),
		element('div', { class: 'pp-row' }, [element('button', { type: 'button', class: 'pp-button', text: 'Done', onclick: () => closeCard() })]),
	);
}

async function locateNow(q, option) {
	busy('Finding your constituency. Allow it if your browser asks.');
	try {
		await checkLocation();
		if (!card) return;
		card.story.located = 'ok';
		if (q && option) return send(q, option);
		located();
	} catch (error) {
		if (!card) return;
		card.story.located = error.code === 'outside' || error.code === 'country' ? 'outside' : error.code === 'blocked' ? 'refused' : 'failed';
		if (error.code === 'outside' || error.code === 'country') return outside(q, error.message);
		// Anything else - refused, no fix, too rough - leaves the list, which
		// always works.
		locateFor(q, option, error.code === 'accuracy' ? 'Your device could only guess roughly where it is. Choose your constituency instead.' : error.message, { focusPick: true });
	}
}

function outside(q, message) {
	card.body.replaceChildren(...[
		heading('Only Nairobi counts here'),
		element('p', { class: 'pp-context', text: message }),
		element('div', { class: 'pp-row' }, [
			q ? mapLink(q) : null,
			element('button', { type: 'button', class: 'pp-button is-primary', text: 'Close', onclick: () => { snooze(7); closeCard(); } }),
		].filter(Boolean)),
	].filter(Boolean));
}

// After a vote: send the question to someone else in Nairobi. The link opens the
// map straight onto this question's card for anyone who has not answered it -
// most people who answer a poll were sent one.
function shareRow(q) {
	const url = `${location.origin}/pulse#q=${q.id}`;
	const text = `${q.text} Answer for your part of Nairobi and see how every constituency answers:`;
	return element('div', { class: 'pp-share' }, [
		element('p', { text: 'Every constituency needs ten answers to show on the map. Ask someone in Nairobi:' }),
		element('a', { class: 'pp-button is-whatsapp', href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, target: '_blank', rel: 'noopener', text: 'Send on WhatsApp' }),
		navigator.share
			? element('button', { type: 'button', class: 'pp-button', text: 'Share', onclick: async () => {
				try { await navigator.share({ title: 'Nairobi Pulse', text, url }); } catch { /* closed */ }
			} })
			: element('button', { type: 'button', class: 'pp-button', text: 'Copy link', onclick: async (event) => {
				const button = event.currentTarget;
				try { await navigator.clipboard.writeText(url); button.textContent = 'Copied'; } catch { button.textContent = url; }
			} }),
	]);
}

async function send(q, option) {
	busy('Counting your answer…');
	try {
		const answer = await vote(q, option.id);
		if (!card) return;
		card.answered++;
		done(q, option, answer);
	} catch (error) {
		if (!card) return;
		if (error.code === 'pass') return locateFor(q, option, error.message);
		ask(q, error.message);
	}
}

function done(q, option, answer) {
	const r = results(q, answer, card.min);
	const next = unanswered(card.pool, q.id);
	const where = answer.vote?.district_name || currentPass()?.district.name || '';
	card.body.replaceChildren(...[
		element('p', { class: 'pp-kicker', text: answer.unchanged ? 'That was already your answer.' : answer.changed ? `Changed. It counts in ${where}.` : `Counted in ${where}. Thank you.` }),
		heading(q.text),
		r.shown
			? element('ul', { class: 'pp-bars', 'aria-label': "How Nairobi answered" }, r.rows.map((row) => element('li', {}, [element('div', { class: `pp-bar${row.id === option.id ? ' is-yours' : ''}` }, [
				element('span', { text: row.id === option.id ? `${row.label} (you)` : row.label }),
				element('span', { text: pct(row.share) }),
				element('span', { class: 'pp-track', 'aria-hidden': 'true' }, [element('span', { class: 'pp-fill', style: `width:${Math.round(row.share * 100)}%` })]),
			])])))
			: element('p', { class: 'pp-context', text: `${count(r.total)} ${r.total === 1 ? 'vote' : 'votes'} so far. Nairobi's answer shows from ${card.min}.` }),
		element('div', { class: 'pp-row' }, [
			next ? element('button', { type: 'button', class: 'pp-button is-primary', text: 'Next question', onclick: () => ask(next) }) : null,
			mapLink(q),
			element('button', { type: 'button', class: next ? 'pp-link is-quiet' : 'pp-button is-primary', text: next ? 'Done for now' : 'Done', onclick: () => closeCard() }),
		].filter(Boolean)),
		shareRow(q),
	].filter(Boolean));
	card.body.querySelector('.pp-button')?.focus({ preventScroll: true });
}

/** The card with no question: check where the reader is, from /pulse's "Check in". */
function checkIn() {
	locateFor(null, null);
}
