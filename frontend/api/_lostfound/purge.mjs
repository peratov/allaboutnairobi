// Who may run a daily clean-up, for lost and found, Nairobi Pulse and the
// newsletter alike. vercel.json asks for each one every night.
//
// With CRON_SECRET set, Vercel sends it with the request and nobody else can.
// Without it Vercel still calls, but unsigned - and the terms promise that
// contact details are erased on time, which must not hang on a setting
// somebody forgot. A clean-up only ever deletes what is already past its date
// and doing it twice changes nothing, so an unsigned call is let through once
// a day, and any other is turned away before it reads a thing.

import { HttpError } from './http.mjs';

const GAP = 20 * 3600000;

export async function mayPurge({ store, env, authorization, name }) {
	if (env.CRON_SECRET) {
		if (authorization !== `Bearer ${env.CRON_SECRET}`) throw new HttpError(401, 'Not for you.', 'auth');
		return;
	}
	const id = `purge-${name}`;
	const last = await store.get('lf_settings', id);
	if (last && Date.now() - Date.parse(last.at) < GAP) throw new HttpError(401, 'Done for today.', 'auth');
	try {
		await store.write([{ table: 'lf_settings', id, set: { at: new Date().toISOString() }, expect: last ? last._version : 'missing' }]);
	} catch (error) {
		if (error.conflict) throw new HttpError(401, 'Done for today.', 'auth');
		throw error;
	}
}
