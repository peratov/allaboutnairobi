/**
 * The "install this" prompt.
 *
 * What is actually possible here is narrower than it sounds, and the honest
 * design follows from it:
 *
 *   Chromium (Android, Windows, macOS, Linux) fires `beforeinstallprompt`.
 *   That event is the only way any browser lets a page ask to be installed,
 *   and it only fires once the browser is already satisfied the site is
 *   installable. Catch it, show a button, and hand it back on the press.
 *
 *   iOS and iPadOS Safari have no such event and never will on Apple's current
 *   course. Installing is Share -> Add to Home Screen, done by hand. The most
 *   a page can do is notice it is on iOS, notice it is not already installed,
 *   and say where the button is.
 *
 *   Firefox on the desktop removed install support altogether. Firefox on
 *   Android has it in the menu. Neither can be prompted, so neither is.
 *
 * So there is no universal prompt to build, and pretending otherwise would
 * mean showing people instructions that do not match their browser. Every
 * branch here is something that browser can really do.
 *
 * The footer's "Install the app" ([data-install-link]) shows whenever the
 * browser can do it, whatever was said to the card: it is there to be found.
 *
 * Dismissal is remembered. Being asked twice is how a banner becomes an
 * advert.
 */

const DISMISSED_KEY = 'install-prompt-dismissed';

/** Already running as an installed app: never ask. */
function isInstalled() {
	return (
		window.matchMedia('(display-mode: standalone)').matches ||
		// iOS predates display-mode and uses its own flag.
		window.navigator.standalone === true
	);
}

function isIosSafari() {
	const ua = window.navigator.userAgent;
	const iOS = /iPad|iPhone|iPod/.test(ua) ||
		// iPadOS 13+ reports itself as a Mac; the touch points give it away.
		(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

	// Chrome and Firefox on iOS are Safari underneath but cannot install at
	// all, so telling them about the Share menu would be a lie.
	const realSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
	return iOS && realSafari;
}

/** The broad family of device, and nothing finer: what the counts are split by. */
function platform() {
	const ua = navigator.userAgent;
	if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
	if (/Android/i.test(ua)) return 'android';
	if (/Windows|Macintosh|Linux|CrOS/.test(ua)) return 'desktop';
	return 'other';
}

/** One step, added to the day's total by /api/prompts. Admin -> App installs. */
function report(action) {
	const body = JSON.stringify({ kind: 'install', action, platform: platform() });
	try {
		if (navigator.sendBeacon?.('/api/prompts?r=report', new Blob([body], { type: 'application/json' }))) return;
	} catch { /* fall back to fetch */ }
	fetch('/api/prompts?r=report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

function wasDismissed() {
	try {
		return localStorage.getItem(DISMISSED_KEY) === 'yes';
	} catch {
		return false;
	}
}

function remember() {
	try {
		localStorage.setItem(DISMISSED_KEY, 'yes');
	} catch {
		// Private mode. It will ask again next time, which is the lesser evil.
	}
}

export default function initializeInstallPrompt() {
	if (document.querySelector('[data-admin]')) return;

	if (isInstalled()) {
		// The installed app, opened: counted once a session.
		try {
			if (!sessionStorage.getItem('install-app-open')) {
				sessionStorage.setItem('install-app-open', '1');
				report('launch');
			}
		} catch { /* storage refused: not counted */ }
		return;
	}

	const panel = document.querySelector('[data-install]');
	if (!panel) return;
	const links = [...document.querySelectorAll('[data-install-link]')];
	const showLinks = (on) => { for (const link of links) link.hidden = !on; };

	// Before the "dismissed" check: a reader who once said no can still install
	// from the browser's own menu, and that is an install.
	window.addEventListener('appinstalled', () => {
		report('installed');
		panel.hidden = true;
		showLinks(false);
		remember();
	});

	const quiet = wasDismissed();
	const ios = isIosSafari() && Boolean(panel.querySelector('[data-install-ios]'));

	const button = panel.querySelector('[data-install-button]');
	const dismiss = panel.querySelector('[data-install-dismiss]');
	const iosNote = panel.querySelector('[data-install-ios]');

	let deferred = null;

	// The card sits above the footer, so "offered" is when it comes on screen,
	// not when it is there to be scrolled to.
	let watcher = null;

	function show() {
		panel.hidden = false;
		if (watcher || !('IntersectionObserver' in window)) return;
		watcher = new IntersectionObserver((entries) => {
			if (!entries.some((entry) => entry.isIntersecting)) return;
			watcher.disconnect();
			report('offer');
		}, { threshold: 0.5 });
		watcher.observe(panel);
	}

	function hide() {
		panel.hidden = true;
	}

	dismiss.addEventListener('click', () => {
		report('notnow');
		hide();
		remember();
	});

	// Chromium: the browser has decided the site is installable and is letting
	// us choose when to ask.
	window.addEventListener('beforeinstallprompt', (event) => {
		event.preventDefault();
		deferred = event;
		button.hidden = false;
		if (iosNote) iosNote.hidden = true;
		showLinks(true);
		if (!quiet) show();
	});

	async function install() {
		if (!deferred) return;

		// The event works once: the browser sends another if it may be asked again.
		const event = deferred;
		deferred = null;
		showLinks(false);
		event.prompt();
		const { outcome } = await event.userChoice;
		report(outcome === 'accepted' ? 'accept' : 'refuse');
		hide();

		// A refusal is an answer. Asking again next week is what makes these
		// things hated.
		if (outcome === 'dismissed') remember();
	}

	function showIosSteps() {
		button.hidden = true;
		iosNote.hidden = false;
		show();
	}

	button.addEventListener('click', install);
	for (const link of links) {
		link.addEventListener('click', () => {
			if (deferred) { install(); return; }
			if (!ios) return;
			showIosSteps();
			panel.scrollIntoView({ block: 'center' });
		});
	}

	// iOS Safari: no event is coming, so show the instructions instead - but
	// only after a moment, so it is never the first thing a reader meets.
	if (ios) {
		showLinks(true);
		if (quiet) return;
		window.setTimeout(() => {
			if (deferred || panel.hidden === false) return;
			showIosSteps();
		}, 4000);
	}
}
