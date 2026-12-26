// The offer of notifications, inside the installed app only. Loaded by the
// layout with PUSH_LIVE when the page runs as the installed app.
//
// It waits as the install card does: the app's second page or later, 25
// seconds on screen, never on a page with a bar of its own pinned to the foot
// of the screen, never while a dialog is open. Nothing asks the browser for
// permission until "Turn on" is tapped. "Not now" quietens it for sixty days;
// turning on, or the browser refusing, for good (the settings page is always
// there). Counted as offer, notnow and denied; turning on is counted by the
// subscription itself.
//
// Someone who already has them on is offered a topic added since, once, in the
// same card: they never agreed to it, so it is asked for, not switched on.

import { mine, offeredTopics, report, setTopics, settleTopics, siteKey, subscribe, support } from '/js/push/client.mjs';

const QUIET_KEY = 'aan:push-quiet';
const PAGES_KEY = 'aan:app-pages';
const DAY = 86400000;
const READ_MS = 25000;
const BUSY = '.tool, nairobi-map, flight-map, nairobi-pulse, radio-player, food-seasons, [data-paperwork], [data-compare], [data-bank-finder], [data-insurance-checker], [data-admin], [data-lf-report], [data-event-submit], [data-feedback-form], [data-push-settings]';

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };
const quieten = (days) => write(QUIET_KEY, String(Date.now() + days * DAY));

function card(onYes, onNo, words = null) {
	const aside = document.createElement('aside');
	aside.className = 'install is-floating';
	aside.setAttribute('aria-labelledby', 'push-offer-title');
	aside.innerHTML = `
		<span class="install-icon" aria-hidden="true"><img src="/staticimages/icon-192.png" alt="" width="48" height="48"></span>
		<div class="install-body">
			<p class="install-title" id="push-offer-title">Hear when something changes?</p>
			<p class="install-text">A short note when there is a new guide, something on this week, or a fee or rule that changed. Rarely, and you choose the topics. <a href="/notifications">Choose topics</a></p>
			<p class="install-text" data-push-offer-error hidden></p>
		</div>
		<div class="install-actions">
			<button class="install-button" type="button" data-yes>Turn on</button>
			<button class="install-dismiss" type="button" data-no>Not now</button>
		</div>`;
	if (words) {
		aside.querySelector('.install-title').textContent = words.title;
		aside.querySelector('.install-text').textContent = words.text;
		aside.querySelector('[data-yes]').textContent = 'Add it';
		aside.querySelector('[data-no]').textContent = 'No thanks';
	}
	aside.querySelector('[data-yes]').addEventListener('click', onYes);
	aside.querySelector('[data-no]').addEventListener('click', onNo);
	return aside;
}

/** Once a week, the app says it is the app: some turned notifications on in a browser first. */
const APP_KEY = 'aan:push-app';
async function sayApp() {
	if (Notification.permission !== 'granted' || (Number(read(APP_KEY)) || 0) > Date.now() - 7 * DAY) return;
	await mine();
	write(APP_KEY, String(Date.now()));
}

/** The first topic added since this reader turned notifications on, or null. */
async function newTopic() {
	const me = await mine();
	if (!me.subscribed) return null;
	const { topics } = await siteKey();
	const [id] = offeredTopics(topics, me);
	return id ? { ...topics.find((t) => t.id === id), mine: me.topics } : null;
}

export default async function initializePushOffer() {
	if (support() !== 'ok' || Notification.permission === 'denied') return;
	sayApp().catch(() => {});
	const pages = (Number(read(PAGES_KEY)) || 0) + 1;
	write(PAGES_KEY, String(Math.min(pages, 9999)));
	if (pages < 2 || (Number(read(QUIET_KEY)) || 0) > Date.now()) return;
	if (document.querySelector(BUSY)) return;
	const has = Notification.permission === 'granted';
	const added = has ? await newTopic().catch(() => null) : null;
	if (has && !added) return;

	let panel = null;
	const close = () => {
		if (!panel) return;
		panel.classList.remove('is-in');
		const gone = panel;
		window.setTimeout(() => gone.remove(), 220);
		panel = null;
	};
	const addTopic = async (event) => {
		event.currentTarget.disabled = true;
		try {
			await setTopics([...added.mine, added.id]);
			settleTopics();
			const title = panel?.querySelector('.install-title');
			if (title) title.textContent = 'Added.';
			window.setTimeout(close, 2000);
		} catch {
			close(); // It is still on /notifications.
		}
	};
	const yes = async (event) => {
		const button = event.currentTarget;
		button.disabled = true;
		try {
			await subscribe({ from: 'app' });
			quieten(3650);
			const title = panel?.querySelector('.install-title');
			if (title) title.textContent = 'Notifications are on.';
			window.setTimeout(close, 2500);
		} catch (error) {
			if (error.code === 'denied') {
				report('denied', 'app');
				quieten(3650);
				close();
				return;
			}
			if (error.code === 'dismissed') {
				quieten(60);
				close();
				return;
			}
			const note = panel?.querySelector('[data-push-offer-error]');
			if (note) {
				note.hidden = false;
				note.textContent = error.message || 'That did not work. Try again later.';
			}
			button.disabled = false;
		}
	};
	const no = () => {
		report('notnow', 'app');
		quieten(60);
		close();
	};

	let visible = 0;
	let last = document.visibilityState === 'visible' ? Date.now() : 0;
	const tick = () => {
		if (last) visible += Date.now() - last;
		last = document.visibilityState === 'visible' ? Date.now() : 0;
		// The install card, or anything else at the foot of the screen, first.
		if (visible < READ_MS || document.querySelector('dialog[open], .install.is-floating:not([hidden])')) {
			window.setTimeout(tick, 3000);
			return;
		}
		panel = added
			? card(addTopic, () => { settleTopics(); close(); }, { title: `Hear about ${added.label.toLowerCase()} too?`, text: `${added.hint}. You can change what you hear about any time.` })
			: card(yes, no);
		document.body.append(panel);
		requestAnimationFrame(() => requestAnimationFrame(() => panel?.classList.add('is-in')));
		if (!added) report('offer', 'app');
	};
	window.setTimeout(tick, 3000);
}
