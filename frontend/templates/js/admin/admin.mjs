// The admin, at /admin: the site owner's dashboard.
//
// Grouped by what the owner is doing. How we are doing - the overview and
// goals. Readers - traffic and search from Google, ratings, prompts, app
// installs and calendars. Lost & found. Community - Nairobi Pulse, events, the
// newsletter and donations. Site - the notice, settings, the activity log and
// the deployment's health.
//
// One page, routed by its #fragment (#traffic, #item=REF, #place=slug...), so
// the back button works and any view can be bookmarked. The frame - sidebar,
// top bar, phone tab bar, drawer, command palette - is HTML in
// admin.html.jinja; this file fills it. A listing or a place opens in the
// drawer, over the list it came from, rather than replacing it.
//
// Every answer comes from /api/admin, which checks the session on every call;
// this file decides nothing about who may see what.

import { ideaPanels } from '/js/admin/push-ideas.mjs';
import { element } from '/js/utils/format.mjs';
import { shrinkPoster } from '/js/utils/shrink-poster.mjs';
import { categoryLabel, categoryOptions, categoryShort, copy, districtName, districtOptions, districtShort, icon, placeIcon, placeKindLabel, vocab } from '/js/lostfound/common.mjs';
import { barList, columns, fmt, funnel, kpi, lineChart, splitBar, table } from '/js/admin/charts.mjs';

const root = document.querySelector('[data-admin]');
const $ = (selector) => root?.querySelector(selector);
const $$ = (selector) => [...(root?.querySelectorAll(selector) || [])];

// Each view's title in the top bar, and the line above it.
const VIEWS = {
	overview: ['Overview', 'Today'],
	goals: ['Goals', 'How we are doing against our targets'],
	traffic: ['Traffic', 'Readers · Google Analytics'],
	search: ['Search', 'Readers · Search Console'],
	ratings: ['Ratings', 'Readers · votes under the guides'],
	push: ['Notifications', 'Readers · who has them on, writing and sending'],
	prompts: ['Prompts', 'Readers · Pulse, ratings and coffee, asked and answered'],
	installs: ['App installs', 'Readers · offered, installed and opened'],
	calendar: ['Add to calendar', 'Readers · events sent to a calendar, and subscriptions'],
	listings: ['Listings', 'Lost & found'],
	places: ['Places', 'Lost & found'],
	reports: ['Reports', 'Lost & found'],
	trends: ['Trends', 'Lost & found · listings, returns and replies'],
	pulse: ['Nairobi Pulse', 'Community · questions, and how Nairobi answers'],
	events: ['Events', 'Community · sent in, and the calendar'],
	feedback: ['Feedback', 'Community · bugs, ideas and corrections, and the public board'],
	newsletter: ['Newsletter', 'Community · the list, issues and sending'],
	donations: ['Donations', 'Community · what Buy me a coffee brought in'],
	settings: ['Settings', 'Site'],
	activity: ['Activity', 'Site · every admin action'],
	site: ['Health', 'Site'],
};
// The sidebar's groups, for the section tabs on a narrow screen. The same as
// `nav` in admin.html.jinja; change both together.
const GROUPS = [
	['overview', 'goals'],
	['traffic', 'search', 'ratings', 'prompts', 'installs', 'calendar', 'push'],
	['listings', 'places', 'reports', 'trends'],
	['pulse', 'events', 'feedback', 'newsletter', 'donations'],
	['settings', 'activity', 'site'],
];
// The phone's tab bar has five places; everything else is under More.
const TABBAR = {
	overview: 'overview',
	traffic: 'analytics', search: 'analytics', ratings: 'analytics', prompts: 'analytics', installs: 'analytics', calendar: 'analytics', push: 'analytics',
	events: 'events',
	listings: 'listings', places: 'listings', reports: 'listings', trends: 'listings',
};

const ITEM_STATUS = { open: 'Open', expired: 'Expired', returned: 'Back with owner', closed: 'Closed', hidden: 'Taken down', waiting: 'Waiting for its place' };
const PLACE_STATUS = { pending: 'Waiting', active: 'Active', suspended: 'Suspended', rejected: 'Turned down' };
const SIGNIN_ERRORS = {
	denied: 'Only the site owner can sign in here. You were signed in to Google with a different account.',
	state: 'That sign-in had expired. Try again.',
	cancelled: 'The sign-in was cancelled.',
	exchange: 'Google would not confirm that sign-in. Try again.',
	token: 'That sign-in did not check out. Try again.',
	'not-configured': 'Google sign-in is not set up yet: the client ID, secret and session secret are missing from the deployment.',
	server: 'Something went wrong signing in. Try again.',
};

// --- talking to the API -----------------------------------------------------------------

class AdminError extends Error {
	constructor(message, status, code) {
		super(message);
		this.status = status;
		this.code = code;
	}
}

let refreshing = false;
const FRESHABLE = new Set(['traffic', 'search', 'ratings', 'lostfound', 'live', 'prompts', 'installs', 'calendar', 'goals']);

async function api(route, { params = {}, body } = {}) {
	if (refreshing && FRESHABLE.has(route)) params = { ...params, fresh: '1' };
	let response;
	try {
		response = await fetch(`/api/admin?${new URLSearchParams({ r: route, ...params })}`, {
			method: body ? 'POST' : 'GET',
			headers: body ? { 'Content-Type': 'application/json' } : {},
			body: body ? JSON.stringify(body) : undefined,
			cache: 'no-store',
			credentials: 'same-origin',
		});
	} catch {
		throw new AdminError('No connection.', 0, 'offline');
	}
	let payload = {};
	try { payload = await response.json(); } catch { /* not JSON */ }
	if (response.status === 401) {
		showSignIn();
		throw new AdminError('Signed out.', 401, 'auth');
	}
	if (!response.ok) throw new AdminError(payload.error || 'Something went wrong.', response.status, payload.code || 'server');
	if (body && route !== 'overview') badgesSoon();
	return payload;
}

// --- small pieces ---------------------------------------------------------------------------

const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const day = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const daysUntil = (iso) => Math.round((new Date(`${iso}T00:00:00Z`) - new Date(new Date().toISOString().slice(0, 10))) / 86400000);

const chip = (text, tone = '') => element('span', { class: `admin-chip${tone ? ` is-${tone}` : ''}`, text });
const statusChip = (status) => chip(ITEM_STATUS[status] || status, { open: 'good', expired: 'muted', returned: 'good', closed: 'muted', hidden: 'bad', waiting: 'warn' }[status] || '');
const placeChip = (status) => chip(PLACE_STATUS[status] || status, { pending: 'warn', active: 'good', suspended: 'bad', rejected: 'muted' }[status] || '');
const kindChip = (kind) => element('span', { class: `lf-kind lf-kind-${kind}`, text: kind === 'lost' ? 'Lost' : 'Found' });

function section(title, children, extra = {}) {
	return element('section', { class: 'section admin-panel', ...extra }, [title ? element('h2', { text: title }) : null, ...[].concat(children)]);
}

function empty(text) {
	return element('p', { class: 'admin-empty', text });
}

function fact(label, value) {
	if (value === null || value === undefined || value === '') return null;
	return element('div', {}, [element('dt', { text: label }), element('dd', {}, [value])]);
}

function notice(message, tone = 'error') {
	return element('p', { class: `admin-notice is-${tone}`, role: tone === 'error' ? 'alert' : 'status', text: message });
}

// "30 Oct" this year, "30 Oct 2025" before it: a table of dates needs no year it already knows.
const shortDay = (iso) => {
	if (!iso) return '';
	const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
	return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getUTCFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
};
const itemArt = (item, size = '') => element('span', { class: `admin-lf-art is-${item.kind}${size ? ` is-${size}` : ''}` }, [icon(item.category)]);
const reportsChip = (n) => (n ? chip(`${n} report${n === 1 ? '' : 's'}`, 'bad') : null);
const itemWhere = (item) => [item.place ? item.place.name : item.place_text, districtShort(item.district)].filter(Boolean).join(' · ');

function itemRow(item) {
	return element('li', {}, [
		element('a', { class: 'admin-row admin-lf-row', href: `#item=${item.ref}` }, [
			itemArt(item),
			element('span', { class: 'admin-lf-row-text' }, [
				element('span', { class: 'admin-row-top' }, [kindChip(item.kind), statusChip(item.status), reportsChip(item.flags)]),
				element('strong', { text: item.title }),
				element('span', { class: 'admin-row-meta', text: [item.ref, categoryShort(item.category), itemWhere(item), `listed ${when(item.created_at)}`].filter(Boolean).join(' · ') }),
			]),
		]),
	]);
}


function placeRow(place) {
	return element('li', {}, [
		element('a', { class: 'admin-row admin-lf-row', href: `#place=${place.slug}` }, [
			element('span', { class: 'admin-lf-art is-place' }, [placeIcon(place.kind)]),
			element('span', { class: 'admin-lf-row-text' }, [
				element('span', { class: 'admin-row-top' }, [placeChip(place.status), element('span', { class: 'admin-ref', text: placeKindLabel(place.kind) })]),
				element('strong', { text: place.name }),
				element('span', { class: 'admin-row-meta', text: [place.address, districtShort(place.district), `asked ${when(place.created_at)}`].filter(Boolean).join(' · ') }),
			]),
		]),
	]);
}

const list = (rows, render, none) => (rows.length ? element('ul', { class: 'admin-list' }, rows.map(render)) : empty(none));

function segmented(options, value, onChange, label) {
	const group = element('div', { class: 'admin-segmented', role: 'group', 'aria-label': label });
	for (const [id, text] of options) {
		group.append(element('button', {
			type: 'button',
			'aria-pressed': String(id === value),
			text,
			onclick: (event) => {
				for (const b of group.children) b.setAttribute('aria-pressed', String(b === event.currentTarget));
				onChange(id);
			},
		}));
	}
	return group;
}

function selectBox(label, options, value, onChange, blank) {
	const input = element('select', { 'data-clarity-mask': 'true', 'aria-label': label }, [
		element('option', { value: '', text: blank }),
		...options.map(([v, l]) => element('option', { value: v, text: l })),
	]);
	input.value = value || '';
	input.addEventListener('change', () => onChange(input.value));
	return input;
}

// Buttons that run an action, then redraw the view with the answer.
function actions(buttons, { onDone, noteFor } = {}) {
	const status = element('div', { class: 'admin-action-status', 'aria-live': 'polite' });
	const note = noteFor ? element('input', { type: 'text', class: 'admin-note', placeholder: 'Note for the activity log (optional)', maxlength: '300', 'data-clarity-mask': 'true', 'aria-label': 'Note for the activity log' }) : null;
	const bar = element('div', { class: 'admin-actions' });
	for (const b of buttons.filter(Boolean)) {
		bar.append(element('button', {
			type: 'button',
			class: `admin-button${b.tone ? ` is-${b.tone}` : ''}`,
			text: b.label,
			onclick: async (event) => {
				if (b.confirm && !window.confirm(b.confirm)) return;
				const button = event.currentTarget;
				for (const x of bar.querySelectorAll('button')) x.disabled = true;
				status.replaceChildren(notice('Working…', 'info'));
				try {
					const result = await b.run(note?.value.trim() || '');
					status.replaceChildren();
					if (result) toast(b.done || `${b.label}: done.`, 'good');
					onDone?.(result, b);
					refreshBadges();
				} catch (error) {
					if (error.code !== 'auth') status.replaceChildren(notice(error.message));
				} finally {
					for (const x of bar.querySelectorAll('button')) x.disabled = false;
					button.blur();
				}
			},
		}));
	}
	return element('div', { class: 'admin-action-block' }, [note, bar, status]);
}

// --- the views --------------------------------------------------------------------------------

const view = $('[data-admin-view]');
const panel = $('[data-drawer-body]');

// --- toasts -----------------------------------------------------------------------------------------

// A toast stays long enough to be read: eight seconds, counted only while
// the tab is on screen and the pointer is not over it. An error stays until
// it is dismissed. Before 2026-12-10 every toast left after four seconds,
// whether or not anyone was looking.
function toast(message, tone = 'info') {
	const box = $('[data-toasts]');
	if (!box) return;
	const item = element('div', { class: `aa-toast is-${tone}`, role: tone === 'error' ? 'alert' : 'status' }, [
		element('span', { text: message }),
		element('button', { type: 'button', class: 'aa-toast-close', 'aria-label': 'Dismiss', text: '×', onclick: () => item.remove() }),
	]);
	box.append(item);
	while (box.children.length > 4) box.firstElementChild.remove();
	if (tone === 'error') return;
	let left = 8000;
	let started = 0;
	let timer = 0;
	let held = false;
	const leave = () => { item.classList.add('is-leaving'); setTimeout(() => item.remove(), 500); };
	const run = () => { if (timer || held || document.hidden || !item.isConnected) return; started = Date.now(); timer = setTimeout(leave, left); };
	const hold = () => { if (!timer) return; clearTimeout(timer); timer = 0; left = Math.max(1500, left - (Date.now() - started)); };
	item.addEventListener('pointerenter', () => { held = true; hold(); });
	item.addEventListener('pointerleave', () => { held = false; run(); });
	const seen = () => (document.hidden ? hold() : run());
	document.addEventListener('visibilitychange', seen);
	new MutationObserver((_, watcher) => { if (!item.isConnected) { document.removeEventListener('visibilitychange', seen); watcher.disconnect(); } }).observe(box, { childList: true });
	run();
}

// --- loading --------------------------------------------------------------------------------------------

function skeleton() {
	const block = (cls) => element('div', { class: `aa-skel ${cls}` });
	return element('div', { class: 'aa-skeleton', 'aria-hidden': 'true' }, [
		element('div', { class: 'kpis' }, [1, 2, 3, 4].map(() => block('is-kpi'))),
		block('is-chart'),
		block('is-rows'),
	]);
}

// Sub-navigation for the analytics views, shown on a phone where the four
// share one tab.
// On a narrow screen the sidebar is gone, so each view carries its group's
// other views as a row of tabs.
function analyticsNav(current) {
	const group = GROUPS.find((g) => g.includes(current));
	if (!group || group.length < 2) return null;
	return element('nav', { class: 'aa-subnav aa-only-narrow', 'aria-label': 'This section' }, group.map((id) => element('a', {
		href: `#${id}`, text: VIEWS[id][0], ...(id === current ? { 'aria-current': 'page' } : {}),
	})));
}

// How long each analytics view looks back. Remembered for the session.
let rangeDays = 28;
try { rangeDays = Number(sessionStorage.getItem('admin-range')) || 28; } catch { /* fine */ }

function rangePicker(onChange) {
	return segmented([[7, '7 days'], [28, '28 days'], [90, '90 days']].map(([v, l]) => [String(v), l]), String(rangeDays), (v) => {
		rangeDays = Number(v);
		try { sessionStorage.setItem('admin-range', v); } catch { /* fine */ }
		onChange();
	}, 'Period');
}

// What to say when Google is not connected yet: exactly what to do.
function notReady(result, what) {
	const steps = {
		credentials: 'The service account key (FIRESTORE_CREDENTIALS) is not set in Vercel.',
		property: 'Set GA4_PROPERTY_ID in Vercel to the property number: Google Analytics → Admin → Property details → Property ID. Then redeploy.',
		access: what === 'search'
			? `Search Console → Settings → Users and permissions → Add user: ${result.account}, permission Restricted.`
			: `Google Analytics → Admin → Property access management → add ${result.account} as a Viewer.`,
		dimensions: 'In Google Analytics → Admin → Custom definitions, create two event-scoped custom dimensions named guide and score. Ratings collected before that are not recoverable.',
		api: `The ${what === 'search' ? 'Search Console' : 'Google Analytics Data'} API is switched off in the site's Google Cloud project. Turn it on, wait a minute, and refresh.`,
		error: result.message || 'Google answered with an error.',
	};
	return section('Not connected yet', [
		element('p', { text: steps[result.reason] || steps.error }),
		result.reason === 'api' && result.link ? element('p', {}, [element('a', { class: 'admin-button is-primary', href: result.link, target: '_blank', rel: 'noopener', text: 'Turn on the API in Google Cloud' })]) : null,
		element('p', { class: 'admin-hint', text: 'Nothing is stored from Google: once access is granted, this page reads it live, five minutes at a time.' }),
	]);
}

const sinceLabel = (iso) => (iso ? `Updated ${new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : '');

async function showOverview() {
	const [data, trafficData, searchData, site, goalsData] = await Promise.all([
		api('overview'),
		api('traffic', { params: { days: '28' } }).catch(() => ({ ready: false })),
		api('search', { params: { days: '28' } }).catch(() => ({ ready: false })),
		api('site').catch(() => null),
		api('goals').catch(() => null),
	]);
	const c = data.counts;
	const needs = [];
	if (c.pending) needs.push([`${c.pending} place${c.pending === 1 ? '' : 's'} waiting for approval`, '#places=pending', 'warn']);
	if (c.eventsPending) needs.push([`${c.eventsPending} event${c.eventsPending === 1 ? '' : 's'} sent in, waiting for approval`, '#events', 'warn']);
	if (c.feedbackNew) needs.push([`${c.feedbackNew} piece${c.feedbackNew === 1 ? '' : 's'} of feedback to read${c.feedbackStale ? `, ${c.feedbackStale} waiting over a week` : ''}`, '#feedback', c.feedbackStale ? 'bad' : 'warn']);
	if (c.pushDue) needs.push([`${c.pushDue} notification${c.pushDue === 1 ? '' : 's'} worth sending today`, '#push', 'warn']);
	if (data.flagged.length) needs.push([`${data.flagged.length} reported listing${data.flagged.length === 1 ? '' : 's'}`, '#reports', 'bad']);
	if (site?.latest && site.deploy.sha && site.latest.sha !== site.deploy.sha) needs.push(['The live site is behind master: a build may have failed', '#site', 'bad']);
	if (site?.githubState === 'rejected') needs.push(['GitHub no longer accepts the token: events cannot be published', '#site', 'bad']);
	if (site?.githubState === 'no-access') needs.push(['The GitHub token cannot reach this repository: events cannot be published', '#site', 'bad']);
	if (site) for (const [key, label] of [['database', 'the database'], ['dailyPurge', 'the daily purge']]) if (!site.settings[key]) needs.push([`${label} is not set up`, '#site', 'bad']);
	if (!trafficData.ready) needs.push(['Google Analytics is not connected', '#traffic', 'warn']);
	if (!searchData.ready) needs.push(['Search Console is not connected', '#search', 'warn']);

	const t = trafficData.ready ? trafficData.totals : null;
	const sc = searchData.ready ? searchData.totals : null;
	const tile = (n, label, href, tone = '') => element('a', { class: `admin-stat${tone ? ` is-${tone}` : ''}`, href }, [element('strong', { text: String(n) }), element('span', { text: label })]);
	return [
		element('div', { class: 'kpis' }, [
			t ? kpi('Visitors, 28 days', t.current.activeUsers, { previous: t.previous.activeUsers, spark: trafficData.daily.map((x) => x.users), href: '#traffic' }) : null,
			t ? kpi('Page views', t.current.screenPageViews, { previous: t.previous.screenPageViews, spark: trafficData.daily.map((x) => x.views), href: '#traffic' }) : null,
			sc ? kpi('Search clicks', sc.current.clicks, { previous: sc.previous.clicks, spark: searchData.daily.map((x) => x.clicks), href: '#search' }) : null,
			sc ? kpi('Search impressions', sc.current.impressions, { previous: sc.previous.impressions, format: fmt.compact, spark: searchData.daily.map((x) => x.impressions), href: '#search' }) : null,
			trafficData.ready ? kpi('On the site now', trafficData.realtime.users, { note: 'last 30 minutes', live: true }) : null,
		]),
		goalsGlance(goalsData),
		section('Needs you', needs.length
			? element('ul', { class: 'admin-needs' }, needs.map(([text, href, tone]) => element('li', { class: `is-${tone}` }, [element('a', { href, text })])))
			: element('p', { class: 'admin-empty', text: 'Nothing. Everything sent in is decided, nothing is reported, and the site is up to date.' })),
		trafficData.ready ? section('Visitors', lineChart({ dates: trafficData.daily.map((d) => d.date), series: [{ name: 'Visitors', values: trafficData.daily.map((d) => d.users), tone: 'a' }, { name: 'Page views', values: trafficData.daily.map((d) => d.views), tone: 'b' }] })) : null,
		section('Lost and found', [
			element('div', { class: 'admin-stats' }, [
				tile(c.open, 'open listings', '#listings=open'),
				tile(c.pending, 'places waiting', '#places=pending', c.pending ? 'warn' : ''),
				tile(data.flagged.length, 'reported', '#reports', data.flagged.length ? 'bad' : ''),
				tile(c.itemsWeek, 'listed this week', '#listings'),
				tile(c.claimsWeek, 'replies this week', '#trends'),
				tile(c.returned, 'back with owners', '#listings=returned', 'good'),
				tile(c.active, 'active places', '#places=active'),
				tile(c.expired, 'expired, still open', '#listings=expired'),
				tile(c.eventsPending || 0, 'events waiting', '#events', c.eventsPending ? 'warn' : ''),
			]),
		]),
		c.pending ? section('Waiting for approval', list(data.pending, placeRow, '')) : null,
		section('Latest listings', list(data.recent, itemRow, 'Nothing has been listed yet.')),
	];
}

// --- analytics ------------------------------------------------------------------------------------

async function showTraffic() {
	const holder = element('div');
	const draw = async (fresh = false) => {
		holder.setAttribute('aria-busy', 'true');
		const d = await api('traffic', { params: { days: String(rangeDays), ...(fresh ? { fresh: '1' } : {}) } });
		holder.removeAttribute('aria-busy');
		if (!d.ready) return holder.replaceChildren(notReady(d, 'traffic'));
		const cur = d.totals.current;
		const prev = d.totals.previous;
		holder.replaceChildren(
			element('div', { class: 'kpis' }, [
				kpi('Visitors', cur.activeUsers, { previous: prev.activeUsers, spark: d.daily.map((x) => x.users) }),
				kpi('New visitors', cur.newUsers, { previous: prev.newUsers }),
				kpi('Sessions', cur.sessions, { previous: prev.sessions }),
				kpi('Page views', cur.screenPageViews, { previous: prev.screenPageViews, spark: d.daily.map((x) => x.views) }),
				kpi('Engaged sessions', cur.engagementRate, { previous: prev.engagementRate, format: (n) => fmt.pct(n, 0) }),
				kpi('Average session', cur.averageSessionDuration, { previous: prev.averageSessionDuration, format: fmt.secs }),
			]),
			element('section', { class: 'section admin-panel' }, [
				element('h2', {}, [element('span', { class: 'aa-live-dot', 'aria-hidden': 'true' }), 'On the site now: ', element('span', { 'data-live-users': '', text: fmt.int(d.realtime.users) })]),
				element('div', { 'data-live-pages': '' }, [d.realtime.pages.length ? barList(d.realtime.pages) : element('p', { class: 'admin-empty', text: 'Nobody in the last 30 minutes.' })]),
			]),
			section('Every day', lineChart({ dates: d.daily.map((x) => x.date), series: [{ name: 'Visitors', values: d.daily.map((x) => x.users), tone: 'a' }, { name: 'Page views', values: d.daily.map((x) => x.views), tone: 'b' }] })),
			section('Top pages', table([
				{ label: 'Page', value: (r) => r.path, href: (r) => r.path, external: true },
				{ label: 'Views', value: (r) => r.views, numeric: true, format: fmt.int },
				{ label: 'Visitors', value: (r) => r.users, numeric: true, format: fmt.int },
				{ label: 'Time per visitor', value: (r) => r.engagedSeconds, numeric: true, format: fmt.secs },
			], d.pages, { filename: `top-pages-${d.days}d` })),
			element('div', { class: 'admin-pair' }, [
				section('How they arrive', [splitBar(d.channels), element('h3', { text: 'Sources' }), barList(d.sources)]),
				section('Devices', [splitBar(d.devices), element('h3', { text: 'Countries' }), barList(d.countries), element('h3', { text: 'Cities' }), barList(d.cities)]),
			]),
			section('Where visits start', barList(d.landing.map((r) => ({ ...r, href: r.label, external: true })))),
			element('p', { class: 'admin-hint' }, [sinceLabel(d.cachedAt), ' · ', element('button', { type: 'button', class: 'admin-link-button', text: 'Refresh now', onclick: () => draw(true) })]),
		);
	};
	await draw();
	return [analyticsNav('traffic'), element('div', { class: 'admin-toolbar' }, [rangePicker(() => draw())]), holder];
}

async function showSearch() {
	const holder = element('div');
	const draw = async (fresh = false) => {
		const d = await api('search', { params: { days: String(rangeDays), ...(fresh ? { fresh: '1' } : {}) } });
		if (!d.ready) return holder.replaceChildren(notReady(d, 'search'));
		const cur = d.totals.current;
		const prev = d.totals.previous;
		const qCols = [
			{ label: 'Query', value: (r) => r.key ?? r.query },
			{ label: 'Clicks', value: (r) => r.clicks, numeric: true, format: fmt.int },
			{ label: 'Impressions', value: (r) => r.impressions, numeric: true, format: fmt.int },
			{ label: 'CTR', value: (r) => r.ctr, numeric: true, format: (n) => fmt.pct(n) },
			{ label: 'Position', value: (r) => r.position, numeric: true, format: fmt.pos },
		];
		const withPage = [qCols[0], { label: 'Page', value: (r) => new URL(r.page).pathname, href: (r) => r.page, external: true }, ...qCols.slice(1)];
		holder.replaceChildren(
			element('p', { class: 'admin-hint', text: `${fmt.day(d.window.startDate)} – ${fmt.day(d.window.endDate)}, against the ${d.days} days before. Search Console runs about two days behind, so the window ends three days ago and every day in it is complete.` }),
			element('div', { class: 'kpis' }, [
				kpi('Clicks', cur.clicks, { previous: prev.clicks, spark: d.daily.map((x) => x.clicks) }),
				kpi('Impressions', cur.impressions, { previous: prev.impressions, format: fmt.compact, spark: d.daily.map((x) => x.impressions) }),
				kpi('Click-through', cur.ctr, { previous: prev.ctr, format: (n) => fmt.pct(n) }),
				kpi('Average position', cur.position, { previous: prev.position, format: fmt.pos, invert: true }),
			]),
			section('Every day', lineChart({ dates: d.daily.map((x) => x.date), series: [{ name: 'Clicks', values: d.daily.map((x) => x.clicks), tone: 'a' }, { name: 'Impressions', values: d.daily.map((x) => x.impressions), tone: 'b' }] })),
			section('Ranking, not clicked', [
				element('p', { class: 'admin-hint', text: 'On page one, seen at least 20 times, chosen under 2% of the time. When a page ranks and nobody clicks, the title and description are usually the bug - unless the results page is a map pack or a shopping carousel, which no title beats.' }),
				table(withPage, d.unclicked, { filename: `unclicked-${d.days}d`, empty: 'None: every page-one result is being chosen.' }),
			]),
			section('Nearly on page one', [
				element('p', { class: 'admin-hint', text: 'Positions 11 to 20, seen at least 20 times. A better page moves these most.' }),
				table(withPage, d.nearlyThere, { filename: `page-two-${d.days}d`, empty: 'None right now.' }),
			]),
			section('Every search, and the page it lands on', [
				element('p', { class: 'admin-hint', text: 'Up to a thousand searches, most seen first. Filter by words, by page, by where it ranks and by how often it is chosen - the searches a page is seen for are what its title should answer.' }),
				table(withPage, d.pairs || [], {
					filename: `searches-by-page-${d.days}d`,
					filter: true,
					placeholder: 'Filter searches',
					facets: [
						{ label: 'Page', all: 'Every page', value: (r) => new URL(r.page).pathname },
						{ label: 'Position', all: 'Any position', value: (r) => (r.position <= 3 ? 'top' : r.position <= 10 ? 'one' : r.position <= 20 ? 'two' : 'far'),
							options: [['top', 'Top 3'], ['one', '4 to 10'], ['two', '11 to 20'], ['far', 'Beyond 20']] },
						{ label: 'Clicks', all: 'Any click-through', value: (r) => (!r.clicks ? 'none' : r.ctr < 0.01 ? 'low' : r.ctr < 0.02 ? 'mid' : 'good'),
							options: [['none', 'No clicks'], ['low', 'Under 1%'], ['mid', '1 to 2%'], ['good', '2% or more']] },
						{ label: 'Seen', all: 'Any number of impressions', value: (r) => (r.impressions >= 500 ? 'big' : r.impressions >= 100 ? 'mid' : 'small'),
							options: [['big', '500 or more'], ['mid', '100 to 499'], ['small', 'Under 100']] },
					],
				}),
			]),
			section('Top queries', table(qCols, d.queries, { filename: `queries-${d.days}d` })),
			section('Top pages', table([{ label: 'Page', value: (r) => new URL(r.key).pathname, href: (r) => r.key, external: true }, ...qCols.slice(1)], d.pages, { filename: `search-pages-${d.days}d` })),
			section('Devices', splitBar(d.devices.map((x) => ({ label: x.key.toLowerCase(), value: x.clicks })))),
			element('p', { class: 'admin-hint' }, [`Property ${d.site}. `, sinceLabel(d.cachedAt), ' · ', element('button', { type: 'button', class: 'admin-link-button', text: 'Refresh now', onclick: () => draw(true) })]),
		);
	};
	await draw();
	return [analyticsNav('search'), element('div', { class: 'admin-toolbar' }, [rangePicker(() => draw())]), holder];
}

// Five little columns, one per score, coloured bad to good, so the shape -
// loved, hated, split - reads at a glance. Ratings and Prompts both use it.
function ratingSpread(spread, large = false) {
	const max = Math.max(...spread, 1);
	return element('span', { class: `rating-spread${large ? ' is-large' : ''}`, role: 'img', 'aria-label': spread.map((n, i) => `${n} voted ${i + 1}`).join(', ') },
		spread.map((n, i) => element('span', { class: `rating-col is-${i + 1}${n ? '' : ' is-zero'}` }, [
			element('span', { class: 'rating-count', text: n ? String(n) : '' }),
			element('span', { class: 'rating-bar', style: `height:${n ? Math.max(12, (n / max) * 100) : 0}%` }),
			element('span', { class: 'rating-score', text: String(i + 1) }),
		])));
}

// A "shown, then acted on" table: each row a bar as long as its share of the
// busiest row, filled by how many acted, and the rate coloured against the
// average of all rows - so the moment that works, and the one that is in the
// way, stand out without reading a number. The CSV keeps the plain counts.
function rateTable(rows, { head, shownWord, actedWord, digits = 0, filename, empty: none }) {
	const sorted = [...rows].sort((a, b) => b.shown - a.shown);
	const max = Math.max(...sorted.map((r) => r.shown), 1);
	const shownAll = sorted.reduce((a, r) => a + r.shown, 0);
	const actedAll = sorted.reduce((a, r) => a + r.acted, 0);
	const average = shownAll ? actedAll / shownAll : 0;
	const rate = (r) => (r.shown ? r.acted / r.shown : 0);
	const tone = (r) => {
		if (r.shown < 5) return 'is-thin';
		const v = rate(r);
		if (v >= average * 1.15) return 'is-good';
		if (v <= average * 0.6) return 'is-bad';
		return 'is-mid';
	};
	const funnel = (r) => element('span', { class: `rate-funnel ${tone(r)}` }, [
		element('span', { class: 'rate-track', style: `width:${Math.max(4, (r.shown / max) * 100).toFixed(1)}%`, 'aria-hidden': 'true' }, [
			element('span', { class: 'rate-fill', style: `width:${r.shown ? Math.min(100, (r.acted / r.shown) * 100).toFixed(1) : 0}%` }),
		]),
		element('span', { class: 'rate-words' }, [
			element('strong', { text: fmt.int(r.acted) }),
			` ${actedWord} of ${fmt.int(r.shown)} ${shownWord}`,
		]),
	]);
	const rateCell = (r) => element('span', { class: `rate-pill ${tone(r)}`, title: r.shown < 5 ? 'Too few to judge' : `Average ${fmt.pct(average, digits)}`, text: fmt.pct(rate(r), digits) });
	const labelCell = (r) => {
		const name = r.href ? element('a', { href: r.href, text: r.label }) : r.label;
		return r.note ? element('span', { class: 'rate-label' }, [name, element('small', { text: r.note })]) : name;
	};
	return [
		table([
			{ label: head, value: (r) => r.label, format: (_, r) => labelCell(r) },
			{ label: shownWord[0].toUpperCase() + shownWord.slice(1), value: (r) => r.shown, csvOnly: true },
			{ label: actedWord[0].toUpperCase() + actedWord.slice(1), value: (r) => r.acted, format: (_, r) => funnel(r) },
			{ label: 'Rate', value: (r) => rate(r).toFixed(4), numeric: true, format: (_, r) => rateCell(r) },
		], sorted, { filename, empty: none }),
		sorted.length > 1 && shownAll ? element('p', { class: 'admin-hint' }, [
			`Average ${fmt.pct(average, digits)}. `,
			element('span', { class: 'rate-pill is-good is-key', text: 'above' }), ' well above it, ',
			element('span', { class: 'rate-pill is-bad is-key', text: 'below' }), ' well below, grey under 5 shown.',
		]) : null,
	];
}

async function showRatings() {
	const d = await api('ratings');
	if (!d.ready) return [analyticsNav('ratings'), notReady(d, 'ratings')];
	const stars = (n) => `${n.toFixed(2)} / 5`;
	// The mean: a number and a five-step meter once there are enough votes;
	// before that, how far the guide is from having a score at all.
	const meanCell = (r) => {
		if (!r.enough) {
			const share = Math.min(1, r.votes / d.minVotes);
			return element('span', { class: 'rating-wait', title: `A score is shown from ${d.minVotes} votes` }, [
				element('span', { class: 'rating-wait-text', text: `${r.votes} of ${d.minVotes} votes` }),
				element('span', { class: 'rating-wait-bar', 'aria-hidden': 'true' }, [element('span', { style: `width:${(share * 100).toFixed(0)}%` })]),
			]);
		}
		const tone = r.mean >= 4 ? 'is-good' : r.mean >= 3 ? 'is-warn' : 'is-bad';
		return element('span', { class: `rating-mean ${tone}` }, [
			element('strong', { text: r.mean.toFixed(1) }),
			element('span', { class: 'rating-meter', 'aria-hidden': 'true' }, [1, 2, 3, 4, 5].map((n) =>
				element('span', { style: `--fill:${Math.max(0, Math.min(1, r.mean - (n - 1))) * 100}%` }))),
		]);
	};
	const spreadCell = ratingSpread;
	return [
		analyticsNav('ratings'),
		element('div', { class: 'kpis' }, [
			kpi('Votes', d.votes),
			kpi('Mean score', d.mean, { format: (n) => (d.votes ? stars(n) : '–') }),
			kpi('Guides with a published score', d.guides.filter((g) => g.enough).length, { note: `${d.minVotes}+ votes each` }),
		]),
		section('Every vote', d.votes ? spreadCell(d.spread, true) : element('p', { class: 'admin-empty', text: 'No votes yet.' })),
		section('By guide', [
			element('p', { class: 'admin-hint', text: `Lowest first among guides with ${d.minVotes} or more votes - the ones most worth rewriting. Under ${d.minVotes} votes a mean is noise, and the site publishes none.` }),
			table([
				{ label: 'Guide', value: (r) => r.guide, href: (r) => `/${r.guide}`, external: true },
				{ label: 'Votes', value: (r) => r.votes, numeric: true, format: fmt.int },
				{ label: 'Score', value: (r) => (r.enough ? r.mean.toFixed(2) : ''), numeric: true, format: (_, r) => meanCell(r) },
				{ label: 'Votes by score', value: (r) => r.spread.map((n, i) => `${i + 1}:${n}`).join(' '), format: (_, r) => spreadCell(r.spread) },
			], d.guides, { filename: 'ratings', empty: 'No ratings yet.' }),
		]),
	];
}

async function showTrends() {
	const holder = element('div');
	const draw = async () => {
		const d = await api('lostfound', { params: { days: String(rangeDays) } });
		if (!d.ready) return holder.replaceChildren(notReady(d, 'lostfound'));
		const t = d.totals;
		const rate = (g) => (g.listed ? `${Math.round((g.returned / g.listed) * 100)}% back` : '');
		const average = t.listed ? t.returned / t.listed : 0;
		// Listed as the bar, returned filled green inside it; the share back
		// turns green where it beats the average.
		const group = (g, label) => ({
			label,
			value: g.listed,
			part: g.returned,
			sub: rate(g),
			subTone: g.listed >= 5 && g.returned / g.listed > average * 1.15 ? 'good' : '',
			note: [g.lost ? `${fmt.int(g.lost)} lost` : '', g.found ? `${fmt.int(g.found)} found` : ''].filter(Boolean).join(' · '),
		});
		const key = element('ul', { class: 'bars-key', 'aria-hidden': 'true' }, [
			element('li', {}, [element('span', { class: 'is-whole' }), 'Listed']),
			element('li', {}, [element('span', { class: 'is-part' }), 'Back with owners']),
		]);
		holder.replaceChildren(
			element('div', { class: 'kpis' }, [
				kpi('Listed', t.listed, { note: `${t.lost} lost · ${t.found} found` }),
				kpi('Back with owners', t.returned, { note: t.listed ? `${Math.round((t.returned / t.listed) * 100)}% of listings` : '' }),
				kpi('Listings with a reply', t.withReply, { note: t.listed ? `${Math.round((t.withReply / t.listed) * 100)}%` : '' }),
				kpi('Replies', t.replies),
				kpi('Median time to return', t.medianDaysToReturn ?? 0, { format: (n) => (t.medianDaysToReturn === null ? '–' : `${n} days`), note: t.timedReturns ? `from ${t.timedReturns} returns` : 'counted from returns marked from now on' }),
			]),
			section('From listing to return', [
					element('p', { class: 'admin-hint', text: 'Every listing in this period: how many someone replied to, and how many ended with the thing back with its owner.' }),
					funnel([
						{ label: 'Listed', value: t.listed, help: `${fmt.int(t.lost)} lost · ${fmt.int(t.found)} found` },
						{ label: 'Someone replied', value: t.withReply, help: `${fmt.int(t.replies)} replies in all` },
						{ label: 'Back with its owner', value: t.returned, help: t.medianDaysToReturn === null ? '' : `in ${t.medianDaysToReturn} days, the median` },
					]),
				]),
				section('Listed every day', lineChart({ dates: d.daily.map((x) => x.date), series: [{ name: 'Lost', values: d.daily.map((x) => x.lost), tone: 'lost' }, { name: 'Found', values: d.daily.map((x) => x.found), tone: 'found' }] })),
			element('div', { class: 'admin-pair' }, [
				section('By category', [key, barList(d.categories.map((g) => group(g, categoryLabel(g.key))))]),
				section('By constituency', [key.cloneNode(true), barList(d.districts.map((g) => group(g, districtName(g.key) || 'No constituency given')))]),
			]),
			section('Places', [
					element('p', { class: 'admin-hint', text: 'What each place listed in this period, and how much of it went back to its owner, against the average across places.' }),
					...rateTable(d.places.map((r) => ({ label: r.name, href: `#place=${r.slug}`, shown: r.listed, acted: r.returned })),
						{ head: 'Place', shownWord: 'listed', actedWord: 'returned', filename: `places-${d.days}d`, empty: 'No places have joined yet.' }),
				]),
			element('p', { class: 'admin-hint', text: `All time: ${fmt.int(d.allTime.listed)} listed, ${fmt.int(d.allTime.returned)} back with their owners.` }),
		);
	};
	await draw();
	return [analyticsNav('trends'), element('div', { class: 'admin-toolbar' }, [rangePicker(() => draw())]), holder];
}

