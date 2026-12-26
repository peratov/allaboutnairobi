// Lost and found: every rule the service keeps, in one place.
//
// The design is about two risks more than about storage.
//
// 1. Contact details. Whoever lists an item gives a phone or an email so they
//    can be reached, and none of it is ever returned by a public route. A
//    claim ("this is mine", "I found this") goes to the person who listed the
//    item, through their private manage link - never the other way round. So
//    a stranger browsing cannot harvest numbers, and a scammer cannot ring a
//    finder pretending to be an owner without first describing the item.
//
// 2. Identity theft. A found national ID or bank card is the most common thing
//    people want to post, and printing its number makes it a gift. Public text
//    is refused if it carries a long run of digits, an email or a web address,
//    with a message saying why. Finders are told to keep one detail back and
//    ask claimants for it.
//
// There are no accounts. Whoever lists an item gets a private link to manage
// it (a random token, stored only as a hash). A mall or station gets the same
// kind of link to its portal once a person has approved it. The admin is the
// site's owner, signed in with Google - see ../_admin/.

import { createHash, randomBytes } from 'node:crypto';
import vocab from './vocab.mjs';
import { HttpError } from './http.mjs';
import { mayPurge } from './purge.mjs';
import { OWNER_EMAIL } from '../_admin/owner.mjs';
import { CATEGORIES as EVENT_CATEGORIES, CATEGORY_LABELS as EVENT_LABELS } from '../_admin/events.mjs';

export { HttpError };

const { limits } = vocab;
const CATEGORIES = new Set(vocab.categories.map((c) => c.id));
const PLACE_KINDS = new Set(vocab.placeKinds.map((k) => k.id));

const PUBLIC_ITEM = ['ref', 'kind', 'category', 'title', 'details', 'district', 'place_text', 'place_id', 'happened_on', 'status', 'created_at'];
const PUBLIC_PLACE = ['slug', 'name', 'kind', 'district', 'address', 'hours', 'collect_note', 'contact_public'];

const fail = (message, code = 'invalid') => { throw new HttpError(400, message, code); };

// --- small helpers -------------------------------------------------------------------

const pick = (row, keys) => Object.fromEntries(keys.filter((k) => k in row).map((k) => [k, row[k]]));
const hash = (value) => createHash('sha256').update(String(value)).digest('hex');
const token = () => randomBytes(24).toString('base64url');
const now = () => new Date();
const daysFromNow = (days) => new Date(Date.now() + days * 86400000).toISOString();

// Short public references people can say over the phone: no 0/O or 1/I/L.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const reference = (kind) => (kind === 'lost' ? 'L-' : 'F-') +
	Array.from(randomBytes(5), (b) => ALPHABET[b % ALPHABET.length]).join('');

function text(value, { max, required, label }) {
	const clean = String(value ?? '').replace(/\s+/g, ' ').trim();
	if (required && !clean) fail(`${label} is missing.`);
	if (clean.length > max) fail(`${label} is too long - keep it under ${max} characters.`);
	return clean;
}

// The rule that keeps card, account and phone numbers out of public text.
function publicText(value, options) {
	const clean = text(value, options);
	if (/\d[\d\s.\-/]{6,}\d/.test(clean)) {
		fail(`${options.label} has a long number in it. Leave out card, account and phone numbers - anyone could use them. The owner can prove it is theirs another way.`, 'number');
	}
	if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(clean) || /(https?:\/\/|www\.)/i.test(clean)) {
		fail(`${options.label} cannot carry an email address or a link. Contact details go in the private box below.`, 'contact');
	}
	return clean;
}

// Kenyan numbers to +254; anything else with enough digits is kept as typed.
function phone(value) {
	const digits = String(value ?? '').replace(/[^\d+]/g, '');
	if (!digits) return '';
	if (/^0[17]\d{8}$/.test(digits)) return `+254${digits.slice(1)}`;
	if (/^254[17]\d{8}$/.test(digits)) return `+${digits}`;
	// Landlines, which is what a front desk has: 020 and seven digits in Nairobi.
	if (/^0(20\d{7}|[4-6]\d{8})$/.test(digits)) return `+254${digits.slice(1)}`;
	if (/^\+\d{9,15}$/.test(digits)) return digits;
	fail('That phone number does not look right. A Kenyan number is ten digits, like 0712 345 678 or 020 123 4567.', 'phone');
}

function email(value) {
	const clean = String(value ?? '').trim().toLowerCase();
	if (!clean) return '';
	if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(clean) || clean.length > 120) fail('That email address does not look right.', 'email');
	return clean;
}

function contact(body) {
	const result = {
		contact_name: text(body.contact_name, { max: 60, label: 'Your name' }),
		contact_phone: phone(body.contact_phone),
		contact_email: email(body.contact_email),
	};
	if (!result.contact_phone && !result.contact_email) {
		fail('Leave a phone number or an email, so they can reach you. It is never shown publicly.', 'contact');
	}
	return result;
}

