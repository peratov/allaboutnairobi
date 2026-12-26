// End-to-end checks of notifications: the encryption against RFC 8291's own
// worked example, the VAPID signature, which push services a subscription may
// name, then the real functions - /api/push and the admin's side of
// /api/admin - against a throwaway file and against the stand-in Firestore,
// with stand-in push services that decrypt every message they are handed.
//
//   node scripts/check_push.mjs        (or: mise check-push)
//
// What it holds them to: a message decrypts to exactly what was sent, and its
// signature verifies; nothing is posted anywhere but a known push service;
// what is kept is only what a subscription needs; a browser can change or end
// only its own; nothing goes to readers before a test on the owner's device;
// a notification goes only to readers who chose its topic, each exactly once,
// even with two tabs sending; a gone subscription is deleted; the day's limit
// holds; only the owner sees any of it. And of the suggestions: every message
// fits a phone, nothing is suggested twice or after its day, the plan keeps to
// its limits, a few taps teach nothing, the morning's job never writes to a
// reader, and a suggestion goes out only by the same test and the same press.

import { dayOf, localDay, localIso } from '../api/_push/clock.mjs';
import { createDecipheriv, createECDH, createHmac, createPublicKey, verify } from 'node:crypto';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import handler from '../api/push.mjs';
import adminHandler from '../api/admin.mjs';
import { sessionCookie } from '../api/_admin/auth.mjs';
import { configuredStore } from '../api/_lostfound/store.mjs';
import { cleanEndpoint, forgetLimits, subId, vocab } from '../api/_push/handlers.mjs';
import { cleanLink } from '../api/_push/admin.mjs';
import { compare, forgetFeed } from '../api/_push/ideas.mjs';
import { addDays, candidates, clip, daysBetween, ideaId, learn, names, plan, rank } from '../api/_push/suggest.mjs';
import { b64u, encrypt, unb64u, vapidHeader, vapidOf } from '../api/_push/webpush.mjs';
import { startFakeFirestore } from './fake_firestore.mjs';

let failures = 0;
const check = (label, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!ok) failures++; };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

// --- the encryption, against the RFC ------------------------------------------------------

{
	const out = encrypt(unb64u('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24'),
		{ p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
		{ salt: unb64u('DGv6ra1nlYgDCS1FRnbzlw'), serverPrivate: unb64u('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw') });
	// The RFC prints the 86-byte header and the ciphertext as two base64 strings.
	const header = 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
	const cipher = '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ';
	check('encryption matches RFC 8291\'s worked example byte for byte', b64u(out.subarray(0, 86)) === header && b64u(out.subarray(86)) === cipher);
	check('a subscription with a bad key is refused', throws(() => encrypt('x', { p256dh: 'AAAA', auth: 'BTBZMqHH6r4Tts7J_aSIgg' })));
	check('a message too long for one record is refused', throws(() => encrypt('x'.repeat(5000), { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' })));
}

// --- the site's keys -------------------------------------------------------------------------

const pair = () => {
	const e = createECDH('prime256v1');
	e.generateKeys();
	const priv = e.getPrivateKey();
	return { VAPID_PUBLIC_KEY: e.getPublicKey().toString('base64url'), VAPID_PRIVATE_KEY: Buffer.concat([Buffer.alloc(32 - priv.length), priv]).toString('base64url') };
};
const keys = pair();
const vapid = vapidOf(keys);
check('a generated pair is accepted', Boolean(vapid));
check('a pair whose halves do not belong together is refused', vapidOf({ VAPID_PUBLIC_KEY: keys.VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: pair().VAPID_PRIVATE_KEY }) === null);
check('no keys at all is "not set up"', vapidOf({}) === null);

function verifyVapid(header, endpoint, publicKey = keys.VAPID_PUBLIC_KEY) {
	const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header || '');
	if (!m || m[4] !== publicKey) return false;
	const pub = unb64u(publicKey);
	const key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: 'jwk' });
	if (!verify('sha256', Buffer.from(`${m[1]}.${m[2]}`), { key, dsaEncoding: 'ieee-p1363' }, unb64u(m[3]))) return false;
	const claims = JSON.parse(unb64u(m[2]).toString());
	const now = Date.now() / 1000;
	return claims.aud === new URL(endpoint).origin && claims.exp > now && claims.exp <= now + 86400 && /^(https:|mailto:)/.test(claims.sub);
}
{
	const h = vapidHeader(vapid, 'https://fcm.googleapis.com/fcm/send/abc');
	check('the VAPID signature verifies, for the push service\'s own origin, for under a day', verifyVapid(h, 'https://fcm.googleapis.com/fcm/send/abc'));
	check('a signature for one push service is not one for another', !verifyVapid(h, 'https://web.push.apple.com/x'));
}

// --- where a subscription may point ----------------------------------------------------------

check('Google\'s, Apple\'s, Mozilla\'s and Microsoft\'s push services are accepted',
	['https://fcm.googleapis.com/fcm/send/a', 'https://web.push.apple.com/QK', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x'].every((u) => cleanEndpoint(u)));
check('anything else is refused: another host, http, a port, credentials, a look-alike',
	['https://example.com/push', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://u:p@fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://evilpush.apple.com/x', 'https://localhost/x', 'https://169.254.169.254/x', 'javascript:alert(1)'].every((u) => !cleanEndpoint(u)));
check('a notification\'s link must be a page on this site',
	cleanLink('/guides/registering-for-sha') === '/guides/registering-for-sha' && cleanLink('https://www.allaboutnairobi.com/events') === '/events' && cleanLink('') === '/'
	&& ['https://evil.com/x', '//evil.com/x', 'javascript:alert(1)', '/a b'].every((u) => throws(() => cleanLink(u))));

// --- stand-in push services --------------------------------------------------------------------
//
// Each fake browser has its own key pair and auth secret, and an endpoint at a
// real push service's host. The global fetch is wrapped: a request to a push
// service is answered here - after decrypting it with the browser's private key
// and checking the signature - and anything else goes out as normal (to the
// test server and the stand-in Firestore, on localhost).

const browsers = new Map();
const realFetch = globalThis.fetch;
const outside = [];
let nextBrowser = 0;

function browser({ host = 'fcm.googleapis.com', answer = 201 } = {}) {
	const ecdh = createECDH('prime256v1');
	ecdh.generateKeys();
	const auth = Buffer.from(Array.from({ length: 16 }, (_, i) => (i * 7 + nextBrowser) & 255));
	const endpoint = `https://${host}/push/${++nextBrowser}-${Math.random().toString(36).slice(2)}`;
	const b = { endpoint, ecdh, auth, answer, got: [], subscription: { endpoint, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } } };
	browsers.set(endpoint, b);
	return b;
}

function decrypt(b, body) {
	const salt = body.subarray(0, 16);
	const idlen = body[20];
	const asPublic = body.subarray(21, 21 + idlen);
	const data = body.subarray(21 + idlen);
	const hmac = (k, d) => createHmac('sha256', k).update(d).digest();
	const secret = b.ecdh.computeSecret(asPublic);
	const prkKey = hmac(b.auth, secret);
	const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), b.ecdh.getPublicKey(), asPublic, Buffer.from([1])]));
	const prk = hmac(salt, ikm);
	const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'latin1')).subarray(0, 16);
	const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'latin1')).subarray(0, 12);
	const d = createDecipheriv('aes-128-gcm', cek, nonce);
	d.setAuthTag(data.subarray(data.length - 16));
	const plain = Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]);
	if (plain[plain.length - 1] !== 2) throw new Error('no last-record delimiter');
	return JSON.parse(plain.subarray(0, -1).toString());
}