const count = (n, noun) => `${fmt.int(n)} ${noun}${Math.round(n) === 1 ? '' : 's'}`;

// --- Prompts: the Pulse card and the rating prompt, shown and answered -----------------------------
//
// From the counts /api/prompts adds up, one document a day (_prompts/handlers.mjs):
// what opened each card, what readers did with it, and how the location check
// went; how often the rating prompt was shown and what it got. Counts only.

const PULSE_WHY = { reading: 'After reading a while', leaving: 'Heading for the tabs', back: 'The back gesture', page: '/pulse\'s own button', test: '?pulse=ask (you)' };
const PULSE_OUTCOME = { answered: 'Answered', notnow: 'Not now', close: 'Closed', never: "Don't ask me again", ignored: 'Left it open' };
const SUPPORT_WHERE = { guide: 'End of a guide', rating: 'After a good rating', footer: 'Footer link' };
const RATING_OUTCOME = { scored: 'Rated the guide', dismissed: 'Dismissed', ignored: 'Left it open' };
// What each outcome means, for its colour: green is what we hoped for, rust is a reader put off.
const OUTCOME_TONE = { answered: 'good', scored: 'good', notnow: 'mid', close: 'muted', dismissed: 'muted', ignored: 'faint', never: 'bad' };

// --- goals ------------------------------------------------------------------------------------------
//
// Baseline, now and target for each of the site's goals, from /api/admin's
// `goals` route (see _admin/goals.mjs). Every number but the targets is
// measured; a target can be moved here, and the default is always shown
// beside it.

const GOAL_STATUS = {
	reached: ['Reached', 'good'], 'on-track': ['On track', 'good'], behind: ['Behind', 'warn'], 'off-track': ['Off track', 'bad'],
	early: ['Too early to say', 'muted'], missed: ['Missed', 'bad'], unknown: ['Not measured', 'muted'],
};
const GOAL_GROUPS = { search: 'Search: being found and chosen on Google', audience: 'Readers', owned: 'The newsletter list' };
const goalChip = (status) => chip(...(GOAL_STATUS[status] || [status, '']));

function goalFormat(format) {
	if (format === 'pct') return (n) => fmt.pct(n, n < 0.01 ? 2 : 1);
	if (format === 'perDay') return (n) => (Math.abs(n) < 10 ? (Number(n) || 0).toFixed(1) : fmt.int(n));
	return fmt.int;
}
const goalUnit = (format) => (format === 'perDay' ? ' a day' : '');

function goalBar(g) {
	const fill = Math.max(0, Math.min(1, g.progress ?? 0));
	return element('div', { class: `goal-bar is-${(GOAL_STATUS[g.status] || [])[1] || 'muted'}`, role: 'img', 'aria-label': g.progress === undefined ? 'Not measured' : `${Math.round(fill * 100)}% of the way, against ${Math.round((g.expected || 0) * 100)}% expected by today` }, [
		element('span', { class: 'goal-fill', style: `width:${(fill * 100).toFixed(1)}%` }),
		g.expected !== undefined ? element('span', { class: 'goal-expected', style: `left:${(Math.min(1, g.expected) * 100).toFixed(1)}%`, title: 'Where it should be by today' }) : null,
	]);
}

function goalDelta(g, f) {
	if (g.previous === null || g.previous === undefined || g.current === null) return null;
	if (!g.previous) return g.current ? 'none in the 28 days before' : null;
	const change = (g.current - g.previous) / g.previous;
	if (Math.abs(change) < 0.005) return 'no change on the 28 days before';
	return `${change > 0 ? '▲' : '▼'} ${Math.abs(change * 100).toFixed(Math.abs(change) < 0.1 ? 1 : 0)}% on the 28 days before (${f(g.previous)})`;
}

function goalOutlook(g, f) {
	if (g.status === 'reached') return 'Reached. Keep it there, or raise the target.';
	if (g.status === 'unknown') return null;
	if (g.status === 'missed') return `Its date has passed. Set a new one.`;
	const parts = [];
	if (g.pace !== undefined && g.status !== 'early') parts.push(`Should be about ${f(g.pace)}${goalUnit(g.format)} by now`);
	if (g.projected) parts.push(`at this pace, reached ${day(g.projected)}`);
	else if ((g.progress ?? 0) <= 0) parts.push('not moving toward it yet');
	if (g.needed) {
		const w = g.needed.perWeek;
		if (g.needed.kind === 'growth') parts.push(`needs ${w > 0 ? '+' : ''}${(w * 100).toFixed(0)}% a week from here`);
		else if (g.format === 'pct') parts.push(`needs ${Math.abs(w * 100).toFixed(w * 100 < 1 ? 2 : 1)} points ${w < 0 ? 'less' : 'more'} a week from here`);
		else parts.push(`needs ${f(Math.abs(w))} ${w < 0 ? 'fewer' : 'more'} a week from here`);
	}
	return parts.length ? `${parts.join('; ')}.`.replace(/^./, (c) => c.toUpperCase()) : null;
}

function goalEditor(g, onSaved) {
	const pct = g.format === 'pct';
	const target = element('input', { type: 'number', min: '0', step: pct ? '0.1' : g.format === 'perDay' ? '0.5' : '1', 'aria-label': `Target for ${g.label}${pct ? ', in percent' : ''}` });
	target.value = g.target === null ? '' : String(pct ? Math.round(g.target * 1000) / 10 : g.target);
	const by = element('input', { type: 'date', 'aria-label': 'By' });
	by.value = g.by;
	const status = element('div', { 'aria-live': 'polite' });
	const save = async (body) => {
		try {
			onSaved(await api('goals', { body: { id: g.id, ...body } }));
			toast('Saved.', 'good');
		} catch (error) {
			if (error.code !== 'auth') status.replaceChildren(notice(error.message));
		}
	};
	const d = g.defaults;
	return element('div', { class: 'admin-form goal-editor' }, [
		element('div', { class: 'admin-filter-pair' }, [
			element('label', {}, [element('span', { text: `Target${pct ? ' (%)' : goalUnit(g.format)}` }), target]),
			element('label', {}, [element('span', { text: 'By' }), by]),
		]),
		element('p', { class: 'admin-hint', text: `The default is ${d.target === null ? 'set from the baseline' : goalFormat(g.format)(d.target)}${goalUnit(g.format)}${d.rule ? ` (${d.rule})` : ''} by ${day(d.by)}.` }),
		element('div', { class: 'admin-actions' }, [
			element('button', { type: 'button', class: 'admin-button is-primary', text: 'Save target', onclick: () => save({ action: 'target', target: pct ? Number(target.value) / 100 : Number(target.value), by: by.value }) }),
			g.changed ? element('button', { type: 'button', class: 'admin-button', text: 'Back to the default', onclick: () => save({ action: 'reset' }) }) : null,
		]),
		status,
	]);
}

function goalCard(g, onSaved) {
	const f = goalFormat(g.format);
	const editor = element('div', { hidden: '' });
	const toggle = element('button', { type: 'button', class: 'admin-link-button', text: 'Change the target', 'aria-expanded': 'false', onclick: () => {
		const open = editor.hidden;
		editor.hidden = !open;
		toggle.setAttribute('aria-expanded', String(open));
		if (open && !editor.childElementCount) editor.append(goalEditor(g, onSaved));
	} });
	return element('li', { class: 'goal' }, [
		element('div', { class: 'goal-head' }, [element('h3', { text: g.label }), goalChip(g.status)]),
		g.ready ? element('p', { class: 'goal-figures' }, [
			element('strong', { class: 'goal-now', text: g.current === null ? '-' : `${f(g.current)}${goalUnit(g.format)}` }),
			element('span', { class: 'goal-target', text: g.target === null ? 'no target yet' : `target ${f(g.target)} by ${day(g.by)}${g.changed ? ' (yours)' : ''}` }),
		]) : element('p', { class: 'admin-hint', text: { sc: 'Connect Search Console to measure this.', ga: 'Connect Google Analytics to measure this.', site: 'Needs the database.' }[g.source] }),
		g.ready ? goalBar(g) : null,
		g.ready ? element('p', { class: 'goal-meta', text: [
			g.baseline === null ? null : g.from && g.from !== goalsBaselineEnd ? `From ${f(g.baseline)} when it began, ${day(g.from)}` : `From ${f(g.baseline)} at the baseline`,
			goalDelta(g, f),
		].filter(Boolean).join(' · ') }) : null,
		g.ready && goalOutlook(g, f) ? element('p', { class: 'goal-outlook', text: goalOutlook(g, f) }) : null,
		element('details', { class: 'goal-why' }, [element('summary', { text: 'Why this goal' }), element('p', { text: g.why })]),
		toggle,
		editor,
	]);
}

function goalsSummary(d) {
	const n = (s) => d.summary[s] || 0;
	const good = n('reached') + n('on-track');
	const measured = d.goals.length - n('unknown');
	const left = Math.max(0, Math.ceil((Date.parse(`${d.calendarEnd}T00:00:00Z`) - Date.now()) / 86400000));
	return element('div', { class: 'goal-summary' }, [
		element('p', { class: 'goal-headline' }, measured
			? [element('strong', { text: `${good} of ${measured}` }), ` ${measured === d.goals.length ? '' : 'measured '}goals reached or on track`]
			: ['No goal can be measured until Search Console and Google Analytics are connected']),
		element('p', { class: 'admin-hint', text: `${left ? `${left} days to ${day(d.calendarEnd)}, the end of the 90-day calendar` : `The 90-day calendar ended on ${day(d.calendarEnd)}`}. Measured against ${d.baseline.label}.` }),
		element('div', { class: 'goal-counts' }, Object.keys(GOAL_STATUS).filter((s) => n(s)).map((s) => element('span', {}, [goalChip(s), ` ${n(s)}`]))),
	]);
}

// The baseline's last day, from the last answer: a goal that started later says so.
let goalsBaselineEnd = null;

async function showGoals() {
	const holder = element('div');
	const draw = (d) => {
		goalsBaselineEnd = d.baseline.end;
		const byGroup = (group) => d.goals.filter((g) => g.group === group);
		const kpiOf = (id, label) => {
			const g = d.goals.find((x) => x.id === id);
			if (!g?.ready || g.current === null) return null;
			// A rise from nothing is not a percentage: the tile says "new" instead.
			return kpi(label, g.current, { previous: g.previous ? g.previous : undefined, format: goalFormat(g.format), note: [g.previous === 0 && g.current ? 'new this month' : '', g.target === null ? '' : `target ${goalFormat(g.format)(g.target)}`].filter(Boolean).join(' · ') });
		};
		const chartOf = (t, title, format) => (t ? section(title, [
			lineChart({ dates: t.dates, series: [{ name: t.name, values: t.values, tone: 'a' }, ...(t.pace.some((v) => v !== null) ? [{ name: 'The pace the goal needs', values: t.pace, tone: 'b' }] : [])], format, label: `${t.name}, a seven-day average, against the pace the goal needs` }),
			element('p', { class: 'admin-hint', text: 'A seven-day average. Above the pace line is ahead; below it is behind.' }),
		]) : null);
		const sources = d.sources;
		holder.replaceChildren(...[
			section('', goalsSummary(d)),
			element('div', { class: 'kpis' }, [
				kpiOf('clicks', 'Clicks from Google a day'),
				kpiOf('impressions', 'Winnable impressions a day'),
				kpiOf('ctr', 'Winnable click-through'),
				kpiOf('visitors', 'Visitors a day'),
				kpiOf('searchShare', 'Visits from search'),
				kpiOf('subscribers', 'Newsletter subscribers'),
			].filter(Boolean)),
			// One notice when both are missing for the same reason - the key, say.
			!sources.sc.ready ? notReady(sources.sc, 'search') : null,
			!sources.ga.ready && !(sources.sc.ready === false && sources.sc.reason === sources.ga.reason && sources.ga.reason === 'credentials') ? notReady(sources.ga, 'traffic') : null,
			...Object.entries(GOAL_GROUPS).map(([group, title]) => section(title, element('ul', { class: 'goal-list' }, byGroup(group).map((g) => goalCard(g, draw))))),
			element('div', { class: 'admin-pair' }, [
				chartOf(d.trends.clicks, 'Clicks a day, against the pace', (n) => (n < 10 ? n.toFixed(1) : fmt.int(n))),
				chartOf(d.trends.visitors, 'Visitors a day, against the pace', fmt.int),
			].filter(Boolean)),
			section('How these are measured', element('ul', { class: 'admin-reasons' }, [
				`Baseline: ${d.baseline.label} - the window seo/guide-pipeline-2026-09.md was drawn from. Search Console first saw the site on 9 September, so a baseline "a day" is over the days it had.`,
				d.windows.sc ? `Now: Search Console ${fmt.day(d.windows.sc.current.start)} – ${fmt.day(d.windows.sc.current.end)} (it runs about two days behind), Google Analytics to ${fmt.day(d.windows.ga?.current.end || d.windows.sc.current.end)}; each against the 28 days before.` : null,
				'Winnable searches leave out somebody else\'s site by name (icums, portals, logins), "near me", and glossary pages, which Google answers on the results page. Three quarters of September\'s impressions were those.',
				'On track compares how far each goal has come with how far it should have by today. Counts that grow by multiplying are judged on a log scale, rates on a straight line.',
				'Targets are decisions, not measurements. Change any of them above; the default stays beside it.',
			].filter(Boolean).map((t) => element('li', { text: t })))),
			element('p', { class: 'admin-hint' }, [sinceLabel(d.cachedAt), d.cachedAt ? ' · ' : '', 'Search and analytics figures are kept for half an hour; the refresh button asks again.']),
		].filter(Boolean));
	};
	draw(await api('goals'));
	return [analyticsNav('goals'), holder];
}

/** The Overview's line on goals: each one's status and bar, linking through. */
function goalsGlance(d) {
	if (!d?.goals) return null;
	return section('Goals', [
		goalsSummary(d),
		element('ul', { class: 'goal-glance' }, d.goals.map((g) => {
			const f = goalFormat(g.format);
			return element('li', {}, [
				element('a', { href: '#goals', class: 'goal-glance-row' }, [
					element('span', { class: 'goal-glance-label', text: g.label }),
					goalChip(g.status),
					element('span', { class: 'goal-glance-value', text: g.ready && g.current !== null ? `${f(g.current)} of ${g.target === null ? '-' : f(g.target)}` : '-' }),
				]),
				g.ready ? goalBar(g) : null,
			]);
		})),
		element('p', {}, [element('a', { href: '#goals', text: 'Every goal, with what it needs ➞' })]),
	]);
}

// --- donations -------------------------------------------------------------------------------

const dollars = (n) => `$${(Number(n) || 0).toLocaleString('en-GB', { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 })}`;
const monthLabel = (key) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', ...(key.slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: '2-digit' }) });

// Buy Me a Coffee tells the site nothing, so donations are recorded here by
// hand from its dashboard and set beside what the site counts itself: the ask
// seen, and pressed.
async function showDonations() {
	const holder = element('div');
	let editing = null;

	const date = element('input', { type: 'date', required: '', 'aria-label': 'Day it came in' });
	const coffees = element('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric', required: '', 'aria-label': 'Coffees' });
	const amount = element('input', { type: 'number', min: '0.01', step: '0.01', inputmode: 'decimal', required: '', 'aria-label': 'US dollars received' });
	const source = element('select', { 'aria-label': 'Paid through' });
	const note = element('input', { type: 'text', maxlength: '200', 'data-clarity-mask': 'true', placeholder: 'Optional, e.g. after the newsletter', 'aria-label': 'Note' });
	const formStatus = element('div', { 'aria-live': 'polite' });
	const saveButton = element('button', { type: 'submit', class: 'admin-button is-primary', text: 'Record it' });
	const cancelButton = element('button', { type: 'button', class: 'admin-button', text: 'Cancel', hidden: '' });
	const reset = () => {
		editing = null;
		date.value = new Date().toISOString().slice(0, 10);
		date.max = date.value;
		coffees.value = '';
		amount.value = '';
		source.value = 'bmc';
		note.value = '';
		saveButton.textContent = 'Record it';
		cancelButton.hidden = true;
		formStatus.replaceChildren();
	};
	const form = element('form', { class: 'admin-form donation-form' }, [
		element('div', { class: 'admin-filter-pair' }, [
			element('label', {}, [element('span', { text: 'Day it came in' }), date]),
			element('label', {}, [element('span', { text: 'Paid through' }), source]),
		]),
		element('div', { class: 'admin-filter-pair' }, [
			element('label', {}, [element('span', { text: 'Coffees' }), coffees]),
			element('label', {}, [element('span', { text: 'US dollars received' }), amount]),
		]),
		element('label', {}, [element('span', { text: 'Note' }), note]),
		element('p', { class: 'admin-hint', text: 'From the Buy Me a Coffee dashboard: the day, how many coffees, and what reached you after its fee, in US dollars. Several on one day can be one record. Never a supporter\'s name, number or email.' }),
		element('div', { class: 'admin-actions' }, [saveButton, cancelButton]),
		formStatus,
	]);
	cancelButton.addEventListener('click', reset);
	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		saveButton.disabled = true;
		try {
			await api('donations', { body: { action: editing ? 'edit' : 'add', id: editing || undefined, date: date.value, coffees: Number(coffees.value), amount: Number(amount.value), source: source.value, note: note.value } });
			toast(editing ? 'Changed.' : 'Recorded.', 'good');
			reset();
			await draw();
		} catch (error) {
			if (error.code !== 'auth') formStatus.replaceChildren(notice(error.message));
		} finally {
			saveButton.disabled = false;
		}
	});

	const draw = async () => {
		const d = await api('donations', { params: { days: String(rangeDays) } });
		if (!source.options.length) {
			source.append(...Object.entries(d.sources).map(([v, l]) => element('option', { value: v, text: l })));
			reset();
		}
		const f = d.funnel;
		const edit = (r) => {
			editing = r.id;
			date.value = r.date;
			coffees.value = String(r.coffees);
			amount.value = String(r.amount);
			source.value = r.source;
			note.value = r.note || '';
			saveButton.textContent = 'Save changes';
			cancelButton.hidden = false;
			form.scrollIntoView({ behavior: 'smooth', block: 'center' });
			coffees.focus({ preventScroll: true });
		};
		const remove = async (r) => {
			if (!window.confirm(`Delete the record for ${day(r.date)}: ${r.coffees} coffee${r.coffees === 1 ? '' : 's'}, ${dollars(r.amount)}?`)) return;
			try {
				await api('donations', { body: { action: 'delete', id: r.id } });
				toast('Deleted.', 'good');
				if (editing === r.id) reset();
				await draw();
			} catch (error) {
				if (error.code !== 'auth') toast(error.message, 'error');
			}
		};
		const stale = d.daysSinceLast === null || d.daysSinceLast > 14;
		holder.replaceChildren(...[
			element('div', { class: 'kpis' }, [
				kpi(`Received, last ${d.days} days`, d.current.amount, { previous: d.previous.amount, format: dollars }),
				kpi(`Coffees, last ${d.days} days`, d.current.coffees, { previous: d.previous.coffees }),
				kpi('This month', d.thisMonth.amount, { format: dollars, note: `${fmt.int(d.thisMonth.coffees)} coffee${d.thisMonth.coffees === 1 ? '' : 's'}` }),
				kpi('All time', d.allTime.amount, { format: dollars, note: d.allTime.coffees ? `${fmt.int(d.allTime.coffees)} ${d.allTime.coffees === 1 ? 'coffee' : 'coffees'}, about ${dollars(d.allTime.amount / d.allTime.coffees)} each` : 'nothing recorded yet' }),
			]),
			stale ? notice(d.last ? `Nothing recorded for ${d.daysSinceLast} days. Buy Me a Coffee sends the site nothing, so this page knows only what is added here - check its dashboard.` : 'Nothing recorded yet. Buy Me a Coffee sends the site nothing, so this page knows only what is added here, from its dashboard.', 'info') : null,
			element('div', { class: 'admin-pair' }, [
				section('Record a donation', form),
				section(`From the ask to a coffee, last ${d.days} days`, [
					funnel([
						{ label: 'Saw the ask', help: 'a card, link or thanks half on screen', value: f.seen },
						{ label: 'Pressed Buy me a coffee', value: f.pressed },
						{ label: 'Coffees recorded', help: 'added here by hand', value: f.coffees },
					]),
					element('p', { class: 'admin-hint', text: 'The first two are counted by the site; the last is what you record. A coffee is not tied to a press - someone may pay days later, or come from elsewhere - so the last step is a rough match, not a measurement.' }),
				]),
			]),
			section('Each month', columns(d.months.map((m) => ({ label: m.month, short: monthLabel(m.month), value: m.amount })), { format: dollars, shares: false, empty: 'Nothing recorded in the last twelve months.' })),
			d.bySource.length > 1 ? section('Paid through', barList(d.bySource.map((s) => ({ label: s.label, value: s.amount, sub: `${fmt.int(s.coffees)} ${s.coffees === 1 ? 'coffee' : 'coffees'}` })), { format: dollars })) : null,
			section('Records', table([
				{ label: 'Day', value: (r) => r.date, format: (v) => day(v) },
				{ label: 'Coffees', value: (r) => r.coffees, numeric: true },
				{ label: 'US dollars', value: (r) => r.amount, numeric: true, format: (v) => dollars(v) },
				{ label: 'Through', value: (r) => d.sources[r.source] || r.source },
				{ label: 'Note', value: (r) => r.note || '' },
				{ label: '', value: () => '', format: (_, r) => element('span', { class: 'admin-actions' }, [
					element('button', { type: 'button', class: 'admin-link-button', text: 'Edit', onclick: () => edit(r) }),
					element('button', { type: 'button', class: 'admin-link-button', text: 'Delete', onclick: () => remove(r) }),
				]) },
			], d.rows, { filename: 'donations', empty: 'No donations recorded yet.' })),
		].filter(Boolean));
	};
	await draw();
	return [analyticsNav('donations'), element('div', { class: 'admin-toolbar' }, [rangePicker(() => draw())]), holder];
}

// Notifications: what to send, suggested (push-ideas.mjs), who has them on, the owner's test devices, writing one,
// testing it and sending it. The sending is driven from here, a batch at a
// time, like the newsletter's - closed halfway, it waits; opened again, it
// carries on. See api/_push/admin.mjs.
const PUSH_STATUS = { draft: ['Draft', ''], sending: ['Sending', 'warn'], sent: ['Sent', 'good'], stopped: ['Stopped', 'bad'] };
const PUSH_FROM = { app: 'The installed app\'s offer', page: 'The notifications page', guide: 'A line on a guide', events: 'The events page', admin: 'Your test devices' };

async function showPush() {
	const holder = element('div');
	let editing = null;
	let sending = false;

	const topic = element('select', { 'aria-label': 'Topic' });
	const title = element('input', { type: 'text', maxlength: '80', placeholder: 'New: how to replace a lost ID' });
	const line = element('textarea', { rows: '2', maxlength: '200', placeholder: 'The police abstract, where to apply, and what it costs.' });
	const link = element('input', { type: 'text', maxlength: '300', placeholder: '/guides/replacing-a-lost-id-in-kenya' });
	const counter = element('p', { class: 'admin-hint' });
	const preview = element('div', { class: 'admin-push-preview', 'aria-label': 'How it looks on a phone' }, [
		element('img', { src: '/staticimages/icon-192.png', alt: '', width: '36', height: '36' }),
		element('div', {}, [element('span', { class: 'admin-push-app', text: 'All About Nairobi · now' }), element('strong'), element('p')]),
	]);
	const formStatus = element('div', { 'aria-live': 'polite' });
	const saveButton = element('button', { type: 'submit', class: 'admin-button is-primary', text: 'Save as a draft' });
	const cancelButton = element('button', { type: 'button', class: 'admin-button', text: 'Cancel', hidden: '' });
	let limits = { titleMax: 60, bodyMax: 160 };
	const update = () => {
		const t = [...title.value.trim()].length;
		const b = [...line.value.trim()].length;
		counter.textContent = `Title ${t} of ${limits.titleMax} · line ${b} of ${limits.bodyMax}. A phone cuts anything longer.`;
		counter.classList.toggle('is-bad', t > limits.titleMax || b > limits.bodyMax);
		preview.querySelector('strong').textContent = title.value.trim() || 'The title';
		preview.querySelector('p').textContent = line.value.trim() || 'One line under it.';
	};
	for (const n of [title, line]) n.addEventListener('input', update);
	const reset = () => {
		editing = null;
		title.value = '';
		line.value = '';
		link.value = '';
		saveButton.textContent = 'Save as a draft';
		cancelButton.hidden = true;
		formStatus.replaceChildren();
		update();
	};
	const form = element('form', { class: 'admin-form' }, [
		element('label', {}, [element('span', { text: 'Goes to' }), topic]),
		element('label', {}, [element('span', { text: 'Title' }), title]),
		element('label', {}, [element('span', { text: 'One line' }), line]),
		element('label', {}, [element('span', { text: 'Opens' }), link]),
		counter,
		preview,
		element('p', { class: 'admin-hint', text: 'A topic reaches the readers who chose it. "Everyone with the app" reaches everyone who has installed it and has notifications on, whatever they chose. The link must be a page on this site. Saved as a draft; then send it to your own device, look at it there, and send it.' }),
		element('div', { class: 'admin-actions' }, [saveButton, cancelButton]),
		formStatus,
	]);
	cancelButton.addEventListener('click', reset);
	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		saveButton.disabled = true;
		try {
			await api('push', { body: { op: editing ? 'update' : 'create', id: editing || undefined, title: title.value, body: line.value, url: link.value, topic: topic.value } });
			toast(editing ? 'Saved. Send yourself a test again.' : 'Saved as a draft. Send yourself a test next.', 'good');
			reset();
			await draw();
		} catch (error) {
			if (error.code !== 'auth') formStatus.replaceChildren(notice(error.message));
		} finally {
			saveButton.disabled = false;
		}
	});

	const keepSending = async (id) => {
		if (sending) return;
		sending = true;
		try {
			let s;
			do {
				s = (await api('push', { body: { op: 'step', id } })).send;
				if (!holder.isConnected) return;
				const bar = holder.querySelector(`[data-push-progress="${id}"]`);
				if (bar) {
					bar.querySelector('span').style.width = `${s.total ? Math.min(100, ((s.sent + s.failed + s.gone) / s.total) * 100).toFixed(1) : 0}%`;
					bar.nextElementSibling.textContent = `${fmt.int(s.sent)} delivered, ${fmt.int(s.gone)} gone, ${fmt.int(s.failed)} failed, of ${fmt.int(s.total)}`;
				}
			} while (s.status === 'sending');
			if (s.status === 'sent') toast(`Sent: ${fmt.int(s.sent)} delivered.`, 'good');
			await draw();
		} catch (error) {
			if (error.code !== 'auth') toast(`Sending paused: ${error.message} Open Notifications again to carry on.`, 'error');
		} finally {
			sending = false;
		}
	};

	const useDevice = async (button) => {
		button.disabled = true;
		try {
			const client = await import('/js/push/client.mjs');
			if (client.support() === 'install') throw new Error('On an iPhone, open the admin from the installed app (Add to Home Screen first): Apple allows notifications only there.');
			if (client.support() === 'blocked') throw new Error('Notifications are blocked for this site in this browser\'s settings.');
			if (client.support() !== 'ok') throw new Error('This browser cannot show notifications.');
			const subscription = await client.rawSubscription();
			await api('push', { body: { op: 'device', subscription, platform: client.platform(), app: client.isInstalled() } });
			toast('This device will get your tests.', 'good');
			await draw();
		} catch (error) {
			if (error.code !== 'auth') toast(error.message, 'error');
		} finally {
			button.disabled = false;
		}
	};

	let latest = null;
	const draw = async (again = true) => {
		const d = latest = again || !latest ? await api('push', { params: { days: String(rangeDays) } }) : latest;
		limits = d.limits;
		const places = [{ id: 'app', label: 'Everyone with the app' }, ...d.topics];
		if (!topic.options.length) {
			topic.append(...places.map((t) => element('option', { value: t.id, text: `${t.label} (${fmt.int(d.audience.topic[t.id] || 0)})` })));
			topic.value = d.topics[0].id;
			update();
		} else {
			for (const o of topic.options) {
				const t = places.find((x) => x.id === o.value);
				o.textContent = `${t.label} (${fmt.int(d.audience.topic[t.id] || 0)})`;
			}
		}
		const total = (m) => Object.values(m || {}).reduce((a, n) => a + (typeof n === 'number' ? n : 0), 0);
		const c = d.current;
		const p = d.previous;
		const topicLabel = (id) => places.find((t) => t.id === id)?.label || id;
		const whoGets = (id) => (id === 'app' ? 'who have the app and notifications on, whatever topics they chose' : `who chose ${topicLabel(id)}`);
		const edit = (s) => {
			editing = s.id;
			topic.value = s.topic;
			title.value = s.title;
			line.value = s.body;
			link.value = s.url;
			saveButton.textContent = 'Save changes';
			cancelButton.hidden = false;
			update();
			form.scrollIntoView({ behavior: 'smooth', block: 'center' });
		};
		const run = async (body, done, confirmText) => {
			if (confirmText && !window.confirm(confirmText)) return;
			try {
				const r = await api('push', { body });
				if (done) toast(typeof done === 'function' ? done(r) : done, 'good');
				await draw();
				if (r.send?.status === 'sending') keepSending(r.send.id);
			} catch (error) {
				if (error.code !== 'auth') toast(error.message, 'error');
			}
		};
		const audienceOf = (s) => d.audience.topic[s.topic] || 0;
		const sendCard = (s) => {
			const [label, tone] = PUSH_STATUS[s.status] || [s.status, ''];
			const button = (text, fn, cls = '') => element('button', { type: 'button', class: `admin-button is-small${cls}`, text, onclick: fn });
			return element('li', { class: 'admin-push-send' }, [
				element('div', { class: 'admin-row-top' }, [chip(label, tone), element('span', { class: 'admin-ref', text: topicLabel(s.topic) }), element('span', { class: 'admin-ref', text: when(s.started_at || s.created_at) })]),
				element('strong', { text: s.title }),
				element('p', { class: 'admin-hint', text: `${s.body} · opens ${s.url}` }),
				s.status !== 'draft' ? element('div', {}, [
					element('div', { class: 'admin-progress', 'data-push-progress': s.id }, [element('span', { style: `width:${s.total ? Math.min(100, ((s.sent + s.failed + s.gone) / s.total) * 100).toFixed(1) : 0}%` })]),
					element('p', { class: 'admin-hint', text: `${fmt.int(s.sent)} delivered, ${fmt.int(s.gone)} gone, ${fmt.int(s.failed)} failed, of ${fmt.int(s.total)} · ${count(s.taps, 'tap')}${s.sent ? ` (${Math.round((s.taps / s.sent) * 100)}%)` : ''}${s.offs ? ` · ${fmt.int(s.offs)} turned notifications off that day or the next` : ''}` }),
				]) : null,
				s.error ? notice(`Last failure: ${s.error}`) : null,
				element('div', { class: 'admin-actions' }, [
					s.status === 'draft' ? button('Edit', () => edit(s)) : null,
					s.status === 'draft' ? button('Send me a test', () => run({ op: 'test', id: s.id }, (r) => `Test sent to ${count(r.devices, 'device')}. Look at it there.`)) : null,
					s.status === 'draft' ? button(`Send to ${fmt.int(audienceOf(s))}`, () => run({ op: 'start', id: s.id }, 'Sending.', `Send "${s.title}" to ${fmt.int(audienceOf(s))} reader${audienceOf(s) === 1 ? '' : 's'} ${whoGets(s.topic)}? It cannot be taken back.`), ' is-primary') : null,
					s.status === 'draft' && s.test_sent_at ? element('span', { class: 'admin-hint', text: `tested ${when(s.test_sent_at)}` }) : null,
					s.status === 'sending' ? button('Stop', () => run({ op: 'stop', id: s.id }, 'Stopped. Whoever has it, has it.'), ' is-bad') : null,
					s.status === 'stopped' ? button('Carry on sending', () => run({ op: 'resume', id: s.id }, 'Carrying on.'), ' is-primary') : null,
					s.status === 'draft' ? button('Discard', () => run({ op: 'delete', id: s.id }, 'Discarded.', 'Discard this draft?'), ' is-bad') : null,
				]),
			]);
		};

		const perDay = element('input', { type: 'number', min: '1', max: String(d.limits.perDayMax), step: '1', value: String(d.settings.perDay), 'aria-label': 'Notifications a day at most' });
		const deviceButton = element('button', { type: 'button', class: 'admin-button', text: d.audience.owner ? 'Add this device too' : 'Use this device for tests' });
		deviceButton.addEventListener('click', () => useDevice(deviceButton));

		const perWeek = element('input', { type: 'number', min: '1', max: '14', step: '1', value: String(d.settings.perWeek), 'aria-label': 'Notifications a week before you are warned' });
		const nudge = element('input', { type: 'checkbox' });
		nudge.checked = d.settings.nudge;
		const ideas = ideaPanels(d, {
			api, chip, notice, section, toast, redraw: draw,
			sendNow: async (id) => {
				const r = await api('push', { body: { op: 'start', id } });
				toast('Sending.', 'good');
				await draw();
				if (r.send?.status === 'sending') keepSending(r.send.id);
			},
		});
		// A draft made from a suggestion still in the list is shown there.
		const inIdeas = new Set((d.suggest?.now || []).map((i) => i.draft?.id).filter(Boolean));
		const sends = d.sends.filter((s) => !inIdeas.has(s.id));

		holder.replaceChildren(...[
			!d.ready ? notice('Not switched on yet. Make the two keys once with "node scripts/push_keys.mjs" in frontend, set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Vercel (Production), and redeploy. The footer link and the installed app\'s offer appear by themselves. Until then nobody can turn notifications on and nothing can be sent.', 'info') : null,
			d.ready && !d.live ? notice('Readers are not offered notifications: PUSH_LIVE is set to 0 in Vercel. Remove it and redeploy to open them.', 'info') : null,
			ideas.suggestions,
			element('div', { class: 'kpis' }, [
				kpi('Notifications on', d.audience.total, { note: `${fmt.int(d.audience.app)} have the installed app` }),
				kpi('Turned on', total(c.on), { previous: total(p.on), spark: d.daily.map((x) => x.on) }),
				kpi('Turned off', total(c.off), { previous: total(p.off), invert: true, spark: d.daily.map((x) => x.off) }),
				kpi('Gone', c.gone || 0, { previous: p.gone || 0, invert: true, note: 'turned off in their settings; found when sending' }),
				kpi('Delivered', c.sent || 0, { previous: p.sent || 0, note: 'taken by the push services' }),
				kpi('Taps', c.tap?.total || 0, { previous: p.tap?.total || 0, note: c.sent ? `${Math.round(((c.tap?.total || 0) / c.sent) * 100)}% of delivered` : '' }),
			]),
			...ideas.after,
			element('div', { class: 'admin-pair' }, [
				section('Write one yourself', form),
				section('Your test devices', [
					element('p', { text: d.audience.owner ? `${count(d.audience.owner, 'device')} will get your tests.` : 'None yet. A test must go to your own device before anything goes to readers.' }),
					element('p', { class: 'admin-hint', text: 'Open this page on your phone and press the button; your browser asks to allow notifications. On an iPhone, open the admin from the installed app. A test device also gets real notifications, on every topic.' }),
					element('div', { class: 'admin-actions' }, [
						deviceButton,
						d.audience.owner ? element('button', { type: 'button', class: 'admin-button is-small', text: 'Forget test devices', onclick: () => run({ op: 'undevice' }, 'Forgotten. They stay subscribed as readers.', 'Stop sending tests to these devices?') }) : null,
					]),
				]),
			]),
			section('Notifications', sends.length ? element('ul', { class: 'admin-list admin-push-sends' }, sends.map(sendCard)) : empty('None written yet.')),
			element('div', { class: 'admin-pair' }, [
				section('Who chose what', barList(d.topics.map((t) => ({ label: t.label, value: d.audience.topic[t.id] || 0 })), { empty: 'Nobody yet.' })),
				section('By device', barList(Object.entries(d.audience.platform).map(([id, n]) => ({ label: PLATFORM_LABELS[id] || id, value: n })), { empty: 'Nobody yet.' })),
			]),
			section('Every day', lineChart({
				dates: d.daily.map((x) => x.date),
				series: [
					{ name: 'Turned on', values: d.daily.map((x) => x.on), tone: 'a' },
					{ name: 'Taps', values: d.daily.map((x) => x.taps), tone: 'b' },
				],
				label: 'Notifications turned on, and taps, by day',
			})),
			element('div', { class: 'admin-pair' }, [
				section('Where they turned them on', [
					barList(Object.entries(PUSH_FROM).map(([id, label]) => ({ label, value: c.from?.[id] || 0 })).filter((r) => r.value), { empty: 'Nobody in this period.' }),
					c.offer?.app ? element('p', { class: 'admin-hint', text: `The installed app offered ${count(c.offer.app, 'time')}; "Not now" ${count(c.notnow?.app || 0, 'time')}; the browser refused ${count(c.denied?.app || 0, 'time')}.` }) : null,
				]),
				section('How often', [
					element('div', { class: 'admin-form' }, [
						element('label', {}, [element('span', { text: 'Notifications a day, at most' }), perDay]),
						element('label', {}, [element('span', { text: 'A week, before you are warned' }), perWeek]),
						element('label', { class: 'admin-check' }, [nudge, element('span', { text: 'Tell my test devices when something should go today, once a day at most' })]),
					]),
					element('p', { class: 'admin-hint', text: `${count(d.startedToday, 'notification')} started today. A site that notifies too often is one readers turn off.` }),
					element('button', { type: 'button', class: 'admin-button', text: 'Save', onclick: () => run({ op: 'settings', perDay: Number(perDay.value), perWeek: Number(perWeek.value), nudge: nudge.checked }, 'Saved.') }),
				]),
			]),
			element('p', { class: 'admin-hint', text: 'Kept for each reader: the push service\'s address for their browser, its keys, the topics, phone or computer. Nothing about who they are. A subscription the push service says is gone is deleted while sending.' }),
		].filter(Boolean));
		const live = d.sends.find((s) => s.status === 'sending');
		if (live) keepSending(live.id);
	};
	await draw();
	return [element('div', { class: 'admin-toolbar' }, [rangePicker(() => draw())]), holder];
}