function date(value) {
	const clean = String(value ?? '');
	if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) fail('Pick the date it happened.');
	const day = new Date(`${clean}T12:00:00Z`);
	if (Number.isNaN(day.getTime())) fail('Pick the date it happened.');
	if (day > new Date(Date.now() + 86400000)) fail('That date is in the future.');
	if (day < new Date(Date.now() - 365 * 86400000)) fail('That is more than a year ago - too long for a listing to help.');
	return clean;
}

const slugify = (name) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
	.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

// Event submissions: how far ahead a date may be, and the shortest
// description that says what the event is.
const EVENT_AHEAD_DAYS = 540;
const EVENT_MAX_DAYS = 31;
const EVENT_DESCRIPTION_MIN = 40;
const eventRef = () => `E-${Array.from(randomBytes(5), (b) => ALPHABET[b % ALPHABET.length]).join('')}`;
const isoDay = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

// Links belong in the link box and contact details in the private one, so the
// text that will be published carries neither.
function noLinks(clean, label) {
	if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(clean) || /(https?:\/\/|www\.)/i.test(clean)) {
		fail(`${label} cannot carry an email address or a link. The event's link has its own box, and your details go in the private one.`, 'contact');
	}
	return clean;
}

/**
 * An event's poster, as the form made it in the browser: a JPEG or WebP no
 * wider or taller than 1200px, as a data URL. Checked by its first bytes, not
 * by what it says it is. Null when none was sent.
 */
export const POSTER_MAX_BYTES = 450000;
export function cleanPoster(raw) {
	if (!raw) return null;
	const m = /^data:image\/(jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(raw));
	if (!m) fail('The poster could not be read. Try a JPEG or PNG picture.', 'poster');
	const bytes = Buffer.from(m[2], 'base64');
	if (bytes.length > POSTER_MAX_BYTES) fail('The poster is too big. Try a smaller picture.', 'poster');
	const ok = m[1] === 'webp' ? bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP' : bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
	if (!ok) fail('The poster could not be read. Try a JPEG or PNG picture.', 'poster');
	return { type: `image/${m[1]}`, data: m[2] };
}

function eventDay(value, label) {
	const clean = String(value ?? '');
	if (!/^\d{4}-\d{2}-\d{2}$/.test(clean) || Number.isNaN(new Date(`${clean}T12:00:00Z`).getTime())) fail(`Pick ${label}.`, 'date');
	return clean;
}

// --- rate limits ------------------------------------------------------------------------

export function ipHash(req, env = process.env) {
	const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
	const ip = forwarded || req.socket?.remoteAddress || 'unknown';
	// A daily salt: enough to count actions per hour, useless for tracking anyone.
	// The database's own key stands in when no salt is set, so it is never a
	// value that anyone reading this file could use to work back to an address.
	return hash(`${ip}|${env.LOSTFOUND_SALT || env.FIRESTORE_CREDENTIALS || 'lostfound'}|${new Date().toISOString().slice(0, 10)}`).slice(0, 32);
}

// --- settings the admin can change -----------------------------------------------------
//
// Documents in lf_settings: `lostfound` (paused, a message, and hourly
// limits that override vocab.mjs), `banner` (the site-wide notice), `events`
// (pausing submissions), `pulse` (pausing Nairobi Pulse's voting) and
// `newsletter` (pausing sign-ups, double opt-in, the welcome email). Read at
// most every thirty seconds by a warm function, so a change takes effect in
// about that long without every request paying a database read for it.

const SETTINGS_TTL = 30000;
let settingsCache = { at: 0, value: null, name: null };

export async function settingsOf(store) {
	if (settingsCache.name === store.name && Date.now() - settingsCache.at < SETTINGS_TTL) return settingsCache.value;
	const rows = await store.select('lf_settings', { filters: [['id', 'in', ['lostfound', 'banner', 'events', 'pulse', 'newsletter']]] });
	const value = Object.fromEntries(rows.map((row) => [row.id, row]));
	settingsCache = { at: Date.now(), value, name: store.name };
	return value;
}

export const forgetSettings = () => { settingsCache = { at: 0, value: null, name: null }; };

async function refuseIfPaused(store) {
	const lf = (await settingsOf(store)).lostfound;
	if (lf?.paused) throw new HttpError(503, lf.message || 'Lost and found is paused for a short while. Try again later.', 'paused');
}

const LIMIT_KEYS = { report: 'itemsPerHour', claim: 'claimsPerHour', flag: 'flagsPerHour', join: 'joinsPerHour', event: 'eventsPerHour' };

async function limit(store, ip, action, fallback) {
	const override = Number((await settingsOf(store)).lostfound?.limits?.[LIMIT_KEYS[action]]);
	const perHour = Number.isFinite(override) && override > 0 ? override : fallback;
	const since = new Date(Date.now() - 3600000).toISOString();
	const used = await store.count('lf_events', [['ip_hash', 'eq', ip], ['action', 'eq', action], ['created_at', 'gte', since]]);
	if (used >= perHour) throw new HttpError(429, 'That is a lot in one hour. Try again a little later.', 'rate');
	await store.insert('lf_events', { action, ip_hash: ip });
}