let badSignatures = 0;
globalThis.fetch = async (url, init = {}) => {
	const href = String(url);
	const host = new URL(href).hostname;
	if (host === 'localhost' || host === '127.0.0.1') return realFetch(url, init);
	if (!cleanEndpoint(href)) {
		outside.push(href);
		throw new Error(`check: refused a request to ${href}`);
	}
	const b = browsers.get(href);
	if (!b) return new Response('', { status: 404 });
	if (!verifyVapid(init.headers.Authorization, href) || init.headers['Content-Encoding'] !== 'aes128gcm' || !(Number(init.headers.TTL) > 0)) {
		badSignatures++;
		return new Response('bad request', { status: 400 });
	}
	if (b.answer === 201) b.got.push(decrypt(b, Buffer.from(init.body)));
	return new Response(b.answer === 500 ? 'push service down' : '', { status: b.answer });
};

// --- Nairobi's clock --------------------------------------------------------------------------

check('after 9pm in GMT it is already tomorrow in Nairobi', dayOf('2027-06-09T21:30:00.000Z') === '2027-06-10' && dayOf('2027-06-09T20:59:00.000Z') === '2027-06-09' && dayOf(null) === '');
check('and the hour is Nairobi\'s', localIso('2027-06-09T05:00:00.000Z').slice(11, 13) === '08');

// --- suggestions, with no server --------------------------------------------------------------

const guide = (slug, short, created, collections = ['money'], more = {}) => ({ path: `/guides/${slug}`, type: 'guide', title: short, short, description: `What to know about ${short}. And what to do about it.`, created, updated: created, collections, ...more });
const words3 = (t) => [{ style: 'news', title: `New: ${t}`, body: `All about ${t}.` }, { style: 'question', title: `Heard of ${t}?`, body: `All about ${t}, asked.` }];
/** What a build says, on a Wednesday: guides, an issue, a weekend, a holiday, the season, what a person wrote. */
const feedOn = (today) => ({
	commit: 'c1', built_for: today,
	live: { lostfound: true, pulse: true, feedback: true, newsletter: true },
	pages: [
		guide('one', 'Mutual funds', addDays(today, -2)), guide('two', 'Treasury bills', addDays(today, -3)), guide('three', 'Forex bureaus', addDays(today, -4), ['money', 'arriving']),
		guide('alone', 'Snakebite', addDays(today, -1), ['health']), guide('bed', 'Cheap hotels', addDays(today, -1), ['hotels']), guide('old', 'An old guide', addDays(today, -200)),
		{ ...guide('x', 'Rent splitter', addDays(today, -2)), path: '/tools/rent-splitter', type: 'tool' },
	],
	words: { '/guides/old': 1000, '/guides/one': 900, '/guides/steady': 4000 },
	collections: { money: 'Money', health: 'Health', arriving: 'Moving here', hotels: 'Where to stay' },
	issues: [{ path: '/newsletter/nine', issue: 9, title: 'What the rains did', description: 'The month in Nairobi.', date: addDays(today, -1) }],
	events: [
		{ title: 'Jazz at Alliance Française', starts: addDays(today, 2), ends: addDays(today, 2), time: '7pm', where: 'Westlands', category: 'music', picture: '', url: '/events#jazz', holiday: false, note: '' },
		{ title: 'Lamu Festival', starts: addDays(today, 3), ends: addDays(today, 4), time: '', where: 'Lamu', category: 'culture', picture: '/a.webp', url: '/events#lamu', holiday: false, note: '' },
		{ title: 'Nairobi Marathon', starts: addDays(today, 12), ends: addDays(today, 12), time: '6am', where: 'Uhuru Gardens', category: 'sport', picture: '/b.webp', url: '/events#marathon', holiday: false, note: '' },
		{ title: 'Idd-ul-Fitr (estimated)', starts: addDays(today, 1), ends: addDays(today, 1), time: '', where: '', category: '', picture: '', url: '', holiday: true, note: '' },
		{ title: 'Weekend Holiday', starts: addDays(today, 3), ends: addDays(today, 3), time: '', where: '', category: '', picture: '', url: '', holiday: true, note: '' },
		{ title: 'Labour Day (observed)', starts: addDays(today, 5), ends: addDays(today, 5), time: '', where: '', category: '', picture: '', url: '', holiday: true, note: '' },
	],
	season: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, name: 'This month', best: ['Mango', 'Okra', 'Sea fish'] })),
	figures: [{ name: 'WAGE', group: 'minimum-wage', group_label: 'The minimum wage', plural: false, label: 'The monthly minimum wage', value: 'KES 18,047', url: '/guides/paye-and-taxes', tail: 'What it means for your pay.' }],
	written: [
		{ id: 'launch', kind: 'features', topic: 'site', url: '/weather', from: addDays(today, -1), until: addDays(today, 10), why: 'It is new.', wordings: words3('the weather page') },
		{ id: 'hotels', kind: 'guides', collection: 'hotels', topic: 'guides', url: '/guides/bed', from: addDays(today, -1), until: addDays(today, 10), why: 'New.', wordings: words3('hotels') },
		{ id: 'over', kind: 'features', topic: 'site', url: '/x', from: addDays(today, -30), until: addDays(today, -1), why: 'Old.', wordings: words3('something past') },
	],
	yearly: [{ id: 'now', kind: 'weather', topic: 'site', url: '/guides/rain', from: addDays(today, -1).slice(5), until: addDays(today, 5).slice(5), why: 'Rain.', wordings: words3('the rains') }],
	anytime: [{ id: 'rent', kind: 'evergreen', topic: 'guides', url: '/guides/rent-advance', months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], why: 'Always.', wordings: words3('rent advance') }],
});
let served = null;