async function showPrompts() {
	const holder = element('div');
	const draw = async () => {
		const d = await api('prompts', { params: { days: String(rangeDays) } });
		if (!d.first) {
			holder.replaceChildren(section('Nothing counted yet', [
				element('p', { text: 'Each Pulse card and each rating prompt reports once, when it closes, what opened it and what the reader did. The first reports appear here within a minute of the first card.' }),
			]));
			return;
		}
		const total = (map) => Object.values(map || {}).reduce((a, n) => a + (typeof n === 'number' ? n : 0), 0);
		const share = (n, of) => (of ? `${Math.round((n / of) * 100)}%` : '');
		const c = d.current;
		const p = d.previous;
		const pulse = c.pulse || {};
		const rating = c.rating || {};
		const shown = total(pulse.shown);
		const answered = total(pulse.answeredBy);
		const scores = rating.score || {};
		const scored = total(scores);
		const mean = scored ? Object.entries(scores).reduce((a, [k, n]) => a + Number(k) * n, 0) / scored : 0;
		const locate = pulse.locate || {};
		holder.replaceChildren(
			element('div', { class: 'kpis' }, [
				kpi('Pulse cards shown', shown, { previous: total(p.pulse?.shown), spark: d.daily.map((x) => x.pulseShown) }),
				kpi('Answered', answered, { previous: total(p.pulse?.answeredBy), note: shown ? `${share(answered, shown)} of cards shown` : '' }),
				kpi('Votes from cards', pulse.answers || 0, { previous: p.pulse?.answers || 0, note: answered ? `${(pulse.answers / answered).toFixed(1)} a card answered` : '' }),
				kpi("Don't ask me again", pulse.outcome?.never || 0, { previous: p.pulse?.outcome?.never || 0, invert: true, note: shown ? `${share(pulse.outcome?.never || 0, shown)} of cards` : '' }),
				kpi('Rating prompts shown', rating.shown || 0, { previous: p.rating?.shown || 0, spark: d.daily.map((x) => x.ratingShown) }),
				kpi('Rated', scored, { previous: total(p.rating?.score), note: rating.shown ? `${share(scored, rating.shown)} of prompts` : '' }),
				kpi('Mean rating', mean, { format: (n) => (scored ? `${n.toFixed(2)} / 5` : '-') }),
				kpi('Asked to say more', rating.contact || 0, { note: 'followed the link under a low score' }),
			]),
			section('Every day', lineChart({
				dates: d.daily.map((x) => x.date),
				series: [
					{ name: 'Cards shown', values: d.daily.map((x) => x.pulseShown), tone: 'b' },
					{ name: 'Cards answered', values: d.daily.map((x) => x.pulseAnswered), tone: 'a' },
				],
				label: 'Pulse cards shown and answered by day',
			})),
			section('Which moment works', [
				element('p', { class: 'admin-hint', text: 'What opened each card, and how many of those were answered. A moment that is shown often and rarely answered is one readers find in the way.' }),
				...rateTable(
					Object.keys(PULSE_WHY).map((id) => ({ label: PULSE_WHY[id], shown: pulse.shown?.[id] || 0, acted: pulse.answeredBy?.[id] || 0 })).filter((r) => r.shown),
					{ head: 'What opened it', shownWord: 'shown', actedWord: 'answered', filename: `pulse-moments-${d.days}d`, empty: 'No cards shown in this period.' },
				),
			]),
			element('div', { class: 'admin-pair' }, [
				section('What readers did with the card', shown
					? splitBar(Object.keys(PULSE_OUTCOME).map((id) => ({ label: PULSE_OUTCOME[id], tone: OUTCOME_TONE[id], value: pulse.outcome?.[id] || 0 })).filter((r) => r.value))
					: empty('No cards shown in this period.')),
				section('Answers in a row', [
					element('p', { class: 'admin-hint', text: 'How many questions a card got through, offering the next after each answer.' }),
					barList(['1', '2', '3', '4'].map((k) => ({ label: k === '4' ? 'Four or more' : `${k} ${k === '1' ? 'question' : 'questions'}`, value: pulse.chain?.[k] || 0, sub: share(pulse.chain?.[k] || 0, answered) })), { empty: 'Nothing answered yet.' }),
				]),
			]),
			section('The location check', [
				element('p', { class: 'admin-hint', text: 'Asked once, before a reader\'s first vote. Of those asked: shared and inside Nairobi, chose their constituency from the list, outside it, refused by the browser, or no fix.' }),
				barList([
					{ label: 'Asked', value: locate.asked || 0 },
					{ label: 'Shared, in Nairobi', value: locate.ok || 0, sub: share(locate.ok || 0, locate.asked) },
					{ label: 'Chose their constituency', value: locate.self || 0, sub: share(locate.self || 0, locate.asked) },
					{ label: 'Outside Nairobi', value: locate.outside || 0, sub: share(locate.outside || 0, locate.asked) },
					{ label: 'Refused by the browser', value: locate.refused || 0, sub: share(locate.refused || 0, locate.asked) },
					{ label: 'No fix, or no connection', value: locate.failed || 0, sub: share(locate.failed || 0, locate.asked) },
				].filter((r, i) => i === 0 || r.value), { empty: 'Nobody asked yet.' }),
				pulse.checkin ? element('p', { class: 'admin-hint', text: `${fmt.int(pulse.checkin)} checked where they were from /pulse's own "Check in".` }) : null,
			]),
			element('div', { class: 'admin-pair' }, [
				section('The rating prompt', rating.shown
					? splitBar(Object.keys(RATING_OUTCOME).map((id) => ({ label: RATING_OUTCOME[id], tone: OUTCOME_TONE[id], value: rating.outcome?.[id] || 0 })).filter((r) => r.value))
					: empty('Not shown in this period.')),
				section('Scores given', scored ? ratingSpread(['1', '2', '3', '4', '5'].map((k) => scores[k] || 0), true) : empty('No scores yet.')),
			]),
			section('Buy me a coffee', [
				element('p', { class: 'admin-hint', text: 'Where the ask was seen and where it was pressed. "Seen" is the card or link half on screen, or the thanks after a rating of 4 or 5. A press opens the Buy Me a Coffee page - whether anyone paid is in its own dashboard, and in Donations once you record it.' }),
				...rateTable(
					Object.entries(SUPPORT_WHERE).map(([id, label]) => ({ label, shown: c.support?.seen?.[id] || 0, acted: c.support?.click?.[id] || 0 })).filter((r) => r.shown || r.acted),
					{ head: 'Where', shownWord: 'seen', actedWord: 'pressed', digits: 1, filename: `coffee-${d.days}d`, empty: 'Nothing counted in this period yet.' },
				),
			]),
			element('p', { class: 'admin-hint', text: `Since counting began on ${day(d.first)}: ${count(total(d.allTime.pulse?.shown), 'card')} shown and ${count(d.allTime.pulse?.answers || 0, 'vote')} from them; ${count(d.allTime.rating?.shown || 0, 'rating prompt')} and ${count(total(d.allTime.rating?.score), 'rating')}. Which guide a rating was for is in Ratings, from GA4.` }),
		);
	};
	await draw();
	return [analyticsNav('prompts'), element('div', { class: 'admin-toolbar' }, [rangePicker(() => draw())]), holder];
}

// The app: offered, installed, opened. From the same day documents as the
// prompts (kind "install" - see _prompts/handlers.mjs and install-prompt.mjs).
const PLATFORM_LABELS = { android: 'Android', ios: 'iPhone and iPad', desktop: 'Computer', other: 'Other' };


async function showInstalls() {
	const holder = element('div');
	const draw = async (fresh = false) => {
		const d = await api('installs', { params: { days: String(rangeDays), ...(fresh ? { fresh: '1' } : {}) } });
		const total = (map) => Object.values(map || {}).reduce((a, n) => a + (typeof n === 'number' ? n : 0), 0);
		const c = d.current.install || {};
		const p = d.previous.install || {};
		const all = d.allTime.install || {};
		if (!total(all.offer) && !total(all.launch) && !total(all.installed)) {
			holder.replaceChildren(section('Nothing counted yet', [
				element('p', { text: 'The card that invites a reader to install the site, above the footer, reports when it comes on screen, what the reader did with it and whether the browser installed the app; the installed app reports each time it is opened. The first counts appear here within a minute of the first invitation.' }),
				element('p', { class: 'admin-hint', text: 'Only Chrome, Edge and Samsung Internet on Android and computers can be asked to install. On an iPhone it is Share, then Add to Home Screen, which no page can see happen - opens of the installed app are how those installs show up.' }),
			]));
			return;
		}
		const share = (n, of) => (of ? `${Math.round((n / of) * 100)}% of ${fmt.int(of)}` : '');
		const offered = total(c.offer);
		const accepted = total(c.accept);
		const installed = total(c.installed);
		const opens = total(c.launch);
		const platforms = vocabPlatforms(d);
		holder.replaceChildren(
			element('div', { class: 'kpis' }, [
				kpi('Invitations shown', offered, { previous: total(p.offer), spark: d.daily.map((x) => x.installOffers) }),
				kpi('Said yes', accepted, { previous: total(p.accept), note: share(accepted, offered) }),
				kpi('Installed', installed, { previous: total(p.installed), spark: d.daily.map((x) => x.installs), note: 'the browser confirmed it' }),
				kpi('App opens', opens, { previous: total(p.launch), spark: d.daily.map((x) => x.launches), note: 'the installed app, once a visit' }),
				kpi('"Not now"', total(c.notnow), { previous: total(p.notnow), invert: true, note: share(total(c.notnow), offered) }),
				kpi('Installed, all time', total(all.installed), { note: `${fmt.int(total(all.launch))} app opens since counting began` }),
			]),
			section('Every day', lineChart({
				dates: d.daily.map((x) => x.date),
				series: [
					{ name: 'Installed', values: d.daily.map((x) => x.installs), tone: 'a' },
					{ name: 'App opens', values: d.daily.map((x) => x.launches), tone: 'b' },
				],
				label: 'App installs and opens by day',
			})),
			section('From invitation to app', [
				funnel([
					{ label: 'Invitation shown', value: offered },
					{ label: 'Said yes', value: accepted, help: "in the browser's own dialog" },
					{ label: 'Installed', value: installed, help: 'Android and computers only' },
				]),
				element('p', { class: 'admin-hint', text: 'An iPhone shows the two steps instead of a button, and never says whether they were followed: its installs appear only as app opens.' }),
			]),
			section('By device', table([
				{ label: 'Device', value: (r) => PLATFORM_LABELS[r.id] || r.id },
				{ label: 'Shown', value: (r) => c.offer?.[r.id] || 0, numeric: true, format: fmt.int },
				{ label: 'Said yes', value: (r) => c.accept?.[r.id] || 0, numeric: true, format: fmt.int },
				{ label: 'Said no', value: (r) => c.refuse?.[r.id] || 0, numeric: true, format: fmt.int },
				{ label: 'Not now', value: (r) => c.notnow?.[r.id] || 0, numeric: true, format: fmt.int },
				{ label: 'Installed', value: (r) => c.installed?.[r.id] || 0, numeric: true, format: fmt.int },
				{ label: 'App opens', value: (r) => c.launch?.[r.id] || 0, numeric: true, format: fmt.int },
			], platforms.map((id) => ({ id })).filter((r) => ['offer', 'accept', 'refuse', 'notnow', 'installed', 'launch'].some((k) => c[k]?.[r.id])), { filename: `installs-by-device-${d.days}d`, empty: 'Nothing in this period.' })),
			element('p', { class: 'admin-hint' }, [`${fmt.day(d.from)} – ${fmt.day(d.to)}, against the ${d.days} days before. Counts only: nothing about who installed. `, element('button', { type: 'button', class: 'admin-link-button', text: 'Refresh now', onclick: () => draw(true) })]),
		);
	};
	await draw();
	return [element('div', { class: 'admin-toolbar' }, [rangePicker(() => draw())]), holder];
}

// Add to calendar (calendar-sheet.mjs): how often a card's sheet is opened,
// which calendar readers choose, and how they subscribe to every event.
// Counts only, from the same day documents as the prompts. No calendar tells
// a page whether Save was pressed, so a choice is the furthest it can see.
const CAL_ONE = [['google', 'Google Calendar'], ['file', 'Calendar file (.ics)'], ['outlook', 'Outlook.com']];
const CAL_ALL = [['all-google', 'Google Calendar'], ['all-apple', 'iPhone, iPad or Mac (webcal)'], ['all-outlook', 'Outlook'], ['all-copy', 'Copied the address'], ['all-download', 'Downloaded one file']];

async function showCalendar() {
	const holder = element('div');
	const draw = async (fresh = false) => {
		const d = await api('calendar', { params: { days: String(rangeDays), ...(fresh ? { fresh: '1' } : {}) } });
		const total = (map) => Object.values(map || {}).reduce((a, n) => a + (typeof n === 'number' ? n : 0), 0);
		const c = d.current.calendar || {};
		const p = d.previous.calendar || {};
		const all = d.allTime.calendar || {};
		const sum = (m, ids) => ids.reduce((a, [id]) => a + total(m[id]), 0);
		if (!total(all.open) && !total(all['all-open'])) {
			holder.replaceChildren(section('Nothing counted yet', [
				element('p', { text: 'Each time a reader opens Add to calendar on an event, or "Every event in your calendar", and each calendar they choose, is counted here. The first counts appear within a minute of the first tap.' }),
			]));
			return;
		}
		const share = (n, of) => (of ? `${Math.round((n / of) * 100)}% of ${fmt.int(of)}` : '');
		const opened = total(c.open);
		const added = sum(c, CAL_ONE);
		const allOpened = total(c['all-open']);
		const subs = sum(c, CAL_ALL);
		const inapp = c.inapp || {};
		const platforms = vocabPlatforms(d);
		const byDevice = (ids, opener) => table([
			{ label: 'Device', value: (r) => PLATFORM_LABELS[r.id] || r.id },
			{ label: 'Opened', value: (r) => c[opener]?.[r.id] || 0, numeric: true, format: fmt.int },
			...ids.map(([id, label]) => ({ label, value: (r) => c[id]?.[r.id] || 0, numeric: true, format: fmt.int })),
		], platforms.map((id) => ({ id })).filter((r) => [opener, ...ids.map(([id]) => id)].some((k) => c[k]?.[r.id])), { filename: `calendar-${opener}-by-device-${d.days}d`, empty: 'Nothing in this period.' });
		holder.replaceChildren(
			element('div', { class: 'kpis' }, [
				kpi('Add to calendar opened', opened, { previous: total(p.open), spark: d.daily.map((x) => x.calendarOpens) }),
				kpi('Sent to a calendar', added, { previous: sum(p, CAL_ONE), spark: d.daily.map((x) => x.calendarAdds), note: share(added, opened) }),
				kpi('"Every event" opened', allOpened, { previous: total(p['all-open']) }),
				kpi('Subscribed', subs, { previous: sum(p, CAL_ALL), spark: d.daily.map((x) => x.calendarSubs), note: share(subs, allOpened) }),
				kpi('Opened inside another app', (inapp.open || 0) + (inapp['all-open'] || 0), { note: 'Facebook, Instagram and the like, where downloads fail' }),
				kpi('Sent, all time', sum(all, CAL_ONE), { note: `${fmt.int(sum(all, CAL_ALL))} subscriptions since counting began` }),
			]),
			section('Every day', lineChart({
				dates: d.daily.map((x) => x.date),
				series: [
					{ name: 'Sent to a calendar', values: d.daily.map((x) => x.calendarAdds), tone: 'a' },
					{ name: 'Subscribed', values: d.daily.map((x) => x.calendarSubs), tone: 'b' },
				],
				label: 'Add to calendar by day',
			})),
			section('One event: which calendar', [
				barList(CAL_ONE.map(([id, label]) => ({ label, value: total(c[id]), sub: share(total(c[id]), opened) })), { empty: 'None in this period.' }),
				element('p', { class: 'admin-hint', text: 'Opened and nothing chosen is a reader who closed it. Whether they pressed Save in their calendar, no calendar tells us.' }),
			]),
			section('Every event: how readers subscribed', barList(CAL_ALL.map(([id, label]) => ({ label, value: total(c[id]), sub: share(total(c[id]), allOpened) })), { empty: 'None in this period.' })),
			section('One event, by device', byDevice(CAL_ONE, 'open')),
			section('Every event, by device', byDevice(CAL_ALL, 'all-open')),
			element('p', { class: 'admin-hint' }, [`${fmt.day(d.from)} – ${fmt.day(d.to)}, against the ${d.days} days before. Counts only: nothing about who. `, element('button', { type: 'button', class: 'admin-link-button', text: 'Refresh now', onclick: () => draw(true) })]),
		);
	};
	await draw();
	return [element('div', { class: 'admin-toolbar' }, [rangePicker(() => draw())]), holder];
}
const vocabPlatforms = (d) => d.vocab?.platforms || ['android', 'ios', 'desktop', 'other'];

const listingState = { status: '', kind: '', category: '', q: '', page: 0 };

// The listings as a table: what, where, when, replies and where it stands,
// under tabs that say how many are in each state.
async function showListings(preset) {
	if (preset !== undefined) Object.assign(listingState, { status: preset, page: 0 });
	const tabs = element('div');
	const results = element('div', { 'aria-live': 'polite' });
	const more = element('button', { type: 'button', class: 'admin-button', hidden: '', text: 'Show more' });
	let rows = [];
	let searchTimer = null;

	const columns = [
		{
			label: 'Listing',
			value: (r) => `${r.ref} ${r.title}`,
			format: (_, r) => element('a', { class: 'admin-lf-cell', href: `#item=${r.ref}` }, [
				itemArt(r, 'small'),
				element('span', {}, [element('strong', { text: r.title }), element('small', { text: `${r.ref} · ${categoryShort(r.category)}` })]),
			]),
		},
		{ label: 'Kind', value: (r) => (r.kind === 'lost' ? 'Lost' : 'Found'), format: (_, r) => kindChip(r.kind) },
		{ label: 'Where', value: (r) => itemWhere(r), format: (v, r) => element('span', { class: 'admin-lf-where' }, [r.place ? element('a', { href: `#place=${r.place.slug}`, text: r.place.name }) : element('span', { text: r.place_text || '' }), r.district ? element('small', { text: districtShort(r.district) }) : null]) },
		{ label: 'Happened', value: (r) => day(r.happened_on), format: (_, r) => element('span', { class: 'admin-nowrap', text: shortDay(r.happened_on) }) },
		{ label: 'Listed', value: (r) => when(r.created_at), format: (_, r) => element('span', { class: 'admin-nowrap', text: shortDay(r.created_at) }) },
		{ label: 'Replies', value: (r) => r.replies || 0, numeric: true, format: (v) => (v ? element('strong', { text: String(v) }) : '—') },
		{ label: 'Status', value: (r) => ITEM_STATUS[r.status] || r.status, format: (_, r) => element('span', { class: 'admin-shop-chips' }, [statusChip(r.status), reportsChip(r.flags)]) },
		{ label: 'Reference', value: (r) => r.ref, csvOnly: true },
		{ label: 'Title', value: (r) => r.title, csvOnly: true },
	];
	const draw = () => {
		const filtered = listingState.q || listingState.kind || listingState.category;
		// A table on a wide screen; on a phone, where a table becomes a card of
		// six labelled lines a listing, the rows the overview uses.
		results.replaceChildren(
			element('div', { class: 'admin-lf-wide' }, [table(columns, rows, { filename: 'lost-and-found-listings', empty: filtered || listingState.status ? 'Nothing matches.' : 'Nothing has been listed yet.' })]),
			rows.length ? element('ul', { class: 'admin-list admin-lf-narrow' }, rows.map(itemRow)) : null,
		);
	};

	function drawTabs(counts) {
		const n = (k) => (counts ? ` ${fmt.int(counts[k] || 0)}` : '');
		tabs.replaceChildren(segmented(
			[['', `All${n('all')}`], ...Object.entries(ITEM_STATUS).map(([k, label]) => [k, `${label}${n(k)}`])],
			listingState.status, (v) => { listingState.status = v; load(); }, 'Status',
		));
	}

	async function load(append = false) {
		listingState.page = append ? listingState.page + 1 : 0;
		const params = { page: String(listingState.page) };
		for (const key of ['status', 'kind', 'category', 'q']) if (listingState[key]) params[key] = listingState[key];
		try {
			const data = await api('items', { params });
			rows = append ? rows.concat(data.items) : data.items;
			if (data.counts) drawTabs(data.counts);
			draw();
			more.hidden = !data.more;
		} catch (error) {
			if (error.code !== 'auth') results.replaceChildren(notice(error.message));
		}
	}
	more.addEventListener('click', () => load(true));

	const search = element('input', { type: 'search', placeholder: 'Words, or a reference like F-ABC23', 'data-clarity-mask': 'true', 'aria-label': 'Search listings' });
	search.value = listingState.q;
	search.addEventListener('input', () => {
		clearTimeout(searchTimer);
		searchTimer = setTimeout(() => { listingState.q = search.value.trim(); load(); }, 300);
	});

	drawTabs(null);
	load();
	return [section('', [
		tabs,
		element('div', { class: 'admin-lf-filters' }, [
			search,
			selectBox('Lost or found', [['lost', 'Lost'], ['found', 'Found']], listingState.kind, (v) => { listingState.kind = v; load(); }, 'Lost or found'),
			selectBox('Category', categoryOptions(), listingState.category, (v) => { listingState.category = v; load(); }, 'Any category'),
		]),
		results,
		more,
	])];
}

// One listing: what it says, how far along it is, then what can be done.
async function showItem(ref) {
	const data = await api('item', { params: { ref } });
	const draw = (d) => {
		const i = d.item;
		const replies = d.claims.reduce((n, c) => ({ ...n, [c.status]: (n[c.status] || 0) + 1 }), {});
		const open = i.status === 'open';
		const ended = ['returned', 'closed'].includes(i.status);
		const steps = [
			['Listed', when(i.created_at), true],
			[d.claims.length ? `${d.claims.length} repl${d.claims.length === 1 ? 'y' : 'ies'}` : 'No replies yet', d.claims.length ? `latest ${when(d.claims[0].created_at)}` : '', d.claims.length > 0],
			replies.accepted ? ['A match', 'accepted by the lister', true] : null,
			ended ? [i.status === 'returned' ? 'Back with its owner' : 'Closed', when(i.ended_at), true]
				: i.status === 'waiting' ? ['Not public yet', 'its place is not approved', false]
				: i.status === 'hidden' ? ['Taken down', 'after reports, or by you', true]
					: [i.status === 'expired' ? 'Expired' : 'Closes', when(i.expires_at), i.status === 'expired'],
		].filter(Boolean);
		const redraw = (next) => panel.replaceChildren(...draw(next).filter(Boolean));
		return [
			element('section', { class: `section admin-panel admin-lf-head is-${i.kind}` }, [
				element('div', { class: 'admin-lf-head-top' }, [
					itemArt(i, 'large'),
					element('div', {}, [
						element('div', { class: 'admin-row-top' }, [kindChip(i.kind), statusChip(i.status), reportsChip(i.flags), element('span', { class: 'admin-ref', text: i.ref })]),
						element('h2', { class: 'admin-title', text: i.title }),
						element('p', { class: 'admin-hint', text: [categoryLabel(i.category), itemWhere(i)].filter(Boolean).join(' · ') }),
					]),
				]),
				i.details ? element('blockquote', { class: 'admin-lf-details', text: i.details }) : null,
				element('ol', { class: 'admin-lf-steps' }, steps.map(([label, sub, done]) => element('li', { class: done ? 'is-done' : '' }, [
					element('span', { class: 'admin-lf-step-dot', 'aria-hidden': 'true' }),
					element('strong', { text: label }),
					sub ? element('small', { text: sub }) : null,
				]))),
			]),
			d.reports.length ? section(`Reports · ${d.reports.length}`, element('ul', { class: 'admin-lf-reasons' }, d.reports.map((r) => element('li', {}, [
				icon('flag'), element('span', { text: r.reason || 'No reason given' }), element('small', { text: when(r.created_at) }),
			]))), { class: 'section admin-panel is-highlight' }) : null,
			section('Actions', [
				actions([
					(i.status === 'hidden' || i.status === 'closed' || i.status === 'expired') && { label: 'Restore', tone: 'primary', run: (note) => api('item', { body: { action: 'restore', ref: i.ref, note } }) },
					(open || i.status === 'expired') && { label: open ? 'Extend' : 'Extend and reopen', run: (note) => api('item', { body: { action: 'extend', ref: i.ref, note } }) },
					open && { label: 'Close', run: (note) => api('item', { body: { action: 'close', ref: i.ref, note } }) },
					i.flags > 0 && { label: 'Clear reports', run: (note) => api('item', { body: { action: 'clearReports', ref: i.ref, note } }) },
					i.status !== 'hidden' && { label: 'Take down', tone: 'bad', confirm: 'Take this listing down? It leaves the site until you restore it.', run: (note) => api('item', { body: { action: 'hide', ref: i.ref, note } }) },
				], { noteFor: true, onDone: redraw }),
			]),
			section('', element('dl', { class: 'admin-facts' }, [
				fact('Category', categoryLabel(i.category)),
				fact('Where', [i.place_text, districtName(i.district)].filter(Boolean).join(' · ')),
				fact('Held at', i.place ? element('a', { href: `#place=${i.place.slug}`, text: i.place.name }) : null),
				fact(i.kind === 'lost' ? 'Lost on' : 'Found on', day(i.happened_on)),
				fact('Replies', d.claims.length ? Object.entries(replies).map(([s, n]) => `${n} ${s === 'new' ? 'waiting' : s}`).join(', ') : 'none'),
				fact('Contact details', i.has_contact ? 'held - not shown here' : 'erased'),
				fact('On the site', i.status === 'hidden' ? 'hidden' : element('a', { href: `/lost-and-found#item=${i.ref}`, text: 'Open it ➞' })),
			])),
			element('details', { class: 'section admin-panel admin-lf-more' }, [
				element('summary', { text: 'Edit the wording' }),
				itemEditor(i, redraw),
			]),
			element('details', { class: 'section admin-panel admin-lf-more is-danger' }, [
				element('summary', { text: 'Erase or delete' }),
				i.has_contact ? element('div', { class: 'admin-lf-erase' }, [
					element('p', { text: 'When someone asks for their details to be removed, as /terms says they can: blanks the name, phone and email on this listing and every reply to it. An open listing closes too.' }),
					actions([{ label: 'Erase personal details', tone: 'bad', confirm: 'Erase the name, phone and email on this listing and on every reply to it? This cannot be undone.', run: (note) => api('item', { body: { action: 'erase', ref: i.ref, note } }) }], { onDone: redraw }),
				]) : null,
				itemDeleter(i),
			]),
		];
	};
	return draw(data);
}

function itemEditor(item, onSaved) {
	const input = (key, label, max, value = item[key] || '', type = 'text') => {
		const node = element('input', { type, maxlength: String(max), 'data-clarity-mask': 'true' });
		node.value = value;
		return [key, label, node];
	};
	const fields = [
		input('title', 'What it is', 80),
		['details', 'Description', (() => { const t = element('textarea', { rows: '3', maxlength: '600', 'data-clarity-mask': 'true' }); t.value = item.details || ''; return t; })()],
		input('place_text', 'Where', 120),
		input('happened_on', 'Date', 10, String(item.happened_on || '').slice(0, 10), 'date'),
		['category', 'Category', selectBox('Category', categoryOptions(), item.category, () => {}, 'Category')],
		['district', 'Constituency', selectBox('Constituency', districtOptions(), item.district, () => {}, 'No constituency')],
	];
	const status = element('div', { 'aria-live': 'polite' });
	const form = element('form', { class: 'admin-form' }, [
		...fields.map(([, label, node]) => element('label', {}, [element('span', { text: label }), node])),
		element('div', { class: 'admin-actions' }, [element('button', { type: 'submit', class: 'admin-button is-primary', text: 'Save changes' })]),
		status,
		element('p', { class: 'admin-hint', text: 'The same rules as the public form: no long numbers, emails or links.' }),
	]);
	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		try {
			onSaved(await api('item', { body: { action: 'edit', ref: item.ref, fields: Object.fromEntries(fields.map(([key, , node]) => [key, node.value])) } }));
			toast('Saved.', 'good');
		} catch (error) {
			if (error.code !== 'auth') status.replaceChildren(notice(error.message));
		}
	});
	return form;
}

function itemDeleter(item) {
	const confirmBox = element('input', { type: 'text', placeholder: item.ref, 'aria-label': `Type ${item.ref} to confirm`, 'data-clarity-mask': 'true' });
	const status = element('div', { 'aria-live': 'polite' });
	return element('div', { class: 'admin-action-block admin-lf-delete' }, [
		element('p', { text: `Delete for good: the listing, every reply to it and every report about it. Taking it down is usually enough. Type ${item.ref} to confirm.` }),
		confirmBox,
		element('div', { class: 'admin-actions' }, [element('button', {
			type: 'button', class: 'admin-button is-bad', text: 'Delete for good',
			onclick: async () => {
				try {
					await api('item', { body: { action: 'delete', ref: item.ref, confirm: confirmBox.value.trim().toUpperCase() } });
					toast(`${item.ref} deleted.`, 'good');
					location.hash = 'listings';
				} catch (error) {
					if (error.code !== 'auth') status.replaceChildren(notice(error.message));
				}
			},
		})]),
		status,
	]);
}

let placeFilter = 'pending';

// Places as cards, under tabs with their counts. All of them are read at once
// - there are a few dozen at most - and the tabs filter here.
async function showPlaces(preset) {
	if (preset !== undefined) placeFilter = preset;
	const data = await api('places');
	const counts = data.places.reduce((n, p) => ({ ...n, [p.status]: (n[p.status] || 0) + 1 }), {});
	if (placeFilter === 'pending' && !counts.pending && data.places.length) placeFilter = 'active';
	const results = element('div', { 'aria-live': 'polite' });
	const draw = () => {
		const rows = data.places.filter((p) => !placeFilter || p.status === placeFilter);
		results.replaceChildren(rows.length ? element('ul', { class: 'admin-lf-places' }, rows.map((p) => element('li', {}, [
			element('a', { class: `admin-lf-place is-${p.status}`, href: `#place=${p.slug}` }, [
				element('span', { class: 'admin-lf-place-top' }, [
					element('span', { class: 'admin-lf-art is-place' }, [placeIcon(p.kind)]),
					placeChip(p.status),
				]),
				element('strong', { text: p.name }),
				element('span', { class: 'admin-hint', text: [placeKindLabel(p.kind), districtShort(p.district)].filter(Boolean).join(' · ') }),
				element('span', { class: 'admin-lf-place-foot' }, p.status === 'active'
					? [element('strong', { text: String(p.holding || 0) }), element('span', { text: ` holding now` })]
					: p.status === 'pending'
						? [element('span', { text: `Asked ${when(p.created_at)} · check it is real, then approve` })]
						: [element('span', { text: `Asked ${day(p.created_at)}` })]),
			]),
		]))) : empty(placeFilter === 'pending' ? 'No places are waiting.' : 'None.'));
	};
	const tabs = segmented([
		['pending', `Waiting ${counts.pending || 0}`], ['active', `Active ${counts.active || 0}`],
		['suspended', `Suspended ${counts.suspended || 0}`], ['rejected', `Turned down ${counts.rejected || 0}`], ['', `All ${data.places.length}`],
	], placeFilter, (v) => { placeFilter = v; draw(); }, 'Status');
	draw();
	return [section('', [tabs, results])];
}