// --- reading -----------------------------------------------------------------------------

const live = () => [['status', 'eq', 'open'], ['expires_at', 'gt', now().toISOString()]];

async function placesById(store, ids) {
	const unique = [...new Set(ids.filter(Boolean))];
	if (!unique.length) return new Map();
	const rows = await store.select('lf_places', { filters: [['id', 'in', unique]] });
	return new Map(rows.map((p) => [p.id, p]));
}

async function publicItems(store, rows) {
	const places = await placesById(store, rows.map((r) => r.place_id));
	return rows.map((row) => {
		const item = pick(row, PUBLIC_ITEM);
		const place = places.get(row.place_id);
		delete item.place_id;
		if (place && place.status === 'active') item.place = pick(place, ['slug', 'name']);
		return item;
	});
}

/**
 * Possible matches: the other kind, same category, open, within three weeks of
 * each other, scored on district and shared words. Cheap, explainable, and
 * good enough for a city where most listings will be phones, wallets and IDs.
 */
async function matchesFor(store, item) {
	const day = new Date(`${item.happened_on}T12:00:00Z`).getTime();
	const window = 21 * 86400000;
	const rows = await store.select('lf_items', {
		filters: [
			...live(),
			['kind', 'eq', item.kind === 'lost' ? 'found' : 'lost'],
			['category', 'eq', item.category],
			['happened_on', 'gte', new Date(day - window).toISOString().slice(0, 10)],
			['happened_on', 'lte', new Date(day + window).toISOString().slice(0, 10)],
		],
		limit: 60,
	});
	const words = (row) => new Set(`${row.title} ${row.details || ''} ${row.place_text || ''}`.toLowerCase().match(/[a-z]{3,}/g) || []);
	const mine = words(item);
	const scored = rows
		.filter((row) => row.ref !== item.ref)
		.map((row) => {
			let score = row.district && row.district === item.district ? 3 : 0;
			for (const word of words(row)) if (mine.has(word)) score += 1;
			score -= Math.abs(new Date(`${row.happened_on}T12:00:00Z`).getTime() - day) / (7 * 86400000);
			return { row, score };
		})
		.sort((a, b) => b.score - a.score)
		.slice(0, 4)
		.map((s) => s.row);
	return publicItems(store, scored);
}

let summaryCache = { at: 0, value: null };
export const forgetSummary = () => { summaryCache = { at: 0, value: null }; };

// --- the routes ----------------------------------------------------------------------------

// A place is public only once a person has checked it in the admin. With no
// admin set up nobody could, so joining waits rather than taking requests that
// would never be answered.
const canCheckPlaces = (env) => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && String(env.ADMIN_SESSION_SECRET || '').length >= 32) || env.ADMIN_DEV_LOGIN === '1';

