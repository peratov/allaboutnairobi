/**
 * "Buy me a coffee": how often the ask is seen, and how often it is pressed.
 *
 * It sits in three places - the card at the end of a guide, the thanks after a
 * good rating, and the footer. Each is counted once a page when half of it is
 * on screen, and again when it is pressed, by /api/prompts, which adds one to
 * the day's total and keeps nothing about the reader. The link itself is a
 * plain link and works without any of this. Admin -> Prompts and Donations.
 */

function report(action, where) {
	const body = JSON.stringify({ kind: 'support', action, where });
	try {
		if (navigator.sendBeacon?.('/api/prompts?r=report', new Blob([body], { type: 'application/json' }))) return;
	} catch { /* fall back to fetch */ }
	fetch('/api/prompts?r=report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

export default function initializeSupport() {
	const links = [...document.querySelectorAll('[data-support-link]')];
	if (!links.length || document.querySelector('[data-admin]')) return;

	document.addEventListener('click', (event) => {
		const link = event.target.closest?.('[data-support-link]');
		if (link) report('click', link.dataset.supportWhere);
	});

	if (!('IntersectionObserver' in window)) return;
	// A hidden ask (the thanks, before a rating) has no size, so it is not
	// "seen" until it is shown.
	const observer = new IntersectionObserver((entries) => {
		for (const entry of entries) {
			if (!entry.isIntersecting) continue;
			observer.unobserve(entry.target);
			report('seen', entry.target.dataset.supportWhere);
		}
	}, { threshold: 0.5 });
	for (const link of links) observer.observe(link);
}
