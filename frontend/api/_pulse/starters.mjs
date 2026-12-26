// Nairobi Pulse's first questions.
//
// The page is no use with nothing to answer, and a question is normally opened
// from the admin. So the first time anyone reads the list on a database that
// has never held a question, the bank entries named in vocab.mjs `starters`
// are opened by themselves. It happens once: the note left in pulse_meta means
// that closing or deleting them in the admin is final, and a database that
// already has questions of its own is never added to.
//
// Two visitors arriving at once are safe: each question's id comes from its
// bank key, and everything is written in one commit that requires the note not
// to exist yet, so the second commit fails whole and changes nothing.

import { createHash } from 'node:crypto';
import bank from './bank.mjs';
import vocab from './vocab.mjs';
import { ALPHABET, allQuestions, forgetIndex, forgetQuestions, rebuildIndex } from './handlers.mjs';
import { fromBank, validQuestion } from './admin.mjs';

const settled = new Set(); // the stores this warm function knows are done

const starterId = (key) => Array.from(createHash('sha256').update(`starter|${key}`).digest().subarray(0, 6), (b) => ALPHABET[b % ALPHABET.length]).join('');

export function starterRows(now = new Date().toISOString()) {
	return vocab.starters.map((key, i) => {
		const entry = bank.find((b) => b.key === key);
		if (!entry) throw new Error(`No bank entry ${key}`);
		return {
			...validQuestion(fromBank(entry)),
			id: starterId(key),
			bank_key: key,
			status: 'live',
			featured: i === 0,
			final: null,
			created_at: now,
			opened_at: now,
			closed_at: null,
			updated_at: now,
		};
	});
}

export async function openStarters(store) {
	if (settled.has(store.name)) return;
	if (!(await store.get('pulse_meta', 'starters'))) {
		const now = new Date().toISOString();
		const rows = (await allQuestions(store, { fresh: true })).length ? [] : starterRows(now);
		try {
			await store.write([
				{ table: 'pulse_meta', id: 'starters', set: { at: now, opened: rows.length }, expect: 'missing' },
				...rows.map((row) => ({ table: 'pulse_questions', id: row.id, set: row })),
			]);
			if (rows.length) {
				forgetQuestions();
				forgetIndex();
				await rebuildIndex(store);
			}
		} catch (error) {
			if (!error.conflict) throw error; // someone else has just done it
			forgetQuestions();
			forgetIndex();
		}
	}
	settled.add(store.name);
}

export const forgetStarters = () => settled.clear();
