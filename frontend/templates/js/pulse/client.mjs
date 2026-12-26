// Nairobi Pulse's side of the browser that the map page and the question card
// on every other page share: talking to /api/pulse, the three things this
// browser keeps, the location check and the vote.
//
// Kept on the device and nowhere else: a random id for this browser (so a
// second vote is a change, not a new vote), the signed pass the location
// check returned (so the check is asked once a week, not once a vote), and
// which answer this browser gave to each question (so it can be shown back).

const API = '/api/pulse';
export const KEYS = { device: 'aaa:pulse:device', pass: 'aaa:pulse:pass', votes: 'aaa:pulse:votes' };

// --- this browser's memory -------------------------------------------------------

export const remember = (key, fallback) => {
	try {
		const raw = localStorage.getItem(key);
		return raw ? JSON.parse(raw) : fallback;
	} catch {
		return fallback;
	}
};

export const keep = (key, value) => {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, JSON.stringify(value));
	} catch { /* private mode: the page still works for this visit */ }
};

let memoryDevice = null;
export function deviceId() {
	let id = remember(KEYS.device, null) || memoryDevice;
	if (!/^[A-Za-z0-9_-]{16,64}$/.test(id || '')) {
		const bytes = crypto.getRandomValues(new Uint8Array(18));
		id = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
		keep(KEYS.device, id);
	}
	memoryDevice = id;
	return id;
}

export function currentPass() {
	const pass = remember(KEYS.pass, null);
	return pass?.pass && pass.expires > new Date().toISOString() ? pass : null;
}

/** Which answer this browser gave to each question, by question id. */
export const myVotes = () => remember(KEYS.votes, {});

// --- talking to the API ----------------------------------------------------------------

export class PulseError extends Error {
	constructor(message, status, code) {
		super(message);
		this.status = status;
		this.code = code;
	}
}

export async function api(route, { params = {}, body } = {}) {
	let response;
	try {
		response = await fetch(`${API}?${new URLSearchParams({ r: route, ...params })}`, {
			method: body ? 'POST' : 'GET',
			headers: body ? { 'Content-Type': 'application/json' } : {},
			body: body ? JSON.stringify(body) : undefined,
			credentials: 'same-origin',
		});
	} catch {
		throw new PulseError('No connection. Check your data and try again.', 0, 'offline');
	}
	let payload = {};
	try { payload = await response.json(); } catch { /* not JSON */ }
	if (!response.ok) throw new PulseError(payload.error || 'Something went wrong. Try again in a minute.', response.status, payload.code || 'server');
	return payload;
}

// --- the location check -------------------------------------------------------------------

/**
 * Asks the phone where it is, once, and trades the position for a pass: the
 * district, signed, for a week. Throws a PulseError whose `code` says what
 * went wrong - outside, country, accuracy, rate, offline, or the browser's own
 * refusals: blocked, timeout, unavailable, unsupported.
 *
 * The quick fix comes first - the network's own reading, usually a few
 * hundred metres in a city and back in a second or two - and the GPS only
 * when that is too rough, or fails. Asking for the GPS straight away kept
 * readers indoors waiting twenty seconds for a fix the district never needed.
 */
const position = (options) => new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, options));
const ROUGH_METRES = 4000;

export async function checkLocation() {
	if (!('geolocation' in navigator) || !window.isSecureContext) {
		throw new PulseError('This browser cannot share where it is. Choose your constituency instead.', 0, 'unsupported');
	}
	let found = null;
	let failure = null;
	try {
		found = await position({ enableHighAccuracy: false, timeout: 8000, maximumAge: 1800000 });
	} catch (error) {
		failure = error;
	}
	// Refused is refused: asking again only shows the same refusal.
	if (failure?.code !== 1 && (!found || !(found.coords.accuracy <= ROUGH_METRES))) {
		try {
			const precise = await position({ enableHighAccuracy: true, timeout: 15000, maximumAge: 600000 });
			if (!found || precise.coords.accuracy < found.coords.accuracy) found = precise;
		} catch (error) {
			failure = found ? null : error;
		}
	}
	if (!found) {
		throw failure?.code === 1
			? new PulseError('Location is blocked for this site, so choose your constituency instead.', 0, 'blocked')
			: failure?.code === 3
				? new PulseError('Your phone could not find itself in time. Choose your constituency instead, or try again near a window.', 0, 'timeout')
				: new PulseError('Your phone could not find itself. Choose your constituency instead, or turn on location and try again.', 0, 'unavailable');
	}
	const { latitude, longitude, accuracy } = found.coords;
	return passFor({
		// Three decimal places, about a hundred metres: enough to find a
		// district, and all the precision that ever leaves the phone.
		lat: Math.round(latitude * 1000) / 1000,
		lon: Math.round(longitude * 1000) / 1000,
		accuracy: Math.round(accuracy || 0),
	});
}

/** No position: the reader names their district, and the pass says so. */
export const chooseDistrict = (district) => passFor({ district });

async function passFor(fields) {
	const answer = await api('pass', { body: { device: deviceId(), ...fields } });
	keep(KEYS.pass, answer);
	window.dispatchEvent(new CustomEvent('pulse:pass', { detail: answer }));
	return answer;
}

/** Nairobi's districts, by name, for the list. */
let districtList = null;
export async function districts(given) {
	if (given?.length) districtList = given;
	if (!districtList) districtList = (await api('questions')).districts || [];
	return districtList;
}

// --- the vote ----------------------------------------------------------------------------------

/**
 * Casts this browser's answer with its pass, remembers it, and tells the
 * page: a `pulse:voted` event carries the question, the answer and the fresh
 * tally, so a map on screen can redraw without asking again.
 */
export async function vote(question, option) {
	const pass = currentPass();
	if (!pass) throw new PulseError('Check where you are first - it takes a second.', 401, 'pass');
	try {
		const answer = await api('vote', { body: { device: deviceId(), pass: pass.pass, question: question.id, option } });
		const votes = myVotes();
		votes[question.id] = option;
		keep(KEYS.votes, votes);
		window.dispatchEvent(new CustomEvent('pulse:voted', { detail: { question: question.id, option, answer } }));
		return answer;
	} catch (error) {
		// A pass the server will not take is a pass to forget.
		if (error.code === 'pass') keep(KEYS.pass, null);
		throw error;
	}
}