function placeEditor(place, onSaved) {
	const fields = [
		['name', 'Name', 80], ['address', 'Address', 140], ['hours', 'Opening hours', 100],
		['collect_note', 'Where to collect', 200], ['contact_public', 'Public contact', 60],
	];
	const inputs = {};
	const form = element('form', { class: 'admin-form' });
	for (const [key, label, max] of fields) {
		inputs[key] = element('input', { type: 'text', maxlength: String(max), 'data-clarity-mask': 'true' });
		inputs[key].value = place[key] || '';
		form.append(element('label', {}, [element('span', { text: label }), inputs[key]]));
	}
	inputs.kind = selectBox('Kind of place', vocab().placeKinds.map((k) => [k.id, k.label]), place.kind, () => {}, 'Kind of place');
	inputs.district = selectBox('Constituency', districtOptions(), place.district, () => {}, 'No constituency');
	form.append(element('label', {}, [element('span', { text: 'Kind of place' }), inputs.kind]), element('label', {}, [element('span', { text: 'Constituency' }), inputs.district]));
	const status = element('div', { 'aria-live': 'polite' });
	form.append(element('div', { class: 'admin-actions' }, [element('button', { type: 'submit', class: 'admin-button is-primary', text: 'Save' })]), status);
	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		const values = Object.fromEntries(Object.entries(inputs).map(([k, input]) => [k, input.value]));
		try {
			onSaved(await api('place', { body: { action: 'edit', slug: place.slug, fields: values } }));
			toast('Saved.', 'good');
		} catch (error) {
			if (error.code !== 'auth') status.replaceChildren(notice(error.message));
		}
	});
	return form;
}

async function showPlace(slug) {
	const data = await api('place', { params: { slug } });
	const draw = (d) => {
		const p = d.place;
		const redraw = (next) => { if (next) panel.replaceChildren(...draw(next).filter(Boolean)); };
		const linkBox = d.link ? section('Portal link - shown once', [
			element('p', { text: p.contact_email ? `Emailed to ${p.contact_email} if email is set up. It is not stored anywhere: copy it now if you need to send it yourself.` : 'It is not stored anywhere: copy it now and send it to the place yourself.' }),
			element('div', { class: 'admin-link' }, [
				element('input', { type: 'text', readonly: '', value: d.link, 'data-clarity-mask': 'true', 'aria-label': 'Portal link' }),
				element('button', { type: 'button', class: 'admin-button is-primary', text: 'Copy', onclick: (e) => copy(d.link, e.currentTarget) }),
			]),
		], { class: 'section admin-panel is-highlight' }) : null;
		// Before approving: the three things that make "held at" mean something.
		// Numbered, not ticked - they are to do, not done.
		const checks = p.status === 'pending' ? section('Before you approve', [
			element('p', { class: 'admin-hint', text: p.has_portal
				? `They already have their portal and can log items; nothing of theirs is public yet. Approving puts up their page${d.waiting ? ` and the ${d.waiting} item${d.waiting === 1 ? '' : 's'} they have logged` : ''}, and emails them that it is live.`
				: 'They asked before portals were issued at once: approving issues their link.' }),
			element('ul', { class: 'admin-lf-checks' }, [
			['Call the number, or write to the email', p.contact_phone || p.contact_email ? `${p.contact_name || 'They'} left ${[p.contact_phone, p.contact_email].filter(Boolean).join(' and ')}.` : 'They left no way to check.'],
			['The email is the business\'s own', p.contact_email ? (/@(gmail|yahoo|hotmail|outlook|live|icloud)\./i.test(p.contact_email) ? 'A free webmail address: ask who they are at the place.' : `Not a free webmail address: check ${p.contact_email.split('@')[1]} is theirs.`) : 'No email.'],
			['The address is real', p.address],
		].map(([label, note], n) => element('li', {}, [element('span', { class: 'admin-lf-check-n', text: String(n + 1) }), element('span', {}, [element('strong', { text: label }), element('small', { text: note })])]))),
		]) : null;
		return [
			linkBox,
			element('section', { class: 'section admin-panel admin-lf-head' }, [
				element('div', { class: 'admin-lf-head-top' }, [
					element('span', { class: 'admin-lf-art is-place is-large' }, [placeIcon(p.kind)]),
					element('div', {}, [
						element('div', { class: 'admin-row-top' }, [placeChip(p.status), element('span', { class: 'admin-ref', text: placeKindLabel(p.kind) })]),
						element('h2', { class: 'admin-title', text: p.name }),
						element('p', { class: 'admin-hint', text: [p.address, districtShort(p.district)].filter(Boolean).join(' · ') }),
					]),
				]),
				p.status === 'pending' ? null : element('div', { class: 'admin-lf-place-stats' }, [
					element('span', {}, [element('strong', { text: String(d.holding) }), element('small', { text: 'holding now' })]),
					element('span', {}, [element('strong', { text: String(d.items.length) }), element('small', { text: d.items.length === 20 ? 'latest listings' : 'listed in all' })]),
					element('span', {}, [element('strong', { text: p.has_portal ? 'Yes' : 'No' }), element('small', { text: 'portal issued' })]),
				]),
			]),
			checks,
			section('Actions', [
				actions([
					p.status === 'pending' && { label: p.has_portal ? 'Approve and publish' : 'Approve and issue portal', tone: 'primary', run: (note) => api('place', { body: { action: 'approve', slug: p.slug, note } }) },
					p.status === 'pending' && { label: 'Turn down', tone: 'bad', confirm: `Turn down ${p.name}? Its portal stops working, and nothing it logged is ever published.`, run: (note) => api('place', { body: { action: 'reject', slug: p.slug, note } }) },
					p.status === 'rejected' && { label: 'Reopen request', run: (note) => api('place', { body: { action: 'reopen', slug: p.slug, note } }) },
					p.status === 'active' && { label: 'New portal link', confirm: 'Issue a new portal link? The old one stops working at once.', run: (note) => api('place', { body: { action: 'relink', slug: p.slug, note } }) },
					p.status === 'active' && { label: 'Suspend', tone: 'bad', confirm: `Suspend ${p.name}? Its page and portal stop working until you reactivate it.`, run: (note) => api('place', { body: { action: 'suspend', slug: p.slug, note } }) },
					p.status === 'suspended' && { label: 'Reactivate', run: (note) => api('place', { body: { action: 'reactivate', slug: p.slug, note } }) },
				], { noteFor: true, onDone: redraw }),
			]),
			section('', element('dl', { class: 'admin-facts' }, [
				fact('Hours', p.hours),
				fact('Collect from', p.collect_note),
				fact('Public contact', p.contact_public),
				fact('Asked by', p.contact_name),
				fact('Phone', p.contact_phone ? element('a', { href: `tel:${p.contact_phone}`, text: p.contact_phone }) : null),
				fact('Email', p.contact_email ? element('a', { href: `mailto:${p.contact_email}`, text: p.contact_email }) : null),
				fact('Asked', when(p.created_at)),
				fact('On the site', p.status === 'active' ? element('a', { href: `/lost-and-found/place?p=${p.slug}`, text: 'Its page ➞' }) : 'not shown'),
			])),
			element('details', { class: 'section admin-panel admin-lf-more' }, [
				element('summary', { text: 'Edit its details' }),
				placeEditor(p, redraw),
			]),
			section(`Its listings`, list(d.items, itemRow, 'Nothing listed by this place yet.')),
		];
	};
	return draw(data);
}

// Reported listings as a queue: each with why, and the three usual answers
// one tap away, without opening the drawer.
async function showReports() {
	const holder = element('div');
	const load = async () => {
		const data = await api('reports');
		holder.replaceChildren(data.items.length ? element('ul', { class: 'admin-lf-queue' }, data.items.map((item) => {
			const act = async (action, note) => { await api('item', { body: { action, ref: item.ref, note } }); load(); return true; };
			return element('li', { class: `admin-lf-report${item.status === 'hidden' ? ' is-down' : ''}` }, [
				element('a', { class: 'admin-lf-report-head', href: `#item=${item.ref}` }, [
					itemArt(item),
					element('span', { class: 'admin-lf-row-text' }, [
						element('span', { class: 'admin-row-top' }, [kindChip(item.kind), statusChip(item.status), reportsChip(item.flags)]),
						element('strong', { text: item.title }),
						element('span', { class: 'admin-row-meta', text: [item.ref, itemWhere(item), `listed ${when(item.created_at)}`].filter(Boolean).join(' · ') }),
					]),
				]),
				item.details ? element('p', { class: 'admin-lf-report-text', text: item.details }) : null,
				item.reasons.length ? element('ul', { class: 'admin-lf-reasons is-inline' }, item.reasons.slice(0, 5).map((r) => element('li', {}, [icon('flag'), element('span', { text: r })]))) : null,
				actions([
					item.status === 'hidden'
						? { label: 'Restore it', tone: 'primary', done: 'Restored, and its reports cleared.', run: () => act('restore', 'restored from the reports queue') }
						: { label: 'It is fine', tone: 'primary', done: 'Reports cleared.', run: () => act('clearReports', 'cleared from the reports queue') },
					item.status !== 'hidden' && { label: 'Take it down', tone: 'bad', done: 'Taken down.', run: () => act('hide', 'taken down from the reports queue') },
					item.status === 'hidden' && { label: 'Leave it down', done: 'Left down, reports cleared.', run: () => act('clearReports', 'left down from the reports queue') },
				]),
			]);
		})) : element('div', { class: 'admin-shop-quiet' }, [element('strong', { text: 'Nothing reported' }), element('span', { text: 'Listings readers report show up here. Three reports take one down until you look.' })]));
	};
	await load();
	return [section('', [
		element('p', { class: 'admin-hint', text: 'Three reports take a listing down until you look at it. "It is fine" clears the reports and leaves it up; a listing that is down can be restored or left down.' }),
		holder,
	])];
}

// --- the events calendar ----------------------------------------------------------------------------
//
// Two halves. What organisers have sent in, waiting for a decision - each one
// opens in the drawer (#submission=REF), where approving it commits it to the
// calendar - and the calendar itself, edited directly.

const EVENT_CATEGORY_LABELS = { culture: 'Culture', music: 'Music', tech: 'Tech', business: 'Business', sport: 'Sport', food: 'Food', family: 'Family', civic: 'Civic' };
const SUBMISSION_STATUS = { pending: 'Waiting', approved: 'Listed', rejected: 'Turned down' };
const submissionChip = (status) => chip(SUBMISSION_STATUS[status] || status, { pending: 'warn', approved: 'good', rejected: 'muted' }[status] || '');
const dateRange = (e) => `${day(e.starts)}${e.ends ? ` – ${day(e.ends)}` : ''}${e.time ? `, ${e.time}` : ''}`;

/**
 * The fields of one calendar entry, as a form. Shared by the calendar's own
 * editor and by approving an event someone sent in, so the two cannot drift.
 * `allowAnnual` is off for a submission: an organiser's event has a date.
 */
function eventForm(event, { categories, submitLabel, onSubmit, onCancel, allowAnnual = true, allowPoster = false }) {
	const e = event || { category: 'culture', last_verified: new Date().toISOString().slice(0, 10) };
	const field = (key, label, { type = 'text', max = 200, hint } = {}) => {
		const node = type === 'textarea' ? element('textarea', { rows: '5', maxlength: String(max) }) : element('input', { type, ...(type === 'text' || type === 'url' ? { maxlength: String(max) } : {}) });
		node.value = e[key] || '';
		node.name = key;
		return element('label', {}, [element('span', { text: label }), node, hint ? element('small', { class: 'admin-hint', text: hint }) : null]);
	};
	const annual = element('input', { type: 'checkbox', name: 'annual' });
	annual.checked = Boolean(e.annual);
	const category = selectBox('Category', categories.map((c) => [c, EVENT_CATEGORY_LABELS[c] || c]), e.category, () => {}, 'Category');
	category.name = 'category';
	const dates = element('div', { class: 'admin-filter-pair' }, [field('starts', 'Starts', { type: 'date' }), field('ends', 'Ends (if more than one day)', { type: 'date' })]);
	const time = field('time', 'Time', { max: 40, hint: 'In words: "7pm", "Doors 6pm, music from 8".' });
	const when = field('when', 'When it usually happens', { max: 80, hint: 'For a yearly event whose dates are not announced. No invented dates.' });
	const sync = () => { dates.hidden = annual.checked; time.hidden = annual.checked; when.hidden = !annual.checked; };
	annual.addEventListener('change', sync);
	// A poster an organiser sent travels through an edit in a hidden field;
	// unticking "Keep the poster" drops it from the calendar (the file stays
	// in the repository, unused).
	const image = element('input', { type: 'hidden', name: 'image' });
	image.value = e.image || '';
	const keep = element('input', { type: 'checkbox' });
	keep.checked = true;
	keep.addEventListener('change', () => { image.value = keep.checked ? e.image : ''; });
	const posterRow = e.image ? element('div', { class: 'admin-poster-row' }, [
		element('img', { class: 'admin-poster', src: e.image, alt: '', loading: 'lazy' }),
		element('label', { class: 'admin-check' }, [keep, element('span', { text: 'Keep the poster' })]),
	]) : null;
	// Any event can be given a picture here, or a better one. It is made small
	// in the browser and committed beside the calendar when the event is saved.
	let poster = null;
	const chosen = element('img', { class: 'admin-poster', alt: '', hidden: '' });
	const picker = element('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
	const pickNote = element('small', { class: 'admin-hint', 'aria-live': 'polite', text: 'A flyer or photo the organiser published. Without one the card shows our own drawing.' });
	const from = field('image_from', 'Page the picture came from', { type: 'url', max: 400, hint: 'Shown with the picture as its credit.' });
	const credit = field('image_credit', 'Photographer to name', { max: 100, hint: 'Only if the picture asks for it.' });
	picker.addEventListener('change', async () => {
		const file = picker.files?.[0];
		poster = null;
		chosen.hidden = true;
		if (!file) return;
		pickNote.textContent = 'Getting it ready...';
		try {
			poster = await shrinkPoster(file);
			chosen.src = poster;
			chosen.hidden = false;
			pickNote.textContent = 'Ready. It goes up when you save the event.';
			// The old picture's credit is not this one's.
			if (from.querySelector('input').value === (e.image_from || '')) from.querySelector('input').value = '';
			if (credit.querySelector('input').value === (e.image_credit || '')) credit.querySelector('input').value = '';
		} catch (error) {
			picker.value = '';
			pickNote.textContent = error.message;
		}
	});
	const posterPick = allowPoster ? element('div', { class: 'admin-poster-row' }, [
		chosen,
		element('label', {}, [element('span', { text: e.image ? 'A different picture' : 'Picture' }), picker, pickNote]),
	]) : null;
	const status = element('div', { 'aria-live': 'polite' });
	const submit = element('button', { type: 'submit', class: 'admin-button is-primary', text: submitLabel });
	const form = element('form', { class: 'admin-form' }, [
		field('title', 'Title', { max: 100 }),
		allowAnnual ? element('label', { class: 'admin-check' }, [annual, element('span', { text: 'Yearly, dates not announced yet' })]) : null,
		dates, time, when,
		field('venue', 'Venue', { max: 140 }),
		element('div', { class: 'admin-filter-pair' }, [field('area', 'Area', { max: 80 }), element('label', {}, [element('span', { text: 'Category' }), category])]),
		field('organiser', 'Organiser', { max: 100 }),
		field('price', 'Price', { max: 60, hint: 'Words are fine: "Free", "Paid entry", "From KES 1,000".' }),
		field('url', 'Link', { type: 'url', max: 300 }),
		image, posterRow, posterPick,
		allowPoster ? element('div', { class: 'admin-filter-pair' }, [from, credit]) : null,
		field('description', 'Description', { type: 'textarea', max: 900 }),
		element('div', { class: 'admin-filter-pair' }, [field('source', 'Source', { max: 200 }), field('last_verified', 'Checked on', { type: 'date' })]),
		element('div', { class: 'admin-actions' }, [
			submit,
			onCancel ? element('button', { type: 'button', class: 'admin-button', text: 'Cancel', onclick: onCancel }) : null,
		]),
		status,
	].filter(Boolean));
	sync();
	form.addEventListener('submit', async (ev) => {
		ev.preventDefault();
		const values = Object.fromEntries([...form.querySelectorAll('[name]')].map((n) => [n.name, n.type === 'checkbox' ? n.checked : n.value]));
		if (values.annual) { delete values.starts; delete values.ends; delete values.time; } else delete values.when;
		submit.disabled = true;
		status.replaceChildren(notice('Committing to GitHub…', 'info'));
		try {
			await onSubmit(values, poster);
			status.replaceChildren();
		} catch (error) {
			if (error.code !== 'auth') status.replaceChildren(notice(error.message));
		} finally {
			submit.disabled = false;
		}
	});
	return form;
}

function submissionRow(s) {
	return element('li', {}, [
		element('a', { class: 'admin-row', href: `#submission=${s.ref}` }, [
			element('span', { class: 'admin-row-top' }, [
				submissionChip(s.status),
				chip(EVENT_CATEGORY_LABELS[s.category] || s.category),
				element('span', { class: 'admin-ref', text: dateRange(s) }),
			]),
			element('strong', { text: s.title }),
			element('span', { class: 'admin-row-meta', text: [s.venue, s.organiser ? `by ${s.organiser}` : '', `sent ${when(s.created_at)}`].filter(Boolean).join(' · ') }),
		]),
	]);
}

let submissionFilter = 'pending';

async function showEvents() {
	const status = element('div', { 'aria-live': 'polite' });
	const sent = element('div', { 'aria-live': 'polite' });
	const holder = element('div');
	let data = null;

	async function loadSent() {
		try {
			const d = await api('submissions', { params: { status: submissionFilter || 'all' } });
			sent.replaceChildren(list(d.submissions, submissionRow, submissionFilter === 'pending' ? 'Nothing is waiting. Events organisers send in from /events/submit appear here.' : 'None.'));
		} catch (error) {
			if (error.code !== 'auth') sent.replaceChildren(notice(error.message));
		}
	}

	const publish = async (body) => {
		toast('Committing to GitHub…');
		const answer = await api('event', { body: { ...body, sha: data.sha } });
		data = answer;
		status.replaceChildren(notice(`Committed ${answer.commit.commit.slice(0, 7)}. The site rebuilds itself; it is usually live in about two minutes. Health shows when it is.`, 'good'));
		toast(`Committed ${answer.commit.commit.slice(0, 7)} - live in about two minutes.`, 'good');
		drawList();
	};

	const editor = (event, index) => {
		const form = eventForm(event, {
			categories: data.categories,
			submitLabel: index === null ? 'Add and publish' : 'Save and publish',
			allowPoster: true,
			onSubmit: (values, poster) => publish({ action: index === null ? 'add' : 'edit', index, event: values, poster }),
			onCancel: () => drawList(),
		});
		holder.replaceChildren(section(index === null ? 'New event' : `Edit: ${event.title}`, form));
		form.querySelector('input')?.focus();
	};

	const drawList = () => {
		const today = new Date().toISOString().slice(0, 10);
		const rows = data.events.map((e, index) => ({ e, index }));
		const dated = rows.filter(({ e }) => e.starts).sort((a, b) => (a.e.starts < b.e.starts ? -1 : 1));
		const yearly = rows.filter(({ e }) => !e.starts);
		const row = ({ e, index }) => {
			const past = e.starts && (e.ends || e.starts) < today;
			const stale = e.last_verified && daysUntil(e.last_verified) < -365;
			return element('li', { class: 'admin-event' }, [
				element('div', {}, [
					element('div', { class: 'admin-row-top' }, [
						chip(EVENT_CATEGORY_LABELS[e.category] || e.category),
						e.starts ? element('span', { class: 'admin-ref', text: dateRange(e) }) : element('span', { class: 'admin-ref', text: e.when || 'Yearly' }),
						past ? chip('Over', 'muted') : null,
						stale ? chip('Not checked in a year', 'warn') : null,
					]),
					element('strong', { text: e.title }),
					element('span', { class: 'admin-row-meta', text: [e.venue, e.area, e.organiser ? `by ${e.organiser}` : ''].filter(Boolean).join(' · ') }),
				]),
				element('div', { class: 'admin-actions' }, [
					element('button', { type: 'button', class: 'admin-button is-small', text: 'Edit', onclick: () => editor(e, index) }),
					element('button', {
						type: 'button', class: 'admin-button is-small is-bad', text: 'Remove',
						onclick: async () => {
							if (!window.confirm(`Remove "${e.title}" from the calendar?`)) return;
							try { await publish({ action: 'remove', index, title: e.title }); } catch (error) { if (error.code !== 'auth') status.replaceChildren(notice(error.message)); }
						},
					}),
				]),
			]);
		};
		holder.replaceChildren(
			section('The calendar', [
				element('div', { class: 'admin-actions' }, [element('button', { type: 'button', class: 'admin-button is-primary', text: 'Add an event', onclick: () => editor(null, null) })]),
				element('p', { class: 'admin-hint', text: 'Every change is a commit to content/events-calendar.yaml on GitHub, so it goes through the normal build and its checks. Past events drop off the site by themselves; removing them here is tidying, not required.' }),
			]),
			section('Dated', dated.length ? element('ul', { class: 'admin-list' }, dated.map(row)) : empty('No dated events.')),
			section('Every year', yearly.length ? element('ul', { class: 'admin-list' }, yearly.map(row)) : empty('None.')),
		);
	};

	loadSent();
	// The calendar needs GitHub; what was sent in does not. One not being set
	// up must not hide the other.
	try {
		data = await api('events');
		drawList();
	} catch (error) {
		if (error.code === 'auth') throw error;
		holder.replaceChildren(section('The calendar', notice(error.message)));
	}

	return [
		section('Sent in by organisers', [
			element('p', { class: 'admin-hint', text: 'Organisers send events from the site. Nothing they send is shown until you approve it here, which adds it to the calendar.' }),
			segmented([['pending', 'Waiting'], ['approved', 'Listed'], ['rejected', 'Turned down'], ['', 'All']], submissionFilter, (v) => { submissionFilter = v; loadSent(); }, 'Status'),
			sent,
		]),
		status,
		holder,
	];
}

// One event sent in, in the drawer: what it says, who sent it, what in the
// calendar it might duplicate, and the decision.
async function showSubmission(ref) {
	const draw = (d) => {
		const s = d.submission;
		const approving = element('div', { hidden: '' });
		const withPoster = element('input', { type: 'checkbox' });
		withPoster.checked = true;
		const approve = () => {
			approving.replaceChildren(section('Check it, then publish', [
				element('p', { class: 'admin-hint', text: 'This is what will go in the calendar. Tidy the wording if it needs it - no capitals for emphasis, no prices in the description - then publish.' }),
				d.poster ? element('div', { class: 'admin-poster-row' }, [
					element('img', { class: 'admin-poster', src: d.poster, alt: '' }),
					element('label', { class: 'admin-check' }, [withPoster, element('span', { text: 'Publish the poster with it. Leave it out if it is blurred, carries a phone number you would not print, or is not of this event.' })]),
				]) : null,
				eventForm(d.event, {
					categories: d.categories,
					allowAnnual: false,
					submitLabel: 'Approve and publish',
					onCancel: () => { approving.hidden = true; },
					onSubmit: async (values) => {
						const next = await api('submission', { body: { action: 'approve', ref: s.ref, event: values, tell: tell.checked, poster: Boolean(d.poster) && withPoster.checked } });
						toast(`Listed. Committed ${next.commit.slice(0, 7)} - live in about two minutes.`, 'good');
						panel.replaceChildren(...draw(next).filter(Boolean));
						refreshBadges();
					},
				}),
			], { class: 'section admin-panel is-highlight' }));
			approving.hidden = false;
			approving.querySelector('input')?.focus();
		};

		const tell = element('input', { type: 'checkbox' });
		tell.checked = Boolean(s.contact_email);
		tell.disabled = !s.contact_email;
		const reason = element('textarea', { rows: '2', maxlength: '300', placeholder: 'Optional, and sent to them: why it cannot be listed', 'data-clarity-mask': 'true' });
		const similar = d.similar === null
			? notice(`Could not check the calendar for duplicates: ${d.calendar}`, 'info')
			: d.similar.length
				? element('ul', { class: 'admin-list' }, d.similar.map((e) => element('li', { class: 'admin-row' }, [element('strong', { text: e.title }), element('span', { class: 'admin-row-meta', text: [e.starts ? day(e.starts) : e.when, e.venue].filter(Boolean).join(' · ') })])))
				: element('p', { class: 'admin-empty', text: 'Nothing in the calendar on that day or with that name.' });

		return [
			section('', [
				element('div', { class: 'admin-row-top' }, [submissionChip(s.status), chip(EVENT_CATEGORY_LABELS[s.category] || s.category), element('span', { class: 'admin-ref', text: s.ref })]),
				element('h2', { class: 'admin-title', text: s.title }),
				element('dl', { class: 'admin-facts' }, [
					fact('When', dateRange(s)),
					fact('Venue', s.venue),
					fact('Area', s.area),
					fact('Organiser', s.organiser),
					fact('Price', s.price),
					fact('Link', s.url ? element('a', { href: s.url, rel: 'noopener', target: '_blank', text: s.url }) : null),
				]),
				element('p', { class: 'admin-quote', text: s.description }),
				d.poster ? element('figure', { class: 'admin-poster-figure' }, [
					element('img', { class: 'admin-poster', src: d.poster, alt: `Poster for ${s.title}` }),
					element('figcaption', { class: 'admin-hint', text: 'The poster they sent. It is published with the event only if you keep it ticked when approving.' }),
				]) : null,
			]),
			section('Who sent it', [
				element('dl', { class: 'admin-facts' }, [
					fact('Name', s.contact_name),
					fact('Email', s.contact_email ? element('a', { href: `mailto:${s.contact_email}`, text: s.contact_email }) : null),
					fact('Phone', s.contact_phone ? element('a', { href: `tel:${s.contact_phone}`, text: s.contact_phone }) : null),
					fact('Sent', when(s.created_at)),
					fact('Decided', when(s.decided_at)),
					fact('Reason given', s.reason),
					fact('Commit', s.commit),
				]),
				!s.contact_name && !s.contact_email && !s.contact_phone ? element('p', { class: 'admin-hint', text: 'Their contact details have been erased.' }) : null,
				s.status === 'pending' ? element('p', { class: 'admin-hint', text: 'Check it is real before approving: open the link, look the organiser up, or call. A wrong date on this page sends people to an empty venue.' }) : null,
			]),
			section('Already in the calendar?', similar),
			section('Decision', [
				s.status === 'pending' ? element('label', { class: 'admin-check' }, [tell, element('span', { text: s.contact_email ? `Email ${s.contact_email} the outcome` : 'No email to tell them at' })]) : null,
				s.status === 'pending' ? element('label', {}, [element('span', { class: 'admin-hint', text: 'Reason, if you turn it down' }), reason]) : null,
				actions([
					s.status === 'pending' && { label: 'Approve…', tone: 'primary', run: async () => { approve(); return null; } },
					s.status === 'pending' && { label: 'Turn down', tone: 'bad', confirm: `Turn down "${s.title}"?`, done: 'Turned down.', run: (note) => api('submission', { body: { action: 'reject', ref: s.ref, reason: reason.value, tell: tell.checked, note } }) },
					s.status === 'rejected' && { label: 'Reopen', run: (note) => api('submission', { body: { action: 'reopen', ref: s.ref, note } }) },
					(s.contact_name || s.contact_email || s.contact_phone) && s.status !== 'pending' && { label: 'Erase their contact details', confirm: 'Erase the name, email and phone on this submission?', run: (note) => api('submission', { body: { action: 'erase', ref: s.ref, note } }) },
				], { noteFor: true, onDone: (next) => { if (next) panel.replaceChildren(...draw(next).filter(Boolean)); } }),
				approving,
				s.status === 'approved' ? element('p', {}, [element('a', { href: '/events', target: '_blank', rel: 'noopener', text: 'See the events page ➞' })]) : null,
			]),
		];
	};
	return draw(await api('submission', { params: { ref } }));
}

// --- feedback ---------------------------------------------------------------------------------------
//
// An idea manager in the manner of Aha! Ideas, for what readers send from
// /feedback/new. Seven views over the same items:
//
//   Inbox     what is new, oldest first, one at a time, with keys:
//             J/K move, P publish, F fixed, D not doing, M merge into the
//             likeliest repeat, R reply, O open, ? the keys
//   Ideas     every item, filtered, sorted by score, saved filters, bulk changes
//   Board     the status columns; drag a card, or use its menu
//   Matrix    value against effort, the quick wins top left; scoring what is not
//   Roadmap   Now, Next, Later, and what is not on it yet
//   Insights  what comes in, how fast it is answered, the pages with problems
//   Replies   the saved replies the inbox and the drawer offer
//
// The score is the server's (scoreOf() in api/_feedback/admin.mjs): reach x
// impact x confidence / effort, reach being the sender, the votes, the
// repeats and the page's traffic. Each item opens in the drawer at
// #feedback=REF, with its score, roadmap, what shipped, related items, repeats
// and the activity thread. A reader who left an email hears each status move
// unless "Email the reader" is unticked - and can be previewed first.

const FB_TONES = { new: 'warn', review: '', planned: '', progress: 'warn', done: 'good', declined: 'muted', merged: 'muted' };
const FB_VIEWS = [['inbox', 'Inbox'], ['ideas', 'Ideas'], ['board', 'Board'], ['matrix', 'Matrix'], ['roadmap', 'Roadmap'], ['insights', 'Insights'], ['replies', 'Replies']];
const FB_OPEN = new Set(['new', 'review', 'planned', 'progress']);
let fbVocab = { kinds: [], statuses: [], tags: [], impact: [], confidence: [], effort: [], horizons: [] };
let fbData = null;
let fbView = localStorage.getItem('aan:admin:fb-view') || 'inbox';
let fbFilter = { status: 'open', kind: '', tag: '', horizon: '', text: '', sort: '', scored: '', public: '' };
let fbPicked = new Set();
let fbInboxAt = 0;
let fbKeys = null;

const fbStatus = (id) => ({ new: 'New, unread', merged: 'Merged' }[id] || fbVocab.statuses.find((x) => x.id === id)?.label || id);
const fbKind = (id) => fbVocab.kinds.find((x) => x.id === id)?.short || id;
const fbTag = (id) => fbVocab.tags.find((x) => x.id === id)?.label || id;
const fbHorizon = (id) => fbVocab.horizons.find((x) => x.id === id)?.label || '';
const fbScaleLabel = (list, v) => fbVocab[list].find((x) => x.value === v)?.label || '';
const fbChip = (status) => chip(fbStatus(status), FB_TONES[status] || '');
const fbKindChip = (kind) => element('span', { class: 'fb-a-kind', 'data-kind': kind, text: fbKind(kind) });
const fbAge = (iso) => {
	const days = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
	return days < 1 ? 'today' : days === 1 ? 'yesterday' : days < 60 ? `${days} days` : shortDay(iso);
};
const fbScore = (i) => element('span', { class: `fb-a-score${i.score === null ? ' is-none' : ''}`, title: i.score === null ? 'Not scored: set impact and effort' : `Score ${i.score}: reach ${i.reach} x impact ${i.impact} x confidence ${i.confidence || 0.8} / effort ${i.effort}` }, [i.score === null ? '–' : fmt.compact(i.score)]);
const fbMonth = (ym) => (ym ? new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '');
const fbOpen = (ref) => { location.hash = `#feedback=${ref}`; };
const fbSave = (ref, change) => api('feedback', { body: { action: 'save', ref, ...change } });

/** Chips that toggle, for tags. */
function fbTagPicker(selected, onChange) {
	const chosen = new Set(selected);
	const wrap = element('div', { class: 'fb-a-tags', role: 'group', 'aria-label': 'Tags' });
	for (const t of fbVocab.tags) {
		wrap.append(element('button', {
			type: 'button', class: 'fb-a-tag', 'aria-pressed': String(chosen.has(t.id)), text: t.label,
			onclick: (event) => {
				chosen.has(t.id) ? chosen.delete(t.id) : chosen.add(t.id);
				event.currentTarget.setAttribute('aria-pressed', String(chosen.has(t.id)));
				onChange([...chosen]);
			},
		}));
	}
	return wrap;
}

/** A scale as a row of buttons, one pressed. */
function fbScalePicker(label, list, value, onChange) {
	const wrap = element('div', { class: 'fb-a-scale', role: 'group', 'aria-label': label }, [element('span', { class: 'fb-a-scale-label', text: label })]);
	for (const x of fbVocab[list]) {
		wrap.append(element('button', {
			type: 'button', 'aria-pressed': String(x.value === value), text: x.label,
			onclick: (event) => {
				for (const b of wrap.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === event.currentTarget));
				onChange(x.value);
			},
		}));
	}
	return wrap;
}

/** The saved replies, as chips that fill a reply box (and the status, when the reply has one). */
function fbReplyChips(replies, box, statusBox) {
	if (!replies?.length) return null;
	return element('div', { class: 'fb-a-replies', role: 'group', 'aria-label': 'Saved replies' }, replies.map((r) => element('button', {
		type: 'button', class: 'fb-a-reply', text: r.label, title: r.text,
		onclick: () => {
			box.value = r.text;
			if (r.status && statusBox) statusBox.value = r.status;
			box.dispatchEvent(new Event('input'));
			box.focus();
		},
	})));
}

/** The email a change would send, shown before it goes. */
async function fbPreview(ref, status, reply, into) {
	const d = await api('feedback', { body: { action: 'preview', ref, status, reply } });
	into.replaceChildren(d.preview
		? element('div', { class: 'fb-a-mail' }, [element('p', {}, [element('b', { text: 'To: ' }), d.preview.to]), element('p', {}, [element('b', { text: 'Subject: ' }), d.preview.subject]), element('pre', { text: d.preview.text })])
		: element('p', { class: 'admin-hint', text: 'Nothing would be sent: no email was left, or the status is not moving.' }));
}

function fbFiltered(items) {
	const f = fbFilter;
	const words = f.text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
	const rows = items.filter((i) => {
		if (f.status === 'open' ? !FB_OPEN.has(i.status) : f.status && i.status !== f.status) return false;
		if (f.kind && i.kind !== f.kind) return false;
		if (f.tag && !i.tags.includes(f.tag)) return false;
		if (f.horizon === 'none' ? i.horizon : f.horizon && i.horizon !== f.horizon) return false;
		if (f.scored === 'yes' && i.score === null) return false;
		if (f.scored === 'no' && i.score !== null) return false;
		if (f.public === 'yes' && !i.public) return false;
		if (f.public === 'no' && i.public) return false;
		if (words.length) {
			const text = `${i.ref} ${i.title} ${i.details} ${i.page} ${i.reply}`.toLowerCase();
			if (!words.every((w) => text.includes(w))) return false;
		}
		return true;
	});
	const by = {
		score: (a, b) => (b.score ?? -1) - (a.score ?? -1) || b.votes - a.votes,
		votes: (a, b) => b.votes - a.votes || (b.score ?? -1) - (a.score ?? -1),
		rising: (a, b) => b.rising - a.rising || b.votes - a.votes,
		reach: (a, b) => b.reach - a.reach,
		newest: (a, b) => String(b.created_at).localeCompare(String(a.created_at)),
		waiting: (a, b) => String(a.status_at).localeCompare(String(b.status_at)),
	}[f.sort || 'score'];
	return rows.sort(by);
}

// --- the views ------------------------------------------------------------------------------------

