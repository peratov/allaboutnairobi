// Admin -> Notifications: what to send, suggested and already written.
//
// api/_push/ideas.mjs works out the suggestions; this draws them. Taking one
// up makes an ordinary draft the first time it is tested, so everything after
// that - the test, the limits, the send - is the same as for one typed by
// hand. Nothing here sends without a press of Send and a yes.

import { element } from '/js/utils/format.mjs';
import { barList, fmt } from '/js/admin/charts.mjs';

const date = (iso, options) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });
const dayLabel = (iso, today) => {
	const gap = Math.round((Date.parse(iso) - Date.parse(today)) / 86400000);
	return gap === 0 ? 'today' : gap === 1 ? 'tomorrow' : date(iso, { weekday: 'long', day: 'numeric', month: 'long' });
};
const clock = (hour) => (hour === 12 ? 'noon' : hour < 12 ? `${hour}am` : `${hour - 12}pm`);
const STYLE_LABELS = { news: 'As news', direct: 'Plain', question: 'A question' };
const readers = (n) => `${fmt.int(n)} reader${n === 1 ? '' : 's'}`;
const button = (text, onclick, cls = '') => element('button', { type: 'button', class: `admin-button is-small${cls}`, text, onclick });

// What the owner has typed or picked, by suggestion, so a redraw loses nothing.
const typed = new Map();
let showAll = false;

/**
 * The three panels: suggestions, the two weeks, what readers respond to.
 * `d` is the push view; `tools` is { api, chip, notice, section, toast, redraw, sendNow }.
 */