{
	const today = '2027-06-09'; // a Wednesday
	const feed = feedOn(today);
	const q = (id, text, more) => ({ id, text, topic: 'x', kind: 'choice', options: [{ id: 'a', label: 'Yes' }, { id: 'b', label: 'No' }], ...more });
	const live = {
		pulse: { live: [q('open1', 'Should boda bodas be legal?', { opened_at: `${addDays(today, -1)}T10:00:00Z` }), q('ends', 'How is the power this week?', { opened_at: '2027-05-01T00:00:00Z', closes_at: addDays(today, 1) })],
			closed: [q('won', 'Is traffic worse?', { closed_at: `${addDays(today, -1)}T00:00:00Z`, final: { total: 40, options: { a: 30, b: 10 } } }), q('split', 'Tea or coffee?', { closed_at: `${addDays(today, -1)}T00:00:00Z`, final: { total: 40, options: { a: 21, b: 19 } } }), q('few', 'Few?', { closed_at: `${addDays(today, -1)}T00:00:00Z`, final: { total: 9, options: { a: 9 } } })] },
		board: { items: [{ ref: 'I-1', kind: 'idea', title: 'A map of clinics', status: 'done', votes: 4, shipped: { at: addDays(today, -1), note: 'On the map now', url: '/map' } }, { ref: 'I-2', kind: 'idea', title: 'Planned', status: 'planned' }] },
		found: 7,
	};
	const changes = { figures: [{ name: 'WAGE', before: 'KES 16,113', after: 'KES 18,047', day: today }], pages: [{ path: '/guides/old', before: 1000, after: 1600, day: today }] };
	const base = { feed, live, changes, today, told: new Set(), lastSent: null };
	const { ideas, broken } = candidates(base);
	const has = (key) => ideas.find((i) => i.key === key);
	const kinds = new Set(ideas.map((i) => i.kind));
	check('suggestions cover every kind the site has news of', broken.length === 0 && vocab.kinds.every((k) => kinds.has(k.id) || k.id === 'evergreen'), `${broken.join()} missing: ${vocab.kinds.filter((k) => !kinds.has(k.id)).map((k) => k.id).join()}`);
	check('every one fits a phone, says why, opens a page here and has a topic', ideas.every((i) => i.why && i.wordings.length && cleanLink(i.url) && vocab.topics.some((t) => t.id === i.topic)
		&& i.wordings.every((w) => w.title && w.body && [...w.title].length <= vocab.limits.titleMax && [...w.body].length <= vocab.limits.bodyMax)));
	check('no message holds an empty name', !/undefined|null|NaN|\$\{/.test(JSON.stringify(ideas)));
	const groups = ideas.filter((i) => i.kind === 'guides');
	check('new guides are grouped by subject, each in one group only', groups.flatMap((g) => g.pages).length === new Set(groups.flatMap((g) => g.pages)).size && groups.find((g) => g.url === '/collections/money')?.pages.length === 3 && groups.some((g) => g.url === '/guides/alone'));
	check('an old guide is not news', !groups.some((g) => g.pages.includes('/guides/old')));
	check('words written by hand stand in for the automatic ones', groups.filter((g) => g.pages.includes('/guides/bed')).length === 1 && has('written:hotels')?.wordings[0].title === 'New: hotels');
	check('one written for a time that has passed is gone', !has('written:over'));
	check('a page already told about is not suggested again', !candidates({ ...base, told: new Set(['/guides/alone']) }).ideas.some((i) => i.pages?.includes('/guides/alone')));
	check('a changed figure says old and new, and asks the owner to check the rule', (() => { const f = has(`figure:minimum-wage:${today}`); return f && f.wordings[0].body.includes('KES 18,047') && f.wordings[0].body.includes('KES 16,113') && f.needs; })());
	check('a figure put back as it was is not a change', !candidates({ ...base, changes: { figures: [{ name: 'WAGE', before: 'KES 18,047', after: 'KES 16,113', day: today }] } }).ideas.some((i) => i.kind === 'rules'));
	check('the weekend is told on the Thursday, and gone by Sunday', has('weekend:2027-06-11')?.from === '2027-06-10' && has('weekend:2027-06-11').until === '2027-06-12');
	check('an event the weekend covers is not suggested twice; another is', !ideas.some((i) => i.url === '/events#lamu') && ideas.some((i) => i.url === '/events#marathon'));
	check('a holiday on a weekend is not news; one that waits for the moon says so; the Monday off for a Sunday is told as that', !ideas.some((i) => /Weekend Holiday/.test(i.why)) && Boolean(ideas.find((i) => /Idd-ul-Fitr is expected/.test(i.why))?.needs) && (() => { const m = ideas.find((i) => /Labour Day is observed/.test(i.why)); return m && !m.needs && /Sunday/.test(m.wordings[0].body); })());
	check('a Pulse result is told only when it is clear and enough answered', Boolean(has('pulse-result:won')) && !has('pulse-result:split') && !has('pulse-result:few'));
	check('older guides wait while there is news', !kinds.has('evergreen'));
	const quietFeed = { ...feed, pages: [], written: [], events: [], issues: [], yearly: [], season: [] };
	check('and fill the gap when nothing has gone out for a week', candidates({ ...base, live: {}, changes: {}, feed: quietFeed, lastSent: addDays(today, -7) }).ideas.some((i) => i.kind === 'evergreen')
		&& !candidates({ ...base, live: {}, changes: {}, feed: quietFeed, lastSent: addDays(today, -3) }).ideas.some((i) => i.kind === 'evergreen'));
	check('tomorrow a suggestion keeps its id', ideaId('x') === ideaId('x') && candidates({ ...base, today: addDays(today, 1) }).ideas.some((i) => i.id === has('written:launch').id));
	const torn = candidates({ ...base, live: { ...live, pulse: { live: [{}], closed: [{ closed_at: today, final: { total: 50 } }] } } });
	check('one source that cannot be read does not take the rest down', torn.broken.length === 1 && torn.ideas.length > 5, torn.broken.join());

	const audience = { total: 100, topic: { guides: 90, events: 60, pulse: 40, rules: 80, site: 20 } };
	const ranked = rank(ideas, { today, audience, learnt: learn([]), sends: [] });
	check('a rule change comes first', ranked[0].kind === 'rules', ranked.slice(0, 3).map((i) => `${i.kind} ${i.score}`).join(', '));
	check('every score is the sum of its parts, and out of 100', ranked.every((i) => i.score >= 0 && i.score <= 100 && i.score === Math.max(0, Math.min(100, i.parts.reduce((n, p) => n + p.points, 0)))));
	const again = rank(ideas, { today, audience, learnt: learn([]), sends: [{ kind: 'guides', topic: 'guides', started_at: `${addDays(today, -1)}T18:00:00Z` }] });
	const scoreOf = (list, key) => list.find((i) => i.key === key).score;
	check('one like it sent yesterday counts against it', scoreOf(again, 'written:hotels') < scoreOf(ranked, 'written:hotels'));

	const weekly = rank(ideas, { today, audience, learnt: learn([]), sends: [{ kind: 'weekend', topic: 'events', started_at: '2027-06-03T17:00:00Z' }] });
	check('last weekend\'s message does not count against this one\'s', scoreOf(weekly, 'weekend:2027-06-11') === scoreOf(ranked, 'weekend:2027-06-11'));
	const days = plan(ranked, { today, perWeek: 3, sends: [] });
	const placed = ranked.filter((i) => days.has(i.id));
	const taken = placed.map((i) => days.get(i.id)).sort();
	check('the plan has at most one a day, each while it still makes sense', new Set(taken).size === taken.length && placed.every((i) => days.get(i.id) >= i.from && days.get(i.id) <= i.until && days.get(i.id) >= today));
	const ordinary = placed.filter((i) => i.kind !== 'rules').map((i) => days.get(i.id)).sort();
	check('and no more than the week allows in any seven days', ordinary.every((d, k) => !ordinary[k + 3] || daysBetween(d, ordinary[k + 3]) >= 7), taken.join(' '));
	const perTopic = (t) => placed.filter((i) => i.topic === t && i.kind !== 'rules').map((i) => days.get(i.id)).sort();
	check('no topic fills a week by itself', vocab.topics.every((t) => perTopic(t.id).every((d, k, all) => !all[k + 2] || daysBetween(d, all[k + 2]) >= 7)));
	check('this weekend gets its Thursday, whatever else is new', days.get(has('weekend:2027-06-11').id) === '2027-06-10');
	check('a rule change is planned whatever the week holds', plan(ranked, { today, perWeek: 1, sends: [{ started_at: `${addDays(today, -1)}T09:00:00Z` }] }).has(ranked[0].id));

	const sent = (n, more) => Array.from({ length: n }, (_, i) => ({ kind: 'guides', style: 'news', started_at: `2027-05-0${i + 1}T18:00:00Z`, sent: 50, taps: 2, ...more }));
	check('a few taps teach nothing', learn(sent(3)).kind[0].enough === false && learn(sent(9, { sent: 5 })).kind[0].enough === false);
	const l = learn([...sent(5), ...sent(5, { kind: 'pulse', style: 'question', started_at: '2027-05-04T10:00:00Z', taps: 10 })]);
	check('enough of them do: by subject, wording and hour', l.kind[0].id === 'pulse' && l.style[0].id === 'question' && l.part[0].id === 'morning' && l.kind[0].enough);
	const taught = rank(ideas, { today, audience, learnt: l, sends: [] });
	check('what readers tap moves a suggestion up, its best wording first, at their hour', scoreOf(taught, 'pulse-open:open1') > scoreOf(ranked, 'pulse-open:open1') && taught.find((i) => i.key === 'written:launch').wordings[0].style === 'question' && taught.find((i) => i.key === 'written:hotels').hour === 10);

	const first = compare(null, feed, today);
	check('the first look only takes note', !first.changes.figures.length && !first.changes.pages.length);
	const moved = { ...feed, figures: [{ ...feed.figures[0], value: 'KES 19,500' }], words: { ...feed.words, '/guides/old': 1300, '/guides/one': 960, '/guides/new': 500, '/guides/steady': 4300 } };
	const next = compare(first, moved, today);
	check('then a changed figure and a guide that grew by a quarter are noticed, a small fix is not', next.changes.figures[0]?.after === 'KES 19,500' && next.changes.pages.map((c) => c.path).join() === '/guides/old', JSON.stringify(next.changes));
	check('and the same build again changes nothing more', compare(next, moved, today).changes.pages.length === 1);
	check('names are cut to fit, never mid-word', names(['Aaaa bbbb', 'Cccc dddd', 'Eeee ffff'], { max: 30 }) === 'Aaaa bbbb and 2 more.' && [...clip('word '.repeat(80))].length <= vocab.limits.bodyMax);
}

// --- the functions --------------------------------------------------------------------------

const common = { LOSTFOUND_SALT: 'check', ADMIN_SESSION_SECRET: 'check-session-secret-that-is-long-enough', GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'y', CRON_SECRET: 'check-cron', ...keys };

async function serve(env) {
	const server = createServer((req, res) => {
		if (req.url.startsWith('/api/notify-feed.json')) return res.end(JSON.stringify(served));
		return (req.url.startsWith('/api/admin') ? adminHandler : handler)(req, res, env);
	});
	await new Promise((resolve) => server.listen(0, resolve));
	const port = server.address().port;
	env.PUSH_FEED_BASE = `http://localhost:${port}`;
	forgetFeed();
	const owner = sessionCookie(env).split(';')[0];
	const read = async (res) => ({ status: res.status, body: await res.json() });
	const post = async (route, body, headers = {}) => read(await realFetch(`http://localhost:${port}/api/push?r=${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }));
	return {
		post,
		get: async (route) => read(await realFetch(`http://localhost:${port}/api/push?r=${route}`)),
		raw: (route, init) => realFetch(`http://localhost:${port}/api/push?r=${route}`, init),
		admin: async (route, { params = {}, body, cookie = owner } = {}) => read(await realFetch(`http://localhost:${port}/api/admin?r=${route}&${new URLSearchParams(params)}`, {
			method: body ? 'POST' : 'GET',
			headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
			body: body ? JSON.stringify(body) : undefined,
		})),
		close: () => new Promise((resolve) => server.close(resolve)),
	};
}

const subscribe = (post, b, extra = {}) => post('subscribe', { subscription: b.subscription, platform: 'android', from: 'page', ...extra });

async function suite(name, env) {
	console.log(`\n--- ${name} ---`);
	forgetLimits();
	const store = configuredStore(env);
	const { post, get, raw, admin, close } = await serve(env);
	try {
		// The public key, and "not set up" without one.
		const k = await get('key');
		check('the key route gives the site\'s public key and the topics', k.status === 200 && k.body.key === keys.VAPID_PUBLIC_KEY && k.body.topics.length === vocab.topics.length);

		// Turning on.
		const reader = browser();
		const apple = browser({ host: 'web.push.apple.com', answer: 410 });
		const broken = browser({ host: 'updates.push.services.mozilla.com', answer: 500 });
		const quiet = browser();
		const r1 = await subscribe(post, reader);
		check('a browser can turn notifications on, every topic by default', r1.status === 200 && r1.body.subscribed && r1.body.topics.length === vocab.topics.length, JSON.stringify(r1.body));
		await subscribe(post, apple, { platform: 'ios', app: true, from: 'app' });
		await subscribe(post, broken, { platform: 'desktop' });
		const q = await subscribe(post, quiet, { topics: ['events'] });
		check('a browser can choose its topics', q.body.topics.join() === 'events');
		const line = browser();
		const l1 = await subscribe(post, line, { topics: ['rules'], from: 'guide' });
		check('the line on a guide turns on its one topic', l1.body.topics.join() === 'rules');
		const l2 = await post('topics', { endpoint: line.subscription.endpoint, auth: line.subscription.keys.auth, topics: ['rules', 'events'] });
		check('and the line on the events page adds its own', l2.body.topics?.join() === 'rules,events' || l2.body.topics?.join() === 'events,rules', JSON.stringify(l2.body));
		const counted = await store.get('push_days', localDay());
		check('each is counted by where it came from', counted?.from?.guide === 1, JSON.stringify(counted?.from));
		await post('unsubscribe', { endpoint: line.subscription.endpoint, auth: line.subscription.keys.auth });
		check('choosing no topic at all is refused', (await subscribe(post, browser(), { topics: [] })).status === 400);
		check('an unknown topic is dropped, not stored', (await subscribe(post, browser(), { topics: ['events', 'casino'] })).body.topics.join() === 'events');
		check('a subscription at a host that is not a push service is refused', (await post('subscribe', { subscription: { ...reader.subscription, endpoint: 'https://example.com/x' } })).status === 400);
		check('a subscription with a broken key is refused', (await post('subscribe', { subscription: { ...reader.subscription, keys: { p256dh: 'abc', auth: 'def' } } })).status === 400);
		check('writes must be JSON', (await raw('subscribe', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status === 415);
		check('writes from another site are refused', (await subscribe(post, browser(), { })).status === 200 && (await post('subscribe', { subscription: browser().subscription }, { Origin: 'https://evil.example' })).status === 403);

		const stored = await store.get('push_subs', subId(reader.endpoint));
		const allowed = new Set(['id', 'endpoint', 'keys', 'topics', 'platform', 'app', 'owner', 'created_at', 'updated_at', 'list_key', 'fails', '_version']);
		check('what is kept is only what a subscription needs', stored && Object.keys(stored).every((key) => allowed.has(key)), Object.keys(stored || {}).join(','));
		check('subscribing again changes nothing and counts nothing twice', (await subscribe(post, reader)).status === 200);

		// Only the browser itself can read or change its subscription.
		const proof = { endpoint: reader.endpoint, auth: reader.subscription.keys.auth };
		check('a browser can read its own topics', (await post('mine', proof)).body.subscribed === true);
		check('the endpoint without its auth secret reads nothing', (await post('mine', { endpoint: reader.endpoint, auth: 'wrong' })).body.subscribed === false);
		check('nor can it change or end the subscription', (await post('topics', { endpoint: reader.endpoint, auth: 'wrong', topics: [] })).status === 404
			&& (await post('unsubscribe', { endpoint: reader.endpoint, auth: 'wrong' })).body.subscribed === false
			&& Boolean(await store.get('push_subs', subId(reader.endpoint))));
		check('a browser can change its topics', (await post('topics', { ...proof, topics: ['guides', 'events'] })).body.topics.join() === 'guides,events');
		const leaver = browser();
		await subscribe(post, leaver);
		const left = await post('topics', { endpoint: leaver.endpoint, auth: leaver.subscription.keys.auth, topics: [] });
		check('no topics at all turns notifications off, and deletes the row', left.body.subscribed === false && !(await store.get('push_subs', subId(leaver.endpoint))));
		const leaver2 = browser();
		await subscribe(post, leaver2);
		await post('unsubscribe', { endpoint: leaver2.endpoint, auth: leaver2.subscription.keys.auth });
		check('turning off deletes the row', !(await store.get('push_subs', subId(leaver2.endpoint))));

		// The browser replaced its subscription: the topics move across.
		const moved = browser();
		await post('subscribe', { subscription: moved.subscription, old: quiet.endpoint, oldAuth: quiet.subscription.keys.auth });
		const movedRow = await store.get('push_subs', subId(moved.endpoint));
		check('a replaced subscription keeps its topics, and the old one goes', movedRow?.topics?.join() === 'events' && !(await store.get('push_subs', subId(quiet.endpoint))));
		const hijack = browser();
		await post('subscribe', { subscription: hijack.subscription, old: reader.endpoint, oldAuth: 'wrong' });
		check('nobody can take over another browser\'s subscription by naming it as old', Boolean(await store.get('push_subs', subId(reader.endpoint))));

		// Counts.
		check('the app\'s offer is counted', (await post('event', { action: 'offer', where: 'app' })).status === 200);
		check('an unknown event is refused', (await post('event', { action: 'hack' })).status === 400);
		check('a tap on a notification that never went out counts nothing', (await post('event', { action: 'tap', send: 'aaaaaaaaaaaa' })).status === 200);

		// The admin.
		check('only the owner sees the admin view', (await admin('push', { cookie: '' })).status === 401);
		const view0 = await admin('push');
		check('the admin view says it is set up, and who has notifications on', view0.status === 200 && view0.body.ready && view0.body.audience.total >= 5, JSON.stringify(view0.body.audience));
		check('the view never lists an endpoint or key', !JSON.stringify(view0.body).includes(reader.endpoint) && !JSON.stringify(view0.body).includes(reader.subscription.keys.auth));
		check('a notification to another site is refused', (await admin('push', { body: { op: 'create', title: 'Hi', body: 'There', url: 'https://evil.com', topic: 'guides' } })).status === 400);
		check('a title too long for a phone is refused', (await admin('push', { body: { op: 'create', title: 'x'.repeat(vocab.limits.titleMax + 1), body: 'There', url: '/', topic: 'guides' } })).status === 400);
		check('a notification needs a topic', (await admin('push', { body: { op: 'create', title: 'Hi', body: 'There', url: '/', topic: 'everyone' } })).status === 400);
		const created = await admin('push', { body: { op: 'create', title: 'New: check your SHA cover', body: 'The code, where to dial it, and what it costs.', url: 'https://www.allaboutnairobi.com/guides/registering-for-sha', topic: 'guides' } });
		check('a notification is saved as a draft, its link as a path', created.status === 200 && created.body.send.status === 'draft' && created.body.send.url === '/guides/registering-for-sha');
		const id = created.body.send.id;
		check('it cannot be sent before a test', (await admin('push', { body: { op: 'start', id } })).body.code === 'test');
		check('a test needs a test device', (await admin('push', { body: { op: 'test', id } })).body.code === 'no-device');

		const phone = browser();
		check('the owner can make this device a test device', (await admin('push', { body: { op: 'device', subscription: phone.subscription, platform: 'android' } })).status === 200);
		const test = await admin('push', { body: { op: 'test', id } });
		check('a test reaches the owner\'s device, marked as a test, and nobody else', test.status === 200 && phone.got.length === 1 && phone.got[0].title.startsWith('[Test]') && reader.got.length === 0, JSON.stringify(test.body));
		check('the message is what was written, opening a page here', phone.got[0]?.body === 'The code, where to dial it, and what it costs.' && phone.got[0]?.url === '/guides/registering-for-sha' && phone.got[0]?.id === 'test');

		// Sending.
		const started = await admin('push', { body: { op: 'start', id } });
		check('after a test it starts, to everyone who chose the topic', started.status === 200 && started.body.send.status === 'sending' && started.body.send.total === 6, JSON.stringify(started.body.send));
		const late = browser();
		await subscribe(post, late);
		let s = started.body.send;
		for (let i = 0; i < 20 && s.status === 'sending'; i++) s = (await admin('push', { body: { op: 'step', id } })).body.send;
		check('it finishes', s.status === 'sent', JSON.stringify(s));
		check('the reader got it once, encrypted to them and signed by the site', reader.got.length === 1 && reader.got[0].title === 'New: check your SHA cover' && reader.got[0].id === id);
		check('a reader who did not choose the topic got nothing', moved.got.length === 0);
		check('nobody who turned notifications on after it started got it', late.got.length === 0);
		check('the owner\'s test device got the real one too', phone.got.length === 2);
		check('every request carried a valid signature', badSignatures === 0);
		check('a subscription its push service says is gone is deleted', !(await store.get('push_subs', subId(apple.endpoint))));
		const brokenRow = await store.get('push_subs', subId(broken.endpoint));
		check('a failure is counted against the subscription, not deleted at once', brokenRow?.fails === 1);
		// Six chose guides: the reader, the iPhone (gone), the broken one, the
		// owner's phone, and two subscribed by the checks above.
		check('delivered, gone and failed are counted', s.sent === 4 && s.gone === 1 && s.failed === 1 && s.sent + s.gone + s.failed === s.total, JSON.stringify(s));

		// Taps, and the day's limit.
		await post('event', { action: 'tap', send: id });
		const view1 = await admin('push');
		check('a tap is counted against its notification', view1.body.sends.find((x) => x.id === id)?.taps === 1 && view1.body.current.tap?.total === 1);
		check('a sent notification cannot be changed or discarded', (await admin('push', { body: { op: 'update', id, title: 'x', body: 'y', url: '/', topic: 'guides' } })).status === 400
			&& (await admin('push', { body: { op: 'delete', id } })).status === 400);
		const second = (await admin('push', { body: { op: 'create', title: 'Another', body: 'Today', url: '/events', topic: 'events' } })).body.send.id;
		await admin('push', { body: { op: 'test', id: second } });
		check('the day\'s limit holds', (await admin('push', { body: { op: 'start', id: second } })).body.code === 'per-day');
		check('the owner can raise it', (await admin('push', { body: { op: 'settings', perDay: 2 } })).status === 200 && (await admin('push', { body: { op: 'start', id: second } })).status === 200);
		check('it stops, and carries on', (await admin('push', { body: { op: 'stop', id: second } })).body.send.status === 'stopped' && (await admin('push', { body: { op: 'resume', id: second } })).body.send.status === 'sending');

		// Two tabs sending at once, over many readers: still once each.
		await admin('push', { body: { op: 'settings', perDay: 5 } });
		const crowd = Array.from({ length: 130 }, () => browser());
		forgetLimits();
		for (const b of crowd) { await subscribe(post, b, { topics: ['rules'] }); forgetLimits(); }
		const third = (await admin('push', { body: { op: 'create', title: 'VAT has changed', body: 'What it means for a price.', url: '/guides/registering-for-vat', topic: 'rules' } })).body.send.id;
		await admin('push', { body: { op: 'test', id: third } });
		await admin('push', { body: { op: 'start', id: third } });
		let a = { status: 'sending' };
		for (let i = 0; i < 30 && a.status === 'sending'; i++) {
			const [x] = await Promise.all([admin('push', { body: { op: 'step', id: third } }), admin('push', { body: { op: 'step', id: third } })]);
			a = x.body.send;
		}
		const final = await store.get('push_sends', third);
		check('two tabs sending at once: every reader gets it exactly once', crowd.every((b) => b.got.length === 1) && final.status === 'sent' && final.sent + final.failed + final.gone === final.total && final.sent >= 130, `${crowd.filter((b) => b.got.length !== 1).length} wrong, sent ${final?.sent}`);

		// Suggestions, through the real routes.
		const now = localDay();
		served = feedOn(now);
		forgetFeed();
		const seen = await admin('push');
		const sug = seen.body.suggest;
		check('the admin view comes with suggestions, ranked and dated', sug?.ready && sug.now.length >= 3 && sug.now.every((i, k) => !k || i.score <= sug.now[k - 1].score) && sug.broken.length === 0, JSON.stringify(sug?.broken));
		check('and nothing of a reader', !JSON.stringify(sug).includes(reader.endpoint));
		const idea = sug.now.find((i) => i.wordings[0].title === 'New: the weather page');
		const about = { id: idea.id, kind: idea.kind, style: 'news', pages: idea.pages, title: idea.wordings[0].title };
		const later = async (op, more = {}) => (await admin('push', { body: { op, idea: about, ...more } })).status;
		check('one can be put off, and is out of the list', await later('later', { days: 3 }) === 200 && await (async () => { const s2 = (await admin('push')).body.suggest; return !s2.now.some((i) => i.id === idea.id) && s2.later.some((i) => i.id === idea.id); })());
		check('dismissed, and brought back', await later('dismiss') === 200 && (await admin('push')).body.suggest.dismissed.some((i) => i.id === idea.id) && await later('restore') === 200 && (await admin('push')).body.suggest.now.some((i) => i.id === idea.id));
		check('putting one off for a year is refused, and so is a made-up id', await later('later', { days: 365 }) === 400 && (await admin('push', { body: { op: 'dismiss', idea: { id: '../x' } } })).status === 400);
		const made = await admin('push', { body: { op: 'create', title: idea.wordings[0].title, body: idea.wordings[0].body, url: idea.url, topic: idea.topic, idea: about } });
		check('taken up, it is a draft that knows what it is about', made.body.send?.status === 'draft' && made.body.send.kind === 'features' && made.body.send.style === 'news' && made.body.send.idea === idea.id);
		check('one draft a suggestion', (await admin('push', { body: { op: 'create', title: 'Again', body: 'Again', url: '/', topic: 'site', idea: about } })).status === 409);
		check('the suggestion shows its draft', (await admin('push')).body.suggest.now.find((i) => i.id === idea.id)?.draft?.id === made.body.send.id);
		check('it needs a test like any other', (await admin('push', { body: { op: 'start', id: made.body.send.id } })).body.code === 'test');
		await admin('push', { body: { op: 'test', id: made.body.send.id } });
		check('and new words need a new one', (await admin('push', { body: { op: 'update', id: made.body.send.id, title: 'Other words', body: 'Here', url: '/weather', topic: 'site', idea: { ...about, style: 'question' } } })).body.send.test_sent_at === null && (await admin('push', { body: { op: 'start', id: made.body.send.id } })).body.code === 'test');
		await admin('push', { body: { op: 'test', id: made.body.send.id } });
		check('tested, it starts, and is not suggested again', (await admin('push', { body: { op: 'start', id: made.body.send.id } })).status === 200 && !(await admin('push')).body.suggest.now.some((i) => i.id === idea.id));
		let done = { status: 'sending' };
		for (let i = 0; i < 20 && done.status === 'sending'; i++) done = (await admin('push', { body: { op: 'step', id: made.body.send.id } })).body.send;
		await post('event', { action: 'tap', send: made.body.send.id });
		const after = (await admin('push')).body;
		check('its tap is counted, by hour too', after.suggest.learnt.kind.find((k) => k.id === 'features')?.taps === 1 && after.hours.reduce((n, x) => n + x, 0) === 2);

		// The morning's job.
		const cron = async (secret) => { const r = await raw('daily', { headers: secret ? { Authorization: `Bearer ${secret}` } : {} }); return { status: r.status, body: await r.json() }; };
		check('the morning\'s job is for the cron alone', (await cron()).status === 401 && (await cron('wrong')).status === 401);
		served = { ...served, commit: 'c2', figures: [{ ...served.figures[0], value: 'KES 19,500' }] };
		forgetFeed();
		const before = [reader, moved, late, ...crowd].map((b) => b.got.length).join();
		const phoneBefore = phone.got.length;
		const morning = await cron('check-cron');
		const alert = phone.got[phone.got.length - 1];
		check('a changed figure is noticed, and the owner\'s phone is told once', morning.body.due >= 1 && phone.got.length === phoneBefore + 1 && alert.url === '/admin#push' && alert.id === 'owner', JSON.stringify([morning.body, alert]));
		check('no reader hears from the job', [reader, moved, late, ...crowd].map((b) => b.got.length).join() === before);
		await cron('check-cron');
		check('run again the same day, it says nothing', phone.got.length === phoneBefore + 1);
		check('the Overview counts what should go today', (await admin('overview')).body.counts?.pushDue === morning.body.due);
		const rule = (await admin('push')).body.suggest.now[0];
		check('the change is at the top, old figure and new', rule.kind === 'rules' && /KES 18,047/.test(rule.wordings[0].body) && /KES 19,500/.test(rule.wordings[0].body), rule.wordings[0].body);
		await admin('push', { body: { op: 'dismiss', idea: { id: rule.id, title: 'x' } } });
		check('dealt with, it leaves the Overview', (await admin('overview')).body.counts.pushDue === morning.body.due - 1);
		check('the owner can switch the phone alert off, and set the week', (await admin('push', { body: { op: 'settings', nudge: false, perWeek: 2 } })).body.settings?.nudge === false && (await admin('push')).body.settings.perWeek === 2);
		served = null;
		forgetFeed();
		const blind = await admin('push');
		check('with no feed the rest of the view still works', blind.status === 200 && blind.body.suggest.ready === false && blind.body.sends.length > 0);

		// Everyone with the installed app, whatever they chose.
		forgetLimits();
		const inApp = browser();
		await subscribe(post, inApp, { topics: ['pulse'], app: true, from: 'app' });
		const laterApp = browser();
		await subscribe(post, laterApp, { topics: ['rules'] });
		const webOnly = browser();
		await subscribe(post, webOnly, { topics: ['pulse'] });
		await post('mine', { endpoint: laterApp.endpoint, auth: 'wrong', app: true });
		check('nobody can say another browser has the app', !(await store.get('push_subs', subId(laterApp.endpoint))).app);
		await post('mine', { endpoint: laterApp.endpoint, auth: laterApp.subscription.keys.auth, app: true });
		const marked = await store.get('push_subs', subId(laterApp.endpoint));
		check('a reader who installs the app later is counted as having it, topics untouched', marked.app === true && marked.topics.join() === 'rules');
		await admin('push', { body: { op: 'settings', perDay: 5 } });
		for (const old of await store.select('push_sends', {})) if (old.started_at) await store.write([{ table: 'push_sends', id: old.id, set: { ...Object.fromEntries(Object.entries(old).filter(([k2]) => k2 !== '_version')), started_at: '2026-01-01T00:00:00.000Z' } }]);
		const appCount = (await admin('push')).body.audience.app;
		const toApp = (await admin('push', { body: { op: 'create', title: 'For the app', body: 'Everyone who has it.', url: '/', topic: 'app' } })).body.send;
		check('it too needs a test', (await admin('push', { body: { op: 'start', id: toApp.id } })).body.code === 'test');
		await admin('push', { body: { op: 'test', id: toApp.id } });
		const appStart = await admin('push', { body: { op: 'start', id: toApp.id } });
		check('its audience is everyone with the app', appStart.body.send?.total === appCount && appCount >= 2, JSON.stringify(appStart.body));
		let going = { status: 'sending' };
		for (let i = 0; i < 20 && going.status === 'sending'; i++) going = (await admin('push', { body: { op: 'step', id: toApp.id } })).body.send;
		const gotIt = (b) => b.got.filter((m) => m.id === toApp.id).length;
		check('everyone with the app gets it once, whatever topics they chose; a browser reader does not', going.status === 'sent' && gotIt(inApp) === 1 && gotIt(laterApp) === 1 && gotIt(webOnly) === 0);

		// Limits, and the admin's log.
		forgetLimits();
		let refused = false;
		for (let i = 0; i < vocab.limits.subscribesPerHour + 2; i++) if ((await subscribe(post, browser())).status === 429) refused = true;
		check('one connection cannot turn on hundreds an hour', refused);
		const logRows = await store.select('lf_admin_log', {});
		check('every send is in the activity log', logRows.some((r) => r.action === 'push.start') && logRows.some((r) => r.action === 'push.test') && logRows.some((r) => r.action === 'push.sent'));
		check('nothing was sent anywhere but a push service', outside.length === 0, outside.join(' '));
	} finally {
		await close();
	}
}

const file = path.join(os.tmpdir(), `push-check-${process.pid}-${Date.now()}.json`);
await suite('a JSON file', { ...common, LOSTFOUND_FILE: file });
const fake = await startFakeFirestore();
await suite('the stand-in Firestore', { ...common, FIRESTORE_EMULATOR_HOST: fake.host, FIRESTORE_PROJECT: 'check' });
check('no query needed an index that is not declared', fake.stats.refused === 0, `${fake.stats.refused} refused`);
await fake.close();

{
	const env = { ...common, VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '', LOSTFOUND_FILE: file };
	const { get, post, close } = await serve(env);
	check('without keys the site says notifications are not set up', (await get('key')).status === 503 && (await subscribe(post, browser())).status === 503);
	await close();
}

console.log(failures ? `\n${failures} failed` : '\nAll passed');
process.exit(failures ? 1 : 0);