async function showFeedback() {
	const holder = element('div', { class: 'fb-a', 'aria-live': 'polite' });
	const nav = element('div', { class: 'fb-a-views' });

	async function load(fresh = true) {
		if (fresh || !fbData) {
			fbData = await api('feedback');
			fbVocab = fbData.vocab;
			const valid = new Set(fbData.items.map((i) => i.ref));
			fbPicked = new Set([...fbPicked].filter((r) => valid.has(r)));
		}
		draw();
	}

	function draw() {
		const d = fbData;
		nav.replaceChildren(segmented(FB_VIEWS.map(([id, label]) => [id, id === 'inbox' ? `${label} ${d.counts.new || 0}` : id === 'matrix' && d.counts.unscored ? `${label} · ${d.counts.unscored} to score` : label]), fbView, (v) => {
			fbView = v;
			localStorage.setItem('aan:admin:fb-view', v);
			draw();
		}, 'View'));
		if (fbView !== 'inbox' && fbKeys) { document.removeEventListener('keydown', fbKeys); fbKeys = null; }
		const drawView = { inbox: drawInbox, ideas: drawIdeas, board: drawBoard, matrix: drawMatrix, roadmap: drawRoadmap, insights: drawInsights, replies: drawReplies }[fbView] || drawInbox;
		holder.replaceChildren(...[].concat(drawView(d, load)).filter(Boolean));
	}

	try {
		await load();
	} catch (error) {
		if (error.code === 'auth') throw error;
		holder.replaceChildren(notice(error.message));
	}
	return [
		section('', [
			element('div', { class: 'fb-a-head' }, [
				nav,
				element('div', { class: 'admin-actions' }, [
					element('a', { class: 'admin-button', href: '/feedback', target: '_blank', rel: 'noopener', text: 'Public board' }),
					element('button', { type: 'button', class: 'admin-button', text: 'Add an idea', onclick: () => fbAddDialog(load) }),
				]),
			]),
			holder,
		], { class: 'section admin-panel fb-a-panel' }),
	];
}

function fbAddDialog(reload) {
	const dialog = element('dialog', { class: 'fb-a-dialog', 'aria-label': 'Add an idea' });
	const kind = selectBox('Kind', fbVocab.kinds.map((k) => [k.id, k.label]), 'idea', () => {}, 'Kind');
	const status = selectBox('Where it stands', fbVocab.statuses.map((x) => [x.id, x.label]), 'planned', () => {}, 'Where it stands');
	const horizon = selectBox('Roadmap', fbVocab.horizons.map((h) => [h.id, h.label]), 'next', () => {}, 'Not on the roadmap');
	const title = element('input', { type: 'text', maxlength: '100', 'aria-label': 'Title' });
	const details = element('textarea', { rows: '3', maxlength: '1500', 'aria-label': 'Details' });
	const reply = element('textarea', { rows: '2', maxlength: '800', 'aria-label': 'Reply' });
	const isPublic = element('input', { type: 'checkbox', checked: true });
	let tags = [];
	dialog.append(
		element('h2', { text: 'Add an idea' }),
		element('div', { class: 'admin-form' }, [
			element('label', {}, [element('span', { text: 'Title' }), title]),
			element('label', {}, [element('span', { text: 'What it is' }), details]),
			element('div', { class: 'fb-a-pair' }, [
				element('label', {}, [element('span', { text: 'Kind' }), kind]),
				element('label', {}, [element('span', { text: 'Where it stands' }), status]),
				element('label', {}, [element('span', { text: 'Roadmap' }), horizon]),
			]),
			element('div', {}, [element('span', { class: 'fb-a-scale-label', text: 'Tags' }), fbTagPicker([], (t) => { tags = t; })]),
			element('label', {}, [element('span', { text: 'Reply from us (public)' }), reply]),
			element('label', { class: 'admin-check' }, [isPublic, element('span', { text: 'Show it on the public board' })]),
			actions([
				{ label: 'Add it', tone: 'primary', done: 'Added.', run: () => api('feedback', { body: { action: 'add', kind: kind.value || 'idea', status: status.value || 'review', horizon: horizon.value, title: title.value, details: details.value, reply: reply.value, tags, public: isPublic.checked } }) },
			], { onDone: (x) => { if (x?.item) { dialog.close(); reload(); fbOpen(x.item.ref); } } }),
			element('button', { type: 'button', class: 'admin-button', text: 'Cancel', onclick: () => dialog.close() }),
		]),
	);
	dialog.addEventListener('close', () => dialog.remove());
	document.body.append(dialog);
	dialog.showModal();
	title.focus();
}

// --- inbox ------------------------------------------------------------------------------------------

function drawInbox(d, reload) {
	const queue = d.items.filter((i) => i.status === 'new').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
	if (!queue.length) {
		if (fbKeys) { document.removeEventListener('keydown', fbKeys); fbKeys = null; }
		return [element('div', { class: 'fb-a-zero' }, [element('strong', { text: 'Inbox zero.' }), element('p', { class: 'admin-hint', text: 'Everything sent in has been read. New feedback lands here, oldest first.' })])];
	}
	fbInboxAt = Math.min(fbInboxAt, queue.length - 1);
	const i = queue[fbInboxAt];
	const replies = d.replies;

	const status = selectBox('Where it stands', fbVocab.statuses.map((x) => [x.id, x.label]), i.kind === 'idea' || i.kind === 'other' ? 'review' : 'done', () => {}, 'Where it stands');
	const isPublic = element('input', { type: 'checkbox' });
	isPublic.checked = i.kind === 'idea' || i.kind === 'other';
	const reply = element('textarea', { rows: '3', maxlength: '800', placeholder: 'Reply from us (public, and in the email)', 'aria-label': 'Reply', 'data-fb-reply': '' });
	const tell = element('input', { type: 'checkbox', checked: true });
	const mail = element('div', { class: 'fb-a-mailbox' });
	let tags = [...i.tags];
	const busy = element('div', { 'aria-live': 'polite' });

	const go = async (change, done) => {
		busy.replaceChildren(notice('Working…', 'info'));
		try {
			if (change.merge) await api('feedback', { body: { action: 'merge', ref: i.ref, into: change.merge, tell: tell.checked } });
			else await fbSave(i.ref, { tags, tell: tell.checked, ...change });
			toast(done, 'good');
			refreshBadges();
			await reload();
		} catch (error) {
			if (error.code !== 'auth') busy.replaceChildren(notice(error.message));
		}
	};
	const publish = () => go({ status: status.value === 'done' || status.value === 'declined' ? 'review' : status.value || 'review', public: true, reply: reply.value }, 'On the board.');
	const fixed = () => go({ status: 'done', public: false, reply: reply.value || replies.find((r) => r.id === 'fixed')?.text || '' }, 'Marked fixed.');
	const decline = () => go({ status: 'declined', public: isPublic.checked, reply: reply.value || replies.find((r) => r.id === 'declined')?.text || '' }, 'Marked not doing.');
	const save = () => go({ status: status.value || 'review', public: isPublic.checked, reply: reply.value }, 'Saved.');
	const merge = () => {
		const top = i.duplicates?.[0];
		if (!top) return toast('No likely repeat to merge into.', 'error');
		if (window.confirm(`Merge into ${top.ref}, "${top.title}"?`)) go({ merge: top.ref }, `Merged into ${top.ref}.`);
	};

	if (fbKeys) document.removeEventListener('keydown', fbKeys);
	fbKeys = (event) => {
		if (!document.body.contains(reply)) { document.removeEventListener('keydown', fbKeys); fbKeys = null; return; }
		const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
		if (typing || event.ctrlKey || event.metaKey || event.altKey || !drawer.hidden || document.querySelector('dialog[open]')) return;
		const k = event.key.toLowerCase();
		const run = { j: () => { fbInboxAt = Math.min(queue.length - 1, fbInboxAt + 1); reload(false); }, k: () => { fbInboxAt = Math.max(0, fbInboxAt - 1); reload(false); }, p: publish, f: fixed, d: decline, m: merge, r: () => reply.focus(), o: () => fbOpen(i.ref), '?': () => help.toggleAttribute('hidden') }[k];
		if (run) { event.preventDefault(); run(); }
	};
	document.addEventListener('keydown', fbKeys);

	const help = element('p', { class: 'fb-a-keys', hidden: true }, [
		...[['J', 'next'], ['K', 'previous'], ['P', 'publish'], ['F', 'fixed'], ['D', 'not doing'], ['M', 'merge into the repeat'], ['R', 'reply'], ['O', 'open'], ['?', 'these keys']].flatMap(([key, what]) => [element('kbd', { text: key }), ` ${what}  `]),
	]);

	const queueList = element('ol', { class: 'fb-a-queue' }, queue.map((q, n) => element('li', {}, [element('button', {
		type: 'button', class: 'fb-a-queue-row', ...(n === fbInboxAt ? { 'aria-current': 'true' } : {}),
		onclick: () => { fbInboxAt = n; reload(false); },
	}, [
		element('span', { class: 'admin-row-top' }, [fbKindChip(q.kind), q.duplicates?.length ? chip('Repeat?', 'warn') : null, Date.now() - Date.parse(q.created_at) > fbVocab.staleDays * 86400000 ? chip(fbAge(q.created_at), 'bad') : element('small', { text: fbAge(q.created_at) })]),
		element('strong', { text: q.title }),
	])])));

	const pane = element('article', { class: 'fb-a-pane' }, [
		element('div', { class: 'admin-row-top' }, [fbKindChip(i.kind), element('span', { class: 'admin-ref', text: `${i.ref} · ${fbInboxAt + 1} of ${queue.length}` })]),
		element('h3', { class: 'fb-a-title', text: i.title }),
		element('p', { class: 'fb-a-details', text: i.details }),
		element('dl', { class: 'admin-facts' }, [
			fact('Page', i.page ? element('a', { href: i.page, target: '_blank', rel: 'noopener', text: `${i.page}${i.page_views ? ` · ${fmt.int(i.page_views)} views in 28 days` : ''}` }) : ''),
			fact('Device', i.device),
			fact('Email', i.contact_email ? 'Left one, to hear back' : 'None left'),
			fact('Sent', `${when(i.created_at)} (${fbAge(i.created_at)})`),
		]),
		i.duplicates?.length ? element('div', { class: 'fb-a-dupes' }, [
			element('b', { text: 'Possibly a repeat of' }),
			...i.duplicates.map((x) => element('div', { class: 'fb-a-dupe' }, [
				element('a', { href: `#feedback=${x.ref}`, text: `${x.ref} · ${x.title}` }),
				element('small', { text: `${Math.round(x.likeness * 100)}% alike · ${fbStatus(x.status)}` }),
				element('button', { type: 'button', class: 'admin-button', text: 'Merge into it', onclick: () => go({ merge: x.ref }, `Merged into ${x.ref}.`) }),
			])),
		]) : null,
		fbReplyChips(replies, reply, status),
		reply,
		element('div', { class: 'fb-a-pair' }, [
			element('label', {}, [element('span', { text: 'Where it stands' }), status]),
			element('label', { class: 'admin-check' }, [isPublic, element('span', { text: 'On the public board' })]),
			i.contact_email ? element('label', { class: 'admin-check' }, [tell, element('span', { text: 'Email the reader' })]) : null,
		]),
		fbTagPicker(i.tags, (t) => { tags = t; }),
		element('div', { class: 'fb-a-bar' }, [
			element('button', { type: 'button', class: 'admin-button is-primary', text: 'Publish  P', onclick: publish }),
			element('button', { type: 'button', class: 'admin-button is-good', text: 'Fixed  F', onclick: fixed }),
			element('button', { type: 'button', class: 'admin-button', text: 'Save', onclick: save }),
			element('button', { type: 'button', class: 'admin-button is-bad', text: 'Not doing  D', onclick: decline }),
			i.contact_email ? element('button', { type: 'button', class: 'admin-button', text: 'Preview email', onclick: () => fbPreview(i.ref, status.value || 'review', reply.value, mail).catch((e) => mail.replaceChildren(notice(e.message))) }) : null,
			element('button', { type: 'button', class: 'admin-button', text: 'Open  O', onclick: () => fbOpen(i.ref) }),
		]),
		mail,
		busy,
	]);

	return [
		element('p', { class: 'admin-hint' }, ['Oldest first, so nothing waits. Publish ideas worth backing; mark problems fixed without publishing. ', element('button', { type: 'button', class: 'fb-a-link', text: 'Keys', onclick: () => help.toggleAttribute('hidden') })]),
		help,
		element('div', { class: 'fb-a-inbox' }, [queueList, pane]),
	];
}

// --- ideas: the list, filters, bulk -------------------------------------------------------------

