// Web Push, by hand: the message encryption of RFC 8291 (aes128gcm, RFC 8188)
// and the VAPID signature of RFC 8292, with node:crypto and fetch. No SDK, for
// the same reason the store has none: nothing to install or keep patched.
//
// A subscription is what the reader's browser gave us: an endpoint at its
// push service (Google's for Chrome, Apple's for Safari, Mozilla's for
// Firefox, Microsoft's for Edge) and two keys - p256dh, the browser's public
// key, and auth, a shared secret. The message is encrypted to those keys, so
// the push service carries it without being able to read it, and signed with
// the site's VAPID key, so the push service knows it came from the server
// that asked for the subscription.
//
// The VAPID key pair is VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Vercel, as
// base64url: the public key's 65 bytes (uncompressed P-256) and the private
// key's 32. `node scripts/push_keys.mjs` makes a pair. VAPID_SUBJECT is
// optional - an https: or mailto: contact for the push services, the site's
// own address otherwise. Changing the pair cuts off every subscription: the
// browsers hold the old public key, and the push services refuse the new.
//
// encrypt() is checked against RFC 8291's own worked example in
// scripts/check_push.mjs.

import { createCipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign } from 'node:crypto';

export const b64u = (buf) => Buffer.from(buf).toString('base64url');
export const unb64u = (text) => Buffer.from(String(text || '').replace(/\s+/g, ''), 'base64url');

const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
const RECORD = 4096;

/** The site's key pair, or null when it is not set (or not a P-256 pair). */
export function vapidOf(env = process.env) {
	const pub = unb64u(env.VAPID_PUBLIC_KEY);
	const priv = unb64u(env.VAPID_PRIVATE_KEY);
	if (pub.length !== 65 || pub[0] !== 4 || priv.length !== 32) return null;
	const ecdh = createECDH('prime256v1');
	try {
		ecdh.setPrivateKey(priv);
	} catch {
		return null;
	}
	// The two halves must belong together, or every push service refuses.
	if (!ecdh.getPublicKey().equals(pub)) return null;
	const subject = /^(https:\/\/|mailto:)\S+$/.test(env.VAPID_SUBJECT || '') ? env.VAPID_SUBJECT : 'https://www.allaboutnairobi.com';
	const key = createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: b64u(priv), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: 'jwk' });
	return { publicKey: b64u(pub), key, subject };
}

/**
 * The encrypted body for one subscription (RFC 8291). `salt` and
 * `serverPrivate` are fresh for every message; tests pass the RFC's own.
 */
export function encrypt(payload, { p256dh, auth }, { salt = randomBytes(16), serverPrivate } = {}) {
	const uaPublic = unb64u(p256dh);
	const authSecret = unb64u(auth);
	if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('p256dh is not a P-256 public key');
	if (authSecret.length !== 16) throw new Error('auth is not 16 bytes');
	const ecdh = createECDH('prime256v1');
	if (serverPrivate) ecdh.setPrivateKey(serverPrivate);
	else ecdh.generateKeys();
	const asPublic = ecdh.getPublicKey();
	const secret = ecdh.computeSecret(uaPublic);

	// HKDF, as the RFC writes it out: extract with the auth secret, expand
	// with the key info; then extract with the salt and expand twice.
	const prkKey = hmac(authSecret, secret);
	const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
	const ikm = hmac(prkKey, Buffer.concat([keyInfo, Buffer.from([1])]));
	const prk = hmac(salt, ikm);
	const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'latin1')).subarray(0, 16);
	const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'latin1')).subarray(0, 12);

	// One record: the message, then the delimiter that says it is the last.
	const plain = Buffer.concat([Buffer.from(payload), Buffer.from([2])]);
	if (plain.length + 16 + 86 > RECORD) throw new Error('payload too long for one record');
	const cipher = createCipheriv('aes-128-gcm', cek, nonce);
	const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);

	const header = Buffer.alloc(21);
	salt.copy(header, 0);
	header.writeUInt32BE(RECORD, 16);
	header[20] = asPublic.length;
	return Buffer.concat([header, asPublic, body]);
}

// One signature per push service, kept for most of its twelve hours.
const jwts = new Map();

/** The VAPID Authorization header for an endpoint (RFC 8292). */
export function vapidHeader(vapid, endpoint, now = Date.now()) {
	const audience = new URL(endpoint).origin;
	const cacheKey = `${vapid.publicKey}|${audience}`;
	const hit = jwts.get(cacheKey);
	if (hit && hit.until > now) return hit.value;
	const exp = Math.floor(now / 1000) + 12 * 3600;
	const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
	const claims = b64u(JSON.stringify({ aud: audience, exp, sub: vapid.subject }));
	const signature = sign('sha256', Buffer.from(`${head}.${claims}`), { key: vapid.key, dsaEncoding: 'ieee-p1363' });
	const value = `vapid t=${head}.${claims}.${b64u(signature)}, k=${vapid.publicKey}`;
	if (jwts.size > 50) jwts.clear();
	jwts.set(cacheKey, { value, until: now + 11 * 3600 * 1000 });
	return value;
}

/**
 * Sends one message to one subscription. Resolves to what happened:
 *   ok      the push service took it (it delivers when the phone is on)
 *   gone    the subscription no longer exists (404, 410): delete it
 *   failed  anything else - a refusal, a timeout, the service down
 * Never throws for the push service's answer; only for a bad subscription.
 */
export async function push(vapid, sub, payload, { ttl = 86400, urgency = 'normal', timeoutMs = 6000, fetcher = fetch } = {}) {
	const body = encrypt(payload, sub.keys);
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const response = await fetcher(sub.endpoint, {
			method: 'POST',
			headers: {
				Authorization: vapidHeader(vapid, sub.endpoint),
				'Content-Encoding': 'aes128gcm',
				'Content-Type': 'application/octet-stream',
				TTL: String(ttl),
				Urgency: urgency,
			},
			body,
			signal: controller.signal,
		});
		if (response.status === 404 || response.status === 410) return { result: 'gone', status: response.status };
		if (response.ok) return { result: 'ok', status: response.status };
		let detail = '';
		try { detail = (await response.text()).slice(0, 200); } catch { /* none */ }
		return { result: 'failed', status: response.status, detail };
	} catch (error) {
		return { result: 'failed', status: 0, detail: error.name === 'AbortError' ? 'timed out' : String(error.message || error).slice(0, 200) };
	} finally {
		clearTimeout(timer);
	}
}