export const routes = {
	async meta({ store, env }) {
		const lf = (await settingsOf(store)).lostfound;
		return { ok: true, vocab, paused: lf?.paused ? (lf.message || 'Lost and found is paused for a short while.') : null, joining: canCheckPlaces(env) };
	},

	// The site-wide notice, for every page. Public, and cached at the edge for a
	// minute (see lost-found.mjs), so a busy day costs one read a minute.
	async notice({ store }) {
		const b = (await settingsOf(store)).banner;
		const live = b?.active && b.text && (!b.until || b.until >= new Date().toISOString().slice(0, 10));
		return { banner: live ? pick(b, ['version', 'text', 'tone', 'link', 'link_text']) : null };
	},

	async items({ store, query }) {
		const filters = live();
		if (query.kind === 'lost' || query.kind === 'found') filters.push(['kind', 'eq', query.kind]);
		if (CATEGORIES.has(query.category)) filters.push(['category', 'eq', query.category]);
		if (/^[a-z0-9-]{2,60}$/.test(query.district || '')) filters.push(['district', 'eq', query.district]);
		const words = String(query.q || '').toLowerCase().match(/[a-z0-9]{2,}/g)?.slice(0, 4) || [];
		if (words.length) filters.push(['', 'words', { columns: ['title', 'details', 'place_text'], words }]);
		const page = Math.max(0, Math.min(50, parseInt(query.page, 10) || 0));
		// A caller may ask for a smaller page, never a larger one.
		const size = Math.max(1, Math.min(limits.pageSize, parseInt(query.limit, 10) || limits.pageSize));
		const rows = await store.select('lf_items', {
			filters, order: ['created_at', 'desc'], limit: size + 1, offset: page * size,
		});
		return { items: await publicItems(store, rows.slice(0, size)), more: rows.length > size };
	},

	// The hub's headline: what is open, and what has gone home.
	// Kept five minutes by a warm function - the two open counts read every
	// open listing, since the expiry check runs here, not in Firestore.
	async summary({ store }) {
		if (summaryCache.value && Date.now() - summaryCache.at < 300000) return summaryCache.value;
		const [lost, found, returned] = await Promise.all([
			store.count('lf_items', [...live(), ['kind', 'eq', 'lost']]),
			store.count('lf_items', [...live(), ['kind', 'eq', 'found']]),
			store.count('lf_items', [['status', 'eq', 'returned']]),
		]);
		summaryCache = { at: Date.now(), value: { lost, found, returned } };
		return summaryCache.value;
	},

	async item({ store, query }) {
		const [row] = await store.select('lf_items', { filters: [['ref', 'eq', String(query.ref || '').toUpperCase()]] });
		// 'waiting': logged by a place that has not been checked yet - never public.
		if (!row || row.status === 'hidden' || row.status === 'waiting') throw new HttpError(404, 'That listing is not here any more.', 'gone');
		const [item] = await publicItems(store, [row]);
		const open = row.status === 'open' && row.expires_at > now().toISOString();
		return { item, matches: open ? await matchesFor(store, row) : [] };
	},

	async report({ store, body, ip, base }) {
		await refuseIfPaused(store);
		if (body.website) fail('Something went wrong.'); // the honeypot
		const kind = body.kind === 'lost' || body.kind === 'found' ? body.kind : fail('Say whether you lost it or found it.');
		if (!CATEGORIES.has(body.category)) fail('Pick what kind of thing it is.');
		const row = {
			kind,
			category: body.category,
			title: publicText(body.title, { max: limits.titleMax, required: true, label: 'What it is' }),
			details: publicText(body.details, { max: limits.detailsMax, label: 'The description' }),
			district: /^[a-z0-9-]{2,60}$/.test(body.district || '') ? body.district : null,
			place_text: publicText(body.place_text, { max: limits.placeTextMax, required: true, label: 'Where' }),
			happened_on: date(body.happened_on),
			...contact(body),
		};
		await limit(store, ip, 'report', limits.itemsPerHour);
		const secret = token();
		const saved = await store.insert('lf_items', {
			...row,
			ref: reference(kind),
			manage_token_hash: hash(secret),
			ip_hash: ip,
			expires_at: daysFromNow(limits.itemDays),
		});
		return {
			ref: saved.ref,
			manage: `${base}/lost-and-found/manage#t=${secret}`,
			matches: await matchesFor(store, saved),
		};
	},

	async claim({ store, body, ip, notify, base }) {
		await refuseIfPaused(store);
		const [item] = await store.select('lf_items', { filters: [['ref', 'eq', String(body.ref || '').toUpperCase()]] });
		if (!item || item.status !== 'open') throw new HttpError(404, 'That listing is closed.', 'gone');
		const message = text(body.message, { max: limits.messageMax, required: true, label: 'Your message' });
		if (message.length < 15) fail('Say a little more - what makes it yours, or where you found it.');
		const who = contact(body);
		await limit(store, ip, 'claim', limits.claimsPerHour);
		await store.insert('lf_claims', { item_id: item.id, message, ...who, ip_hash: ip });
		// Tell whoever holds the item: the person who listed it, or the place.
		let to = item.contact_email;
		if (item.place_id) {
			const [place] = await store.select('lf_places', { filters: [['id', 'eq', item.place_id]] });
			to = place?.contact_email || to;
		}
		if (to) {
			await notify({
				to,
				subject: `Someone replied about ${item.ref}: ${item.title}`,
				text: `Someone has replied to your lost and found listing ${item.ref} (${item.title}).\n\n` +
					`Open your private link to read it and to see how to reach them. If you lost that link, ` +
					`reply to this email.\n\n${base}/lost-and-found`,
			});
		}
		return { ok: true };
	},

	async flag({ store, body, ip }) {
		const [item] = await store.select('lf_items', { filters: [['ref', 'eq', String(body.ref || '').toUpperCase()]] });
		if (!item) throw new HttpError(404, 'That listing is not here any more.', 'gone');
		await limit(store, ip, 'flag', limits.flagsPerHour);
		const reason = text(body.reason, { max: 200, label: 'The reason' });
		await store.insert('lf_events', { action: 'flagged', ip_hash: ip, item_id: item.id, note: reason });
		const flags = (item.flags || 0) + 1;
		// Three reports take a listing down until someone looks at it.
		await store.update('lf_items', [['id', 'eq', item.id]], { flags, ...(flags >= 3 ? { status: 'hidden' } : {}) });
		return { ok: true };
	},

	// --- whoever listed an item ---

	async manage({ store, method, body, secret }) {
		if (!secret) throw new HttpError(401, 'This link is missing its key.', 'auth');
		const [item] = await store.select('lf_items', { filters: [['manage_token_hash', 'eq', hash(secret)]] });
		if (!item) throw new HttpError(404, 'This link does not open any listing. It may have been mistyped.', 'auth');

		if (method === 'POST') {
			const actions = {
				returned: () => store.update('lf_items', [['id', 'eq', item.id]], { status: 'returned', ended_at: new Date().toISOString() }),
				close: () => store.update('lf_items', [['id', 'eq', item.id]], { status: 'closed', ended_at: new Date().toISOString() }),
				reopen: () => store.update('lf_items', [['id', 'eq', item.id]], { status: 'open', expires_at: daysFromNow(limits.itemDays) }),
				accept: () => store.update('lf_claims', [['id', 'eq', body.claim], ['item_id', 'eq', item.id]], { status: 'accepted' }),
				decline: () => store.update('lf_claims', [['id', 'eq', body.claim], ['item_id', 'eq', item.id]], { status: 'declined' }),
			};
			if (!actions[body.action]) fail('Unknown action.');
			if (item.status === 'hidden') throw new HttpError(403, 'This listing was taken down after reports.', 'hidden');
			await actions[body.action]();
			return routes.manage({ store, method: 'GET', secret });
		}

		const claims = await store.select('lf_claims', { filters: [['item_id', 'eq', item.id]], order: ['created_at', 'desc'] });
		const [publicItem] = await publicItems(store, [item]);
		return {
			item: { ...publicItem, expires_at: item.expires_at, contact_name: item.contact_name, contact_phone: item.contact_phone, contact_email: item.contact_email },
			claims: claims.map((c) => pick(c, ['id', 'message', 'contact_name', 'contact_phone', 'contact_email', 'status', 'created_at'])),
			matches: item.status === 'open' ? await matchesFor(store, item) : [],
		};
	},

	// --- places: malls, stations, businesses ---

	async places({ store }) {
		const rows = await store.select('lf_places', { filters: [['status', 'eq', 'active']], order: ['name', 'asc'] });
		const counts = await Promise.all(rows.map((p) => store.count('lf_items', [...live(), ['place_id', 'eq', p.id]])));
		return { places: rows.map((p, i) => ({ ...pick(p, PUBLIC_PLACE), holding: counts[i] })) };
	},

	async place({ store, query }) {
		const [place] = await store.select('lf_places', { filters: [['slug', 'eq', String(query.slug || '')], ['status', 'eq', 'active']] });
		if (!place) throw new HttpError(404, 'That place is not on lost and found.', 'gone');
		const rows = await store.select('lf_items', { filters: [...live(), ['place_id', 'eq', place.id]], order: ['created_at', 'desc'], limit: 100 });
		return { place: pick(place, PUBLIC_PLACE), items: await publicItems(store, rows) };
	},

	async join({ store, body, ip, notify, env, base }) {
		await refuseIfPaused(store);
		if (body.website) fail('Something went wrong.');
		if (!canCheckPlaces(env)) throw new HttpError(503, 'We are adding the first places by hand. Write to us from the contact page.', 'closed');
		const name = text(body.name, { max: 80, required: true, label: 'The name of the place' });
		if (!PLACE_KINDS.has(body.kind)) fail('Pick what kind of place it is.');
		const row = {
			name,
			kind: body.kind,
			district: /^[a-z0-9-]{2,60}$/.test(body.district || '') ? body.district : null,
			address: text(body.address, { max: 140, required: true, label: 'The address' }),
			hours: text(body.hours, { max: 100, label: 'Opening hours' }),
			collect_note: text(body.collect_note, { max: 200, label: 'Where to collect' }),
			contact_public: text(body.contact_public, { max: 60, label: 'The public contact' }),
			...contact(body),
		};
		if (!row.contact_email) fail('Leave an email - your portal link is sent there too, in case you lose it.', 'contact');
		if (!row.contact_phone) fail('Leave a phone number - it is how we check the place is yours before its page goes up.', 'phone');
		await limit(store, ip, 'join', limits.joinsPerHour);
		let slug = slugify(name) || 'place';
		if ((await store.count('lf_places', [['slug', 'eq', slug]])) > 0) slug = `${slug}-${randomBytes(2).toString('hex')}`;
		// The portal works from this moment, so a place can start logging what
		// it holds while it waits. Nothing it logs is public - not the page, not
		// the items - until a person has checked the place and approved it.
		const portal = token();
		await store.insert('lf_places', { ...row, slug, status: 'pending', portal_token_hash: hash(portal) });
		const link = `${base}/lost-and-found/portal#t=${portal}`;
		const page = `${base}/lost-and-found/place?p=${slug}`;
		await notify({
			to: row.contact_email,
			subject: `Your lost and found portal for ${name}`,
			text: `This is the private portal link for ${name} on All About Nairobi's lost and found. Anyone with it can log and close items for ${name}, so keep it to the staff who handle lost property:\n\n${link}\n\nYou can log what you are holding now. We will call ${row.contact_phone} to check the place is yours; once we have, your public page goes up with everything you have logged:\n\n${page}\n\nNothing is shown to the public before then.`,
		});
		await notify({
			to: env.LOSTFOUND_ADMIN_EMAIL || OWNER_EMAIL,
			subject: `Lost and found: ${name} wants a page`,
			text: `${name} (${row.kind}) has joined lost and found and is waiting to be checked.\n\nReview it: ${base}/admin#place=${slug}`,
		});
		return { ok: true, slug, portal: link, page, emailed: Boolean(env.RESEND_API_KEY && env.LOSTFOUND_FROM) };
	},

	async portal({ store, method, body, secret, base }) {
		if (!secret) throw new HttpError(401, 'This link is missing its key.', 'auth');
		const [place] = await store.select('lf_places', { filters: [['portal_token_hash', 'eq', hash(secret)]] });
		if (!place) throw new HttpError(404, 'This portal link does not open any place. It may have been replaced by a newer one.', 'auth');
		if (place.status === 'suspended') throw new HttpError(404, 'This place is suspended. Write to us through the contact page to have it reopened.', 'auth');
		if (place.status === 'rejected') throw new HttpError(404, 'This place was not approved. Write to us through the contact page if you think that is a mistake.', 'auth');
		// Until it is checked, what a place logs waits rather than going up.
		const pending = place.status === 'pending';
		const openStatus = pending ? 'waiting' : 'open';

		if (method === 'POST') {
			const own = async (ref) => {
				const [item] = await store.select('lf_items', { filters: [['ref', 'eq', String(ref || '')], ['place_id', 'eq', place.id]] });
				if (!item) fail('That item is not one of yours.');
				return item;
			};
			if (body.action === 'add') {
				await refuseIfPaused(store);
				if (!CATEGORIES.has(body.category)) fail('Pick what kind of thing it is.');
				await store.insert('lf_items', {
					kind: 'found',
					category: body.category,
					title: publicText(body.title, { max: limits.titleMax, required: true, label: 'What it is' }),
					details: publicText(body.details, { max: limits.detailsMax, label: 'The description' }),
					district: place.district,
					place_text: publicText(body.place_text || place.name, { max: limits.placeTextMax, label: 'Where in the building' }),
					place_id: place.id,
					happened_on: date(body.happened_on),
					ref: reference('found'),
					status: openStatus,
					expires_at: daysFromNow(limits.placeItemDays),
				});
			} else if (['returned', 'close', 'reopen'].includes(body.action)) {
				const item = await own(body.ref);
				if (item.status === 'hidden') fail('That item was taken down after reports and is with us to check.');
				const status = { returned: 'returned', close: 'closed', reopen: openStatus }[body.action];
				await store.update('lf_items', [['id', 'eq', item.id]], { status, ...(status === openStatus ? { expires_at: daysFromNow(limits.placeItemDays) } : { ended_at: new Date().toISOString() }) });
			} else if (body.action === 'accept' || body.action === 'decline') {
				const [claim] = await store.select('lf_claims', { filters: [['id', 'eq', String(body.claim || '')]] });
				if (!claim) fail('That reply is not here.');
				const [item] = await store.select('lf_items', { filters: [['id', 'eq', claim.item_id], ['place_id', 'eq', place.id]] });
				if (!item) fail('That reply is not about one of your items.');
				await store.update('lf_claims', [['id', 'eq', claim.id]], { status: body.action === 'accept' ? 'accepted' : 'declined' });
			} else if (body.action === 'details') {
				await store.update('lf_places', [['id', 'eq', place.id]], {
					// The name and address are what gets checked, so the place
					// can put them right until then, and only the admin after.
					...(pending ? {
						name: text(body.name ?? place.name, { max: 80, required: true, label: 'The name of the place' }),
						address: text(body.address ?? place.address, { max: 140, required: true, label: 'The address' }),
					} : {}),
					hours: text(body.hours, { max: 100, label: 'Opening hours' }),
					collect_note: text(body.collect_note, { max: 200, label: 'Where to collect' }),
					contact_public: text(body.contact_public, { max: 60, label: 'The public contact' }),
				});
			} else fail('Unknown action.');
			return routes.portal({ store, method: 'GET', secret, base });
		}

		const items = await store.select('lf_items', { filters: [['place_id', 'eq', place.id], ['status', 'neq', 'hidden']], order: ['created_at', 'desc'], limit: 200 });
		const ids = items.map((i) => i.id);
		const claims = ids.length ? await store.select('lf_claims', { filters: [['item_id', 'in', ids]], order: ['created_at', 'desc'], limit: 200 }) : [];
		const refById = new Map(items.map((i) => [i.id, i.ref]));
		return {
			place: { ...pick(place, PUBLIC_PLACE), status: place.status, page: `${base}/lost-and-found/place?p=${place.slug}` },
			items: items.map((i) => ({ ...pick(i, PUBLIC_ITEM), expires_at: i.expires_at })),
			claims: claims.map((c) => ({ ...pick(c, ['id', 'message', 'contact_name', 'contact_phone', 'contact_email', 'status', 'created_at']), ref: refById.get(c.item_id) })),
		};
	},

	// --- events: an organiser asks for a listing on /events ---
	//
	// Nothing submitted here is published by it. A submission waits in
	// ev_submissions until the admin approves it, which commits it to the
	// events calendar like any other edit (see ../_admin/routes.mjs), so it goes
	// through the build and its checks. The organiser's name, email and phone
	// are for that check and for telling them the outcome; they are never on the
	// site, and they are blanked thirty days after the decision.

	async 'event-meta'({ store }) {
		const ev = (await settingsOf(store)).events;
		return {
			categories: EVENT_CATEGORIES.map((id) => ({ id, label: EVENT_LABELS[id] })),
			earliest: isoDay(0),
			latest: isoDay(EVENT_AHEAD_DAYS),
			paused: ev?.paused ? (ev.message || 'Event submissions are paused for a short while. Try again later.') : null,
		};
	},

	async event({ store, body, ip, notify, env, base }) {
		const ev = (await settingsOf(store)).events;
		if (ev?.paused) throw new HttpError(503, ev.message || 'Event submissions are paused for a short while. Try again later.', 'paused');
		if (body.website) fail('Something went wrong.'); // the honeypot

		const title = noLinks(text(body.title, { max: 100, required: true, label: 'The name of the event' }), 'The name of the event');
		if (title.length < 4) fail('Give the event its full name.');
		const starts = eventDay(body.starts, 'the day it starts');
		if (starts < isoDay(0)) fail('That date has passed. List events that are still to come.', 'date');
		if (starts > isoDay(EVENT_AHEAD_DAYS)) fail('That is more than eighteen months away. List it closer to the time.', 'date');
		let ends = '';
		if (body.ends) {
			ends = eventDay(body.ends, 'the day it ends');
			if (ends < starts) fail('The last day has to be on or after the first.', 'date');
			if ((new Date(ends) - new Date(starts)) / 86400000 > EVENT_MAX_DAYS) fail('That runs for more than a month. For a season or an exhibition, list its opening.', 'date');
			if (ends === starts) ends = '';
		}
		const category = EVENT_CATEGORIES.includes(body.category) ? body.category : fail('Pick what kind of event it is.');
		const url = String(body.url ?? '').trim();
		if (url && (!/^https:\/\/[^\s]+\.[^\s]+$/.test(url) || url.length > 300)) fail('The link has to be a full web address starting with https://', 'url');
		const description = noLinks(text(body.description, { max: 900, required: true, label: 'The description' }), 'The description');
		if (description.length < EVENT_DESCRIPTION_MIN) fail('Say a little more about it - what happens, and who it is for.');

		// The outcome is emailed, so an email is the one contact that is required.
		if (!String(body.contact_email ?? '').trim()) fail('Leave your email - it is how you hear that your event is on the site.', 'contact');
		const poster = cleanPoster(body.poster);
		const row = {
			title,
			starts,
			ends,
			time: noLinks(text(body.time, { max: 40, label: 'The time' }), 'The time'),
			venue: noLinks(text(body.venue, { max: 140, required: true, label: 'The venue' }), 'The venue'),
			area: noLinks(text(body.area, { max: 80, label: 'The area' }), 'The area'),
			organiser: noLinks(text(body.organiser, { max: 100, required: true, label: 'Who is organising it' }), 'Who is organising it'),
			category,
			price: noLinks(text(body.price, { max: 60, label: 'The price' }), 'The price'),
			url,
			description,
			// The poster itself waits in ev_posters, apart from the row, so the
			// admin's lists never read it; this only says there is one.
			poster: Boolean(poster),
			...contact(body),
		};

		// The same event sent twice, waiting both times, is one event.
		const sameDay = await store.select('ev_submissions', { filters: [['starts', 'eq', starts]], limit: 100 });
		const key = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '');
		if (sameDay.some((s) => s.status === 'pending' && key(s.title) === key(title))) {
			throw new HttpError(409, 'That event is already waiting to be checked. You will hear by email once it has been.', 'duplicate');
		}

		await limit(store, ip, 'event', limits.eventsPerHour);
		const saved = await store.insert('ev_submissions', { ...row, ref: eventRef(), ip_hash: ip });
		if (poster) await store.write([{ table: 'ev_posters', id: saved.ref, set: { ...poster, created_at: new Date().toISOString() } }]);
		await notify({
			to: env.LOSTFOUND_ADMIN_EMAIL || OWNER_EMAIL,
			subject: `Event to approve: ${title}`,
			text: `${row.organiser} sent an event for ${starts}: ${title}, at ${row.venue}.\n\nReview it: ${base}/admin#submission=${saved.ref}`,
		});
		await notify({
			to: row.contact_email,
			subject: `We have your event: ${title}`,
			text: `Thank you for sending ${title} (${starts}) to All About Nairobi.\n\nEvery event is checked by a person before it goes on the site. You will get another email when it is listed, or if it cannot be.\n\nYour reference is ${saved.ref}.\n\n${base}/events`,
		});
		return { ok: true, ref: saved.ref };
	},

	// --- the daily purge, run by Vercel Cron ---
	//
	// /terms promises that contact details do not outlive their use, and a
	// promise like that has to be enforced by something that runs whether or
	// not anyone remembers. Thirty days after a listing has ended - expired,
	// closed or sorted - its name, phone and email are blanked; after ninety
	// days, so are the replies'. The listing text stays, since it was public.
	async purge({ store, env, authorization }) {
		await mayPurge({ store, env, authorization, name: 'lost-found' });
		const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
		const blank = { contact_name: null, contact_phone: null, contact_email: null };
		const expired = await store.update('lf_items', [['expires_at', 'lt', cutoff]], blank);
		const ended = await store.update('lf_items', [['status', 'in', ['returned', 'closed', 'hidden']], ['created_at', 'lt', cutoff]], blank);
		const replies = await store.update('lf_claims', [['created_at', 'lt', new Date(Date.now() - 90 * 86400000).toISOString()]], blank);
		const events = await store.update('lf_events', [['created_at', 'lt', cutoff]], { ip_hash: null });
		// A place that was turned down: who asked, thirty days after the answer.
		const refused = (await store.select('lf_places', { filters: [['status', 'eq', 'rejected']] })).filter((p) => p.decided_at && p.decided_at < cutoff && (p.contact_name || p.contact_phone || p.contact_email));
		for (const p of refused) await store.update('lf_places', [['id', 'eq', p.id]], blank);
		// An event's organiser, thirty days after it was approved or turned down.
		const submissions = await store.update('ev_submissions', [['status', 'in', ['approved', 'rejected']], ['decided_at', 'lt', cutoff]], { ...blank, ip_hash: null });
		// A turned-down event's poster goes with its organiser's details. An
		// approved one's went into the site, and was deleted here on approval.
		const posters = submissions.filter((s) => s.poster && s.status === 'rejected');
		if (posters.length) {
			await store.write(posters.map((s) => ({ table: 'ev_posters', id: s.ref, remove: true })));
			await store.update('ev_submissions', [['ref', 'in', posters.map((s) => s.ref)]], { poster: false });
		}
		return { ok: true, items: expired.length + ended.length, replies: replies.length, events: events.length, submissions: submissions.length };
	},
};