function drawIdeas(d, reload) {
	const rows = fbFiltered(d.items);
	const box = (name, label, blank, options) => selectBox(label, options, fbFilter[name], (v) => { fbFilter[name] = v; reload(false); }, blank);
	const text = element('input', { type: 'search', value: fbFilter.text, placeholder: 'Search titles, details, pages, refs', 'aria-label': 'Search' });
	text.addEventListener('input', () => { fbFilter.text = text.value; clearTimeout(text.t); text.t = setTimeout(() => { reload(false); requestAnimationFrame(() => { const t = document.querySelector('.fb-a-filters input[type=search]'); t?.focus(); t?.setSelectionRange(t.value.length, t.value.length); }); }, 250); });

	const filters = element('div', { class: 'fb-a-filters' }, [
		text,
		box('status', 'Status', 'Every status', [['open', 'Open'], ...['new', ...fbVocab.statuses.map((x) => x.id), 'merged'].map((x) => [x, fbStatus(x)])]),
		box('kind', 'Kind', 'Every kind', fbVocab.kinds.map((k) => [k.id, k.short])),
		box('tag', 'Tag', 'Any tag', fbVocab.tags.map((t) => [t.id, t.label])),
		box('horizon', 'Roadmap', 'Any roadmap', [...fbVocab.horizons.map((h) => [h.id, h.label]), ['none', 'Not on it']]),
		box('scored', 'Score', 'Scored or not', [['yes', 'Scored'], ['no', 'Not scored']]),
		box('public', 'Board', 'Public or not', [['yes', 'On the board'], ['no', 'Private']]),
		box('sort', 'Sort', 'Sort: score', [['votes', 'Sort: votes'], ['rising', 'Sort: rising this week'], ['reach', 'Sort: reach'], ['newest', 'Sort: newest'], ['waiting', 'Sort: longest in its status']]),
	]);

	const saved = element('div', { class: 'fb-a-saved' }, [
		element('span', { class: 'fb-a-scale-label', text: 'Saved filters' }),
		...d.filters.map((f) => element('span', { class: 'fb-a-saved-chip' }, [
			element('button', { type: 'button', text: f.name, onclick: () => { fbFilter = { ...fbFilter, status: '', kind: '', tag: '', horizon: '', text: '', scored: '', public: '', ...f.q }; reload(false); } }),
			element('button', { type: 'button', class: 'fb-a-x', 'aria-label': `Delete the filter ${f.name}`, text: '×', onclick: async () => { const filters = d.filters.filter((x) => x.id !== f.id); await api('feedback', { body: { action: 'filters', filters } }); reload(); } }),
		])),
		element('button', { type: 'button', class: 'fb-a-link', text: '+ Save this filter', onclick: async () => {
			const name = window.prompt('A name for this filter');
			if (!name) return;
			const q = Object.fromEntries(Object.entries(fbFilter).filter(([, v]) => v));
			try { await api('feedback', { body: { action: 'filters', filters: [...d.filters, { id: `f${Date.now().toString(36)}`, name, q }] } }); toast('Filter saved.', 'good'); reload(); } catch (e) { toast(e.message, 'error'); }
		} }),
	]);

	const tell = element('input', { type: 'checkbox', checked: true });
	const bulk = (op, extra = {}) => async () => {
		if (!fbPicked.size) return;
		try {
			const r = await api('feedback', { body: { action: 'bulk', refs: [...fbPicked], op, tell: tell.checked, ...extra } });
			toast(`${r.changed} changed${r.skipped.length ? `, ${r.skipped.length} skipped` : ''}.`, r.skipped.length ? 'error' : 'good');
			if (r.skipped.length) console.warn('Skipped:', r.skipped);
			fbPicked.clear();
			refreshBadges();
			reload();
		} catch (e) { toast(e.message, 'error'); }
	};
	const bulkStatus = selectBox('Set status', fbVocab.statuses.map((s) => [s.id, s.label]), '', (v) => { if (v) bulk('status', { status: v })(); }, 'Set status…');
	const bulkHorizon = selectBox('Roadmap', [...fbVocab.horizons.map((h) => [h.id, h.label]), ['-', 'Off the roadmap']], '', (v) => { if (v) bulk('horizon', { horizon: v === '-' ? '' : v })(); }, 'Roadmap…');
	const bulkTag = selectBox('Add tag', fbVocab.tags.map((t) => [t.id, t.label]), '', (v) => { if (v) bulk('tag', { tag: v })(); }, 'Add tag…');
	const bulkUntag = selectBox('Remove tag', fbVocab.tags.map((t) => [t.id, t.label]), '', (v) => { if (v) bulk('untag', { tag: v })(); }, 'Remove tag…');
	const bar = element('div', { class: 'fb-a-bulk' }, [
		element('strong', { text: `${fbPicked.size} chosen` }),
		element('button', { type: 'button', class: 'admin-button', text: 'Publish', onclick: bulk('publish') }),
		element('button', { type: 'button', class: 'admin-button', text: 'Make private', onclick: bulk('unpublish') }),
		bulkStatus, bulkHorizon, bulkTag, bulkUntag,
		element('label', { class: 'admin-check' }, [tell, element('span', { text: 'Email readers' })]),
		element('button', { type: 'button', class: 'fb-a-link', text: 'Clear', onclick: () => { fbPicked.clear(); reload(false); } }),
	]);
	bar.hidden = !fbPicked.size;

	const all = element('input', { type: 'checkbox', 'aria-label': 'Choose every row shown' });
	all.checked = rows.length > 0 && rows.every((r) => fbPicked.has(r.ref));
	all.addEventListener('change', () => { for (const r of rows) all.checked ? fbPicked.add(r.ref) : fbPicked.delete(r.ref); reload(false); });

	const csv = () => {
		const cols = ['ref', 'kind', 'status', 'public', 'title', 'details', 'page', 'tags', 'votes', 'rising', 'reach', 'impact', 'confidence', 'effort', 'score', 'horizon', 'target', 'reply', 'created_at', 'status_at'];
		const cell = (v) => `"${String(Array.isArray(v) ? v.join(' ') : v ?? '').replace(/"/g, '""')}"`;
		const link = element('a', { href: URL.createObjectURL(new Blob([[cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n')], { type: 'text/csv' })), download: 'feedback.csv' });
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 1000);
	};

	const table = element('div', { class: 'fb-a-table', role: 'table', 'aria-label': 'Ideas and feedback' }, [
		element('div', { class: 'fb-a-tr is-head', role: 'row' }, [
			element('span', { role: 'columnheader' }, [all]),
			...['Score', 'Item', 'Votes', 'Reach', 'Effort', 'Roadmap', 'In status'].map((h) => element('span', { role: 'columnheader', text: h })),
		]),
		...rows.map((i) => {
			const pick = element('input', { type: 'checkbox', 'aria-label': `Choose ${i.ref}` });
			pick.checked = fbPicked.has(i.ref);
			pick.addEventListener('change', () => { pick.checked ? fbPicked.add(i.ref) : fbPicked.delete(i.ref); bar.hidden = !fbPicked.size; bar.querySelector('strong').textContent = `${fbPicked.size} chosen`; });
			return element('div', { class: 'fb-a-tr', role: 'row' }, [
				element('span', { role: 'cell' }, [pick]),
				element('span', { role: 'cell', 'data-label': 'Score' }, [fbScore(i)]),
				element('span', { role: 'cell', class: 'fb-a-item' }, [
					element('a', { href: `#feedback=${i.ref}`, text: i.title }),
					element('span', { class: 'admin-row-top' }, [fbKindChip(i.kind), fbChip(i.status), i.public && !i.merged_into ? chip('Board', 'good') : null, ...i.tags.slice(0, 3).map((t) => element('span', { class: 'fb-a-tagchip', text: fbTag(t) })), element('span', { class: 'admin-ref', text: i.ref })]),
				]),
				element('span', { role: 'cell', 'data-label': 'Votes' }, [String(i.votes), i.rising ? element('small', { class: 'fb-a-up', text: ` +${i.rising}` }) : null]),
				element('span', { role: 'cell', 'data-label': 'Reach', text: String(i.reach) }),
				element('span', { role: 'cell', 'data-label': 'Effort', text: fbScaleLabel('effort', i.effort) || '–' }),
				element('span', { role: 'cell', 'data-label': 'Roadmap', text: [fbHorizon(i.horizon), fbMonth(i.target)].filter(Boolean).join(' · ') || '–' }),
				element('span', { role: 'cell', 'data-label': 'In status', text: fbAge(i.status_at) }),
			]);
		}),
	]);

	return [
		filters,
		saved,
		bar,
		element('p', { class: 'fb-a-count' }, [`${rows.length} of ${d.items.length}`, ' · ', element('button', { type: 'button', class: 'fb-a-link', text: 'Download as CSV', onclick: csv })]),
		rows.length ? table : empty('Nothing matches these filters.'),
	];
}

// --- board: the status columns -------------------------------------------------------------------

async function fbMove(i, change, reload) {
	const moving = change.status && change.status !== i.status;
	let tell = false;
	if (moving && i.contact_email && change.status !== 'new') tell = window.confirm(`Email the reader that "${i.title}" is now ${fbStatus(change.status)}?\n\nOK to email, Cancel to move it quietly.`);
	try {
		await fbSave(i.ref, { ...change, tell });
		toast(moving ? `Now ${fbStatus(change.status)}.` : 'Moved.', 'good');
		refreshBadges();
		reload();
	} catch (e) { toast(e.message, 'error'); }
}

function fbCard(i, reload, { moveTo, field }) {
	const move = selectBox('Move to', moveTo, '', (v) => { if (v) fbMove(i, { [field]: v === '-' ? '' : v }, reload); }, 'Move to…');
	move.classList.add('fb-a-move');
	const card = element('li', { class: 'fb-a-card', draggable: 'true', 'data-ref': i.ref }, [
		element('div', { class: 'fb-a-card-top' }, [fbScore(i), fbKindChip(i.kind), i.public ? null : element('small', { class: 'fb-a-private', text: 'Private' })]),
		element('a', { href: `#feedback=${i.ref}`, class: 'fb-a-card-title', text: i.title }),
		element('div', { class: 'fb-a-card-meta' }, [
			`${i.votes} vote${i.votes === 1 ? '' : 's'}`,
			i.rising ? element('span', { class: 'fb-a-up', text: ` +${i.rising}` }) : null,
			i.target ? ` · ${fbMonth(i.target)}` : '',
			...i.tags.slice(0, 2).map((t) => element('span', { class: 'fb-a-tagchip', text: fbTag(t) })),
		]),
		move,
	]);
	card.addEventListener('dragstart', (event) => { event.dataTransfer.setData('text/plain', i.ref); card.classList.add('is-dragging'); });
	card.addEventListener('dragend', () => card.classList.remove('is-dragging'));
	return card;
}

function fbColumns(columns, items, reload, field, moveTo) {
	return element('div', { class: 'fb-a-columns', style: `--cols:${columns.length}` }, columns.map(([id, label, rows]) => {
		const col = element('section', { class: 'fb-a-col', 'data-col': id }, [
			element('h3', {}, [label, element('span', { text: String(rows.length) })]),
			rows.length ? element('ol', { class: 'fb-a-cards' }, rows.map((i) => fbCard(i, reload, { moveTo: moveTo.filter(([v]) => v !== id && !(id === '' && v === '-')), field }))) : element('p', { class: 'admin-empty', text: 'Nothing here.' }),
		]);
		col.addEventListener('dragover', (event) => { event.preventDefault(); col.classList.add('is-over'); });
		col.addEventListener('dragleave', () => col.classList.remove('is-over'));
		col.addEventListener('drop', (event) => {
			event.preventDefault();
			col.classList.remove('is-over');
			const i = items.find((x) => x.ref === event.dataTransfer.getData('text/plain'));
			const to = id === '' ? '' : id;
			if (i && (i[field] || '') !== to) fbMove(i, { [field]: to }, reload);
		});
		return col;
	}));
}

function drawBoard(d, reload) {
	const items = d.items.filter((i) => i.status !== 'merged');
	const sort = (a, b) => (b.score ?? -1) - (a.score ?? -1) || b.votes - a.votes;
	const cols = ['new', 'review', 'planned', 'progress', 'done', 'declined'].map((s) => {
		let rows = items.filter((i) => i.status === s).sort(sort);
		if (s === 'done' || s === 'declined') rows = rows.sort((a, b) => String(b.status_at).localeCompare(String(a.status_at))).slice(0, 12);
		return [s, fbStatus(s), rows];
	});
	return [
		element('p', { class: 'admin-hint', text: 'Drag a card to another column, or use its menu. Each column is sorted by score; Done and Not doing show the latest twelve. You are asked before a reader is emailed.' }),
		fbColumns(cols, items, reload, 'status', cols.map(([id, label]) => [id, label])),
	];
}

// --- matrix: value against effort -------------------------------------------------------------------

function drawMatrix(d, reload) {
	const open = d.items.filter((i) => ['review', 'planned', 'progress'].includes(i.status));
	const scored = open.filter((i) => i.score !== null);
	const unscored = open.filter((i) => i.score === null && i.kind !== 'bug').sort((a, b) => b.reach - a.reach);
	const W = 640;
	const H = 380;
	const pad = { l: 48, r: 16, t: 16, b: 40 };
	const efforts = fbVocab.effort.map((e) => e.value);
	const xOf = (e) => pad.l + ((efforts.indexOf(e) + 0.5) / efforts.length) * (W - pad.l - pad.r);
	const maxV = Math.max(1, ...scored.map((i) => i.value));
	const yOf = (v) => H - pad.b - (Math.sqrt(v) / Math.sqrt(maxV)) * (H - pad.t - pad.b - 10);
	const values = scored.map((i) => i.value).sort((a, b) => a - b);
	const midV = values.length ? values[Math.floor(values.length / 2)] : maxV / 2;
	const midX = (xOf(efforts[1]) + xOf(efforts[2])) / 2;
	const ns = 'http://www.w3.org/2000/svg';
	const svg = (tag, attrs = {}, kids = []) => {
		const n = document.createElementNS(ns, tag);
		for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
		n.append(...kids);
		return n;
	};
	const label = (x, y, text, anchor = 'start') => svg('text', { x, y, 'text-anchor': anchor, class: 'fb-m-quad' }, [text]);
	// Dots at the same effort and close in value are spread sideways.
	const placed = [];
	const dots = scored.sort((a, b) => b.value - a.value).map((i) => {
		let x = xOf(i.effort);
		const y = yOf(i.value);
		let n = 0;
		while (placed.some((p) => Math.abs(p.x - x) < 14 && Math.abs(p.y - y) < 14) && n < 8) { n++; x = xOf(i.effort) + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 15; }
		placed.push({ x, y });
		const a = svg('a', { href: `#feedback=${i.ref}`, class: `fb-m-dot is-${i.status}`, 'aria-label': `${i.title}: score ${i.score}, value ${i.value}, effort ${fbScaleLabel('effort', i.effort)}` }, [
			svg('title', {}, [`${i.ref} · ${i.title}\nScore ${i.score} · value ${i.value} · ${fbScaleLabel('effort', i.effort)} · ${fbStatus(i.status)}`]),
			svg('circle', { cx: x, cy: y, r: 7 }),
		]);
		return a;
	});
	const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fb-m', role: 'group', 'aria-label': 'Value against effort' }, [
		svg('rect', { x: pad.l, y: pad.t, width: midX - pad.l, height: yOf(midV) - pad.t, class: 'fb-m-win' }),
		svg('line', { x1: midX, x2: midX, y1: pad.t, y2: H - pad.b, class: 'fb-m-mid' }),
		svg('line', { x1: pad.l, x2: W - pad.r, y1: yOf(midV), y2: yOf(midV), class: 'fb-m-mid' }),
		svg('line', { x1: pad.l, x2: W - pad.r, y1: H - pad.b, y2: H - pad.b, class: 'fb-m-axis' }),
		label(pad.l + 6, pad.t + 14, 'Quick wins'),
		label(W - pad.r - 6, pad.t + 14, 'Big bets', 'end'),
		label(pad.l + 6, H - pad.b - 8, 'Fill-ins'),
		label(W - pad.r - 6, H - pad.b - 8, 'Time sinks', 'end'),
		...efforts.map((e) => svg('text', { x: xOf(e), y: H - pad.b + 16, 'text-anchor': 'middle', class: 'fb-m-tick' }, [fbScaleLabel('effort', e)])),
		svg('text', { x: W / 2, y: H - 4, 'text-anchor': 'middle', class: 'fb-m-axis-label' }, ['Effort →']),
		svg('text', { x: 14, y: H / 2, transform: `rotate(-90 14 ${H / 2})`, 'text-anchor': 'middle', class: 'fb-m-axis-label' }, ['Value: reach × impact × confidence →']),
		...dots,
	]);

	const scoreRow = (i) => {
		let impact = i.impact;
		let effort = i.effort;
		let confidence = i.confidence;
		const saveIt = async () => {
			if (!impact || !effort) return;
			try { await fbSave(i.ref, { impact, effort, confidence: confidence || 0.8 }); toast(`Scored ${i.ref}.`, 'good'); reload(); } catch (e) { toast(e.message, 'error'); }
		};
		return element('li', { class: 'fb-a-scorerow' }, [
			element('div', {}, [element('a', { href: `#feedback=${i.ref}`, text: i.title }), element('small', { text: ` · reach ${i.reach}${i.page_views ? `, page ${fmt.int(i.page_views)} views` : ''} · ${i.votes} vote${i.votes === 1 ? '' : 's'}` })]),
			fbScalePicker('Impact', 'impact', impact, (v) => { impact = v; saveIt(); }),
			fbScalePicker('Confidence', 'confidence', confidence, (v) => { confidence = v; if (impact && effort) saveIt(); }),
			fbScalePicker('Effort', 'effort', effort, (v) => { effort = v; saveIt(); }),
		]);
	};

	return [
		element('p', { class: 'admin-hint', text: 'Every open idea with a score, by how much it is worth and how much work it is. Top left is where to start. Value is reach (whoever asked, the votes, the repeats and the page\'s traffic) times impact and confidence; the score divides that by effort.' }),
		scored.length ? element('figure', { class: 'fb-m-wrap' }, [chart, element('figcaption', { class: 'admin-hint', text: `${scored.length} scored. The shaded corner is the quick wins: above the middle value, and two days' work or less.` })]) : empty('Nothing is scored yet. Score some below.'),
		section(`Not scored yet${unscored.length ? ` (${unscored.length})` : ''}`, [
			unscored.length ? element('ol', { class: 'fb-a-scorelist' }, unscored.slice(0, 30).map(scoreRow)) : empty('Every open idea has a score.'),
			d.traffic_at ? null : element('p', { class: 'admin-hint', text: 'Page traffic counts in reach once Google Analytics is connected.' }),
		]),
		scored.length ? section('By score', [list([...scored].sort((a, b) => b.score - a.score).slice(0, 15), (i) => element('li', {}, [element('a', { class: 'admin-row', href: `#feedback=${i.ref}` }, [element('span', { class: 'admin-row-top' }, [fbScore(i), fbChip(i.status), element('span', { class: 'admin-ref', text: i.ref })]), element('strong', { text: i.title }), element('span', { class: 'admin-row-meta', text: `reach ${i.reach} · ${fbScaleLabel('impact', i.impact)} impact · ${fbScaleLabel('confidence', i.confidence || 0.8)} · ${fbScaleLabel('effort', i.effort)}` })])]), '')]) : null,
	];
}

// --- roadmap ---------------------------------------------------------------------------------------

function drawRoadmap(d, reload) {
	const items = d.items.filter((i) => ['review', 'planned', 'progress'].includes(i.status));
	const sort = (a, b) => String(a.target || '9999').localeCompare(String(b.target || '9999')) || (b.score ?? -1) - (a.score ?? -1);
	const cols = [
		...fbVocab.horizons.map((h) => [h.id, h.label, items.filter((i) => i.horizon === h.id).sort(sort)]),
		['', 'Not on the roadmap', items.filter((i) => !i.horizon).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.votes - a.votes)],
	];
	const shipped = d.items.filter((i) => i.status === 'done').sort((a, b) => String(b.status_at).localeCompare(String(a.status_at))).slice(0, 6);
	return [
		element('p', { class: 'admin-hint', text: 'Now is being built; Next comes after; Later is wanted but waits. Putting an idea under review on the roadmap makes it Planned. The public board shows Next and Later on planned ideas, never a month.' }),
		fbColumns(cols, items, reload, 'horizon', [...fbVocab.horizons.map((h) => [h.id, h.label]), ['-', 'Off the roadmap']]),
		section('Recently shipped', [shipped.length ? list(shipped, (i) => element('li', {}, [element('a', { class: 'admin-row', href: `#feedback=${i.ref}` }, [element('strong', { text: i.title }), element('span', { class: 'admin-row-meta', text: [shortDay(i.status_at), i.shipped?.note, i.shipped?.url].filter(Boolean).join(' · ') })])]), '') : empty('Nothing shipped yet.')]),
	];
}

// --- insights ---------------------------------------------------------------------------------------

function drawInsights(d) {
	const s = d.insights;
	const hours = (h) => (h === null ? '–' : h < 48 ? `${fmt.pos(h)} h` : `${fmt.pos(h / 24)} days`);
	return [
		element('div', { class: 'kpis' }, [
			kpi('Received, 4 weeks', s.received4, { previous: s.received4_before }),
			kpi('Votes this week', s.votes7, { previous: s.votes7_before }),
			kpi('First response, median', s.first_response_hours ?? 0, { format: () => hours(s.first_response_hours), note: 'From sent in to first moved, published or answered' }),
			kpi('Sent in to done, median', s.done_days ?? 0, { format: () => (s.done_days === null ? '–' : `${fmt.pos(s.done_days)} days`) }),
			kpi('Taken on', s.acceptance ?? 0, { format: () => (s.acceptance === null ? '–' : `${s.acceptance}%`), note: 'Of readers\' items decided: planned, in progress or done, against not doing' }),
			kpi('Unread over a week', s.stale, { invert: true }),
		]),
		section('What came in, each week', [
			columns(s.weeks.map((w) => ({ label: shortDay(w.week), value: w.total })), { shares: false, empty: 'Nothing has come in yet.' }),
			element('p', { class: 'admin-hint', text: `Last 12 weeks. Of the last four: ${fbVocab.kinds.map((k) => `${s.weeks.slice(8).reduce((a, w) => a + (w[k.id] || 0), 0)} ${k.short.toLowerCase()}`).join(', ')}.` }),
		]),
		element('div', { class: 'fb-a-two' }, [
			section('Pages with the most problems', [barList(s.problem_pages.map((p) => ({ label: p.page, value: p.n, href: p.page })), { empty: 'No open problem names a page.' }), element('p', { class: 'admin-hint', text: 'Open bugs and corrections, with repeats merged in. A list of guides to fix.' })]),
			section('Rising this week', [barList(s.rising.map((r) => ({ label: r.title, value: r.rising, href: `#feedback=${r.ref}` })), { empty: 'No new votes this week.' })]),
			section('Open, by tag', [barList(s.tags.map((t) => ({ label: fbTag(t.id), value: t.n })), { empty: 'Nothing open is tagged.' })]),
			section('Recently shipped', [s.shipped.length ? list(s.shipped, (x) => element('li', {}, [element('a', { class: 'admin-row', href: `#feedback=${x.ref}` }, [element('strong', { text: x.title }), element('span', { class: 'admin-row-meta', text: [shortDay(x.at), x.note].filter(Boolean).join(' · ') })])]), '') : empty('Nothing shipped yet.')]),
		]),
	];
}

// --- saved replies ------------------------------------------------------------------------------------

function drawReplies(d, reload) {
	const rows = d.replies.map((r) => ({ ...r }));
	const holder = element('ol', { class: 'fb-a-replylist' });
	const drawRows = () => holder.replaceChildren(...rows.map((r, n) => {
		const name = element('input', { type: 'text', value: r.label, maxlength: '40', 'aria-label': 'Name' });
		const text = element('textarea', { rows: '2', maxlength: '800', 'aria-label': 'Reply' });
		text.value = r.text;
		const status = selectBox('Moves it to', fbVocab.statuses.map((s) => [s.id, s.label]), r.status, (v) => { r.status = v; }, 'Leaves the status');
		name.addEventListener('input', () => { r.label = name.value; });
		text.addEventListener('input', () => { r.text = text.value; });
		return element('li', { class: 'admin-form' }, [
			element('div', { class: 'fb-a-pair' }, [element('label', {}, [element('span', { text: 'Name' }), name]), element('label', {}, [element('span', { text: 'Moves it to' }), status])]),
			text,
			element('button', { type: 'button', class: 'fb-a-link', text: 'Remove', onclick: () => { rows.splice(n, 1); drawRows(); } }),
		]);
	}));
	drawRows();
	return [
		element('p', { class: 'admin-hint', text: 'One tap in the inbox or the drawer puts a reply in the box, and sets the status it names. Edit the words there before saving if the case needs it.' }),
		holder,
		element('div', { class: 'admin-actions' }, [
			element('button', { type: 'button', class: 'admin-button', text: 'Add a reply', onclick: () => { rows.push({ id: `r${Date.now().toString(36)}`, label: '', text: '', status: '' }); drawRows(); } }),
		]),
		actions([{ label: 'Save replies', tone: 'primary', done: 'Saved.', run: () => api('feedback', { body: { action: 'replies', replies: rows } }) }], { onDone: (x) => { if (x) reload(); } }),
	];
}

// --- one item, in the drawer -------------------------------------------------------------------------

async function showFeedbackItem(ref) {
	const draw = (data) => {
		const { item: f, merged, duplicates, related, others, replies } = data;
		fbVocab = { ...fbVocab, ...data.vocab };
		const redraw = (next) => {
			if (next?.deleted) { closeDetail(); history.replaceState(null, '', '#feedback'); drawMain('feedback'); return; }
			if (next?.item) {
				if (next.item.ref !== f.ref) { location.hash = `#feedback=${next.item.ref}`; return; }
				panel.replaceChildren(...draw(next).filter(Boolean));
				fbData = null;
			}
		};
		const quick = async (change, done = 'Saved.') => {
			try { redraw(await fbSave(f.ref, { tell: false, ...change })); toast(done, 'good'); } catch (e) { toast(e.message, 'error'); }
		};
		const open = f.status !== 'merged';

		// Deciding.
		const status = selectBox('Where it stands', [['new', 'New, unread (private)'], ...fbVocab.statuses.map((x) => [x.id, x.label])], open ? f.status : '', () => {}, 'Choose');
		const isPublic = element('input', { type: 'checkbox' });
		isPublic.checked = f.public;
		const reply = element('textarea', { rows: '3', maxlength: '800', placeholder: 'What we are doing about it, in a line or two. Shown on the board and in the email.', 'aria-label': 'Public reply' });
		reply.value = f.reply;
		const tell = element('input', { type: 'checkbox', checked: true });
		const mail = element('div', { class: 'fb-a-mailbox' });

		// Words.
		const kind = selectBox('Kind', fbVocab.kinds.map((k) => [k.id, k.label]), f.kind, () => {}, 'Kind');
		const title = element('input', { type: 'text', maxlength: '100', value: f.title, 'aria-label': 'Title' });
		const details = element('textarea', { rows: '5', maxlength: '1500', 'aria-label': 'Details', 'data-clarity-mask': 'true' });
		details.value = f.details;

		// Roadmap.
		const horizon = selectBox('Roadmap', fbVocab.horizons.map((h) => [h.id, h.label]), f.horizon, () => {}, 'Not on the roadmap');
		const target = element('input', { type: 'month', value: f.target, 'aria-label': 'Target month' });

		// Shipping.
		const shipNote = element('input', { type: 'text', maxlength: '300', value: f.shipped?.note || '', placeholder: 'What shipped, in a line (public)' });
		const shipUrl = element('input', { type: 'text', maxlength: '200', value: f.shipped?.url || '', placeholder: '/guides/... or a GitHub commit' });

		const noteBox = element('textarea', { rows: '2', maxlength: '1000', placeholder: 'A note for yourself: what you checked, who you asked, what is blocking it.', 'aria-label': 'Add a note', 'data-clarity-mask': 'true' });
		const into = selectBox('Merge into', others.map((o) => [o.ref, `${o.ref} · ${o.title}`]), '', () => {}, 'Choose the item it repeats');
		const relate = selectBox('Related to', others.filter((o) => !f.related.includes(o.ref)).map((o) => [o.ref, `${o.ref} · ${o.title}`]), '', () => {}, 'Choose an item');
		const confirmBox = element('input', { type: 'text', placeholder: f.ref, 'aria-label': 'Type the reference to delete', autocomplete: 'off' });

		const pagePts = f.reach - 1 - f.votes - f.merged_count;
		const ICONS = { received: '↓', status: '→', email: '✉', note: '✎', reply: '❝', publish: '◉', merge: '⇢', link: '⇄', ship: '✓', edit: '·', roadmap: '◇' };

		return [
			section('', [
				element('div', { class: 'admin-row-top' }, [fbKindChip(f.kind), fbChip(f.status), f.public && !f.merged_into ? chip('On the board', 'good') : chip('Private', 'muted'), f.horizon ? chip(fbHorizon(f.horizon)) : null, element('span', { class: 'admin-ref', text: f.ref })]),
				element('h2', { class: 'admin-title', text: f.title }),
				element('p', { class: 'fb-a-details', text: f.details }),
				element('dl', { class: 'admin-facts' }, [
					fact('Page', f.page ? element('a', { href: f.page, target: '_blank', rel: 'noopener', text: f.page }) : ''),
					fact('Device', f.device),
					fact('Email', f.contact_email ? element('a', { href: `mailto:${f.contact_email}?subject=${encodeURIComponent(`Your feedback: ${f.title}`)}`, text: f.contact_email }) : ''),
					fact('From', f.source === 'owner' ? 'You' : 'A reader'),
					fact('Sent', `${when(f.created_at)} (${fbAge(f.created_at)})`),
					f.merged_into ? fact('Merged into', element('a', { href: `#feedback=${f.merged_into}`, text: f.merged_into })) : null,
				]),
			]),

			open ? section('Score', [
				element('div', { class: 'fb-a-scorebox' }, [
					element('div', { class: 'fb-a-bigscore' }, [element('strong', { text: f.score === null ? '–' : String(f.score) }), element('span', { text: f.score === null ? 'Set impact and effort' : 'score' })]),
					element('dl', { class: 'fb-a-reach' }, [
						fact('Reach', String(f.reach)),
						fact(f.source === 'owner' ? 'You, asking' : 'The reader who sent it', '1'),
						fact('Votes', String(f.votes)),
						f.merged_count ? fact('Repeats merged in', String(f.merged_count)) : null,
						f.page ? fact('Its page', `${pagePts} (${fmt.int(f.page_views)} views in 28 days)`) : null,
						f.value !== null ? fact('Value', String(f.value)) : null,
					]),
				]),
				fbScalePicker('Impact', 'impact', f.impact, (v) => quick({ impact: v }, 'Impact set.')),
				fbScalePicker('Confidence', 'confidence', f.confidence, (v) => quick({ confidence: v }, 'Confidence set.')),
				fbScalePicker('Effort', 'effort', f.effort, (v) => quick({ effort: v }, 'Effort set.')),
				element('p', { class: 'admin-hint', text: 'Score = reach × impact × confidence ÷ effort. Confidence counts as fairly sure until set.' }),
			]) : null,

			open ? section('Decide', [
				element('div', { class: 'admin-form' }, [
					fbReplyChips(replies, reply, status),
					element('label', {}, [element('span', { text: 'Reply from us (public)' }), reply]),
					element('div', { class: 'fb-a-pair' }, [
						element('label', {}, [element('span', { text: 'Where it stands' }), status]),
						element('label', { class: 'admin-check' }, [isPublic, element('span', { text: 'On the public board' })]),
						f.contact_email ? element('label', { class: 'admin-check' }, [tell, element('span', { text: 'Email the reader if it moves' })]) : null,
					]),
					element('div', {}, [element('span', { class: 'fb-a-scale-label', text: 'Tags' }), fbTagPicker(f.tags, (tags) => quick({ tags }, 'Tags saved.'))]),
					element('div', { class: 'admin-actions' }, [
						f.contact_email ? element('button', { type: 'button', class: 'admin-button', text: 'Preview the email', onclick: () => fbPreview(f.ref, status.value || f.status, reply.value, mail).catch((e) => mail.replaceChildren(notice(e.message))) }) : null,
					]),
					mail,
					element('p', { class: 'admin-hint', text: 'Published words are checked like a reader\'s: no long numbers or email addresses.' }),
					actions([{ label: 'Save', tone: 'primary', done: 'Saved.', run: () => fbSave(f.ref, { status: status.value || f.status, public: isPublic.checked, reply: reply.value, tell: tell.checked }) }], { onDone: redraw }),
				]),
			]) : null,

			open ? section('Roadmap', [
				element('div', { class: 'fb-a-pair' }, [
					element('label', {}, [element('span', { text: 'When' }), horizon]),
					element('label', {}, [element('span', { text: 'Target month (private)' }), target]),
				]),
				actions([{ label: 'Save roadmap', done: 'Roadmap saved.', run: () => fbSave(f.ref, { horizon: horizon.value, target: target.value, tell: tell.checked }) }], { onDone: redraw }),
			]) : null,

			open ? section(f.status === 'done' ? 'What shipped' : 'Ship it', [
				element('div', { class: 'admin-form' }, [
					element('label', {}, [element('span', { text: 'What shipped (public, on the board)' }), shipNote]),
					element('label', {}, [element('span', { text: 'Where' }), shipUrl]),
					actions([{ label: f.status === 'done' ? 'Save' : 'Mark it shipped', tone: f.status === 'done' ? '' : 'good', done: 'Shipped.', run: () => api('feedback', { body: { action: 'ship', ref: f.ref, note: shipNote.value, url: shipUrl.value, tell: tell.checked } }) }], { onDone: redraw }),
				]),
			]) : null,

			duplicates.length ? section('Possibly repeats', [list(duplicates, (x) => element('li', { class: 'fb-a-dupe' }, [
				element('a', { href: `#feedback=${x.ref}`, text: `${x.ref} · ${x.title}` }),
				element('small', { text: `${Math.round(x.likeness * 100)}% alike · ${fbStatus(x.status)}` }),
				element('button', { type: 'button', class: 'admin-button', text: 'Merge this into it', onclick: async () => { if (!window.confirm(`Merge ${f.ref} into ${x.ref}?`)) return; try { redraw(await api('feedback', { body: { action: 'merge', ref: f.ref, into: x.ref, tell: tell.checked } })); toast('Merged.', 'good'); } catch (e) { toast(e.message, 'error'); } } }),
			]), '')]) : null,

			merged.length ? section(`Repeats merged in (${merged.length})`, [list(merged, (m) => element('li', {}, [element('a', { class: 'admin-row', href: `#feedback=${m.ref}` }, [element('strong', { text: m.title }), element('span', { class: 'admin-row-meta', text: `${m.ref} · ${fbKind(m.kind)} · ${fbAge(m.created_at)} ago` })])]), '')]) : null,

			section('Related', [
				related.length ? list(related, (r) => element('li', { class: 'fb-a-dupe' }, [
					element('a', { href: `#feedback=${r.ref}`, text: `${r.ref} · ${r.title}` }),
					element('small', { text: fbStatus(r.status) }),
					element('button', { type: 'button', class: 'fb-a-link', text: 'Unlink', onclick: async () => { try { redraw(await api('feedback', { body: { action: 'unlink', ref: f.ref, other: r.ref } })); } catch (e) { toast(e.message, 'error'); } } }),
				]), '') : null,
				element('div', { class: 'fb-a-pair' }, [relate, element('button', { type: 'button', class: 'admin-button', text: 'Link', onclick: async () => { if (!relate.value) return; try { redraw(await api('feedback', { body: { action: 'link', ref: f.ref, other: relate.value } })); } catch (e) { toast(e.message, 'error'); } } })]),
				open && others.length ? element('details', { class: 'admin-fold' }, [
					element('summary', { text: 'Merge into another' }),
					element('p', { class: 'admin-hint', text: 'Its votes move to the other, it leaves the board, and the reader is told where it went.' }),
					into,
					actions([{ label: 'Merge', confirm: 'Merge this into the one chosen?', done: 'Merged.', run: () => { if (!into.value) throw new Error('Choose the item it repeats.'); return api('feedback', { body: { action: 'merge', ref: f.ref, into: into.value, tell: tell.checked } }); } }], { onDone: redraw }),
				]) : null,
			]),

			section('Activity', [
				element('div', { class: 'admin-form' }, [
					noteBox,
					actions([{ label: 'Add note', done: 'Note added.', run: () => api('feedback', { body: { action: 'note', ref: f.ref, text: noteBox.value } }) }], { onDone: redraw }),
				]),
				f.activity.length ? element('ol', { class: 'fb-a-thread' }, [...f.activity].reverse().map((a) => element('li', { 'data-type': a.type }, [
					element('span', { class: 'fb-a-thread-icon', 'aria-hidden': 'true', text: ICONS[a.type] || '·' }),
					element('div', {}, [element('p', { text: a.text }), element('small', { text: when(a.at) })]),
				]))) : empty('Nothing yet.'),
				f.note ? element('p', { class: 'admin-quote', text: `Earlier note: ${f.note}` }) : null,
			]),

			open ? section('Edit the words', [
				element('div', { class: 'admin-form' }, [
					element('label', {}, [element('span', { text: 'Kind' }), kind]),
					element('label', {}, [element('span', { text: 'Title' }), title]),
					element('label', {}, [element('span', { text: 'What it is' }), details]),
					actions([{ label: 'Save the words', done: 'Saved.', run: () => fbSave(f.ref, { kind: kind.value, title: title.value, details: details.value, tell: false }) }], { onDone: redraw }),
				]),
			]) : null,

			section('Remove', [
				actions([
					f.contact_email && { label: 'Erase their email', tone: 'bad', confirm: 'Erase the email on this feedback? This cannot be undone.', done: 'Erased.', run: () => api('feedback', { body: { action: 'erase', ref: f.ref } }) },
				], { onDone: redraw }),
				element('details', { class: 'admin-fold' }, [
					element('summary', { text: 'Delete it for good' }),
					element('p', { class: 'admin-hint', text: `Type ${f.ref} to delete it and its votes.` }),
					confirmBox,
					actions([{ label: 'Delete', tone: 'bad', done: 'Deleted.', run: () => api('feedback', { body: { action: 'delete', ref: f.ref, confirm: confirmBox.value } }) }], { onDone: redraw }),
				]),
			]),
		];
	};
	return draw(await api('feedback-item', { params: { ref } }));
}

// --- settings: the notice and lost and found ----------------------------------------------------------

// --- Nairobi Pulse: questions, and every count behind the map ------------------------------------

const PULSE_STATUS = { draft: 'Draft', live: 'Open', closed: 'Closed' };
const pulseChip = (status) => chip(PULSE_STATUS[status] || status, { draft: 'muted', live: 'good', closed: '' }[status] || '');
const sharePct = (n, total) => (total ? `${Math.round((n / total) * 100)}%` : '');

// The bank's filters, kept while the admin moves about.
const pulseState = { show: '', topic: '', q: '' };

/**
 * An On/Off switch: a button with role="switch", so a screen reader says
 * which it is, and the word beside it so nobody reads state from colour.
 * `key` lets the view find it again after a redraw and put focus back.
 */
function onOff(on, label, key, flip) {
	const button = element('button', { type: 'button', role: 'switch', class: 'aa-switch', 'aria-checked': String(on), 'aria-label': label, 'data-switch': key }, [
		element('span', { class: 'aa-switch-track', 'aria-hidden': 'true' }, [element('span', { class: 'aa-switch-knob' })]),
		element('span', { class: 'aa-switch-text', 'aria-hidden': 'true', text: on ? 'On' : 'Off' }),
	]);
	if (flip) button.addEventListener('click', () => flip(button));
	else button.disabled = true;
	return button;
}

const rowError = () => element('p', { class: 'admin-notice is-error pulse-row-error', role: 'alert', hidden: '' });

const PULSE_DONE = {
	on: 'On - it is on /pulse now.',
	open: 'On - it is on /pulse now.',
	reopen: 'On again - its count carries on from where it stopped.',
	close: 'Off - closed, and its result is final.',
	off: 'Off - nobody had voted, so it is waiting again.',
};

/** Switch a question or a bank entry, then redraw with the answer. */
async function pulseFlip(button, body, { votes = 0 } = {}) {
	const on = button.getAttribute('aria-checked') !== 'true';
	if (!on && votes && !window.confirm(`Switch this off? ${fmt.int(votes)} ${votes === 1 ? 'person has' : 'people have'} voted, so it closes and its result becomes final. You can switch it on again.`)) return;
	const error = button.closest('li')?.querySelector('.pulse-row-error');
	if (error) error.hidden = true;
	button.disabled = true;
	button.setAttribute('aria-busy', 'true');
	try {
		const data = await api('pulse', { body: { action: 'toggle', on, ...body } });
		toast(PULSE_DONE[data.toggled.action] || 'Nothing to change.', data.toggled.action ? 'good' : 'info');
		drawPulse(data, button.dataset.switch);
		refreshBadges();
	} catch (err) {
		button.disabled = false;
		button.removeAttribute('aria-busy');
		if (err.code !== 'auth' && error) { error.textContent = err.message; error.hidden = false; }
	}
}

function pulseRow(q) {
	const meta = [
		`${fmt.int(q.votes)} votes`,
		q.coverage && q.status === 'live' ? `${q.coverage.shown} of 17 constituencies on the map` : null,
		q.status === 'live' && q.closes_at ? `closes ${day(q.closes_at)}` : null,
		q.status === 'closed' ? `closed ${day(q.closed_at || q.closes_at)}` : null,
		q.featured ? 'featured' : null,
	].filter(Boolean).join(' · ');
	// A closed question whose votes are gone cannot take more; one from the
	// bank can, as a new question.
	const stuck = q.status === 'closed' && q.votes_deleted && !q.bank_key;
	return element('li', { class: 'pulse-switch-row' }, [
		onOff(q.status === 'live', q.text, `id:${q.id}`, stuck ? null : (b) => pulseFlip(b, { id: q.id }, { votes: q.status === 'live' ? q.votes : 0 })),
		element('a', { class: 'admin-row', href: `#question=${q.id}` }, [
			element('span', { class: 'admin-row-top' }, [pulseChip(q.status), element('span', { class: 'admin-ref', text: q.ref }), q.bank_key ? chip('Bank', 'muted') : null]),
			element('strong', { text: q.text }),
			element('span', { class: 'admin-row-meta', text: meta }),
		]),
		rowError(),
	]);
}

function pulseBankRow(entry, vocab) {
	const preset = vocab.presets.find((p) => p.id === entry.preset);
	const answers = (entry.options || preset?.options.map((o) => o.label) || []).join(' · ');
	const state = {
		live: `On · ${fmt.int(entry.votes)} votes`,
		closed: `Closed · ${fmt.int(entry.votes)} votes`,
		draft: 'Off · waiting',
	}[entry.status] || 'Never asked';
	const body = [
		element('span', { class: 'admin-row-top' }, [
			chip(vocab.topics.find((t) => t.id === entry.topic)?.label || entry.topic, entry.on ? 'good' : ''),
			element('span', { class: 'admin-ref', text: entry.ref ? `${entry.ref} · ${state}` : state }),
		]),
		element('strong', { text: entry.text }),
		element('span', { class: 'admin-row-meta', text: answers }),
	];
	return element('li', { class: 'pulse-switch-row' }, [
		onOff(entry.on, entry.text, `key:${entry.key}`, (b) => pulseFlip(b, { key: entry.key }, { votes: entry.on ? entry.votes : 0 })),
		entry.id ? element('a', { class: 'admin-row', href: `#question=${entry.id}` }, body) : element('div', { class: 'admin-row' }, body),
		rowError(),
	]);
}

/** Put the view back with fresh data, keeping the switch just pressed under the finger. */
function drawPulse(data, focusKey) {
	if (mainTab !== 'pulse') return;
	const find = () => (focusKey ? view.querySelector(`[data-switch="${CSS.escape(focusKey)}"]`) : null);
	const before = find()?.getBoundingClientRect().top;
	view.replaceChildren(...pulseView(data));
	const button = find();
	if (!button) return;
	if (before !== undefined) window.scrollBy({ top: button.getBoundingClientRect().top - before, behavior: 'instant' });
	button.focus({ preventScroll: true });
}

function pulseView(data) {
	const { settings: s, vocab } = data;
	const by = (status) => data.questions.filter((q) => q.status === status);
	const live = by('live');

	// Voting itself, for every question at once: the same pause as Settings.
	const masterError = element('div', { 'aria-live': 'polite' });
	const saveSettings = async (patch, done) => {
		const next = { paused: s.paused, message: s.message, limits: { ...s.limits }, ...patch };
		await api('settings', { body: { what: 'pulse', pulse: next } });
		toast(done, 'good');
		// The settings are cached for a minute by whichever function answers
		// next, so the view takes what was saved rather than asking again.
		Object.assign(s, next, { cap: next.limits.maxLive || s.defaults.maxLive });
	};
	const master = onOff(!s.paused, 'Voting on /pulse', 'voting', async (button) => {
		const on = button.getAttribute('aria-checked') !== 'true';
		if (!on && !window.confirm('Pause voting? Nobody can check where they are or vote until you switch it back on. The results stay up.')) return;
		button.disabled = true;
		try {
			await saveSettings({ paused: !on }, on ? 'Voting is on.' : 'Voting is paused. /pulse says so within a minute.');
			drawPulse(data, 'voting');
		} catch (error) {
			button.disabled = false;
			if (error.code !== 'auth') masterError.replaceChildren(notice(error.message));
		}
	});
	const cap = element('input', { type: 'number', min: '1', max: '100', step: '1', inputmode: 'numeric', 'aria-label': 'Questions open at once, at most' });
	cap.value = String(s.cap);
	const saveCap = element('button', {
		type: 'button', class: 'admin-button', text: 'Save',
		onclick: async () => {
			const n = Number(cap.value);
			if (!Number.isInteger(n) || n < 1 || n > 100) { masterError.replaceChildren(notice('Give a whole number from 1 to 100.')); return; }
			saveCap.disabled = true;
			try {
				await saveSettings({ limits: { ...s.limits, maxLive: n } }, `Up to ${n} open at once.`);
				drawPulse(data);
			} catch (error) {
				saveCap.disabled = false;
				if (error.code !== 'auth') masterError.replaceChildren(notice(error.message));
			}
		},
	});

	const top = section('', [
		element('div', { class: `pulse-master${s.paused ? ' is-paused' : ''}` }, [
			element('div', {}, [
				element('strong', { text: s.paused ? 'Voting is paused' : 'Voting is on' }),
				element('p', { class: 'admin-hint', text: s.paused
					? `Nobody can vote. /pulse shows the results and says: "${s.message || 'Voting is paused for a short while.'}"`
					: 'Anyone in Nairobi can check where they are and vote on the questions switched on below.' }),
			]),
			master,
		]),
		element('div', { class: 'pulse-cap' }, [
			element('label', {}, [element('span', { text: 'Open at once, at most' }), cap]),
			saveCap,
			element('p', { class: 'admin-hint', text: `${live.length} open now; ${s.defaults.maxLive} is the default. A constituency's answers reach the map at ${vocab.min} votes, so the more that are open, the slower any one of them fills it.` }),
		]),
		masterError,
		element('div', { class: 'admin-actions' }, [
			element('a', { class: 'admin-button is-primary', href: '#question=new', text: 'Write a question' }),
			element('a', { class: 'admin-button', href: '/pulse', target: '_blank', rel: 'noopener', text: 'Open the public page' }),
		]),
	]);

	// Asking readers on every page (pulse-prompt.mjs): whether, whom, and when.
	const pr = { ...s.prompt };
	const askError = element('div', { 'aria-live': 'polite' });
	const savePrompt = async (patch, done) => {
		const next = { ...pr, ...patch };
		await saveSettings({ prompt: next }, done);
		Object.assign(pr, next);
		s.prompt = { ...pr };
	};
	const asking = onOff(pr.on, 'Ask readers across the site', 'asking', async (button) => {
		const on = button.getAttribute('aria-checked') !== 'true';
		button.disabled = true;
		try {
			await savePrompt({ on }, on ? 'Readers will be asked again.' : 'Readers will not be asked. /pulse still works.');
			drawPulse(data, 'asking');
		} catch (error) {
			button.disabled = false;
			if (error.code !== 'auth') askError.replaceChildren(notice(error.message));
		}
	});
	const audience = element('select', { 'aria-label': 'Who is asked' }, s.defaults.prompt.audiences.map((a) => element('option', { value: a.id, text: a.label })));
	audience.value = pr.audience;
	const number = (key, label) => {
		const [min, max] = s.defaults.prompt.bounds[key];
		const input = element('input', { type: 'number', min: String(min), max: String(max), step: '1', inputmode: 'numeric' });
		input.value = String(pr[key]);
		return [key, label, input, min, max];
	};
	const numbers = [number('delay', 'First question after (seconds of reading)'), number('again', 'Next one after (seconds more)'), number('perVisit', 'At most, a visit')];
	const leave = element('input', { type: 'checkbox' });
	leave.checked = pr.leave;
	const saveAsk = element('button', {
		type: 'button', class: 'admin-button is-primary', text: 'Save',
		onclick: async () => {
			const patch = { audience: audience.value, leave: leave.checked };
			for (const [key, label, input, min, max] of numbers) {
				const n = Number(input.value);
				if (!Number.isInteger(n) || n < min || n > max) { askError.replaceChildren(notice(`${label}: a whole number from ${min} to ${max}.`)); return; }
				patch[key] = n;
			}
			saveAsk.disabled = true;
			try {
				await savePrompt(patch, 'Saved. Readers already told when to be asked pick it up within six hours.');
				askError.replaceChildren();
			} catch (error) {
				if (error.code !== 'auth') askError.replaceChildren(notice(error.message));
			} finally {
				saveAsk.disabled = false;
			}
		},
	});
	const askSection = section('Asking readers', [
		element('div', { class: `pulse-master${pr.on ? '' : ' is-paused'}` }, [
			element('div', {}, [
				element('strong', { text: pr.on ? 'Readers are being asked' : 'Readers are not being asked' }),
				element('p', { class: 'admin-hint', text: 'A question at a time, on any page of the site: after a while of reading, again a while later, and as someone leaves. Their first answer asks for the phone\'s location once; after that each one is a tap.' }),
			]),
			asking,
		]),
		element('div', { class: 'admin-form pulse-ask-form' }, [
			element('label', {}, [element('span', { text: 'Who is asked' }), audience]),
			element('div', { class: 'admin-limits' }, numbers.map(([, label, input]) => element('label', {}, [element('span', { text: label }), input]))),
			element('label', { class: 'admin-check' }, [leave, element('span', { text: 'Also ask as someone leaves: the pointer heading for the tabs on a computer, and the back gesture on a phone - once a visit, and the next back always leaves' })]),
			element('div', { class: 'admin-actions' }, [
				saveAsk,
				element('a', { class: 'admin-button', href: '/?pulse=ask', target: '_blank', rel: 'noopener', text: 'See the card' }),
			]),
			element('p', { class: 'admin-hint', text: 'Who is asked is decided from what the host says about each connection: "Nairobi" is the region, the town or the position it gives. That is a guess, good enough for choosing whom to ask - a vote still needs the phone\'s own position, so nobody outside Nairobi can add one. "See the card" opens it on the home page whoever and wherever you are.' }),
			askError,
		]),
	]);

	// The bank: a hundred questions, filtered here without asking the server.
	const results = element('div', { 'aria-live': 'polite' });
	const counts = { '': data.bank.length, on: data.bank.filter((e) => e.on).length };
	counts.off = counts[''] - counts.on;
	const drawBank = () => {
		const words = pulseState.q.toLowerCase();
		const shown = data.bank.filter((e) => (!pulseState.show || (pulseState.show === 'on') === e.on)
			&& (!pulseState.topic || e.topic === pulseState.topic)
			&& (!words || `${e.text} ${e.context} ${(e.options || []).join(' ')}`.toLowerCase().includes(words)));
		results.replaceChildren(
			element('p', { class: 'admin-hint', text: shown.length === data.bank.length ? `All ${shown.length}.` : `${shown.length} of ${data.bank.length}.` }),
			shown.length ? element('ul', { class: 'admin-list' }, shown.map((e) => pulseBankRow(e, vocab))) : empty('Nothing matches.'),
		);
	};
	const search = element('input', { type: 'search', placeholder: 'Words in a question', 'aria-label': 'Search the question bank' });
	search.value = pulseState.q;
	search.addEventListener('input', () => { pulseState.q = search.value.trim(); drawBank(); });
	drawBank();
	const bankSection = section(`Question bank · ${counts.on} on`, [
		element('p', { class: 'admin-hint', text: 'Ready to ask. Switch one on and it is on /pulse at once. Switch it off and it closes with its result final - or, if nobody has voted, goes back to waiting. Switched on again, a closed question carries on counting.' }),
		element('div', { class: 'admin-filters' }, [
			segmented([['', `All ${counts['']}`], ['on', `On ${counts.on}`], ['off', `Off ${counts.off}`]], pulseState.show, (v) => { pulseState.show = v; drawBank(); }, 'Show'),
			element('div', { class: 'admin-filter-pair' }, [
				search,
				selectBox('Topic', vocab.topics.map((t) => [t.id, t.label]), pulseState.topic, (v) => { pulseState.topic = v; drawBank(); }, 'Every topic'),
			]),
		]),
		results,
	]);

	const own = by('draft').filter((q) => !q.bank_key);
	return [
		top,
		askSection,
		section(`Open now · ${live.length} of ${s.cap}`, list(live, pulseRow, 'Nothing is open. Switch a question on from the bank, or write one.'), { 'data-pulse-open': '' }),
		bankSection,
		own.length ? section('Your drafts', list(own, pulseRow, '')) : null,
		section('Closed', list(by('closed'), pulseRow, 'Nothing has closed yet.')),
	];
}

async function showPulse() {
	return pulseView(await api('pulse'));
}

/**
 * The question editor: the words, a topic, the answers and their kind, a
 * closing day. Once people have voted, the answers' shape is locked and only
 * their words can change - the server holds that rule; this only says so.
 */
function pulseEditor(vocab, current, { locked = false, buttons }) {
	const q = current || { text: '', context: '', topic: '', kind: 'choice', options: [{ label: 'Yes' }, { label: 'No' }], closes_at: '', featured: false };
	const text = element('textarea', { rows: '2', maxlength: String(vocab.limits.questionMax), 'data-clarity-mask': 'true' });
	text.value = q.text;
	const counter = element('small', { class: 'admin-hint' });
	const count = () => { counter.textContent = `${text.value.length} of ${vocab.limits.questionMax}. Ask one thing, in plain words, that anyone in Nairobi could answer.`; };
	text.addEventListener('input', count);
	count();
	const context = element('textarea', { rows: '2', maxlength: String(vocab.limits.contextMax), 'data-clarity-mask': 'true' });
	context.value = q.context || '';
	const topic = selectBox('Topic', vocab.topics.map((t) => [t.id, t.label]), q.topic, () => {}, 'Pick a topic');
	const closes = element('input', { type: 'date' });
	closes.value = q.closes_at || '';
	const featured = element('input', { type: 'checkbox' });
	featured.checked = Boolean(q.featured);

	let kind = q.kind;
	const rows = element('ol', { class: 'pulse-answers' });
	const addRow = (o = { label: '' }) => {
		const label = element('input', { type: 'text', maxlength: String(vocab.limits.optionMax), placeholder: 'An answer', 'data-clarity-mask': 'true', 'aria-label': 'Answer' });
		label.value = o.label || '';
		const value = element('input', { type: 'number', min: '-3', max: '3', step: '1', 'aria-label': 'Its place on the scale', title: 'From -3 (bad) to 3 (good)' });
		value.value = o.value ?? '';
		value.hidden = kind !== 'scale';
		if (locked) value.disabled = true;
		const remove = element('button', { type: 'button', class: 'admin-button is-small', text: 'Remove', onclick: () => { row.remove(); sync(); } });
		remove.hidden = locked;
		const row = element('li', { class: 'pulse-answer' }, [label, value, remove]);
		rows.append(row);
		sync();
	};
	const add = element('button', { type: 'button', class: 'admin-button is-small', text: 'Add an answer', onclick: () => addRow() });
	const sync = () => {
		add.hidden = locked || rows.children.length >= vocab.limits.maxOptions;
		for (const r of rows.children) r.querySelector('input[type="number"]').hidden = kind !== 'scale';
	};
	const fill = (options) => { rows.replaceChildren(); for (const o of options) addRow(o); };
	fill(q.options);

	const kindPick = segmented([['choice', 'Choices'], ['scale', 'A scale']], kind, (k) => { kind = k; sync(); }, 'Kind of answers');
	const presets = selectBox('Start from', vocab.presets.map((p) => [p.id, p.label]), '', (id) => {
		const preset = vocab.presets.find((p) => p.id === id);
		if (!preset) return;
		kind = preset.kind;
		for (const b of kindPick.children) b.setAttribute('aria-pressed', String(b.textContent === (kind === 'scale' ? 'A scale' : 'Choices')));
		fill(preset.options);
	}, 'Answers from a preset…');

	const collect = () => ({
		text: text.value,
		context: context.value,
		topic: topic.value,
		kind,
		options: [...rows.children].map((r) => ({ label: r.querySelector('input[type="text"]').value, value: r.querySelector('input[type="number"]').value === '' ? undefined : Number(r.querySelector('input[type="number"]').value) })),
		closes_at: closes.value,
		featured: featured.checked,
	});

	const status = element('div', { 'aria-live': 'polite' });
	const form = element('form', { class: 'admin-form pulse-editor', onsubmit: (event) => event.preventDefault() }, [
		element('label', {}, [element('span', { text: 'The question' }), text, counter]),
		element('label', {}, [element('span', { text: 'A line under it (optional)' }), context, element('small', { class: 'admin-hint', text: 'Context a voter needs - never an argument for one answer.' })]),
		element('div', { class: 'admin-filter-pair' }, [
			element('label', {}, [element('span', { text: 'Topic' }), topic]),
			element('label', {}, [element('span', { text: 'Closes on (optional)' }), closes]),
		]),
		element('fieldset', { class: 'pulse-answers-set' }, [
			element('legend', { text: 'The answers' }),
			locked
				? element('p', { class: 'admin-hint', text: 'People have voted on this, so its answers can be reworded but not added, removed or reordered.' })
				: element('div', { class: 'admin-filter-pair' }, [kindPick, presets]),
			element('p', { class: 'admin-hint', text: 'On a scale, give each answer a number from -3 to 3: the map colours good answers green and bad ones laterite, and works out each constituency\'s mood.' }),
			rows,
			add,
		]),
		element('label', { class: 'admin-check' }, [featured, element('span', { text: 'Feature it first on the page' })]),
		element('div', { class: 'admin-actions' }, buttons.map((b) => element('button', {
			type: 'button',
			class: `admin-button${b.primary ? ' is-primary' : ''}`,
			text: b.label,
			onclick: async (event) => {
				const button = event.currentTarget;
				button.disabled = true;
				status.replaceChildren(notice('Saving…', 'info'));
				try {
					await b.run(collect());
					status.replaceChildren();
				} catch (error) {
					if (error.code !== 'auth') status.replaceChildren(notice(error.message));
				} finally {
					button.disabled = false;
				}
			},
		}))),
		status,
	]);
	return { form, fillFrom: (s) => {
		text.value = s.text; count();
		context.value = s.context || '';
		topic.value = s.topic;
		const preset = vocab.presets.find((p) => p.id === s.preset);
		kind = preset?.kind || 'choice';
		for (const b of kindPick.children) b.setAttribute('aria-pressed', String(b.textContent === (kind === 'scale' ? 'A scale' : 'Choices')));
		fill(s.options ? s.options.map((label) => ({ label })) : preset.options);
		text.focus();
	} };
}

async function showPulseQuestion(id) {
	if (id === 'new') {
		const { vocab, bank } = await api('pulse');
		// Started from the bank, the question remembers its entry, so that
		// entry's switch finds it rather than asking it a second time.
		let bankKey = null;
		const create = (status) => async (question) => {
			const saved = await api('pulse', { body: { action: 'create', status, question, bank_key: bankKey } });
			toast(status === 'live' ? 'Open - it is on /pulse now.' : 'Saved as a draft.', 'good');
			drawMain('pulse');
			location.hash = `question=${saved.question.id}`;
		};
		const editor = pulseEditor(vocab, null, { buttons: [{ label: 'Save as a draft', run: create('draft') }, { label: 'Save and open', primary: true, run: create('live') }] });
		const ideas = bank.filter((e) => !e.status);
		const ideaList = element('ul', { class: 'pulse-starters' });
		const drawIdeas = (topic) => ideaList.replaceChildren(...ideas.filter((e) => !topic || e.topic === topic).map((e) => element('li', {}, [
			element('button', { type: 'button', class: 'pulse-starter', onclick: () => { bankKey = e.key; editor.fillFrom(e); } }, [
				element('strong', { text: e.text }),
				element('span', { text: vocab.topics.find((t) => t.id === e.topic)?.label || '' }),
			]),
		])));
		drawIdeas('');
		return [
			section('Start from the bank', [
				element('p', { class: 'admin-hint', text: `${ideas.length} questions in the bank have never been asked. Start from one and change anything - or switch one straight on from the Pulse page. Questions that work are about everyday Nairobi, answerable by anyone, and likely to differ from one district to the next.` }),
				selectBox('Topic', vocab.topics.map((t) => [t.id, t.label]), '', drawIdeas, 'Every topic'),
				ideaList,
			]),
			section('The question', editor.form),
		];
	}

	const data = await api('pulse-question', { params: { id } });
	const q = data.question;
	const results = data.results;
	const refresh = (answer) => { drawMain('pulse'); if (answer?.question) openDetail('question', answer.question.id); };
	const run = (action, extra = {}) => () => api('pulse', { body: { action, id: q.id, ...extra } });

	const confirmDelete = element('input', { type: 'text', placeholder: q.ref, 'aria-label': `Type ${q.ref} to delete it`, 'data-clarity-mask': 'true' });
	const summary = section('', [
		element('p', { class: 'admin-row-top' }, [pulseChip(q.status), element('span', { class: 'admin-ref', text: q.ref }), q.featured ? chip('Featured', 'good') : null]),
		element('h3', { class: 'pulse-admin-text', text: q.text }),
		q.context ? element('p', { class: 'admin-hint', text: q.context }) : null,
		element('dl', { class: 'admin-facts' }, [
			fact('Votes', fmt.int(q.votes)),
			q.coverage ? fact('Constituencies voting', `${q.coverage.voting} of 17`) : null,
			q.coverage ? fact(`On the map (${data.vocab.min}+ votes)`, `${q.coverage.shown} of 29`) : null,
			q.bank_key ? fact('From', 'The question bank') : null,
			q.opened_at ? fact('Opened', when(q.opened_at)) : null,
			q.closes_at ? fact('Closes', day(q.closes_at)) : null,
			q.closed_at ? fact('Closed', when(q.closed_at)) : null,
			fact('Votes changed', fmt.int(data.changed)),
		]),
		q.status !== 'draft' ? element('p', {}, [element('a', { href: `/pulse#q=${q.id}`, target: '_blank', rel: 'noopener', text: 'See it on /pulse' })]) : null,
		actions([
			q.status === 'draft' ? { label: 'Open it', tone: 'primary', run: run('open'), done: 'Open - it is on /pulse now.' } : null,
			q.status === 'live' ? { label: 'Close it', run: run('close'), confirm: 'Close voting on this question? Its result becomes final.', done: 'Closed. The result is final.' } : null,
			q.status === 'closed' && !data.votes_deleted ? { label: 'Reopen it', run: run('reopen'), done: 'Reopened.' } : null,
			q.status !== 'draft' ? { label: q.featured ? 'Stop featuring it' : 'Feature it first', run: run('feature', { featured: !q.featured }) } : null,
			q.votes && !data.votes_deleted ? { label: 'Recount from the votes', run: run('recount'), done: 'Recounted.' } : null,
		], { onDone: refresh }),
		data.votes_deleted ? element('p', { class: 'admin-hint', text: 'Its individual votes were deleted a month after it closed. The totals here are all there is.' }) : null,
	]);

	const options = q.options.map((o) => ({ ...o, count: results.options.find((x) => x.id === o.id)?.count || 0 }));
	const counts = section('Nairobi as a whole', [
		barList(options.map((o) => ({ label: o.label, value: o.count, sub: sharePct(o.count, results.total) })), { empty: 'No votes yet.' }),
		data.days.length > 1 ? lineChart({ dates: data.days.map((d) => d.date), series: [{ name: 'Votes cast', values: data.days.map((d) => d.votes), tone: 'a' }], label: 'Votes by day' }) : null,
	]);

	const columns = [
		{ label: 'Constituency', value: (d) => d.name },
		{ label: 'Votes', value: (d) => d.total, numeric: true },
		...q.options.map((o) => ({ label: o.label, value: (d) => d.counts[o.id], numeric: true })),
		{ label: 'Public', value: (d) => (d.total >= data.vocab.min ? 'Yes' : d.total ? `${data.vocab.min - d.total} more` : '') },
	];
	const districts = section('Every constituency', [
		element('p', { class: 'admin-hint', text: `Every count, including constituencies under ${data.vocab.min} votes that the public map hatches. A constituency that jumps overnight is worth a second look.` }),
		table(columns, data.districts.filter((d) => d.total), { filename: `pulse-${q.ref}`, empty: 'No votes yet.' }),
	]);

	const editor = pulseEditor(data.vocab, q.raw, {
		locked: q.votes > 0,
		buttons: [{ label: 'Save changes', primary: true, run: async (question) => {
			const answer = await api('pulse', { body: { action: 'update', id: q.id, question } });
			toast('Saved.', 'good');
			refresh(answer);
		} }],
	});

	const danger = section('Delete it', [
		element('p', { class: 'admin-hint', text: 'Deletes the question, its votes and its counts, for good. Closing it is almost always what you want.' }),
		element('div', { class: 'admin-form' }, [
			element('label', {}, [element('span', { text: `Type ${q.ref} to confirm` }), confirmDelete]),
			actions([{ label: 'Delete for good', tone: 'bad', run: () => api('pulse', { body: { action: 'delete', id: q.id, confirm: confirmDelete.value } }), done: 'Deleted.' }], {
				onDone: () => { drawMain('pulse'); location.hash = 'pulse'; },
			}),
		]),
	]);

	// A draft has nothing to count yet.
	return [summary, q.status === 'draft' ? null : counts, q.status === 'draft' ? null : districts, section('Edit', editor.form), danger];
}

// --- the newsletter ------------------------------------------------------------------------------------
//
// The list, issues and sending, from /api/admin's news routes. The admin sees
// addresses in full: the list is the owner's, and finding, helping or erasing
// one person is the job. Sending runs here, a batch at a time, for as long as
// the issue's drawer is open; close it and the issue waits, and opening it
// again carries on from where it stopped.

const NEWS_STATUS = { subscribed: 'Subscribed', pending: 'Waiting to confirm', unsubscribed: 'Left', bounced: 'Bounced', complained: 'Marked as spam' };
const newsChip = (status) => chip(NEWS_STATUS[status] || status, { subscribed: 'good', pending: 'warn', unsubscribed: 'muted', bounced: 'bad', complained: 'bad' }[status] || '');
const CAMPAIGN_STATUS = { draft: 'Draft', sending: 'Sending', stopped: 'Stopped', sent: 'Sent' };
const campaignChip = (status) => chip(CAMPAIGN_STATUS[status] || status, { draft: 'muted', sending: 'warn', stopped: 'bad', sent: 'good' }[status] || '');
const sourceLabel = (s) => ({ home: 'Home page', other: 'Elsewhere', admin: 'Added in the admin', import: 'Imported' }[s] || `/${s}`);
let newsStatus = 'subscribed';

function newsSetup(setup) {
	const rows = [
		[setup.sending, 'Sending', setup.sending ? `From ${setup.from}` : 'Set RESEND_API_KEY and NEWSLETTER_FROM in Vercel. The sender must be on a domain verified in Resend.'],
		[setup.webhook, 'Bounces and complaints', setup.webhook ? 'Resend reports them, and they come off the list' : 'In Resend, add a webhook to https://www.allaboutnairobi.com/api/news?r=webhook for email.bounced, email.complained and email.delivered, and set its signing secret as RESEND_WEBHOOK_SECRET.'],
		[setup.secret, 'Its own signing secret', setup.secret ? 'NEWSLETTER_SECRET is set' : 'Set NEWSLETTER_SECRET once and never change it: it signs every unsubscribe link already sent. Until then the admin session secret signs them.'],
		[setup.live, 'The form on the site', setup.live ? 'NEWSLETTER_LIVE is on: sign-ups come here' : 'NEWSLETTER_LIVE=1 in Vercel, then redeploy, points the site\'s form at this list.'],
	];
	if (rows.every(([ok]) => ok)) return null;
	return section('Setting it up', [
		element('ul', { class: 'admin-checks' }, rows.map(([ok, label, text]) => element('li', { class: ok ? 'is-on' : 'is-off' }, [
			element('span', { 'aria-hidden': 'true', text: ok ? '✓' : '✗' }),
			element('span', {}, [element('strong', { text: label }), ` - ${text}`]),
		]))),
	]);
}

function campaignRow(c) {
	return element('li', {}, [
		element('a', { class: 'admin-row', href: `#campaign=${c.id}` }, [
			element('span', { class: 'admin-row-top' }, [campaignChip(c.status), c.format === 'issue' && c.issue ? element('span', { class: 'admin-ref', text: 'From the archive' }) : null]),
			element('strong', { text: c.subject }),
			element('span', { class: 'admin-row-meta', text: [
				c.status === 'draft' ? `written ${when(c.created_at)}` : `${fmt.int(c.sent)} of ${fmt.int(c.total)} sent`,
				c.delivered ? `${fmt.int(c.delivered)} delivered` : '',
				c.bounced ? `${fmt.int(c.bounced)} bounced` : '',
				c.finished_at ? `finished ${when(c.finished_at)}` : '',
			].filter(Boolean).join(' · ') }),
		]),
	]);
}

function subscriberRow(s) {
	return element('li', {}, [
		element('a', { class: 'admin-row', href: `#subscriber=${s.id}` }, [
			element('span', { class: 'admin-row-top' }, [newsChip(s.status), ...(s.tags || []).map((t) => element('span', { class: 'admin-ref', text: t }))]),
			element('strong', { text: s.email, 'data-clarity-mask': 'true' }),
			element('span', { class: 'admin-row-meta', text: [sourceLabel(s.source), `joined ${day(s.created_at)}`, s.unsub_reason ? `left: ${s.unsub_reason}` : ''].filter(Boolean).join(' · ') }),
		]),
	]);
}

function download(name, text, type = 'text/csv') {
	const url = URL.createObjectURL(new Blob([text], { type }));
	const a = element('a', { href: url, download: name });
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function newsSubscribers(counts) {
	const results = element('div', { 'aria-live': 'polite' });
	const more = element('button', { type: 'button', class: 'admin-button', hidden: '', text: 'Show more' });
	let next = null;
	const load = async (append = false) => {
		try {
			const d = await api('news-subscribers', { params: { status: newsStatus, ...(append && next ? { after: next } : {}) } });
			next = d.next;
			const rows = d.rows.map(subscriberRow);
			if (append) results.querySelector('ul')?.append(...rows);
			else results.replaceChildren(d.rows.length ? element('ul', { class: 'admin-list' }, rows) : empty(d.searched ? 'Nobody with that address.' : 'Nobody here.'));
			more.hidden = !next;
		} catch (error) {
			if (error.code !== 'auth') results.replaceChildren(notice(error.message));
		}
	};
	more.addEventListener('click', () => load(true));
	const search = element('input', { type: 'search', placeholder: 'An exact address', 'aria-label': 'Find a subscriber by address', 'data-clarity-mask': 'true' });
	search.addEventListener('keydown', async (event) => {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		if (!search.value.trim()) return load();
		try {
			const d = await api('news-subscribers', { params: { email: search.value.trim() } });
			results.replaceChildren(d.rows.length ? element('ul', { class: 'admin-list' }, d.rows.map(subscriberRow)) : empty('Nobody with that address.'));
			more.hidden = true;
		} catch (error) {
			if (error.code !== 'auth') results.replaceChildren(notice(error.message));
		}
	});
	const exporter = element('button', {
		type: 'button', class: 'admin-button', text: 'Download as CSV',
		onclick: async (event) => {
			const button = event.currentTarget;
			button.disabled = true;
			try {
				const d = await api('news-export', { params: { status: newsStatus } });
				download(`newsletter-${d.status}-${new Date().toISOString().slice(0, 10)}.csv`, d.csv);
				toast(`${fmt.int(d.count)} addresses downloaded.`, 'good');
			} catch (error) {
				if (error.code !== 'auth') toast(error.message, 'error');
			} finally {
				button.disabled = false;
			}
		},
	});
	load();
	return section('Subscribers', [
		element('div', { class: 'admin-filters' }, [
			segmented(Object.entries(NEWS_STATUS).map(([id, label]) => [id, `${label} · ${fmt.int(counts[id] || 0)}`]), newsStatus, (v) => { newsStatus = v; search.value = ''; load(); }, 'Which subscribers'),
			element('div', { class: 'admin-filter-pair' }, [search, exporter]),
		]),
		results,
		more,
		element('p', { class: 'admin-hint', text: 'Search takes a whole address and finds it at once. The download is everyone in the state chosen above, with when and how each joined - keep it somewhere private.' }),
	]);
}

function newsAdder(onDone) {
	const box = element('textarea', { rows: '5', placeholder: 'One address a line, or pasted from a spreadsheet', 'data-clarity-mask': 'true' });
	const consent = element('input', { type: 'text', maxlength: '300', placeholder: 'e.g. Subscribed through Buttondown before October 2026' });
	const tags = element('input', { type: 'text', maxlength: '120', placeholder: 'Optional: buttondown, launch' });
	let mode = 'confirm';
	const status = element('div', { 'aria-live': 'polite' });
	const button = element('button', { type: 'submit', class: 'admin-button is-primary', text: 'Add them' });
	const form = element('form', { class: 'admin-form' }, [
		element('p', { class: 'admin-hint', text: 'Only people who asked for the newsletter. "Ask them to confirm" emails every address the same link a sign-up gets, and adds nobody who does not tap it. "Already agreed" adds them at once - for a list moved from another provider - and the note below is kept with each address as the record of how they agreed. Anyone who left, bounced or marked an issue as spam is skipped either way.' }),
		segmented([['confirm', 'Ask them to confirm'], ['subscribed', 'Already agreed']], mode, (v) => { mode = v; }, 'How they are added'),
		element('label', {}, [element('span', { text: 'Addresses' }), box]),
		element('label', {}, [element('span', { text: 'How they agreed' }), consent]),
		element('label', {}, [element('span', { text: 'Tags' }), tags]),
		element('div', { class: 'admin-actions' }, [button]),
		status,
	]);
	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		const all = box.value.split(/[\n\r,;\t ]+/).filter((x) => x.includes('@'));
		if (!all.length) return status.replaceChildren(notice('Paste at least one address.'));
		const size = mode === 'confirm' ? 25 : 500;
		const total = {};
		button.disabled = true;
		try {
			for (let i = 0; i < all.length; i += size) {
				status.replaceChildren(notice(`Adding ${fmt.int(Math.min(i + size, all.length))} of ${fmt.int(all.length)}…`, 'info'));
				const d = await api('news', { body: { action: 'add', mode, emails: all.slice(i, i + size).join('\n'), consent: consent.value, tags: tags.value, source: all.length > 1 ? 'import' : 'admin' } });
				for (const [k, n] of Object.entries(d.tally)) total[k] = (total[k] || 0) + n;
			}
			const said = {
				subscribed: 'added', pending: 'sent a confirmation', resent: 'sent another confirmation', confirmed: 'were waiting and are now added',
				existing: 'already on the list', waiting: 'had a confirmation in the last ten minutes', suppressed: 'skipped - they left, bounced or complained', invalid: 'not addresses',
			};
			status.replaceChildren(notice(Object.entries(total).filter(([, n]) => n).map(([k, n]) => `${fmt.int(n)} ${said[k] || k}`).join('; ') || 'Nothing to do.', 'good'));
			box.value = '';
			onDone?.();
		} catch (error) {
			if (error.code !== 'auth') status.replaceChildren(notice(error.message));
		} finally {
			button.disabled = false;
		}
	});
	return form;
}

function newsSettingsForm(settings) {
	const paused = element('input', { type: 'checkbox' });
	paused.checked = settings.paused;
	const message = element('input', { type: 'text', maxlength: '200', placeholder: 'Sign-ups are paused for a short while. Try again later.' });
	message.value = settings.message || '';
	const double = element('input', { type: 'checkbox' });
	double.checked = settings.doubleOptIn;
	const welcome = element('input', { type: 'checkbox' });
	welcome.checked = settings.welcome;
	const subject = element('input', { type: 'text', maxlength: '150' });
	subject.value = settings.welcomeSubject;
	const body = element('textarea', { rows: '6', maxlength: '5000' });
	body.value = settings.welcomeBody;
	const status = element('div', { 'aria-live': 'polite' });
	return element('div', { class: 'admin-form' }, [
		element('label', { class: 'admin-check' }, [paused, element('span', { text: 'Pause sign-ups' })]),
		element('label', {}, [element('span', { text: 'Message while paused' }), message]),
		element('label', { class: 'admin-check' }, [double, element('span', { text: 'Ask every new address to confirm (double opt-in)' })]),
		element('p', { class: 'admin-hint', text: 'Leave this on. Anyone can type anyone\'s address; confirming proves it is theirs, keeps fake and mistyped addresses off the list, and is what keeps the emails out of spam. An address that once left always has to confirm, whatever this says.' }),
		element('label', { class: 'admin-check' }, [welcome, element('span', { text: 'Send a welcome when someone joins' })]),
		element('label', {}, [element('span', { text: 'Welcome subject' }), subject]),
		element('label', {}, [element('span', { text: 'Welcome text (Markdown: ## headings, **bold**, [links](/guides), - lists)' }), body]),
		element('div', { class: 'admin-actions' }, [element('button', {
			type: 'button', class: 'admin-button is-primary', text: 'Save newsletter settings',
			onclick: async () => {
				try {
					await api('news', { body: { action: 'settings', settings: { paused: paused.checked, message: message.value, doubleOptIn: double.checked, welcome: welcome.checked, welcomeSubject: subject.value, welcomeBody: body.value } } });
					status.replaceChildren();
					toast('Saved. Live within a minute.', 'good');
				} catch (error) {
					if (error.code !== 'auth') status.replaceChildren(notice(error.message));
				}
			},
		})]),
		status,
	]);
}

async function showNewsletter() {
	const holder = element('div');
	const draw = async () => {
		const d = await api('news', { params: { days: String(rangeDays) } });
		const c = d.current;
		const p = d.previous;
		const left = (x) => (x.unsubscribed || 0) + (x.bounced || 0) + (x.complained || 0);
		const sources = Object.entries(c.sources || {}).sort((a, b) => b[1] - a[1]).map(([s, n]) => ({ label: sourceLabel(s), value: n }));
		const reasons = Object.entries(c.reasons || {}).sort((a, b) => b[1] - a[1]).map(([r, n]) => ({ label: d.reasons[r] || r, value: n }));
		holder.replaceChildren(...[
			newsSetup(d.setup),
			element('div', { class: 'kpis' }, [
				kpi('Subscribers', d.counts.subscribed || 0, { note: d.counts.pending ? `${fmt.int(d.counts.pending)} waiting to confirm` : 'confirmed, and getting every issue' }),
				kpi('Joined', c.confirmed || 0, { previous: p.confirmed || 0, spark: d.daily.map((x) => x.confirmed) }),
				kpi('Left', left(c), { previous: left(p), invert: true, spark: d.daily.map((x) => x.unsubscribed), note: (c.bounced || c.complained) ? `${fmt.int(c.bounced || 0)} bounced, ${fmt.int(c.complained || 0)} spam` : '' }),
				kpi('Growth', (c.confirmed || 0) - left(c), { previous: (p.confirmed || 0) - left(p), format: (n) => `${n > 0 ? '+' : ''}${fmt.int(n)}` }),
				kpi('Sign-ups', c.signups || 0, { previous: p.signups || 0, note: c.signups ? `${Math.round(((c.confirmed || 0) - (c.added || 0)) / c.signups * 100)}% went on to confirm` : 'from the form' }),
				kpi('Emails sent', c.sent || 0, { previous: p.sent || 0, note: 'issues only' }),
			]),
			section('Every day', lineChart({
				dates: d.daily.map((x) => x.date),
				series: [
					{ name: 'Joined', values: d.daily.map((x) => x.confirmed), tone: 'a' },
					{ name: 'Left', values: d.daily.map((x) => x.unsubscribed), tone: 'b' },
				],
				label: 'Subscribers joining and leaving by day',
			})),
			element('div', { class: 'admin-pair' }, [
				section('Where they signed up', [
					element('p', { class: 'admin-hint', text: 'The page the form was on, for everyone who confirmed in this period.' }),
					barList(sources, { empty: 'Nobody joined in this period.' }),
				]),
				section('Why they left', [
					element('p', { class: 'admin-hint', text: 'From the unsubscribe page, for those who said. A mail app\'s own Unsubscribe button gives no reason.' }),
					barList(reasons, { empty: 'Nobody gave a reason in this period.' }),
				]),
			]),
			section('Issues', [
				element('div', { class: 'admin-actions' }, [element('a', { class: 'admin-button is-primary', href: '#campaign=new', text: 'Write an issue' })]),
				list(d.campaigns, campaignRow, 'Nothing written yet. An issue can be written here, or taken from one already published at /newsletter.'),
			]),
			newsSubscribers(d.counts),
			section('Add subscribers', newsAdder(() => draw())),
			section('Settings', newsSettingsForm(d.settings)),
			element('p', { class: 'admin-hint', text: 'No email reports back whether it was opened or what was clicked: there is no tracking pixel and no link is rewritten, as /terms promises. Delivered, bounced and spam come from Resend\'s webhook.' }),
		].filter(Boolean));
	};
	await draw();
	return [element('div', { class: 'admin-toolbar' }, [rangePicker(() => draw())]), holder];
}

async function showSubscriber(id) {
	const draw = ({ subscriber: s }) => {
		const run = (op, extra = {}) => (note) => api('news', { body: { action: 'subscriber', op, id: s.id, note, ...extra } });
		const redraw = (next) => { panel.replaceChildren(...draw(next).filter(Boolean)); drawMain('newsletter'); };
		const tagBox = element('input', { type: 'text', maxlength: '120', placeholder: 'launch, buttondown' });
		tagBox.value = (s.tags || []).join(', ');
		const confirmBox = element('input', { type: 'text', placeholder: s.email, 'aria-label': `Type ${s.email} to confirm`, 'data-clarity-mask': 'true' });
		const deleteStatus = element('div', { 'aria-live': 'polite' });
		return [
			section('', [
				element('div', { class: 'admin-row-top' }, [newsChip(s.status), ...(s.tags || []).map((t) => element('span', { class: 'admin-ref', text: t }))]),
				element('h2', { class: 'admin-title', text: s.email, 'data-clarity-mask': 'true' }),
				element('dl', { class: 'admin-facts' }, [
					fact('Signed up from', sourceLabel(s.source)),
					fact('Joined', when(s.created_at)),
					fact('Confirmed', when(s.confirmed_at)),
					fact('Confirmation sent', when(s.confirm_sent_at)),
					fact('Left', when(s.unsubscribed_at)),
					fact('Why', s.unsub_reason),
					fact('How they agreed', s.consent),
				]),
			]),
			section('What happened', s.history.length ? element('ol', { class: 'admin-log' }, s.history.slice().reverse().map((h) => element('li', {}, [
				element('span', { class: 'admin-log-when', text: when(h.at) }),
				element('span', { text: `${h.what}${h.note ? ` - ${h.note}` : ''}` }),
			]))) : empty('Nothing recorded.')),
			section('Actions', [
				actions([
					s.status === 'pending' && { label: 'Send another confirmation', run: run('resend'), done: 'Sent.' },
					s.status === 'pending' && { label: 'Mark subscribed', run: (note) => {
						const how = window.prompt('How did they agree to be emailed? This is kept as the record.');
						return how ? api('news', { body: { action: 'subscriber', op: 'subscribe', id: s.id, consent: how, note } }) : null;
					} },
					(s.status === 'subscribed' || s.status === 'pending') && { label: 'Unsubscribe', tone: 'bad', confirm: 'Take this address off the list? It stays off until its owner subscribes again.', run: run('unsubscribe') },
				], { onDone: (next) => next && redraw(next) }),
				element('p', { class: 'admin-hint', text: 'Someone who left, bounced or complained can only come back by subscribing again themselves.' }),
			]),
			section('Tags', element('div', { class: 'admin-form' }, [
				element('label', {}, [element('span', { text: 'Tags, to send an issue to some of the list' }), tagBox]),
				actions([{ label: 'Save tags', run: () => api('news', { body: { action: 'subscriber', op: 'tags', id: s.id, tags: tagBox.value } }) }], { onDone: (next) => next && redraw(next) }),
			])),
			section('Erase for good', element('div', { class: 'admin-action-block' }, [
				element('p', { text: `Deletes the address and its history. Use it when someone asks to be forgotten; to stop emails, unsubscribe instead - an erased address can be imported again, a left one cannot. Type ${s.email} to confirm.` }),
				confirmBox,
				element('div', { class: 'admin-actions' }, [element('button', {
					type: 'button', class: 'admin-button is-bad', text: 'Erase for good',
					onclick: async () => {
						try {
							await api('news', { body: { action: 'subscriber', op: 'delete', id: s.id, confirm: confirmBox.value } });
							toast('Erased.', 'good');
							location.hash = 'newsletter';
						} catch (error) {
							if (error.code !== 'auth') deleteStatus.replaceChildren(notice(error.message));
						}
					},
				})]),
				deleteStatus,
			])),
		];
	};
	return draw(await api('news-subscriber', { params: { id } }));
}

// The published issues, from the build, for "send an issue from the archive".
let issuesCache = null;
async function publishedIssues() {
	if (!issuesCache) {
		try { issuesCache = (await (await fetch('/api/newsletter-issues.json', { cache: 'no-store' })).json()).issues || []; } catch { issuesCache = []; }
	}
	return issuesCache;
}

function campaignEditor(c, issues, onSaved) {
	let format = c?.format || (issues.length ? 'issue' : 'markdown');
	const subject = element('input', { type: 'text', maxlength: '150', placeholder: 'What changed in October' });
	subject.value = c?.subject || '';
	const preheader = element('input', { type: 'text', maxlength: '200', placeholder: 'The line an inbox shows after the subject' });
	preheader.value = c?.preheader || '';
	const body = element('textarea', { rows: '14', maxlength: '60000', placeholder: '## A heading\n\nA paragraph, with a [link](/guides/rent-advance).\n\n- a list\n- of things' });
	body.value = c?.body || '';
	const issue = selectBox('Issue', issues.map((i) => [i.slug, `Issue ${String(i.issue).padStart(2, '0')}: ${i.title}`]), c?.issue || issues[0]?.slug || '', (v) => {
		const chosen = issues.find((i) => i.slug === v);
		if (chosen && (!subject.value || issues.some((i) => i.title === subject.value))) subject.value = chosen.title;
		if (chosen && (!preheader.value || issues.some((i) => i.description === preheader.value))) preheader.value = chosen.description;
	}, 'Choose an issue');
	if (!c && issues[0]) { subject.value = issues[0].title; preheader.value = issues[0].description; }
	const audience = element('input', { type: 'text', maxlength: '24', placeholder: 'Everyone' });
	audience.value = c?.audience && c.audience !== 'all' ? c.audience : '';
	const issueField = element('label', {}, [element('span', { text: 'Which published issue' }), issue]);
	const bodyField = element('label', {}, [element('span', { text: 'The issue (Markdown)' }), body]);
	const show = () => { issueField.hidden = format !== 'issue'; bodyField.hidden = format !== 'markdown'; };
	const status = element('div', { 'aria-live': 'polite' });
	const form = element('form', { class: 'admin-form' }, [
		issues.length ? segmented([['issue', 'A published issue'], ['markdown', 'Write it here']], format, (v) => { format = v; show(); }, 'What to send') : null,
		issueField,
		element('label', {}, [element('span', { text: 'Subject' }), subject]),
		element('label', {}, [element('span', { text: 'Preview line' }), preheader]),
		bodyField,
		element('label', {}, [element('span', { text: 'Only subscribers tagged (leave empty for everyone)' }), audience]),
		element('div', { class: 'admin-actions' }, [element('button', { type: 'submit', class: 'admin-button is-primary', text: c ? 'Save changes' : 'Save as a draft' })]),
		status,
	]);
	show();
	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		try {
			const saved = await api('news', { body: {
				action: 'campaign', op: c ? 'update' : 'create', id: c?.id,
				format, subject: subject.value, preheader: preheader.value, body: body.value, issue: issue.value, audience: audience.value.trim() || 'all',
			} });
			onSaved(saved);
		} catch (error) {
			if (error.code !== 'auth') status.replaceChildren(notice(error.message));
		}
	});
	return form;
}

