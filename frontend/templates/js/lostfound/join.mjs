// /lost-and-found/join: a mall, a station or a business puts itself on lost
// and found.
//
// Three short steps - the place, collecting, who you are - beside a preview
// of the public page as it is typed, so what will be shown is never a guess.
// The first two steps are public and say so; the third is private and says
// so. At the end the portal link is shown at once and the place can start
// logging: nothing it logs is public until a person has checked the place,
// which is the rule that makes "held at" mean something.

import {
	api, chips, copy, districtOptions, districtShort, element, field, icon, pausedNotice, placeIcon, placeKindLabel, say, select, unavailable, vocab,
} from '/js/lostfound/common.mjs';

const root = document.querySelector('[data-lf-join]');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// The hours most places keep, one tap away.
const HOURS = ['Daily, 9am to 9pm', 'Monday to Friday, 8am to 5pm', 'Monday to Saturday, 8am to 6pm', 'Open 24 hours'];

const tag = (kind) => element('span', { class: `lf-tag is-${kind}` }, [icon(kind === 'public' ? 'globe' : 'lock'), element('span', { text: kind === 'public' ? 'Shown on your page' : 'Private' })]);

function build() {
	const name = field({ name: 'name', label: 'Name of the place', required: true, max: 80, placeholder: 'e.g. Sarit Centre', autocomplete: 'organization' });
	const kind = chips({ name: 'kind', label: 'What kind of place?', options: vocab().placeKinds.map((k) => [k.id, k.label]), variant: 'tiles' });
	// The chips draw a category icon when asked; a place wants its own.
	for (const label of kind.node.querySelectorAll('.lf-chip')) {
		const id = label.querySelector('input').value;
		label.querySelector('span').prepend(placeIcon(id));
	}
	const district = select({ name: 'district', label: 'Which part of Nairobi?', options: districtOptions(), blank: 'Pick one' });
	const address = field({ name: 'address', label: 'Address', required: true, max: 140, placeholder: 'e.g. Karuna Road, Westlands', autocomplete: 'street-address' });
	const hours = field({ name: 'hours', label: 'When can people collect?', max: 100, placeholder: 'e.g. Daily, 9am to 9pm' });
	const collect = field({ name: 'collect_note', label: 'Where do they collect?', max: 200, placeholder: 'e.g. Customer service desk, ground floor' });
	const publicContact = field({ name: 'contact_public', label: 'A desk contact (optional)', max: 60, placeholder: 'e.g. Ask for the duty manager', hint: 'Shown on your page. A desk name or a front-desk line - not a personal number.' });
	const person = field({ name: 'contact_name', label: 'Your name', max: 60, autocomplete: 'name' });
	const email = field({ name: 'contact_email', label: 'Your work email', type: 'email', autocomplete: 'email', required: true, hint: 'Your portal link is sent here too, in case you lose it.' });
	const phone = field({ name: 'contact_phone', label: 'Your phone', type: 'tel', inputmode: 'tel', autocomplete: 'tel', required: true, hint: 'We call it once, to check the place is yours.' });
	const trap = element('input', { type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off', class: 'lf-trap', 'aria-hidden': 'true' });

	const presets = element('div', { class: 'lf-quick', role: 'group', 'aria-label': 'Common hours' }, HOURS.map((h) => element('button', {
		type: 'button', class: 'lf-quick-date', text: h,
		onclick: () => { hours.input.value = h; hours.input.dispatchEvent(new Event('input', { bubbles: true })); },
	})));
	hours.node.append(presets);
	const markPreset = () => { for (const b of presets.children) b.setAttribute('aria-pressed', String(b.textContent === hours.input.value)); };
	hours.input.addEventListener('input', markPreset);

	// --- the preview: the public page, as it will look ---
	const pv = {
		mark: element('span', { class: 'lf-preview-mark' }),
		name: element('strong'),
		kind: element('span'),
		facts: element('ul', { class: 'lf-sheet-facts' }),
	};
	const preview = element('aside', { class: 'lf-preview', 'aria-label': 'Preview of your page' }, [
		element('p', { class: 'lf-preview-label' }, [tag('public'), element('span', { text: 'Your page, as people will see it' })]),
		element('div', { class: 'lf-preview-page', 'data-clarity-mask': 'true' }, [
			element('div', { class: 'lf-preview-head' }, [pv.mark, element('div', {}, [pv.name, pv.kind])]),
			pv.facts,
			element('p', { class: 'lf-preview-count', text: 'Holding 0 items' }),
			element('p', { class: 'lf-preview-empty', text: 'What you log appears here, and in every search on lost and found.' }),
		]),
	]);
	const fact = (iconName, label, value) => (value ? element('li', {}, [icon(iconName), element('span', {}, [element('small', { text: label }), element('span', { text: value })])]) : null);
	const drawPreview = () => {
		const n = name.input.value.trim();
		pv.name.textContent = `Lost and found at ${n || 'your place'}`;
		pv.kind.textContent = [placeKindLabel(kind.value()) || 'Kind of place', districtShort(district.input.value) || 'Area'].join(' · ');
		pv.mark.replaceChildren(placeIcon(kind.value() || 'other'));
		pv.facts.replaceChildren(...[
			fact('pin', 'Address', address.input.value.trim() || 'Address'),
			fact('clock', 'Open', hours.input.value.trim()),
			fact('building', 'Collect from', collect.input.value.trim()),
			fact('message', 'Ask at', publicContact.input.value.trim()),
		].filter(Boolean));
		preview.classList.toggle('is-blank', !n);
	};

	const steps = [
		{
			label: 'Place',
			heading: 'Your place',
			tag: 'public',
			nodes: [name.node, kind.node, element('div', { class: 'lf-pair' }, [district.node, address.node])],
			check: () => (!name.input.value.trim() ? ['Say what the place is called.', name.input]
				: !kind.value() ? ['Pick what kind of place it is.', kind.node]
					: !address.input.value.trim() ? ['Give the address, so people can find you.', address.input] : null),
		},
		{
			label: 'Collecting',
			heading: 'When and where people collect',
			tag: 'public',
			nodes: [
				element('p', { class: 'lf-hint', text: 'All three are optional, and you can change them from your portal any time.' }),
				hours.node, collect.node, publicContact.node,
			],
			check: () => null,
		},
		{
			label: 'You',
			heading: 'Checking it is you',
			tag: 'private',
			nodes: [
				element('p', { class: 'lf-private-note' }, [element('strong', { text: 'Never shown on your page. ' }), 'Before your page goes up, we call to check the place is yours - so nobody can put up a page in your name.']),
				person.node,
				element('div', { class: 'lf-pair' }, [phone.node, email.node]),
			],
			check: () => (!phone.input.value.trim() ? ['Leave a phone number, so we can check the place is yours.', phone.input]
				: !email.input.value.trim() ? ['Leave an email, so your link has somewhere safe to go.', email.input] : null),
		},
	];

	const progress = element('div', { class: 'lf-progress' }, [
		element('div', { class: 'lf-progress-bar' }, [element('span', { class: 'lf-progress-fill' })]),
		element('ol', { class: 'lf-progress-steps' }, steps.map((s, i) => element('li', { 'data-step': String(i) }, [element('span', { class: 'lf-progress-dot', text: String(i + 1) }), element('span', { class: 'lf-progress-label', text: s.label })]))),
	]);
	const panels = steps.map((s, i) => element('fieldset', { class: 'lf-step', 'data-step': String(i), hidden: '' }, [
		element('legend', { class: 'lf-step-title' }, [element('span', { text: s.heading }), tag(s.tag)]),
		...s.nodes,
	]));
	const out = element('div', { class: 'lf-step-error', 'aria-live': 'assertive' });
	const back = element('button', { type: 'button', class: 'lf-secondary lf-back', text: 'Back', onclick: () => go(current - 1) });
	const next = element('button', { type: 'button', class: 'lf-primary lf-next', text: 'Next', onclick: () => go(current + 1) });
	const submit = element('button', { type: 'submit', class: 'lf-primary lf-next', text: 'Get my portal' });
	const form = element('form', { class: 'lf-form lf-wizard', novalidate: '' }, [
		progress, ...panels, trap, out,
		element('p', { class: 'lf-hint lf-join-terms' }, ['By joining you agree to the ', element('a', { href: '/terms#lost-and-found', text: 'terms' }), '. Free, with no account.']),
		element('div', { class: 'lf-step-nav' }, [back, next, submit]),
	]);

	let current = -1;
	function go(target, { skipCheck = false } = {}) {
		if (target < 0 || target >= steps.length) return;
		if (target > current && !skipCheck) {
			for (let i = Math.max(current, 0); i < target; i++) {
				const problem = steps[i].check();
				if (problem) return show(i, problem);
			}
		}
		say(out, '');
		const forward = target > current;
		const first = current === -1;
		current = target;
		panels.forEach((panel, i) => {
			panel.hidden = i !== current;
			panel.classList.remove('is-forward', 'is-backward');
			if (i === current && !first) { void panel.offsetWidth; panel.classList.add(forward ? 'is-forward' : 'is-backward'); }
		});
		for (const li of progress.querySelectorAll('li')) {
			const i = Number(li.dataset.step);
			li.classList.toggle('is-done', i < current);
			li.classList.toggle('is-current', i === current);
		}
		progress.querySelector('.lf-progress-fill').style.width = `${((current + 1) / steps.length) * 100}%`;
		back.hidden = current === 0;
		next.hidden = current === steps.length - 1;
		submit.hidden = current !== steps.length - 1;
		if (first) return;
		if (form.getBoundingClientRect().top < 0) form.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
		panels[current].querySelector('input:not([type=radio]), textarea, select')?.focus({ preventScroll: true });
	}

	function show(step, [message, target]) {
		if (step !== current) go(step, { skipCheck: true });
		say(out, message);
		const focusable = target?.matches?.('input, select, textarea') ? target : target?.querySelector?.('input');
		focusable?.focus?.();
		target?.classList?.add('is-invalid');
		setTimeout(() => target?.classList?.remove('is-invalid'), 1600);
	}

	form.addEventListener('input', drawPreview);
	form.addEventListener('change', drawPreview);
	form.addEventListener('keydown', (event) => {
		if (event.key === 'Enter' && event.target.tagName === 'INPUT' && current < steps.length - 1) {
			event.preventDefault();
			go(current + 1);
		}
	});

	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		for (let i = 0; i < steps.length; i++) {
			const problem = steps[i].check();
			if (problem) return show(i, problem);
		}
		say(out, '');
		submit.disabled = true;
		submit.classList.add('is-busy');
		try {
			const result = await api('join', { body: {
				name: name.input.value, kind: kind.value(), district: district.input.value, address: address.input.value,
				hours: hours.input.value, collect_note: collect.input.value, contact_public: publicContact.input.value,
				contact_name: person.input.value, contact_email: email.input.value, contact_phone: phone.input.value,
				website: trap.value,
			} });
			done(result, { name: name.input.value.trim(), email: email.input.value.trim(), phone: phone.input.value.trim() });
		} catch (error) {
			const message = error.message || '';
			const step = /name of the place|address|kind of place/i.test(message) ? 0
				: /hours|collect|public contact/i.test(message) ? 1
					: /phone|email|name/i.test(message) ? 2 : current;
			const target = step === 0 ? (/address/i.test(message) ? address.input : name.input)
				: step === 1 ? (/collect/i.test(message) ? collect.input : /contact/i.test(message) ? publicContact.input : hours.input)
					: step === 2 ? (/email/i.test(message) ? email.input : /phone/i.test(message) ? phone.input : person.input) : null;
			show(step, [message, target]);
			submit.disabled = false;
			submit.classList.remove('is-busy');
		}
	});

	drawPreview();
	root.replaceChildren(element('div', { class: 'lf-join-layout' }, [form, preview]));
	go(0);
}

