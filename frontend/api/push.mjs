// Notifications to readers who turned them on, at /api/push?r=<route>.
//
//   GET  key          the site's public VAPID key and the topics - what a
//                     browser needs to subscribe
//   GET  daily        the morning's look for what to suggest (Vercel cron,
//                     with CRON_SECRET); it may alert the owner's own devices
//   POST subscribe    turn notifications on (or swap an old endpoint for a
//                     new one), with the topics chosen
//   POST mine         what this browser is subscribed to
//   POST topics       change the topics; none turns them off
//   POST unsubscribe  turn them off: the subscription is deleted
//   POST event        counts only - the app's offer, and taps on a
//                     notification (from the service worker)
//
// Same-origin JSON only, like every other write here. The rules are in
// _push/handlers.mjs, the encryption in _push/webpush.mjs, and writing and
// sending notifications in _push/admin.mjs, behind /api/admin.
//
// Environment (set in Vercel, never in this repository): VAPID_PUBLIC_KEY and
// VAPID_PRIVATE_KEY, from `node scripts/push_keys.mjs`; optionally
// VAPID_SUBJECT; the database settings in lost-found.mjs.

import { configuredStore } from './_lostfound/store.mjs';
import { ipHash } from './_lostfound/handlers.mjs';
import { HttpError, baseUrl, guardWrite, readBody, send } from './_lostfound/http.mjs';
import { daily } from './_push/admin.mjs';
import { routes } from './_push/handlers.mjs';

const READS = new Set(['key', 'daily']);
const WRITES = new Set(['subscribe', 'mine', 'topics', 'unsubscribe', 'event']);

export default async function handler(req, res, env = process.env) {
	try {
		const route = new URL(req.url, 'http://localhost').searchParams.get('r') || '';
		if (!(req.method === 'GET' ? READS : WRITES).has(route)) {
			throw new HttpError(req.method === 'GET' || req.method === 'POST' ? 404 : 405, 'No such thing here.', 'route');
		}
		if (route === 'key') return send(res, 200, await routes.key({ env }));
		const store = configuredStore(env);
		if (!store) throw new HttpError(503, 'Notifications are not set up yet.', 'not-configured');
		if (route === 'daily') {
			if (!env.CRON_SECRET || req.headers.authorization !== `Bearer ${env.CRON_SECRET}`) throw new HttpError(401, 'Not for you.', 'auth');
			return send(res, 200, await daily({ store, env, base: baseUrl(req, env) }));
		}
		guardWrite(req);
		const body = await readBody(req, 4000);
		send(res, 200, await routes[route]({ store, env, body, ip: ipHash(req, env) }));
	} catch (error) {
		if (error instanceof HttpError) return send(res, error.status, { error: error.message, code: error.code });
		if (error instanceof SyntaxError) return send(res, 400, { error: 'That was not valid JSON.', code: 'json' });
		console.error('push:', error);
		send(res, 500, { error: 'Something went wrong on our side.', code: 'server' });
	}
}
