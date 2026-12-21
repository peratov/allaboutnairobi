// The street map behind the home page hero, and the card that reads it.
//
// Leaflet (vendored, /js/vendor/leaflet.mjs, which sets window.L) draws tiles
// this site serves itself - drawn from OpenStreetMap by
// scripts/build_hero_tiles.py - with the 11 census sub-counties over them and place
// names as text. Nothing about the sub-counties shows until one is tapped: then
// it is outlined, marked, and the card gives its figures, a layer at a time,
// with where it ranks among the 11. Every figure is the build's own
// (hero_map.py), carried in the block's JSON.
//
// The page must stay scrollable over a map this big, so on a touchscreen one
// finger scrolls the page and two move the map (Leaflet's pinch pans as it
// zooms), and a mouse wheel zooms only with Ctrl or Cmd held - as on /map.
// "Explore the map" lifts it into a full-screen layer where one finger moves
// it, with a history entry so the back button comes out again.
//
// There is a set of tiles for each colour scheme, and the map follows the
// reader's: the system's, or the theme switch's data-theme on <html>.

const GEO = '/geo/hero-map.json';
const LEAFLET = '/js/vendor/leaflet.mjs';

async function setUp(root) {
	if (root.dataset.ready) return;
	root.dataset.ready = '1';
	const $ = (s) => root.querySelector(s);
	let data;
	try {
		data = JSON.parse($('[data-hero-map-data]').textContent);
	} catch {
		return;
	}

	let geo;
	try {
		const [res] = await Promise.all([fetch(GEO), import(LEAFLET)]);
		if (!res.ok) throw new Error(res.status);
		geo = await res.json();
	} catch {
		return; // The fallback link to /map stays.
	}
	const L = window.L;
	if (!L) return;

	const canvas = $('[data-hero-map-canvas]');
	const explore = $('[data-hero-map-explore]');
	const done = $('[data-hero-map-done]');
	const card = $('[data-hero-map-card]');
	const controls = $('[data-hero-map-controls]');
	const hint = $('[data-hero-map-hint]');
	const pick = $('[data-hero-map-pick]');
	const chips = [...root.querySelectorAll('[data-layer]')];
	const byId = new Map(data.layers.map((l) => [l.id, l]));
	let layer = data.layers[0];
	let chosen = null;
	let full = false;

	const coarse = window.matchMedia('(pointer: coarse)').matches;
	const wide = window.matchMedia('(min-width: 60rem)');
	const [minZoom, , cityZoom] = geo.zooms;

	// How far the map may be pushed. Full screen, the card covers the lower half, so
	// the south is let up further, or an area down there could never clear the card.
	function limits(covered) {
		const box = bounds.pad(0.15);
		return covered ? box.extend([box.getSouth() - (box.getNorth() - box.getSouth()) / 2, box.getWest()]) : box;
	}
	const bounds = L.latLngBounds(geo.bounds);
	const city = L.latLngBounds(geo.city);
	const start = L.latLngBounds(geo.home || geo.city);

	canvas.replaceChildren();
	const map = L.map(canvas, {
		zoomControl: false,
		attributionControl: false,
		dragging: !coarse,
		touchZoom: true,
		scrollWheelZoom: false,
		doubleClickZoom: true,
		minZoom,
		maxZoom: cityZoom + 1,
		maxBounds: limits(false),
		maxBoundsViscosity: 0.9,
		zoomSnap: 1,
	});
	L.control.attribution({ prefix: '<a href="https://leafletjs.com">Leaflet</a>', position: 'bottomright' }).addTo(map);

	// --- the colour scheme ---

	const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
	const schemeNow = () => {
		const t = document.documentElement.dataset.theme;
		return (t ? t === 'dark' : systemDark.matches) ? 'dark' : 'light';
	};
	let scheme = schemeNow();

	const tiles = { tileSize: 512, zoomOffset: -1, keepBuffer: 1, updateWhenIdle: true, scheme };
	const base = L.tileLayer(geo.tiles, {
		...tiles,
		minZoom,
		maxNativeZoom: geo.zooms[1],
		maxZoom: cityZoom + 1,
		bounds,
		attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
	}).addTo(map);
	const deep = L.tileLayer(geo.tiles, { ...tiles, minZoom: cityZoom, minNativeZoom: cityZoom, maxNativeZoom: cityZoom, maxZoom: cityZoom + 1, bounds: city }).addTo(map);

	// How far in from the left the map is covered by the hero's text.
	function textEdge() {
		const textBox = document.querySelector('.hero-night .hero-text');
		if (!wide.matches || full || !textBox) return 24;
		return Math.max(24, textBox.getBoundingClientRect().right - canvas.getBoundingClientRect().left + 24);
	}

	function home(animate) {
		map.fitBounds(start, { paddingTopLeft: [textEdge(), 0], animate });
	}
	home(false);

	// --- districts: faint lines until one is chosen ---

	// Outlines in the scheme's ink; the chosen one in its accent.
	const look = () => {
		const css = getComputedStyle(root);
		const ink = css.getPropertyValue('--hn-ink').trim() || '#f6f0e4';
		return {
			faint: { opacity: scheme === 'dark' ? 0.16 : 0.22, weight: 1, fillOpacity: 0, color: ink },
			chosen: { opacity: 1, weight: 2.5, color: scheme === 'dark' ? '#f2b46b' : '#b4561c', fillColor: scheme === 'dark' ? '#e4a359' : '#d07a3a', fillOpacity: scheme === 'dark' ? 0.24 : 0.2 },
		};
	};
	let LOOK = look();
	const shapes = new Map();
	for (const d of geo.districts) {
		const poly = L.polygon(d.rings, { className: 'hm-district', ...LOOK.faint });
		poly.on('click', (event) => {
			L.DomEvent.stopPropagation(event);
			choose(chosen === d.id ? null : d.id);
		});
		poly.on('mouseover', () => { if (d.id !== chosen) poly.setStyle({ opacity: 0.6 }); });
		poly.on('mouseout', () => { if (d.id !== chosen) poly.setStyle({ opacity: LOOK.faint.opacity }); });
		poly.addTo(map);
		shapes.set(d.id, { poly, at: d.at });
	}
	map.on('click', () => { if (chosen) choose(null); });

	const pin = L.marker([0, 0], {
		interactive: false,
		keyboard: false,
		zIndexOffset: 1000,
		icon: L.divIcon({ className: 'hm-pin', iconSize: null, html: '<span class="hm-pin-tag"><strong></strong><small></small></span><span class="hm-pin-dot"></span>' }),
	});

	// --- place names, drawn as text and kept from overlapping ---

	const RANK_ZOOM = { 1: minZoom, 2: minZoom, 3: minZoom + 1, 4: minZoom + 2 };
	const names = L.layerGroup().addTo(map);
	const nameMarkers = geo.places.map((p) => ({
		p,
		marker: L.marker(p.at, {
			interactive: false,
			keyboard: false,
			icon: L.divIcon({ className: `hm-place r${p.r}`, iconSize: null, html: `<span aria-hidden="true">${p.n.replace(/[<>&"]/g, '')}</span>` }),
		}),
	}));
	function placeNames() {
		const z = map.getZoom();
		const view = map.getBounds().pad(0.05);
		// Nothing under the headline and search.
		const covered = wide.matches ? textEdge() - 12 : 0;
		const taken = [];
		names.clearLayers();
		for (const { p, marker } of nameMarkers) {
			if (z < RANK_ZOOM[p.r] || !view.contains(p.at)) continue;
			const pt = map.latLngToContainerPoint(p.at);
			const w = p.n.length * (p.r <= 2 ? 9 : 7) + 16;
			const h = p.r <= 2 ? 20 : 16;
			const box = [pt.x - w / 2, pt.y - h / 2, pt.x + w / 2, pt.y + h / 2];
			if (box[0] < covered) continue;
			if (taken.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue;
			taken.push(box);
			names.addLayer(marker);
		}
	}
	map.on('zoomend moveend', placeNames);
	placeNames();

	// --- the card ---

	function drawCard() {
		const d = chosen && data.districts[chosen];
		if (!d) return;
		$('[data-hero-map-title]').textContent = d.short;
		const value = layer.value[chosen];
		$('[data-hero-map-big]').textContent = value || 'No figure';
		$('[data-hero-map-label]').textContent = layer.title;
		const rankline = $('[data-hero-map-rankline]');
		const pos = layer.pos && layer.pos[chosen];
		rankline.hidden = pos == null;
		if (pos != null) {
			$('[data-hero-map-rank]').textContent = layer.rank[chosen];
			$('[data-hero-map-tick]').style.left = `${pos * 100}%`;
		}
		const facts = [];
		if (layer.id !== 'population') facts.push(`${d.population} people`);
		facts.push(`${d.households} households of ${d.householdSize} on average`);
		$('[data-hero-map-facts]').textContent = facts.length ? `${facts.join(', ').replace(/^./, (c) => c.toUpperCase())}.` : '';
		const more = $('[data-hero-map-more]');
		more.href = `${data.base}/map#subcounty/${chosen}`;
		more.firstChild.textContent = `Every figure for ${d.short} `;
		$('[data-hero-map-source]').textContent = layer.source;
		for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.dataset.layer === layer.id));

		const el = pin.getElement();
		if (el) {
			el.querySelector('strong').textContent = d.short;
			el.querySelector('small').textContent = value ? `${value} · ${layer.title.toLowerCase()}` : '';
		}
	}

	function choose(id, fromList) {
		if (chosen && shapes.has(chosen)) shapes.get(chosen).poly.setStyle(LOOK.faint);
		chosen = id;
		pick.value = id || '';
		card.hidden = !id;
		root.classList.toggle('has-chosen', Boolean(id));
		if (!id) {
			pin.remove();
			map.setMaxBounds(limits(false));
			return;
		}
		if (full) map.setMaxBounds(limits(true));
		const s = shapes.get(id);
		s.poly.setStyle(LOOK.chosen);
		s.poly.bringToFront();
		pin.setLatLng(s.at).addTo(map);
		drawCard();
		// Bring it into view, clear of the text and the card.
		const box = s.poly.getBounds();
		const right = wide.matches && !full ? canvas.getBoundingClientRect().right - card.getBoundingClientRect().left + 24 : 24;
		const bottom = full ? card.offsetHeight + 24 : 24;
		const size = map.getSize();
		const nw = map.latLngToContainerPoint(box.getNorthWest());
		const se = map.latLngToContainerPoint(box.getSouthEast());
		const clear = nw.x >= textEdge() && nw.y >= 0 && se.x <= size.x - right && se.y <= size.y - bottom;
		if (fromList || !clear) {
			map.flyToBounds(box, { paddingTopLeft: [textEdge(), 48], paddingBottomRight: [right, bottom], maxZoom: cityZoom - 1, duration: 0.6 });
		}
	}

	for (const chip of chips) {
		chip.addEventListener('click', () => {
			const next = byId.get(chip.dataset.layer);
			if (!next || next === layer) return;
			layer = next;
			drawCard();
			chip.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
		});
	}
	$('[data-hero-map-close]').addEventListener('click', () => {
		choose(null);
		pick.focus({ preventScroll: true });
	});
	pick.addEventListener('change', () => choose(pick.value || null, true));
	root.addEventListener('keydown', (event) => {
		if (event.key === 'Escape' && chosen) choose(null);
	});

	// --- controls ---

	controls.hidden = false;
	controls.addEventListener('click', (event) => {
		const b = event.target.closest('[data-hero-map-zoom]');
		if (!b) return;
		const what = b.dataset.heroMapZoom;
		if (what === 'in') map.zoomIn();
		else if (what === 'out') map.zoomOut();
		else home(true);
	});

	let hintTimer = 0;
	function say(text) {
		hint.textContent = text;
		hint.classList.add('is-on');
		clearTimeout(hintTimer);
		hintTimer = setTimeout(() => hint.classList.remove('is-on'), 1600);
	}

	// A mouse wheel scrolls the page unless Ctrl or Cmd is held (a trackpad
	// pinch arrives as a wheel with ctrlKey set).
	let wheel = 0;
	canvas.addEventListener('wheel', (event) => {
		if (!(event.ctrlKey || event.metaKey)) {
			say('Hold Ctrl and scroll to zoom the map');
			return;
		}
		event.preventDefault();
		wheel += event.deltaY;
		if (Math.abs(wheel) < 60) return;
		map.setZoomAround(map.mouseEventToContainerPoint(event), map.getZoom() + (wheel < 0 ? 1 : -1));
		wheel = 0;
	}, { passive: false });

	// One finger dragging sideways on a touchscreen is told how to move it.
	if (coarse) {
		let start = null;
		canvas.addEventListener('touchstart', (e) => { start = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
		canvas.addEventListener('touchmove', (e) => {
			if (!start || e.touches.length !== 1) return;
			const dx = Math.abs(e.touches[0].clientX - start[0]);
			const dy = Math.abs(e.touches[0].clientY - start[1]);
			if (!full && dx > 30 && dx > dy) { say('Use two fingers, or tap Explore the map'); start = null; }
		}, { passive: true });
	}

	// --- full screen ---

	function enter() {
		if (full) return;
		full = true;
		root.classList.add('is-full');
		root.closest('.hero-night')?.classList.add('has-full-map');
		document.documentElement.classList.add('hero-map-locked');
		map.dragging.enable();
		history.pushState({ ...(history.state || {}), heroMap: true }, '');
		map.invalidateSize();
		if (chosen) choose(chosen);
		else home(false);
		done.focus({ preventScroll: true });
	}
	function leave(fromHistory) {
		if (!full) return;
		full = false;
		root.classList.remove('is-full');
		root.closest('.hero-night')?.classList.remove('has-full-map');
		document.documentElement.classList.remove('hero-map-locked');
		if (coarse) map.dragging.disable();
		map.invalidateSize();
		map.setMaxBounds(limits(false));
		if (chosen) choose(chosen);
		else home(false);
		if (!fromHistory && history.state?.heroMap) history.back();
		explore.focus({ preventScroll: true });
	}
	explore.hidden = false;
	explore.addEventListener('click', enter);
	done.addEventListener('click', () => leave(false));
	window.addEventListener('popstate', () => { if (full) leave(true); });
	root.addEventListener('keydown', (event) => {
		if (event.key === 'Escape' && full && !chosen) leave(false);
	});

	// --- following the colour scheme ---

	function restyle() {
		const next = schemeNow();
		if (next === scheme) return;
		scheme = next;
		for (const t of [base, deep]) {
			t.options.scheme = scheme;
			t.redraw();
		}
		// The variables have changed by now; read them again.
		requestAnimationFrame(() => {
			LOOK = look();
			for (const [id, s] of shapes) s.poly.setStyle(id === chosen ? LOOK.chosen : LOOK.faint);
		});
	}
	systemDark.addEventListener?.('change', restyle);
	new MutationObserver(restyle).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

	wide.addEventListener?.('change', () => { map.invalidateSize(); home(false); });
	root.classList.add('is-enhanced');
}

export default function initializeHeroMap() {
	document.querySelectorAll('[data-hero-map]').forEach(setUp);
}
