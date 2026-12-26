// Notifications, from the browser: whether this browser can have them,
// turning them on and off, and choosing topics. Shared by the settings page
// (/notifications), the offer in the installed app, and the admin's "Use this
// device for tests".
//
// Nothing here asks for permission on its own: every call that can bring up
// the browser's prompt runs from a reader's tap. The subscription's endpoint
// and auth secret are what the site knows this browser by; they never leave
// this browser except to /api/push.

const API = '/api/push';

export function platform() {
	const ua = navigator.userAgent;
	if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
	if (/Android/i.test(ua)) return 'android';
	if (/Windows|Macintosh|Linux|CrOS/.test(ua)) return 'desktop';
	return 'other';
}

export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

/**
 * What this browser can do:
 *   ok        it can have notifications
 *   install   an iPhone or iPad outside the installed app: Apple allows
 *             notifications only from a site added to the home screen
 *   blocked   the reader (or the browser) has refused them for this site
 *   no        the browser cannot: an in-app browser, an old one
 */
export function support() {
	const ios = platform() === 'ios';
	const has = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
	if (ios && !isInstalled()) return 'install';
	if (!has) return 'no';
	if (Notification.permission === 'denied') return 'blocked';
	return 'ok';
}

async function call(route, body) {
	const response = await fetch(`${API}?r=${route}`, body
		? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
		: { cache: 'no-store' });
	let data = {};
	try { data = await response.json(); } catch { /* not JSON */ }
	if (!response.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Try again.'), { code: data.code || 'server' });
	return data;
}

let keyCache = null;
export const siteKey = () => (keyCache ||= call('key').catch((error) => { keyCache = null; throw error; }));

const registration = () => navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(() => navigator.serviceWorker.ready);

export async function current() {
	if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
	const reg = await navigator.serviceWorker.getRegistration('/');
	return reg ? reg.pushManager.getSubscription() : null;
}

const proof = (sub) => {
	const json = sub.toJSON();
	return { endpoint: json.endpoint, auth: json.keys?.auth };
};

/** What the site has for this browser: { subscribed, topics }. */
export async function mine() {
	const sub = await current();
	if (!sub) return { subscribed: false, topics: [] };
	const answer = await call('mine', { ...proof(sub), app: isInstalled() });
	// The browser has a subscription the site does not know (deleted after a
	// failed send, or made before a key change): treat it as off.
	return answer;
}

/**
 * Turns notifications on - the browser's own prompt first, from a tap - and
 * tells the site. `topics` undefined means all of them. Resolves to
 * { subscribed, topics }, or throws with code 'denied' if the reader said no.
 */
export async function subscribe({ topics, from = 'page' } = {}) {
	const permission = await Notification.requestPermission();
	if (permission !== 'granted') throw Object.assign(new Error('Notifications were not allowed.'), { code: permission === 'denied' ? 'denied' : 'dismissed' });
	const [{ key }, reg] = await Promise.all([siteKey(), registration()]);
	let sub = await reg.pushManager.getSubscription();
	// A subscription made with another key cannot be sent to: replace it.
	if (sub && sub.options?.applicationServerKey) {
		const held = btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
		if (held !== key) {
			await sub.unsubscribe();
			sub = null;
		}
	}
	if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
	return call('subscribe', { subscription: sub.toJSON(), topics, platform: platform(), app: isInstalled(), from });
}

export async function setTopics(topics) {
	const sub = await current();
	if (!sub) return { subscribed: false, topics: [] };
	const answer = await call('topics', { ...proof(sub), topics });
	if (!answer.subscribed) await sub.unsubscribe().catch(() => {});
	return answer;
}

export async function unsubscribe() {
	const sub = await current();
	if (!sub) return { subscribed: false, topics: [] };
	try {
		await call('unsubscribe', proof(sub));
	} finally {
		await sub.unsubscribe().catch(() => {});
	}
	return { subscribed: false, topics: [] };
}

// Topics added after launch. A reader subscribed before one existed never
// agreed to it, so it is offered - here and once in the installed app - until
// they have said yes or no, and never switched on for them.
const SETTLED = 'aan:push-topics';
const settled = () => { try { return localStorage.getItem(SETTLED) || ''; } catch { return ''; } };
export const settleTopics = () => { try { localStorage.setItem(SETTLED, new Date().toISOString().slice(0, 10)); } catch { /* private mode */ } };

/** Ids of the topics to offer a reader subscribed since `since` with `topics`. */
export const offeredTopics = (all, { topics = [], since = '' }) => all
	.filter((t) => t.since && !topics.includes(t.id) && String(since).slice(0, 10) <= t.since && settled() < t.since)
	.map((t) => t.id);

/** Counts only: the app's offer shown, put off, or refused. */
export function report(action, where = 'app') {
	const body = JSON.stringify({ action, where });
	try {
		if (navigator.sendBeacon?.(`${API}?r=event`, new Blob([body], { type: 'application/json' }))) return;
	} catch { /* fall back */ }
	fetch(`${API}?r=event`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

/** The subscription itself, for the admin's test device. */
export async function rawSubscription() {
	const permission = await Notification.requestPermission();
	if (permission !== 'granted') throw Object.assign(new Error('Notifications were not allowed on this device.'), { code: 'denied' });
	const [{ key }, reg] = await Promise.all([siteKey(), registration()]);
	const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
	return sub.toJSON();
}
