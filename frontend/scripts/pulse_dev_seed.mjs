// Fills the local dev server's file with Nairobi Pulse questions and a few
// hundred votes spread across the constituencies, so the map has something to draw
// while it is being worked on.
//
//   node scripts/pulse_dev_seed.mjs        then: mise lostfound-dev
//
// It writes only to frontend/.lostfound-dev.json, which is git-ignored, and
// refuses to run against any other store. Stop `mise lostfound-dev` first: two
// processes saving one file each write over the other's changes. The votes are
// invented, for a developer's eyes only: nothing here may ever reach the real
// database or the published site - the same rule as not seeding ratings.yaml.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configuredStore } from '../api/_lostfound/store.mjs';
import { routes } from '../api/_pulse/handlers.mjs';
import { pulseRoutes } from '../api/_pulse/admin.mjs';
import { unproject } from '../api/_pulse/geo.mjs';
import vocab from '../api/_pulse/vocab.mjs';
import bank from '../api/_pulse/bank.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const env = { LOSTFOUND_FILE: path.resolve(here, '..', '.lostfound-dev.json'), ADMIN_SESSION_SECRET: 'a-local-development-secret-only-for-localhost', LOSTFOUND_SALT: 'dev' };
const store = configuredStore(env);
if (store.kind !== 'file') throw new Error('file store only');
const nairobi = JSON.parse(readFileSync(path.resolve(here, '..', 'templates/geo/nairobi-map.json'), 'utf8'));
const map = { districts: nairobi.constituencies.map((c) => ({ id: c.id, name: c.name, cx: c.label[0], cy: c.label[1] })) };
// The page's own first questions would only crowd these.
await store.write([{ table: 'pulse_meta', id: 'starters', set: { at: new Date().toISOString(), opened: 0 } }]);

const create = async (question, status) => (await pulseRoutes.pulseAction({ store, body: { action: 'create', status, question } })).question;
const preset = (id) => vocab.presets.find((p) => p.id === id);
const boda = await create({ text: "Should boda bodas be allowed in Nairobi's CBD?", context: 'Motorbike taxis are restricted in the city centre but carry people all over the rest of Nairobi.', topic: 'transport', kind: 'choice', options: preset('yesnounsure').options, featured: true }, 'live');
const power = await create({ text: 'How has your power supply been this past week?', context: 'Think of the lights in your own home, not the news.', topic: 'utilities', kind: 'scale', options: preset('rating').options }, 'live');
const fix = await create({ text: 'What should the county fix first?', topic: 'government', kind: 'choice', options: ['Roads', 'Drains and flooding', 'Rubbish', 'Street lights', 'Traffic', 'Housing'].map((label) => ({ label })) }, 'live');
const old = await create({ text: 'Is rubbish collected regularly on your street?', topic: 'environment', kind: 'choice', options: ['Yes, every week', 'Sometimes', 'No, hardly ever'].map((label) => ({ label })) }, 'live');

let seed = 7;
const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const pick = (weights) => { let r = rand() * weights.reduce((a, b) => a + b, 0); for (let i = 0; i < weights.length; i++) { if ((r -= weights[i]) < 0) return i; } return weights.length - 1; };
// Busier near the centre, quieter on the edges - a believable spread.
const busy = { westlands: 60, starehe: 55, langata: 45, 'dagoretti-north': 40, kibra: 35, roysambu: 38, kasarani: 34, 'embakasi-east': 30, 'embakasi-south': 28, makadara: 22, kamukunji: 20, ruaraka: 16, mathare: 14 };
let n = 0;
for (const d of map.districts) {
	const voters = busy[d.id] ?? Math.floor(rand() * 9);
	const p = unproject(d.cx, d.cy);
	const east = unproject(d.cx, d.cy).lon > 36.86;
	for (let i = 0; i < voters; i++) {
		const device = `seed-${d.id.slice(0, 10)}-${String(i).padStart(4, '0')}-xyz`;
		const { pass } = await routes.pass({ store, env, ip: `seed-${n}`, body: { device, lat: p.lat, lon: p.lon, accuracy: 20 } });
		const vote = (q, weights) => routes.vote({ store, env, body: { device, pass, question: q.id, option: q.options[pick(weights)].id } });
		await vote(boda, east ? [60, 30, 10] : [35, 50, 15]);
		await vote(power, d.id.startsWith('embakasi') || d.id.startsWith('kasarani') ? [2, 8, 20, 40, 30] : [10, 25, 35, 20, 10]);
		if (rand() < 0.8) await vote(fix, d.id.startsWith('embakasi') ? [40, 15, 10, 15, 5, 15] : [15, 35, 20, 10, 15, 5]);
		if (rand() < 0.7) await vote(old, east ? [50, 30, 20] : [20, 35, 45]);
		n++;
	}
}
await pulseRoutes.pulseAction({ store, body: { action: 'close', id: old.id } });
// Five more from the bank, one a topic, so the page has enough open to show
// its topic filter. Nobody has voted on these.
const topics = new Set([boda, power, fix].map((q) => q.topic));
for (const entry of bank) {
	if (topics.size >= 8) break;
	if (topics.has(entry.topic) || [boda, power, fix, old].some((q) => q.text === entry.text)) continue;
	topics.add(entry.topic);
	await pulseRoutes.pulseAction({ store, body: { action: 'toggle', on: true, key: entry.key } });
}
console.log(`seeded ${n} voters across ${map.districts.length} districts; questions ${boda.id} ${power.id} ${fix.id}, closed ${old.id}`);