async function showCampaign(id) {
	const issues = await publishedIssues();
	if (id === 'new') {
		return [section('', campaignEditor(null, issues, (saved) => {
			toast('Saved as a draft. Send yourself a test next.', 'good');
			drawMain('newsletter');
			location.hash = `campaign=${saved.campaign.id}`;
		}))];
	}
	let sending = false;
	const draw = (d) => {
		const c = d.campaign;
		const redraw = (next) => { panel.replaceChildren(...draw(next).filter(Boolean)); };
		const progress = element('div', { class: 'admin-progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(c.total || 1), 'aria-valuenow': String(c.sent || 0) }, [
			element('span', { style: `width:${c.total ? Math.min(100, (c.sent / c.total) * 100).toFixed(1) : 0}%` }),
		]);
		const frame = element('iframe', { class: 'admin-email-preview', title: 'How the email looks', sandbox: '', loading: 'lazy' });
		api('news', { body: { action: 'campaign', op: 'preview', id: c.id } }).then((r) => { frame.srcdoc = r.html; }).catch(() => {});
		const keepSending = async () => {
			if (sending) return;
			sending = true;
			try {
				let next = d;
				while (next.campaign.status === 'sending' && !drawer.hidden && panel.contains(progress)) {
					next = await api('news', { body: { action: 'campaign', op: 'step', id: c.id } });
					if (!drawer.hidden) redraw(next);
				}
				if (next.campaign.status === 'sent') { toast(`Sent to ${fmt.int(next.campaign.sent)}.`, 'good'); drawMain('newsletter'); }
			} catch (error) {
				if (error.code !== 'auth') toast(`Sending paused: ${error.message} Open the issue again to carry on.`, 'error');
			} finally {
				sending = false;
			}
		};
		if (c.status === 'sending') setTimeout(keepSending, 300);
		return [
			section('', [
				element('div', { class: 'admin-row-top' }, [campaignChip(c.status), c.audience !== 'all' ? element('span', { class: 'admin-ref', text: `tagged ${c.audience}` }) : null]),
				element('h2', { class: 'admin-title', text: c.subject }),
				c.preheader ? element('p', { class: 'admin-hint', text: c.preheader }) : null,
				element('dl', { class: 'admin-facts' }, [
					fact('Goes to', c.status === 'draft' ? `${fmt.int(d.audience)} subscriber${d.audience === 1 ? '' : 's'}${c.audience !== 'all' ? ` tagged ${c.audience}` : ''}` : `${fmt.int(c.total)}, fixed when it started`),
					fact('Sent', c.status === 'draft' ? null : `${fmt.int(c.sent)} of ${fmt.int(c.total)}`),
					fact('Delivered', c.delivered ? fmt.int(c.delivered) : null),
					fact('Bounced', c.bounced ? fmt.int(c.bounced) : null),
					fact('Marked as spam', c.complained ? fmt.int(c.complained) : null),
					fact('Test sent', when(c.test_sent_at)),
					fact('Started', when(c.started_at)),
					fact('Finished', when(c.finished_at)),
					fact('On the site', c.url ? element('a', { href: c.url, target: '_blank', rel: 'noopener', text: 'The issue ➞' }) : null),
				]),
				c.status !== 'draft' ? progress : null,
				c.status === 'sending' ? notice('Sending, a hundred at a time. Keep this open until it says sent; closed, it waits, and opening it again carries on.', 'info') : null,
				c.error ? notice(`The last batch failed: ${c.error}`) : null,
			]),
			section('Actions', [
				actions([
					c.status === 'draft' && { label: 'Send me a test', run: () => api('news', { body: { action: 'campaign', op: 'test', id: c.id } }), done: 'Test sent to the owner\'s address.' },
					c.status === 'draft' && { label: `Send to ${fmt.int(d.audience)}`, tone: 'primary', confirm: `Send "${c.subject}" to ${fmt.int(d.audience)} subscriber${d.audience === 1 ? '' : 's'} now? This cannot be undone.`, run: () => api('news', { body: { action: 'campaign', op: 'start', id: c.id } }), done: 'Sending.' },
					c.status === 'sending' && { label: 'Stop sending', tone: 'bad', confirm: 'Stop here? Whoever has it, has it; the rest wait until you carry on.', run: () => api('news', { body: { action: 'campaign', op: 'stop', id: c.id } }) },
					c.status === 'stopped' && { label: 'Carry on sending', tone: 'primary', run: () => api('news', { body: { action: 'campaign', op: 'resume', id: c.id } }) },
					c.status === 'draft' && { label: 'Discard', tone: 'bad', confirm: 'Discard this draft?', run: async () => { await api('news', { body: { action: 'campaign', op: 'delete', id: c.id } }); location.hash = 'newsletter'; drawMain('newsletter'); return null; } },
				], { onDone: (next) => { if (next?.campaign) { redraw(next); drawMain('newsletter'); } } }),
				c.status === 'draft' ? element('p', { class: 'admin-hint', text: 'A test goes to the owner\'s address and must come first: read it on a phone before it goes to everyone.' }) : null,
			]),
			section('How it looks', [frame, element('p', { class: 'admin-hint', text: 'Every email carries an unsubscribe link at the foot and the List-Unsubscribe header, which mail apps show as their own button.' })]),
			c.status === 'draft' ? section('Edit', campaignEditor(c, issues, (next) => { toast('Saved.', 'good'); redraw(next); drawMain('newsletter'); })) : null,
		];
	};
	return draw(await api('news-campaign', { params: { id } }));
}

