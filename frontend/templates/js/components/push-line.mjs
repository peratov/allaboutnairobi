// "Get a note when the passport fee changes": one line at the end of a guide
// that quotes a figure the site watches, and on the events page. See
// templates/_blocks/pushLine.html.
//
// It asks for nothing on its own. The browser's own question comes only from
// the reader's tap, and a yes turns on the one topic the line is about,
// beside any they already have. Nothing is fetched to show it, unless this
// browser already has notifications on and the line must know which.

import { mine, setTopics, subscribe, support } from '/js/push/client.mjs';

export default async function initializePushLine() {
	const line = document.querySelector('[data-push-line]');
	if (!line) return;
	const { topic, from } = line.dataset;
	const title = line.querySelector('[data-line-title]');
	const text = line.querySelector('[data-line-text]');
	const yes = line.querySelector('[data-line-yes]');
	const more = line.querySelector('[data-line-more]');
	const link = (words) => { more.textContent = words; more.hidden = false; };

	const can = support();
	if (can === 'no' || can === 'blocked') return;
	if (can === 'install') {
		// An iPhone outside the installed app: Apple allows it only from there.
		text.textContent = 'On an iPhone, add this site to your home screen first.';
		yes.hidden = true;
		link('See how');
		line.hidden = false;
		return;
	}
	if (Notification.permission === 'granted') {
		try {
			const me = await mine();
			if (me.subscribed && me.topics.includes(topic)) return;
		} catch { return; }
	}
	line.hidden = false;

	const done = () => {
		line.classList.add('is-on');
		title.textContent = 'Done.';
		text.textContent = topic === 'events' ? 'You will hear what is on, now and then.' : 'You will get a note when a fee or rule changes.';
		yes.hidden = true;
		link('Change or turn off');
	};
	yes.addEventListener('click', async () => {
		yes.disabled = true;
		try {
			const me = Notification.permission === 'granted' ? await mine() : { subscribed: false };
			if (me.subscribed) await setTopics([...new Set([...me.topics, topic])]);
			else await subscribe({ topics: [topic], from });
			done();
		} catch (error) {
			if (error.code === 'denied') {
				title.textContent = 'Your browser is blocking notifications.';
				text.textContent = 'You can allow them for this site in its settings.';
				yes.hidden = true;
				link('More');
				return;
			}
			// Closed the browser's question without answering: leave the line as it was.
			if (error.code !== 'dismissed') text.textContent = error.message || 'That did not work. Try again later.';
			yes.disabled = false;
		}
	});
}