function done({ portal, emailed }, { name, email, phone }) {
	const message = `The private lost and found portal for ${name} on All About Nairobi. Keep it to the staff who handle lost property: ${portal}`;
	const tick = element('div', { class: 'lf-tick', 'aria-hidden': 'true' });
	tick.innerHTML = '<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg>';
	const stage = (state, title, text) => element('li', { class: `is-${state}` }, [
		element('span', { class: 'lf-next-dot' }, [state === 'done' ? icon('check') : null]),
		element('span', {}, [element('strong', { text: title }), element('span', { text })]),
	]);
	root.replaceChildren(element('div', { class: 'lf-success lf-join-done', 'data-clarity-mask': 'true' }, [
		tick,
		element('h2', { text: `${name} is in. Your portal is ready.` }),
		element('p', { text: `This link is the key to it. Anyone who has it can log and close items for ${name}, so keep it to the staff who handle lost property. ${emailed ? `We have also sent it to ${email}.` : 'Save it now: we cannot show it again.'}` }),
		element('div', { class: 'lf-key' }, [
			element('code', { text: portal }),
			element('div', { class: 'lf-share' }, [
				element('a', { class: 'lf-primary', href: portal, text: 'Open my portal' }),
				element('button', { type: 'button', class: 'lf-secondary', text: 'Copy the link', onclick: (event) => copy(portal, event.currentTarget) }),
				element('a', { class: 'lf-secondary', href: `https://wa.me/?text=${encodeURIComponent(message)}`, target: '_blank', rel: 'noopener' }, [icon('whatsapp'), element('span', { text: 'Send it to myself' })]),
			]),
		]),
		element('h3', { text: 'What happens next' }),
		element('ol', { class: 'lf-next-steps' }, [
			stage('done', 'Your portal works now', 'Log what you are holding today. Nothing goes up until the next step.'),
			stage('todo', 'We check the place is yours', `We call ${phone} to confirm ${name} is yours.`),
			stage('todo', 'Your page goes live', 'With everything you have logged, in every search here - and your portal prints a sign with a QR code for your desk.'),
		]),
	]));
	root.closest('section')?.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
}

// Nobody can check a place until the admin is set up, so nothing is asked for.
function notYet() {
	return element('div', { class: 'lf-notice' }, [
		element('strong', { text: 'We are adding the first places by hand.' }),
		element('p', {}, ['Write to us from the ', element('a', { href: '/contact', text: 'contact page' }), ' with your place\'s name, its address and a phone number, and we will set your page up with you.']),
	]);
}

if (root) api('meta').then((meta) => (meta.paused ? root.replaceChildren(pausedNotice(meta.paused)) : meta.joining === false ? root.replaceChildren(notYet()) : build(meta))).catch((error) => root.replaceChildren(unavailable(error)));