// --- for the admin ---------------------------------------------------------------------

/**
 * Approve a place, or give it a new portal link: either way a fresh key, the
 * old one stops working, and the link is emailed to the place when email is
 * set up. Returned once, to the admin, and never stored.
 */
export async function issuePortal({ store, place, base, notify }) {
	const portal = token();
	await store.update('lf_places', [['id', 'eq', place.id]], { status: 'active', portal_token_hash: hash(portal) });
	await publishWaiting(store, place);
	const link = `${base}/lost-and-found/portal#t=${portal}`;
	if (place.contact_email) {
		await notify({
			to: place.contact_email,
			subject: `Your lost and found portal for ${place.name}`,
			text: `${place.name} is on All About Nairobi's lost and found.\n\nThis is your private portal link. Anyone with it can list and close items for ${place.name}, so keep it to the staff who handle lost property:\n\n${link}\n\nYour public page: ${base}/lost-and-found/place?p=${place.slug}`,
		});
	}
	return link;
}

/**
 * Approve a place that already holds its portal - every place that joined
 * since the portal began working at once. Its key keeps working, its page
 * goes up, and whatever it logged while it waited goes up with it. A place
 * from before then has no key, and is issued one.
 */
export async function approvePlace({ store, place, base, notify }) {
	if (!place.portal_token_hash) return issuePortal({ store, place, base, notify });
	await store.update('lf_places', [['id', 'eq', place.id]], { status: 'active' });
	await publishWaiting(store, place);
	if (place.contact_email) {
		await notify({
			to: place.contact_email,
			subject: `${place.name} is live on lost and found`,
			text: `We have checked ${place.name}, and its lost and found page is live:\n\n${base}/lost-and-found/place?p=${place.slug}\n\nEverything you logged while you waited is on it now, and in every search on the site. Keep using the same private portal link to log and close items.\n\nPut the page where people will see it: on your website, and on the sign your portal prints for your desk.`,
		});
	}
	return null;
}

/** What a place logged before it was checked goes up, with its full time to run. */
async function publishWaiting(store, place) {
	await store.update('lf_items', [['place_id', 'eq', place.id], ['status', 'eq', 'waiting']], { status: 'open', expires_at: daysFromNow(limits.placeItemDays) });
}

export const rules = { pick, text, publicText, date, live, placesById, CATEGORIES, PLACE_KINDS, limits, daysFromNow, isoDay };
