/**
 * An event's own page, and the pages by day, month and kind under /events.
 *
 * All of them are right as at the morning's build. This keeps them right after
 * midnight: a day that is over goes, today's and tomorrow's say so, and an event
 * that has finished says it has. The cards look after themselves in
 * events-filter.mjs, which has run by the time this does.
 */

import { addToCalendar, daysUntil, parseISO, relativeLabel, span } from '/js/components/events-filter.mjs';

function lists() {
	const none = document.querySelector('[data-ev-none]');
	if (!none) return;
	for (const section of document.querySelectorAll('[data-ev-section]')) {
		const { evDay } = section.dataset;
		const days = evDay ? daysUntil(parseISO(evDay)) : null;
		// A day that has passed takes its label with it, not what is still running.
		if (!section.querySelector('.event')) { section.remove(); continue; }
		if (days === 0 || days === 1) {
			const heading = section.querySelector('h2');
			heading.textContent = `${days ? 'Tomorrow' : 'Today'}, ${heading.textContent}`;
		} else if (days < 0) section.querySelector('h2').textContent = 'Still on';
	}
	none.hidden = Boolean(document.querySelector('[data-ev-section]'));
}

function one() {
	const page = document.querySelector('[data-event-one]');
	if (!page?.dataset.starts) return;
	const { starts, ends } = span(page);
	const when = page.querySelector('[data-event-when]');
	const over = daysUntil(ends) < 0;
	when.textContent = over ? 'Finished' : relativeLabel(starts, ends);
	const add = page.querySelector('[data-event-add]');
	if (!add || over) return;
	add.hidden = false;
	add.setAttribute('aria-haspopup', 'dialog');
	add.addEventListener('click', () => addToCalendar(page, add));
}

lists();
one();