export function ideaPanels(d, tools) {
	const { api, chip, notice, section, toast, redraw, sendNow } = tools;
	const s = d.suggest;
	if (!s?.ready) return { suggestions: section('What to send', notice('Suggestions could not be worked out just now. Refresh in a minute; everything else here still works.', 'info')), after: [] };

	const topicLabel = (id) => (id === 'app' ? 'Everyone with the app' : d.topics.find((t) => t.id === id)?.label || id);
	const whoGets = (id) => (id === 'app' ? 'who have the app and notifications on, whatever topics they chose' : `who chose ${topicLabel(id)}`);
	const audience = (topic) => d.audience.topic[topic] || 0;

	const ask = async (body, done) => {
		await api('push', { body });
		if (done) toast(done, 'good');
		await redraw();
	};
	const guard = (fn) => async (event) => {
		const pressed = event.currentTarget;
		const card = pressed.closest('[data-idea]') || pressed;
		if (card.dataset.busy) return;
		card.dataset.busy = '1';
		pressed.disabled = true;
		try {
			await fn();
		} catch (error) {
			if (error.code !== 'auth') toast(error.message, 'error');
		} finally {
			delete card.dataset.busy;
			pressed.disabled = false;
		}
	};

	const ideaOf = (i, style = '') => ({ id: i.id, kind: i.kind, style, pages: i.pages, title: i.wordings[0].title });

	const card = (i) => {
		const start = i.draft ? { title: i.draft.title, body: i.draft.body, style: i.draft.style } : i.wordings[0];
		const now = typed.get(i.id) || { title: start.title, body: start.body, style: start.style, topic: i.draft?.topic || i.topic, open: false };
		const keep = () => typed.set(i.id, now);
		const heading = element('strong');
		const line = element('p');
		const preview = element('div', { class: 'admin-push-preview', 'aria-label': 'How it looks on a phone' }, [
			element('img', { src: '/staticimages/icon-192.png', alt: '', width: '36', height: '36' }),
			element('div', {}, [element('span', { class: 'admin-push-app', text: 'All About Nairobi · now' }), heading, line]),
		]);
		const title = element('input', { type: 'text', maxlength: '80' });
		const body = element('textarea', { rows: '3', maxlength: '200' });
		const counter = element('p', { class: 'admin-hint' });
		const paint = () => {
			heading.textContent = now.title;
			line.textContent = now.body;
			const t = [...now.title.trim()].length;
			const b = [...now.body.trim()].length;
			counter.textContent = `Title ${t} of ${d.limits.titleMax} · line ${b} of ${d.limits.bodyMax}.`;
			counter.classList.toggle('is-bad', t > d.limits.titleMax || b > d.limits.bodyMax);
		};
		title.value = now.title;
		body.value = now.body;
		title.addEventListener('input', () => { now.title = title.value; keep(); paint(); });
		body.addEventListener('input', () => { now.body = body.value; keep(); paint(); });
		paint();

		const picks = i.wordings.length < 2 ? null : element('div', { class: 'admin-segmented push-idea-words', role: 'group', 'aria-label': 'Wording' }, i.wordings.map((w) => element('button', {
			type: 'button', 'aria-pressed': String(w.style === now.style && w.title === now.title), text: STYLE_LABELS[w.style] || w.style,
			onclick: (event) => {
				for (const b of event.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === event.currentTarget));
				Object.assign(now, { title: w.title, body: w.body, style: w.style });
				title.value = w.title;
				body.value = w.body;
				keep();
				paint();
			},
		})));

		const editor = element('details', { class: 'push-idea-edit' }, [
			element('summary', { text: 'Edit the words' }),
			element('div', { class: 'admin-form' }, [
				element('label', {}, [element('span', { text: 'Title' }), title]),
				element('label', {}, [element('span', { text: 'One line' }), body]),
				counter,
			]),
		]);
		editor.open = Boolean(now.open);
		editor.addEventListener('toggle', () => { now.open = editor.open; keep(); });

		// The topic it belongs to, or everyone with the app.
		const goesTo = element('select', { class: 'push-idea-to', 'aria-label': 'Goes to' }, [i.topic, 'app'].map((id) => element('option', { value: id, text: `${topicLabel(id)} (${fmt.int(audience(id))})` })));
		goesTo.value = now.topic;
		goesTo.addEventListener('change', () => { now.topic = goesTo.value; keep(); redraw(false); });

		/** The draft behind this suggestion, holding these words. Changed words need a new test. */
		const same = () => i.draft && i.draft.title === now.title.trim() && i.draft.body === now.body.trim() && i.draft.topic === now.topic;
		const draft = async () => {
			if (same()) return i.draft;
			const words = { title: now.title, body: now.body, url: i.url, topic: now.topic, idea: ideaOf(i, now.style) };
			const saved = (await api('push', { body: i.draft ? { op: 'update', id: i.draft.id, ...words } : { op: 'create', ...words } })).send;
			i.draft = { id: saved.id, title: saved.title, body: saved.body, url: saved.url, topic: saved.topic, style: saved.style, test_sent_at: null };
			return i.draft;
		};
		const test = guard(async () => {
			const { id } = await draft();
			const r = await api('push', { body: { op: 'test', id } });
			toast(`Test sent to ${r.devices === 1 ? 'your device' : `${r.devices} devices`}. Look at it there, then press Send.`, 'good');
			await redraw();
		});
		const n = audience(now.topic);
		const send = guard(async () => {
			if (!same() || !i.draft.test_sent_at) throw new Error('Send yourself a test of these words first, and look at it on your phone.');
			const slow = s.pace.over ? ` You have already sent ${s.pace.week} in the last seven days, and your limit is ${s.pace.perWeek}.` : '';
			if (!window.confirm(`Send "${i.draft.title}" to ${readers(n)} ${whoGets(now.topic)}?${slow} It cannot be taken back.`)) return;
			await sendNow(i.draft.id);
			typed.delete(i.id);
		});
		const later = element('select', { class: 'push-idea-later', 'aria-label': 'Ask me again later' }, [
			element('option', { value: '', text: 'Later' }),
			...[[1, 'Tomorrow'], [3, 'In 3 days'], [7, 'In a week']].map(([v, text]) => element('option', { value: String(v), text })),
		]);
		later.addEventListener('change', () => {
			if (later.value) ask({ op: 'later', days: Number(later.value), idea: ideaOf(i) }, 'Put off. It is under "Put off and dismissed" until then.').catch((error) => { if (error.code !== 'auth') toast(error.message, 'error'); });
		});

		const best = i.day ? `${i.day === s.today ? 'Today' : dayLabel(i.day, s.today).replace(/^t/, 'T')}, about ${clock(i.hour)}` : 'No room in the next two weeks';
		const tested = same() && i.draft.test_sent_at;
		return element('li', { class: `push-idea${i.urgent ? ' is-urgent' : ''}`, 'data-idea': i.id }, [
			element('div', { class: 'push-idea-main' }, [
				element('div', { class: 'admin-row-top' }, [chip(i.label, i.urgent ? 'warn' : ''), i.urgent ? element('span', { class: 'admin-ref', text: 'Cannot wait' }) : null, i.draft ? chip(tested ? 'Tested' : 'Draft', tested ? 'good' : 'muted') : null]),
				preview,
				picks,
				editor,
			]),
			element('div', { class: 'push-idea-side' }, [
				element('p', { class: 'push-idea-why' }, [element('strong', { text: 'Why now ' }), i.why]),
				i.needs ? element('p', { class: 'push-idea-needs' }, [element('strong', { text: 'Check first ' }), i.needs]) : null,
				element('dl', { class: 'push-idea-facts' }, [
					['Best sent', `${best}${i.learnt ? ' (when readers tap most)' : ''}`],
					['Out of date after', dayLabel(i.until, s.today).replace(/^t/, 'T')],
				].map(([dt, dd]) => element('div', {}, [element('dt', { text: dt }), element('dd', { text: dd })])).concat(
					element('div', { class: 'is-choice' }, [element('dt', { text: 'Goes to' }), element('dd', {}, [goesTo])]),
					element('div', {}, [element('dt', { text: 'Opens' }), element('dd', {}, [element('a', { href: i.url, target: '_blank', rel: 'noopener', text: i.url })])]),
				)),
				element('details', { class: 'push-idea-score' }, [
					element('summary', { text: `Ranked ${i.score} out of 100` }),
					element('ul', {}, i.parts.map((p) => element('li', {}, [
						element('span', { text: p.label }), element('b', { text: p.max ? `${p.points} of ${p.max}` : String(p.points) }), element('small', { text: p.why }),
					]))),
				]),
			]),
			element('div', { class: 'admin-actions push-idea-actions' }, [
				button(tested ? 'Test it again' : 'Send me a test', test, tested ? '' : ' is-primary'),
				button(`Send to ${fmt.int(n)}`, send, tested ? ' is-primary' : ''),
				later,
				button('Dismiss', guard(() => ask({ op: 'dismiss', idea: ideaOf(i) }, 'Dismissed. You can bring it back below.'))),
			]),
		]);
	};

	const { pace } = s;
	const shown = showAll ? s.now : s.now.slice(0, 3);
	const asideRows = [
		...s.later.map((i) => ({ ...i, text: `back ${dayLabel(i.until, s.today)}` })),
		...s.dismissed.map((i) => ({ ...i, text: 'dismissed' })),
	];
	const paceText = pace.over
		? `${pace.week} sent in the last seven days, and your limit is ${pace.perWeek}. Best to wait until ${dayLabel(pace.free, s.today)}, unless a rule has changed.`
		: `${pace.week} of ${pace.perWeek} sent in the last seven days.${pace.lastSent ? ` The last one went ${dayLabel(pace.lastSent, s.today) === 'today' ? 'today' : `on ${date(pace.lastSent, { weekday: 'long', day: 'numeric', month: 'long' })}`}.` : ' Nothing has gone out yet.'}`;

	const suggestions = section('What to send', [
		element('p', { class: 'admin-hint', text: 'Worked out from what is new on the site, and written for you. Nothing goes to a reader until you test it and press Send.' }),
		element('p', { class: `push-pace${pace.over ? ' is-over' : ''}`, text: paceText }),
		!d.audience.owner ? notice('A test has to go to your own phone first. Add it under "Your test devices" below.', 'info') : null,
		s.now.length ? element('ul', { class: 'push-ideas' }, shown.map(card)) : element('p', { class: 'admin-empty', text: 'Nothing worth sending today. The two-week plan shows what is coming.' }),
		s.now.length > 3 ? button(showAll ? 'Show the top three' : `Show all ${s.now.length}`, () => { showAll = !showAll; redraw(false); }) : null,
		asideRows.length ? element('details', { class: 'push-aside' }, [
			element('summary', { text: `Put off and dismissed (${asideRows.length})` }),
			element('ul', {}, asideRows.map((i) => element('li', {}, [
				element('span', {}, [i.title, element('small', { text: ` ${i.text}` })]),
				button('Bring back', guard(() => ask({ op: 'restore', idea: { id: i.id, title: i.title } }, 'Back in the list.'))),
			]))),
		]) : null,
		s.broken.length ? element('p', { class: 'admin-hint', text: `Left out because they could not be read: ${s.broken.join('; ')}` }) : null,
	], { id: 'push-ideas' });

	// --- two weeks ---
	const all = [...s.now, ...s.coming];
	const byDay = new Map(all.filter((i) => i.day).map((i) => [i.day, i]));
	const days = Array.from({ length: 14 }, (_, k) => new Date(Date.parse(`${s.today}T00:00:00Z`) + k * 86400000).toISOString().slice(0, 10));
	const lead = (new Date(`${s.today}T00:00:00Z`).getUTCDay() + 6) % 7;
	const unplaced = all.filter((i) => !i.day);
	const plan = section('The next two weeks', [
		element('p', { class: 'admin-hint', text: `At most one a day and ${pace.perWeek} in any seven days, with a day between where there is room. A rule change goes in whatever the count. It is a plan, not a queue: nothing is sent by it.` }),
		element('ol', { class: 'push-plan', style: `--lead:${lead + 1}` }, days.map((iso) => {
			const i = byDay.get(iso);
			return element('li', { class: `${i ? 'has-idea' : ''}${iso === s.today ? ' is-today' : ''}` }, [
				element('span', { class: 'push-plan-day' }, [element('b', { text: date(iso, { weekday: 'short' }) }), ` ${date(iso, { day: 'numeric', month: 'short' })}`]),
				i ? element('span', { class: 'push-plan-idea' }, [element('small', { text: `${i.label} · ${clock(i.hour)}` }), element('span', { text: i.wordings[0].title })]) : null,
			]);
		})),
		unplaced.length ? element('p', { class: 'admin-hint', text: `No room for ${unplaced.length} more, the best of them "${unplaced[0].wordings[0].title}". They move up as others are sent or dismissed.` }) : null,
	]);

	// --- what readers respond to ---
	const l = s.learnt;
	const percent = (x) => `${(x * 100).toFixed(1)}%`;
	const group = (title, rows) => {
		const known = rows.filter((r) => r.enough);
		return element('div', {}, [
			element('h3', { text: title }),
			known.length ? barList(known.map((r) => ({ label: `${r.label} (${r.sends} sent)`, value: r.rate })), { format: percent }) : element('p', { class: 'admin-hint', text: rows.length ? `${rows.length} tried, none often enough to say.` : 'Nothing sent yet.' }),
		]);
	};
	const costly = d.sends.filter((x) => x.sent >= 50 && x.offs > Math.max(3, d.usualOff * 2)).sort((a, b) => b.offs - a.offs)[0];
	const learnt = section('What readers respond to', [
		element('p', { class: 'admin-hint', text: `${l.sends ? `${l.sends} sent, ${percent(l.rate)} tapped. ` : ''}A group is compared once it has ${l.need.sends} sends and ${l.need.delivered} deliveries behind it; until then the suggestions use ordinary good hours and treat every kind alike. Only totals are used: no reader is followed.` }),
		element('div', { class: 'push-learnt' }, [group('By subject', l.kind), group('By wording', l.style), group('By day', l.weekday), group('By time of day', l.part)]),
		d.hours.some(Boolean) ? element('p', { class: 'admin-hint', text: `Taps come in most at ${d.hours.map((n, h) => [n, h]).sort((a, b) => b[0] - a[0]).slice(0, 3).filter(([n]) => n).map(([, h]) => (h === 0 ? 'midnight' : clock(h))).join(', ')}.` }) : null,
		costly ? notice(`"${costly.title}" was followed by ${costly.offs} readers turning notifications off within a day, against ${d.usualOff.toFixed(1)} usually. One is not a pattern, but watch for a second.`, 'info') : null,
	]);
	return { suggestions, after: [plan, learnt] };
}
