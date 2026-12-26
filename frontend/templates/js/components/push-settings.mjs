// /notifications: a reader's own notification settings. One state at a time
// - can't, blocked, off, on - with the topics as boxes. Turning on asks the
// browser for permission only from the button's tap.

import { mine, offeredTopics, setTopics, settleTopics, subscribe, support, unsubscribe } from '/js/push/client.mjs';

const MESSAGES = {
	no: 'This browser cannot show notifications. Chrome, Edge, Firefox or Samsung Internet can, and so can Safari on an iPhone once the site is on the home screen. Browsers inside WhatsApp or Facebook cannot.',
	install: 'On an iPhone or iPad, Apple allows notifications only from sites added to the home screen. Add All About Nairobi in three steps, then turn them on from there:',
	blocked: 'Notifications are blocked for this site in your browser\'s settings. Allow them there - usually under the padlock or the site\'s settings - and come back.',
	off: 'Notifications are off on this device.',
	on: 'Notifications are on for this device.',
	'not-configured': 'Notifications are not open yet. Come back soon.',
};

export default async function initializePushSettings() {
	const root = document.querySelector('[data-push-settings]');
	if (!root) return;
	const status = root.querySelector('[data-push-status]');
	const fieldset = root.querySelector('[data-push-topics]');
	const boxes = [...fieldset.querySelectorAll('input[type="checkbox"]')];
	const on = root.querySelector('[data-push-on]');
	const save = root.querySelector('[data-push-save]');
	const off = root.querySelector('[data-push-off]');
	const ios = root.querySelector('[data-push-ios]');
	const buttons = [on, save, off];

	const chosen = () => boxes.filter((b) => b.checked).map((b) => b.value);
	const say = (text, { state = '', error = '' } = {}) => {
		status.className = `push-status${state === 'on' ? ' is-on' : ''}`;
		status.replaceChildren(text);
		if (error) {
			const e = document.createElement('span');
			e.className = 'push-error';
			e.textContent = ` ${error}`;
			status.append(e);
		}
	};
	let since = '';
	const show = (state, topics) => {
		say(MESSAGES[state] || MESSAGES.off, { state });
		const can = state === 'on' || state === 'off';
		fieldset.hidden = !can;
		ios.hidden = state !== 'install';
		on.hidden = state !== 'off';
		save.hidden = state !== 'on';
		off.hidden = state !== 'on';
		if (topics?.length) for (const b of boxes) b.checked = topics.includes(b.value);
		// A topic added since this reader turned notifications on is pointed
		// out, never ticked for them.
		const offered = state === 'on' ? offeredTopics(boxes.map((b) => ({ id: b.value, since: b.closest('[data-since]')?.dataset.since })), { topics, since }) : [];
		for (const b of boxes) {
			const mark = b.closest('.push-topic').querySelector('[data-push-new]');
			if (mark) mark.hidden = !offered.includes(b.value);
		}
	};
	const busy = async (fn) => {
		for (const b of buttons) b.disabled = true;
		try {
			await fn();
		} catch (error) {
			if (error.code === 'denied') show('blocked');
			else if (error.code === 'not-configured') show('not-configured');
			else say(status.firstChild?.textContent || '', { error: error.message || 'That did not work. Try again.' });
		} finally {
			for (const b of buttons) b.disabled = false;
		}
	};

	const state = support();
	if (state !== 'ok') return show(state);
	try {
		const me = await mine();
		since = me.since || '';
		show(me.subscribed ? 'on' : 'off', me.topics);
	} catch (error) {
		show(error.code === 'not-configured' ? 'not-configured' : 'off');
	}

	on.addEventListener('click', () => busy(async () => {
		if (!chosen().length) throw new Error('Tick at least one.');
		const me = await subscribe({ topics: chosen(), from: 'page' });
		settleTopics();
		show('on', me.topics);
		say(`${MESSAGES.on} You will hear about ${me.topics.length === boxes.length ? 'all of it' : me.topics.length === 1 ? 'one thing' : `${me.topics.length} things`}.`, { state: 'on' });
	}));
	save.addEventListener('click', () => busy(async () => {
		const me = await setTopics(chosen());
		settleTopics();
		show(me.subscribed ? 'on' : 'off', me.topics);
		if (me.subscribed) say(`${MESSAGES.on} Saved.`, { state: 'on' });
	}));
	off.addEventListener('click', () => busy(async () => {
		await unsubscribe();
		show('off');
		say('Notifications are off, and what we kept for this device is deleted.');
	}));
}