async function showSettings() {
	const s = await api('settings');
	const b = s.banner;
	const l = s.lostfound;

	const bannerText = element('textarea', { rows: '2', maxlength: '240' });
	bannerText.value = b.text || '';
	const bannerOn = element('input', { type: 'checkbox' });
	bannerOn.checked = Boolean(b.active);
	const tone = selectBox('Tone', [['info', 'Information'], ['warning', 'Warning'], ['good', 'Good news']], b.tone || 'info', () => {}, 'Tone');
	const link = element('input', { type: 'text', maxlength: '300', placeholder: '/guides/paye-and-taxes' });
	link.value = b.link || '';
	const linkText = element('input', { type: 'text', maxlength: '40', placeholder: 'Read more' });
	linkText.value = b.link_text || '';
	const until = element('input', { type: 'date' });
	until.value = b.until || '';
	const preview = element('aside', { class: 'site-notice is-info' }, [element('p')]);
	const updatePreview = () => {
		preview.className = `site-notice is-${tone.value || 'info'}`;
		preview.firstChild.replaceChildren(bannerText.value || 'Your notice', link.value ? ' ' : '', link.value ? element('a', { href: '#settings', text: linkText.value || 'Read more' }) : '');
	};
	for (const n of [bannerText, tone, link, linkText]) n.addEventListener('input', updatePreview);
	updatePreview();
	const bannerStatus = element('div', { 'aria-live': 'polite' });

	const paused = element('input', { type: 'checkbox' });
	paused.checked = Boolean(l.paused);
	const message = element('input', { type: 'text', maxlength: '200', placeholder: 'Lost and found is paused for a short while. Try again later.' });
	message.value = l.message || '';
	const limitInputs = Object.entries({ itemsPerHour: 'Listings', claimsPerHour: 'Replies', flagsPerHour: 'Reports', joinsPerHour: 'Place requests', eventsPerHour: 'Events sent in' }).map(([key, label]) => {
		const input = element('input', { type: 'number', min: '1', max: '500', step: '1', placeholder: String(s.defaults[key]) });
		input.value = l.limits?.[key] ?? '';
		return [key, label, input];
	});
	const lfStatus = element('div', { 'aria-live': 'polite' });
	const ev = s.events || {};
	const evPaused = element('input', { type: 'checkbox' });
	evPaused.checked = Boolean(ev.paused);
	const evMessage = element('input', { type: 'text', maxlength: '200', placeholder: 'Event submissions are paused for a short while. Try again later.' });
	evMessage.value = ev.message || '';
	const evStatus = element('div', { 'aria-live': 'polite' });
	const pu = s.pulse || {};
	const puPaused = element('input', { type: 'checkbox' });
	puPaused.checked = Boolean(pu.paused);
	const puMessage = element('input', { type: 'text', maxlength: '200', placeholder: 'Voting is paused for a short while. Results are still here.' });
	puMessage.value = pu.message || '';
	const puPasses = element('input', { type: 'number', min: '1', max: '1000', step: '1', placeholder: String(s.defaults.passesPerHour || '') });
	puPasses.value = pu.limits?.passesPerHour ?? '';
	const puCap = element('input', { type: 'number', min: '1', max: '100', step: '1', placeholder: String(s.defaults.maxLive || '') });
	puCap.value = pu.limits?.maxLive ?? '';
	const puStatus = element('div', { 'aria-live': 'polite' });

	const save = async (what, payload, where) => {
		try {
			await api('settings', { body: { what, [what]: payload } });
			where.replaceChildren();
			toast('Saved. Live within a minute.', 'good');
		} catch (error) {
			if (error.code !== 'auth') where.replaceChildren(notice(error.message));
		}
	};

	return [
		section('Site-wide notice', [
			element('p', { class: 'admin-hint', text: 'A strip under the header on every page. Saving it again shows it again to readers who closed the last one.' }),
			element('div', { class: 'admin-form' }, [
				element('label', { class: 'admin-check' }, [bannerOn, element('span', { text: 'Show the notice' })]),
				element('label', {}, [element('span', { text: 'Notice' }), bannerText]),
				element('div', { class: 'admin-filter-pair' }, [element('label', {}, [element('span', { text: 'Tone' }), tone]), element('label', {}, [element('span', { text: 'Until (optional)' }), until])]),
				element('div', { class: 'admin-filter-pair' }, [element('label', {}, [element('span', { text: 'Link (a page here, or https://)' }), link]), element('label', {}, [element('span', { text: 'Link text' }), linkText])]),
				element('span', { class: 'admin-hint', text: 'Preview' }),
				preview,
				element('div', { class: 'admin-actions' }, [element('button', {
					type: 'button', class: 'admin-button is-primary', text: 'Save notice',
					onclick: () => save('banner', { active: bannerOn.checked, text: bannerText.value, tone: tone.value, link: link.value, link_text: linkText.value, until: until.value }, bannerStatus),
				})]),
				bannerStatus,
			]),
		]),
		section('Lost and found', [
			element('div', { class: 'admin-form' }, [
				element('label', { class: 'admin-check' }, [paused, element('span', { text: 'Pause new listings, replies and place requests' })]),
				element('label', {}, [element('span', { text: 'Message while paused' }), message]),
				element('h3', { text: 'Limits per hour, per connection' }),
				element('p', { class: 'admin-hint', text: 'Leave a box empty for the default shown in it. Lower them during a spam wave; the counts reset every hour.' }),
				element('div', { class: 'admin-limits' }, limitInputs.map(([, label, input]) => element('label', {}, [element('span', { text: label }), input]))),
				element('div', { class: 'admin-actions' }, [element('button', {
					type: 'button', class: 'admin-button is-primary', text: 'Save lost and found settings',
					onclick: () => save('lostfound', { paused: paused.checked, message: message.value, limits: Object.fromEntries(limitInputs.filter(([, , i]) => i.value).map(([k, , i]) => [k, Number(i.value)])) }, lfStatus),
				})]),
				lfStatus,
			]),
		]),
		section('Events sent in', [
			element('div', { class: 'admin-form' }, [
				element('p', { class: 'admin-hint', text: 'The form at /events/submit. Paused, it shows this message instead; what was already sent stays in the queue. The hourly limit is with the others above.' }),
				element('label', { class: 'admin-check' }, [evPaused, element('span', { text: 'Pause new event submissions' })]),
				element('label', {}, [element('span', { text: 'Message while paused' }), evMessage]),
				element('div', { class: 'admin-actions' }, [element('button', {
					type: 'button', class: 'admin-button is-primary', text: 'Save event settings',
					onclick: () => save('events', { paused: evPaused.checked, message: evMessage.value }, evStatus),
				})]),
				evStatus,
			]),
		]),
		section('Nairobi Pulse', [
			element('div', { class: 'admin-form' }, [
				element('p', { class: 'admin-hint', text: 'Paused, nobody can check in or vote and /pulse says why; the results stay up. The same switch is at the top of the Pulse page. Location checks are limited per connection per hour - phone networks put many people behind one address, so keep it generous.' }),
				element('label', { class: 'admin-check' }, [puPaused, element('span', { text: 'Pause voting' })]),
				element('label', {}, [element('span', { text: 'Message while paused' }), puMessage]),
				element('div', { class: 'admin-filter-pair' }, [
					element('label', {}, [element('span', { text: 'Location checks per hour, per connection' }), puPasses]),
					element('label', {}, [element('span', { text: 'Questions open at once, at most' }), puCap]),
				]),
				element('div', { class: 'admin-actions' }, [element('button', {
					type: 'button', class: 'admin-button is-primary', text: 'Save Pulse settings',
					onclick: () => save('pulse', {
						paused: puPaused.checked,
						message: puMessage.value,
						limits: Object.fromEntries([['passesPerHour', puPasses.value], ['maxLive', puCap.value]].filter(([, v]) => v).map(([k, v]) => [k, Number(v)])),
					}, puStatus),
				})]),
				puStatus,
			]),
		]),
	];
}

const ACTION_LABELS = {
	'item.hide': 'Took down', 'item.restore': 'Restored', 'item.close': 'Closed', 'item.extend': 'Extended',
	'item.clearReports': 'Cleared reports on', 'item.erase': 'Erased personal details on',
	'place.approve': 'Approved', 'place.relink': 'Issued a new portal link for', 'place.suspend': 'Suspended',
	'place.reactivate': 'Reactivated', 'place.reject': 'Turned down', 'place.reopen': 'Reopened', 'place.edit': 'Edited',
	'item.edit': 'Edited', 'item.delete': 'Deleted',
	'settings.banner': 'Changed the notice:', 'settings.lostfound': 'Changed lost and found settings:',
	'event.add': 'Added the event', 'event.edit': 'Updated the event', 'event.remove': 'Removed the event',
	'submission.approve': 'Approved and listed', 'submission.reject': 'Turned down the event', 'submission.reopen': 'Reopened the event',
	'submission.erase': 'Erased the organiser\'s details on', 'settings.events': 'Changed event submissions:',
	'pulse.create': 'Wrote the question', 'pulse.update': 'Edited the question', 'pulse.open': 'Opened the question', 'pulse.close': 'Closed the question',
	'pulse.reopen': 'Reopened the question', 'pulse.feature': 'Changed featuring on', 'pulse.recount': 'Recounted', 'pulse.delete': 'Deleted the question',
	'pulse.on': 'Switched on, from the bank,', 'pulse.off': 'Switched off, before any vote,',
	'settings.pulse': 'Changed Nairobi Pulse settings:',
	'news.add': 'Added to the newsletter', 'news.resend': 'Sent another confirmation to', 'news.subscribe': 'Marked subscribed', 'news.unsubscribe': 'Unsubscribed',
	'news.tags': 'Changed the tags on', 'news.delete': 'Erased a subscriber', 'news.settings': 'Changed newsletter settings:',
	'news.create': 'Wrote the issue', 'news.update': 'Edited the issue', 'news.test': 'Sent a test of', 'news.start': 'Started sending',
	'news.sent': 'Finished sending', 'news.stop': 'Stopped sending', 'news.discard': 'Discarded the issue',
	'feedback.add': 'Put on the board', 'feedback.save': 'Updated feedback', 'feedback.merge': 'Merged feedback', 'feedback.erase': 'Erased the email on feedback', 'feedback.delete': 'Deleted feedback', 'feedback.bulk': 'Changed feedback in bulk', 'feedback.ship': 'Shipped an idea', 'feedback.replies': 'Saved feedback replies',
	'donation.add': 'Recorded a donation', 'donation.edit': 'Changed a donation record', 'donation.delete': 'Deleted a donation record',
};

// What each action prefix belongs to, for the log's filter.
const LOG_AREAS = [
	['lostfound', 'Lost and found', ['item', 'place', 'claim']],
	['events', 'Events', ['event', 'submission']],
	['pulse', 'Pulse', ['pulse']],
	['newsletter', 'Newsletter', ['news']],
	['feedback', 'Feedback', ['feedback']],
	['site', 'Settings, goals, donations', ['settings', 'goals', 'donation', 'donations', 'notice']],
];
const logArea = (action) => {
	const prefix = String(action).split(/[.-]/)[0];
	return LOG_AREAS.find(([, , prefixes]) => prefixes.includes(prefix))?.[0] || 'other';
};

function logLink(e) {
	const a = e.action;
	if (a.startsWith('item.') && a !== 'item.delete') return element('a', { href: `#item=${e.target}`, text: e.target });
	if (a.startsWith('place.')) return element('a', { href: `#place=${e.target}`, text: e.target });
	if (a.startsWith('event.')) return element('a', { href: '#events', text: e.target });
	if (a.startsWith('submission.')) return element('a', { href: `#submission=${e.target}`, text: e.target });
	if (a.startsWith('settings.') || a.startsWith('donation.')) return null;
	if (a.startsWith('feedback.') && !['feedback.delete', 'feedback.bulk', 'feedback.replies'].includes(a)) return element('a', { href: `#feedback=${e.target}`, text: e.target });
	return element('span', { text: e.target });
}

async function showActivity() {
	const entries = [];
	let page = 0;
	let more = true;
	const load = async () => {
		const data = await api('log', { params: { page: String(page) } });
		entries.push(...data.entries);
		more = data.more;
		page += 1;
	};
	await load();
	if (!entries.length) return [section('', empty('Nothing has been done here yet. Every action you take is recorded.'))];

	let area = '';
	const box = element('input', { type: 'search', class: 'admin-filter-box', placeholder: 'Filter by reference, action or note', 'aria-label': 'Filter the activity log', 'data-clarity-mask': 'true' });
	const fold = (s) => String(s ?? '').toLowerCase();
	const listEl = element('ol', { class: 'admin-log' });
	const count = element('span', { class: 'admin-filter-count', 'aria-live': 'polite' });
	const older = element('button', { type: 'button', class: 'admin-button is-small', text: 'Load older entries' });
	const areas = element('div', { class: 'admin-cats', role: 'group', 'aria-label': 'Area' });
	const drawChips = () => {
		const tally = new Map();
		for (const e of entries) tally.set(logArea(e.action), (tally.get(logArea(e.action)) || 0) + 1);
		const options = [['', 'Everything', entries.length], ...LOG_AREAS.filter(([id]) => tally.get(id)).map(([id, label]) => [id, label, tally.get(id)]), ...(tally.get('other') ? [['other', 'Other', tally.get('other')]] : [])];
		areas.replaceChildren(...options.map(([id, label, n]) => element('button', {
			type: 'button', class: 'admin-cat-filter', 'aria-pressed': String(id === area),
			onclick: () => { area = id; drawChips(); draw(); },
		}, [`${label} ${n}`])));
	};
	const draw = () => {
		const words = fold(box.value).split(/\s+/).filter(Boolean);
		const shown = entries.filter((e) => (!area || logArea(e.action) === area)
			&& words.every((w) => fold(`${ACTION_LABELS[e.action] || e.action} ${e.action} ${e.target} ${e.note}`).includes(w)));
		listEl.replaceChildren(...(shown.length ? shown.map((e) => element('li', {}, [
			element('span', { class: 'admin-log-when', text: when(e.created_at) }),
			element('span', {}, [
				`${ACTION_LABELS[e.action] || e.action} `,
				logLink(e),
				e.note ? element('span', { class: 'admin-log-note', text: ` - ${e.note}` }) : null,
			]),
		])) : [element('li', { class: 'admin-empty', text: 'Nothing in the entries loaded matches.' })]));
		count.textContent = `${shown.length} of ${entries.length} loaded`;
		older.hidden = !more;
	};
	box.addEventListener('input', draw);
	older.addEventListener('click', async () => {
		older.disabled = true;
		try { await load(); drawChips(); draw(); } finally { older.disabled = false; }
	});
	drawChips();
	draw();
	return [section('', [
		element('div', { class: 'admin-filter' }, [box, count]),
		areas,
		listEl,
		older,
	])];
}

async function showSite() {
	const [site, status] = await Promise.all([
		api('site'),
		fetch('/api/site-status.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
	]);
	const short = (sha) => (sha ? sha.slice(0, 7) : '');
	const live = site.deploy.sha;
	const behind = site.latest && live && site.latest.sha !== live;
	const due = (rows) => rows.filter((r) => r.fail_on && daysUntil(r.fail_on) <= 30);
	const settings = [
		['database', 'Database'], ['googleSignIn', 'Google sign-in'], ['dailyPurge', 'Daily purge of old contact details'],
		['ipSalt', 'Rate-limit salt'], ['email', 'Email (reply notices, portal links)'], ['github', 'GitHub token (live against master)'],
	];
	const expiry = (row, label) => {
		const left = daysUntil(row.fail_on);
		return element('li', {}, [
			element('span', { class: 'admin-expiry-name', text: label }),
			chip(left < 0 ? `expired ${-left} day${left === -1 ? '' : 's'} ago` : left === 0 ? 'expires today' : `expires in ${left} day${left === 1 ? '' : 's'}`, left <= 0 ? 'bad' : 'warn'),
			row.refresh ? element('code', { text: row.refresh }) : null,
		]);
	};
	const repo = `https://github.com/${site.deploy.repo}`;
	return [
		section('Deployment', element('dl', { class: 'admin-facts' }, [
			fact('Live', live ? element('a', { href: `${repo}/commit/${live}`, text: `${short(live)} ${site.deploy.message}` }) : 'not on Vercel'),
			fact('Latest on master', site.latest
				? element('a', { href: `${repo}/commit/${site.latest.sha}`, text: `${short(site.latest.sha)} ${site.latest.message}` })
				: site.githubState === 'rejected' ? 'GitHub rejects GITHUB_TOKEN - it has expired or been revoked'
					: site.githubState === 'no-access' ? 'GITHUB_TOKEN cannot see this repository'
						: site.settings.github ? 'GitHub could not be reached' : 'set GITHUB_TOKEN to compare'),
			fact('State', !site.latest || !live ? null : behind ? chip('Live is behind master: a build may have failed', 'bad') : chip('Up to date', 'good')),
			fact('Environment', `${site.deploy.environment}${site.deploy.region ? ` · ${site.deploy.region}` : ''}`),
			fact('Database', site.database),
		])),
		section('Settings', element('ul', { class: 'admin-checks' }, settings.map(([key, label]) => {
			// A token GitHub refuses is set and still broken: say which.
			const broken = key === 'github' && (site.githubState === 'rejected' || site.githubState === 'no-access');
			const on = site.settings[key] && !broken;
			const state = !site.settings[key] ? 'not set'
				: !broken ? 'set'
					: site.githubState === 'rejected' ? 'set, but GitHub rejects it (expired or revoked) - make a new one' : 'set, but it cannot see this repository';
			return element('li', { class: on ? 'is-on' : 'is-off' }, [
				element('span', { 'aria-hidden': 'true', text: on ? '✓' : '✗' }),
				element('span', { text: `${label}: ${state}` }),
			]);
		}))),
		status ? section('Figures to re-check', [
			element('p', { class: 'admin-hint', text: 'Every figure on the site expires, and the build complains when one does. These are past their date or due within 30 days.' }),
			(() => {
				const rows = due(status.constants);
				const gone = rows.filter((c) => daysUntil(c.fail_on) <= 0).length;
				return rows.length ? element('p', {}, [element('strong', { text: `${gone} expired, ${rows.length - gone} due soon` }), ` of ${status.constants.length} figures.`]) : null;
			})(),
			due(status.constants).length ? element('ul', { class: 'admin-expiry' }, due(status.constants).map((c) => expiry(c, c.name))) : empty('No constant is due in the next 30 days.'),
			element('h3', { text: 'Data files' }),
			element('ul', { class: 'admin-expiry' }, status.files.map((f) => {
				const left = daysUntil(f.fail_on);
				return left <= 30 ? expiry(f, f.file) : element('li', {}, [element('span', { class: 'admin-expiry-name', text: f.file }), chip(`good until ${day(f.fail_on)}`, 'good')]);
			})),
		]) : null,
		status ? section('Pages', element('dl', { class: 'admin-facts' }, Object.entries(status.pages).map(([k, n]) => fact(k[0].toUpperCase() + k.slice(1), String(n))))) : null,
		section('Elsewhere', element('ul', { class: 'admin-links' }, [
			['Vercel: deployments and logs', 'https://vercel.com/dashboard'],
			['Firestore data', 'https://console.firebase.google.com/project/allaboutnairobi-ke/firestore'],
			['Google Search Console', 'https://search.google.com/search-console'],
			['Google Analytics', 'https://analytics.google.com/'],
			['Microsoft Clarity', 'https://clarity.microsoft.com/'],
			['GitHub repository', repo],
		].map(([label, href]) => element('li', {}, [element('a', { href, rel: 'noopener', target: '_blank', text: label })])))),
	];
}

// --- routing -------------------------------------------------------------------------------------

const ROUTES = {
	overview: showOverview,
	push: showPush,
	goals: showGoals,
	traffic: showTraffic,
	search: showSearch,
	ratings: showRatings,
	trends: showTrends,
	prompts: showPrompts,
	installs: showInstalls,
	calendar: showCalendar,
	donations: showDonations,
	events: showEvents,
	feedback: showFeedback,
	pulse: showPulse,
	newsletter: showNewsletter,
	settings: showSettings,
	listings: showListings,
	places: showPlaces,
	reports: showReports,
	activity: showActivity,
	site: showSite,
};

let drawing = 0;
let mainTab = null;
let livePoll = null;

const parse = () => {
	const hash = decodeURIComponent(location.hash.slice(1));
	const [name, arg] = hash.includes('=') ? hash.split(/=(.*)/s) : [hash || 'overview', undefined];
	if (['item', 'place', 'submission', 'question', 'subscriber', 'campaign', 'feedback'].includes(name) && (name !== 'feedback' || arg)) return { detail: name, arg, tab: mainTab || { feedback: 'feedback', item: 'listings', place: 'places', submission: 'events', question: 'pulse', subscriber: 'newsletter', campaign: 'newsletter' }[name] };
	return { tab: ROUTES[name] ? name : 'overview', arg };
};

function markNav(tab) {
	for (const a of $$('[data-tab]')) {
		const on = a.closest('.aa-tabbar') ? (TABBAR[tab] || 'more') === a.dataset.tab : a.dataset.tab === tab;
		if (on) a.setAttribute('aria-current', 'page');
		else a.removeAttribute('aria-current');
	}
	const [title, eyebrow] = VIEWS[tab] || VIEWS.overview;
	$('[data-admin-title]').textContent = title;
	$('[data-admin-eyebrow]').textContent = eyebrow;
	titled(`${title} - Admin`);
}

function stamp() {
	$('[data-admin-updated]').textContent = `Updated ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

// The live visitor count, every minute, on the views that show it.
function poll(tab) {
	clearInterval(livePoll);
	if (tab !== 'overview' && tab !== 'traffic') return;
	livePoll = setInterval(async () => {
		if (document.hidden || !$('[data-live-users]')) return;
		try {
			const d = await api('live');
			if (!d.ready) return;
			for (const n of $$('[data-live-users]')) n.textContent = fmt.int(d.users);
			const pages = $('[data-live-pages]');
			if (pages) pages.replaceChildren(d.pages.length ? barList(d.pages) : element('p', { class: 'admin-empty', text: 'Nobody in the last 30 minutes.' }));
		} catch { /* the next minute will do */ }
	}, 60000);
}

async function drawMain(tab, arg) {
	const mine = ++drawing;
	mainTab = tab;
	markNav(tab);
	view.setAttribute('aria-busy', 'true');
	const slow = setTimeout(() => { if (mine === drawing) view.replaceChildren(skeleton()); }, 150);
	try {
		const parts = await ROUTES[tab](arg);
		if (mine === drawing) {
			const drawn = [].concat(parts).filter(Boolean);
			// Every view carries its section's tabs on a narrow screen.
			if (!drawn.some((n) => n.classList?.contains('aa-subnav'))) drawn.unshift(analyticsNav(tab));
			view.replaceChildren(...drawn.filter(Boolean));
			stamp();
			poll(tab);
		}
	} catch (error) {
		if (mine === drawing && error.code !== 'auth') view.replaceChildren(notice(error.status === 404 ? 'That is not here any more.' : error.message));
	} finally {
		clearTimeout(slow);
		if (mine === drawing) view.removeAttribute('aria-busy');
	}
}

// --- the drawer: one listing or place, over the list --------------------------------------------------

const drawer = $('[data-drawer]');
let drawerReturn = null;

async function openDetail(kind, arg) {
	drawerReturn = drawerReturn || document.activeElement;
	$('[data-drawer-title]').textContent = { item: `Listing ${arg}`, place: 'Place', submission: 'Event sent in', question: arg === 'new' ? 'A new question' : 'Question', subscriber: 'Subscriber', campaign: arg === 'new' ? 'A new issue' : 'Issue', feedback: `Feedback ${arg}` }[kind];
	panel.replaceChildren(skeleton());
	drawer.hidden = false;
	requestAnimationFrame(() => drawer.classList.add('is-open'));
	document.documentElement.classList.add('aa-locked');
	try {
		const parts = await ({ item: showItem, place: showPlace, submission: showSubmission, question: showPulseQuestion, subscriber: showSubscriber, campaign: showCampaign, feedback: showFeedbackItem }[kind])(arg);
		panel.replaceChildren(...[].concat(parts).filter(Boolean));
		$('[data-drawer-close]').focus();
	} catch (error) {
		if (error.code !== 'auth') panel.replaceChildren(notice(error.status === 404 ? 'That is not here any more.' : error.message));
	}
}

function closeDetail() {
	if (drawer.hidden) return;
	drawer.classList.remove('is-open');
	document.documentElement.classList.remove('aa-locked');
	setTimeout(() => { drawer.hidden = true; panel.replaceChildren(); }, 220);
	drawerReturn?.focus?.();
	drawerReturn = null;
}

$('[data-drawer-close]')?.addEventListener('click', () => { location.hash = mainTab || 'overview'; });
drawer?.addEventListener('click', (event) => { if (event.target === drawer) location.hash = mainTab || 'overview'; });

async function route() {
	closeMore();
	closePalette();
	const where = parse();
	if (where.detail) {
		if (!view.childElementCount || !mainTab) await drawMain(where.tab);
		openDetail(where.detail, where.arg);
		return;
	}
	closeDetail();
	if (where.tab === mainTab && view.childElementCount && !refreshing && where.arg === undefined) { markNav(where.tab); return; }
	await drawMain(where.tab, where.arg);
	$('#admin-main')?.focus({ preventScroll: true });
	window.scrollTo({ top: 0 });
}

// --- the phone's More sheet ----------------------------------------------------------------------------------

const more = $('[data-more]');
function openMore() {
	more.hidden = false;
	requestAnimationFrame(() => more.classList.add('is-open'));
	more.querySelector('a')?.focus();
}
function closeMore() {
	if (!more || more.hidden) return;
	more.classList.remove('is-open');
	setTimeout(() => { more.hidden = true; }, 200);
}
$('[data-more-open]')?.addEventListener('click', openMore);
more?.addEventListener('click', (event) => { if (event.target === more) closeMore(); });

// --- the command palette ----------------------------------------------------------------------------------------

const palette = $('[data-palette]');
const paletteInput = $('[data-palette-input]');
const paletteList = $('[data-palette-list]');
let paletteItems = [];
let paletteIndex = 0;
let placesCache = null;
let paletteTimer = null;

const COMMANDS = [
	...Object.entries(VIEWS).map(([id, [title, eyebrow]]) => ({ label: title, hint: eyebrow, go: `#${id}` })),
	{ label: 'Add an event', hint: 'Events', go: '#events', then: () => $$('.admin-view button, [data-admin-view] button').find((b) => b.textContent === 'Add an event')?.click() },
	{ label: 'Post a site-wide notice', hint: 'Settings', go: '#settings' },
	{ label: 'Write a Pulse question', hint: 'Nairobi Pulse', go: '#question=new' },
	{ label: 'Switch Pulse questions on or off', hint: 'Nairobi Pulse · the question bank', go: '#pulse' },
	{ label: 'Pause lost and found', hint: 'Settings', go: '#settings' },
	{ label: 'Write a newsletter issue', hint: 'Newsletter', go: '#campaign=new' },
	{ label: 'Add or import subscribers', hint: 'Newsletter', go: '#newsletter' },
	{ label: 'Places waiting for approval', hint: 'Places', go: '#places=pending' },
	{ label: 'Expired listings', hint: 'Listings', go: '#listings=expired' },
	{ label: 'Open the site', hint: 'allaboutnairobi.com', href: '/' },
];

function drawPalette() {
	paletteList.replaceChildren(...paletteItems.map((item, i) => element('li', {
		role: 'option', id: `aa-opt-${i}`, 'aria-selected': String(i === paletteIndex), class: i === paletteIndex ? 'is-active' : '',
		onclick: () => choose(i), onmousemove: () => { if (paletteIndex !== i) { paletteIndex = i; drawPalette(); } },
	}, [element('span', { class: 'aa-palette-label', text: item.label }), element('span', { class: 'aa-palette-hint', text: item.hint || '' })])));
	if (!paletteItems.length) paletteList.append(element('li', { class: 'aa-palette-empty', text: 'Nothing matches.' }));
	paletteInput.setAttribute('aria-activedescendant', paletteItems.length ? `aa-opt-${paletteIndex}` : '');
	paletteList.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
}

async function searchPalette(query) {
	const q = query.trim().toLowerCase();
	const matches = (text) => text.toLowerCase().includes(q);
	const base = q ? COMMANDS.filter((c) => matches(`${c.label} ${c.hint}`)) : COMMANDS.slice(0, 12);
	paletteItems = base;
	paletteIndex = 0;
	drawPalette();
	if (q.length < 2) return;
	const mine = query;
	try {
		placesCache = placesCache || (await api('places')).places;
		const ref = /^[lf]-[a-z0-9]{5}$/i.test(q) ? q.toUpperCase() : null;
		const items = (await api('items', { params: { q: ref || q } })).items.slice(0, 6);
		if (paletteInput.value !== mine) return;
		paletteItems = [
			...base,
			...items.map((i) => ({ label: i.title, hint: `${i.ref} · ${ITEM_STATUS[i.status] || i.status}`, go: `#item=${i.ref}` })),
			...placesCache.filter((p) => matches(`${p.name} ${p.address || ''}`)).slice(0, 4).map((p) => ({ label: p.name, hint: `Place · ${PLACE_STATUS[p.status] || p.status}`, go: `#place=${p.slug}` })),
		];
		drawPalette();
	} catch { /* the commands are still there */ }
}

function choose(i) {
	const item = paletteItems[i];
	if (!item) return;
	closePalette();
	if (item.href) { window.open(item.href, '_blank', 'noopener'); return; }
	if (location.hash === item.go) route(); else location.hash = item.go;
	if (item.then) setTimeout(item.then, 600);
}

function openPalette() {
	if (!palette || root.classList.contains('is-signed-out')) return;
	palette.hidden = false;
	requestAnimationFrame(() => palette.classList.add('is-open'));
	paletteInput.value = '';
	searchPalette('');
	paletteInput.focus();
}
function closePalette() {
	if (!palette || palette.hidden) return;
	palette.classList.remove('is-open');
	palette.hidden = true;
}

paletteInput?.addEventListener('input', () => {
	clearTimeout(paletteTimer);
	paletteTimer = setTimeout(() => searchPalette(paletteInput.value), 180);
});
paletteInput?.addEventListener('keydown', (event) => {
	if (event.key === 'ArrowDown') { event.preventDefault(); paletteIndex = Math.min(paletteItems.length - 1, paletteIndex + 1); drawPalette(); }
	else if (event.key === 'ArrowUp') { event.preventDefault(); paletteIndex = Math.max(0, paletteIndex - 1); drawPalette(); }
	else if (event.key === 'Enter') { event.preventDefault(); choose(paletteIndex); }
});
palette?.addEventListener('click', (event) => { if (event.target === palette) closePalette(); });
for (const b of $$('[data-palette-open]')) b.addEventListener('click', openPalette);

document.addEventListener('keydown', (event) => {
	const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); palette.hidden ? openPalette() : closePalette(); }
	else if (event.key === '/' && !typing) { event.preventDefault(); openPalette(); }
	else if (event.key === 'Escape') {
		if (!palette.hidden) closePalette();
		else if (!more.hidden) closeMore();
		else if (!drawer.hidden) location.hash = mainTab || 'overview';
	}
});

// --- counts on the navigation -------------------------------------------------------------------------------------

// Counts of what is waiting, on every place it can be reached from, and in
// the tab's title so a waiting count shows from another tab. Asked again
// every two minutes while the tab is on screen, the moment it comes back on
// screen, and after anything that changes something.
let waiting = 0;
let badgesAt = 0;

async function refreshBadges() {
	badgesAt = Date.now();
	try {
		const o = await api('overview');
		const c = o.counts;
		const n = {
			places: c.pending || 0,
			reports: o.flagged.length,
			events: c.eventsPending || 0,
			feedback: c.feedbackNew || 0,
			push: c.pushDue || 0,
		};
		// The phone's tab bar carries Events and Lost & found; the rest is under More.
		n.lostfound = n.places + n.reports;
		n.more = n.feedback;
		const all = n.events + n.lostfound + n.feedback;
		const set = (key, value) => { for (const b of $$(`[data-badge="${key}"]`)) { b.hidden = !value; b.textContent = value > 99 ? '99+' : String(value); } };
		for (const [key, value] of Object.entries(n)) set(key, value);
		waiting = all;
		titled(document.title);
	} catch { /* badges are a courtesy */ }
}

function titled(text) {
	const head = String(text).replace(/^\(\d+\+?\) /, '');
	document.title = waiting ? `(${waiting > 99 ? '99+' : waiting}) ${head}` : head;
}

function badgesSoon() {
	clearTimeout(badgesSoon.timer);
	badgesSoon.timer = setTimeout(refreshBadges, 800);
}

$('[data-admin-refresh]')?.addEventListener('click', async (event) => {
	const button = event.currentTarget;
	button.classList.add('is-spinning');
	refreshing = true;
	try {
		await drawMain(mainTab || 'overview', parse().arg);
		if (!drawer.hidden) { const d = parse(); if (d.detail) await openDetail(d.detail, d.arg); }
		refreshBadges();
		toast('Up to date.');
	} finally {
		refreshing = false;
		button.classList.remove('is-spinning');
	}
});

// --- signing in and out --------------------------------------------------------------------------

// Static markup only: the sign-in page's few drawings.
const signinArt = (markup) => document.createRange().createContextualFragment(markup);
const SIGNIN_ICONS = {
	google: '<svg class="admin-google-g" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
	lock: '<svg class="ai" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2.5"/></svg>',
	chart: '<svg class="ai" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3.5 19.5h17"/><path d="M5 15.5l4.5-5 4 3.5L20 6.5"/></svg>',
	pin: '<svg class="ai" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
	vote: '<svg class="ai" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 5.5h15v10h-8l-4.5 4v-4h-2.5z"/><path d="M9 10.5l2 2 4-4"/></svg>',
	cup: '<svg class="ai" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 9.5h11v4.5a5.5 5.5 0 0 1-11 0z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8.5 3.5c-1 1.4 1 2 0 3.4M12.5 3.5c-1 1.4 1 2 0 3.4M4 20.5h13"/></svg>',
};

function showSignIn() {
	const reason = /signin=([\w-]+)/.exec(location.hash)?.[1];
	if (reason) history.replaceState(history.state, '', location.pathname);
	clearInterval(livePoll);
	closeDetail();
	root.classList.add('is-signed-out');
	document.title = 'Sign in - All About Nairobi admin';

	const label = element('span', { text: 'Continue with Google' });
	const button = element('a', { class: 'admin-google', href: '/api/admin?r=login' }, [
		signinArt(SIGNIN_ICONS.google),
		element('span', { class: 'admin-google-spin', 'aria-hidden': 'true' }),
		label,
	]);
	// Google can take a moment to answer: say so, and stop a second tap starting a second sign-in.
	button.addEventListener('click', () => {
		button.classList.add('is-busy');
		button.setAttribute('aria-busy', 'true');
		label.textContent = 'Opening Google...';
	});
	// Coming back with the browser's back button restores the page as it was left.
	window.addEventListener('pageshow', () => {
		button.classList.remove('is-busy');
		button.removeAttribute('aria-busy');
		label.textContent = 'Continue with Google';
	});

	const inside = [
		['chart', 'Readers, search and goals'],
		['pin', 'Lost and found, places and events'],
		['vote', 'Nairobi Pulse and the newsletter'],
		['cup', 'Installs and donations'],
	];

	view.replaceChildren(element('section', { class: 'admin-signin', 'aria-labelledby': 'admin-signin-title' }, [
		element('div', { class: 'admin-signin-brand' }, [
			element('div', { class: 'admin-signin-id' }, [
				element('span', { class: 'aa-brand-mark', 'aria-hidden': 'true', text: 'aa' }),
				element('span', {}, [element('strong', { text: 'All About Nairobi' }), element('span', { text: 'Admin' })]),
			]),
			element('h2', { text: 'The whole site, in one place.' }),
			element('ul', { 'aria-label': 'What the admin holds' }, inside.map(([name, text]) =>
				element('li', {}, [signinArt(SIGNIN_ICONS[name]), element('span', { text })]))),
		]),
		element('div', { class: 'admin-signin-form' }, [
			element('p', { class: 'admin-signin-eyebrow', text: 'Owner sign-in' }),
			element('h1', { id: 'admin-signin-title', text: 'Welcome back' }),
			element('p', { class: 'admin-signin-lede', text: "Sign in with the site owner's Google account to open the admin." }),
			reason ? notice(SIGNIN_ERRORS[reason] || SIGNIN_ERRORS.server) : null,
			button,
			element('p', { class: 'admin-signin-safe' }, [
				signinArt(SIGNIN_ICONS.lock),
				element('span', { text: 'Google checks who you are, and this site never sees your password. No other account can get in.' }),
			]),
			element('a', { class: 'admin-signin-back', href: '/', text: '← Back to allaboutnairobi.com' }),
		]),
	]));
}

$('[data-sign-out]')?.addEventListener('click', async () => {
	await fetch('/api/admin?r=logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
	history.replaceState(history.state, '', location.pathname);
	mainTab = null;
	showSignIn();
});

async function start() {
	let me;
	try {
		if (/signin=/.test(location.hash)) throw new AdminError('', 401, 'auth');
		me = await api('me');
	} catch (error) {
		if (error.code === 'auth') return showSignIn();
		root.classList.add('is-signed-out');
		view.replaceChildren(notice(error.message));
		return;
	}
	root.classList.remove('is-signed-out');
	for (const n of $$('[data-admin-email]')) n.textContent = me.email;
	window.addEventListener('hashchange', route);
	route();
	refreshBadges();
	setInterval(() => { if (!document.hidden) refreshBadges(); }, 2 * 60000);
	const back = () => { if (!document.hidden && Date.now() - badgesAt > 20000) refreshBadges(); };
	document.addEventListener('visibilitychange', back);
	window.addEventListener('focus', back);
}

if (root) start();
