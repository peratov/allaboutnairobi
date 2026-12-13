// Who lives where: Nairobi's census sub-counties, shaded, in the home page hero.
//
// Everything it shows is worked out at build time (hero_map.py) and carried in
// the block's JSON, so this only swaps it: the chips change the layer - each
// sub-county's step, the legend, the sentence, the source - and a tap on a
// sub-county shows its figures in the panel instead of leaving the page. The
// panel links on to that sub-county on /map. With scripting off the block is
// the first layer, and every sub-county is a plain link into /map.

function make(tag, attrs = {}, text) {
	const node = document.createElement(tag);
	for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
	if (text !== undefined) node.textContent = text;
	return node;
}

function setUp(root) {
	if (root.dataset.ready) return;
	const source = root.querySelector('[data-hero-map-data]');
	if (!source) return;
	let data;
	try {
		data = JSON.parse(source.textContent);
	} catch {
		return;
	}
	root.dataset.ready = '1';

	const byId = new Map(data.layers.map((l) => [l.id, l]));
	const chips = [...root.querySelectorAll('[data-layer]')];
	const links = [...root.querySelectorAll('a[data-district]')];
	const panel = root.querySelector('[data-hero-map-panel]');
	const title = root.querySelector('#hero-map-svg-title');
	const legendTitle = root.querySelector('[data-legend-title]');
	const legendScale = root.querySelector('[data-legend-scale]');
	const legendNote = root.querySelector('[data-legend-note]');
	const sourceLine = root.querySelector('[data-hero-map-source]');

	let layer = data.layers[0];
	let chosen = null;

	function summary() {
		const p = make('p', { class: 'hero-map-summary' });
		// The sentence is the build's own, with <strong> around its figure.
		p.innerHTML = layer.summary;
		p.append(' ', make('span', { class: 'hero-map-hint' }, 'Tap a sub-county to see who lives there.'));
		return p;
	}

	function details(id) {
		const d = data.districts[id];
		if (!d) return summary();
		const box = document.createDocumentFragment();

		const head = make('p', { class: 'hero-map-name' });
		head.append(make('strong', {}, d.short));
		const close = make('button', { type: 'button', class: 'hero-map-close', 'aria-label': 'Back to all of Nairobi' }, '×');
		close.addEventListener('click', () => choose(null, true));
		head.append(close);
		box.append(head);

		const dl = make('dl', { class: 'hero-map-figures' });
		const row = (term, value, small) => {
			if (!value) return;
			const pair = make('div');
			const dd = make('dd', {}, value);
			if (small) dd.append(make('small', {}, small));
			pair.append(make('dt', {}, term), dd);
			dl.append(pair);
		};
		row(layer.title, layer.value[id]);
		if (layer.id !== 'population') row('People', d.population);
		row('Households', d.households, ` · ${d.householdSize} people each`);
		box.append(dl);

		box.append(make('a', { class: 'hero-map-more', href: `${data.base}/map#subcounty/${id}` }, `Every figure on the full map ➞`));
		return box;
	}

	function drawPanel() {
		if (!panel) return;
		panel.replaceChildren(chosen ? details(chosen) : summary());
		panel.classList.toggle('is-district', Boolean(chosen));
	}

	function shade() {
		for (const a of links) {
			const id = a.dataset.district;
			const q = layer.q[id];
			if (q) a.setAttribute('data-q', String(q));
			else a.removeAttribute('data-q');
			const name = data.districts[id] ? data.districts[id].short : id;
			const value = layer.value[id];
			a.setAttribute('aria-label', value ? `${name}: ${layer.title.toLowerCase()} ${value}` : name);
		}
		if (title) title.textContent = `Nairobi by census sub-county, shaded by ${layer.title.toLowerCase()}`;
		if (legendTitle) legendTitle.textContent = layer.title;
		if (legendNote) legendNote.textContent = layer.note;
		if (sourceLine) sourceLine.textContent = layer.source;
		if (legendScale) {
			legendScale.replaceChildren(...layer.legend.map((step) => {
				const li = make('li');
				li.append(make('span', { class: 'hero-map-swatch', 'data-q': String(step.q) }), step.text);
				return li;
			}));
		}
		for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.dataset.layer === layer.id));
		drawPanel();
	}

	// Closing from the panel's own button would drop focus to the page, so
	// it goes back to the district that was open.
	function choose(id, fromClose) {
		const was = chosen;
		chosen = id;
		for (const a of links) a.classList.toggle('is-chosen', a.dataset.district === id);
		root.classList.toggle('has-chosen', Boolean(id));
		drawPanel();
		if (fromClose && was) {
			const back = links.find((a) => a.dataset.district === was);
			if (back) back.focus({ preventScroll: true });
		}
	}

	for (const chip of chips) {
		chip.addEventListener('click', () => {
			const next = byId.get(chip.dataset.layer);
			if (!next || next === layer) return;
			layer = next;
			shade();
			// A chip half off the end of the row comes fully into view.
			chip.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
		});
	}

	for (const a of links) {
		a.addEventListener('click', (event) => {
			// A modified click still opens /map, in a new tab if asked.
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
			event.preventDefault();
			const id = a.dataset.district;
			choose(chosen === id ? null : id);
		});
	}

	root.addEventListener('keydown', (event) => {
		if (event.key === 'Escape' && chosen) choose(null, true);
	});

	root.classList.add('is-enhanced');
}

export default function initializeHeroMap() {
	document.querySelectorAll('[data-hero-map]').forEach(setUp);
}

