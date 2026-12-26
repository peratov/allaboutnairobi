// A QR code encoder, for the sign a place prints for its desk.
//
// Written here because the CSP allows no outside script and a library would
// be ten times the size for one sign. It does what a sign needs and no more:
// byte mode (any URL), error correction level M (about 15% of the code can be
// smudged or covered), versions 1 to 40, and the mask with the lowest penalty.
// Pure - no DOM - so it can be checked from Node: `qrMatrix(text)` gives the
// modules, `qrSvg(text)` an SVG string.
//
// The layout follows ISO/IEC 18004 and the shape of Project Nayuki's
// reference encoder (MIT), which is the clearest statement of it.

// Error correction level M: codewords per block, and number of blocks, by version.
const ECC_PER_BLOCK = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
const BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];
const FORMAT_M = 0; // the two format bits for level M

function rawModules(ver) {
	let result = (16 * ver + 128) * ver + 64;
	if (ver >= 2) {
		const align = Math.floor(ver / 7) + 2;
		result -= (25 * align - 10) * align - 55;
		if (ver >= 7) result -= 36;
	}
	return result;
}

const dataCodewords = (ver) => Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[ver] * BLOCKS[ver];

// --- Reed-Solomon over GF(256), polynomial 0x11D ---

function gfMul(x, y) {
	let z = 0;
	for (let i = 7; i >= 0; i--) {
		z = (z << 1) ^ ((z >>> 7) * 0x11d);
		z ^= ((y >>> i) & 1) * x;
	}
	return z;
}

function rsDivisor(degree) {
	const result = new Array(degree).fill(0);
	result[degree - 1] = 1;
	let root = 1;
	for (let i = 0; i < degree; i++) {
		for (let j = 0; j < result.length; j++) {
			result[j] = gfMul(result[j], root);
			if (j + 1 < result.length) result[j] ^= result[j + 1];
		}
		root = gfMul(root, 0x02);
	}
	return result;
}

function rsRemainder(data, divisor) {
	const result = divisor.map(() => 0);
	for (const b of data) {
		const factor = b ^ result.shift();
		result.push(0);
		divisor.forEach((coef, i) => { result[i] ^= gfMul(coef, factor); });
	}
	return result;
}

// --- the data codewords ---

function encodeData(bytes) {
	let ver = 1;
	for (; ver <= 40; ver++) {
		const countBits = ver <= 9 ? 8 : 16;
		if (4 + countBits + bytes.length * 8 <= dataCodewords(ver) * 8) break;
	}
	if (ver > 40) throw new Error('Too long for a QR code.');
	const bits = [];
	const put = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
	put(0b0100, 4); // byte mode
	put(bytes.length, ver <= 9 ? 8 : 16);
	for (const b of bytes) put(b, 8);
	const capacity = dataCodewords(ver) * 8;
	put(0, Math.min(4, capacity - bits.length)); // terminator
	put(0, (8 - (bits.length % 8)) % 8);
	for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) put(pad, 8);
	const codewords = [];
	for (let i = 0; i < bits.length; i += 8) codewords.push(bits.slice(i, i + 8).reduce((n, bit) => (n << 1) | bit, 0));
	return { ver, codewords };
}

function interleave(ver, data) {
	const blocks = BLOCKS[ver];
	const eccLen = ECC_PER_BLOCK[ver];
	const raw = Math.floor(rawModules(ver) / 8);
	const shortBlocks = blocks - (raw % blocks);
	const shortLen = Math.floor(raw / blocks);
	const divisor = rsDivisor(eccLen);
	const all = [];
	for (let i = 0, k = 0; i < blocks; i++) {
		const chunk = data.slice(k, k + shortLen - eccLen + (i < shortBlocks ? 0 : 1));
		k += chunk.length;
		const ecc = rsRemainder(chunk, divisor);
		if (i < shortBlocks) chunk.push(0);
		all.push(chunk.concat(ecc));
	}
	const result = [];
	for (let i = 0; i < all[0].length; i++) {
		all.forEach((block, j) => {
			if (i !== shortLen - eccLen || j >= shortBlocks) result.push(block[i]);
		});
	}
	return result;
}

// --- the matrix ---

function alignmentPositions(ver, size) {
	if (ver === 1) return [];
	const count = Math.floor(ver / 7) + 2;
	const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (count * 2 - 2)) * 2;
	const result = [6];
	for (let pos = size - 7; result.length < count; pos -= step) result.splice(1, 0, pos);
	return result;
}

const MASKS = [
	(x, y) => (x + y) % 2 === 0,
	(x, y) => y % 2 === 0,
	(x) => x % 3 === 0,
	(x, y) => (x + y) % 3 === 0,
	(x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
	(x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
	(x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
	(x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function build(ver, codewords, mask) {
	const size = ver * 4 + 17;
	const dark = Array.from({ length: size }, () => new Array(size).fill(false));
	const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
	const set = (x, y, on) => { dark[y][x] = on; fixed[y][x] = true; };

	for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
	for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
		for (let dy = -4; dy <= 4; dy++) {
			for (let dx = -4; dx <= 4; dx++) {
				const x = cx + dx; const y = cy + dy;
				if (x < 0 || y < 0 || x >= size || y >= size) continue;
				const d = Math.max(Math.abs(dx), Math.abs(dy));
				set(x, y, d !== 2 && d !== 4);
			}
		}
	}
	const align = alignmentPositions(ver, size);
	const last = align.length - 1;
	align.forEach((ay, i) => align.forEach((ax, j) => {
		if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
		for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
	}));

	const drawFormat = (m) => {
		const data = (FORMAT_M << 3) | m;
		let rem = data;
		for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
		const bits = ((data << 10) | rem) ^ 0x5412;
		const bit = (i) => ((bits >>> i) & 1) === 1;
		for (let i = 0; i <= 5; i++) set(8, i, bit(i));
		set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
		for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
		for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
		for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
		set(8, size - 8, true); // the dark module
	};
	drawFormat(0); // reserves the format area before the data goes in

	if (ver >= 7) {
		let rem = ver;
		for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
		const bits = (ver << 12) | rem;
		for (let i = 0; i < 18; i++) {
			const on = ((bits >>> i) & 1) === 1;
			const a = size - 11 + (i % 3); const b = Math.floor(i / 3);
			set(a, b, on); set(b, a, on);
		}
	}

	// The data, in two-column zigzags from the bottom right.
	let i = 0;
	for (let right = size - 1; right >= 1; right -= 2) {
		if (right === 6) right = 5;
		for (let vert = 0; vert < size; vert++) {
			for (let j = 0; j < 2; j++) {
				const x = right - j;
				const upward = ((right + 1) & 2) === 0;
				const y = upward ? size - 1 - vert : vert;
				if (!fixed[y][x] && i < codewords.length * 8) {
					dark[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
					i++;
				}
			}
		}
	}

	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[mask](x, y)) dark[y][x] = !dark[y][x];
	drawFormat(mask);
	return dark;
}

// The standard's penalty rules, which keep a code easy for a camera to read:
// long runs of one colour, 2x2 blocks, finder-like patterns, imbalance.
function penalty(m) {
	const size = m.length;
	let score = 0;
	const finderLike = (line) => {
		let n = 0;
		for (let i = 0; i + 7 <= line.length; i++) {
			const s = line.slice(i, i + 7).map(Number).join('');
			if (s !== '1011101') continue;
			const before = line.slice(Math.max(0, i - 4), i);
			const after = line.slice(i + 7, i + 11);
			if ((before.length === 4 || i < 4) && before.every((v) => !v)) n++;
			else if ((after.length === 4 || i + 11 > line.length) && after.every((v) => !v)) n++;
		}
		return n;
	};
	for (let pass = 0; pass < 2; pass++) {
		for (let a = 0; a < size; a++) {
			const line = Array.from({ length: size }, (_, b) => (pass ? m[b][a] : m[a][b]));
			let run = 1;
			for (let b = 1; b <= size; b++) {
				if (b < size && line[b] === line[b - 1]) run++;
				else { if (run >= 5) score += run - 2; run = 1; }
			}
			score += finderLike(line) * 40;
		}
	}
	for (let y = 0; y < size - 1; y++) {
		for (let x = 0; x < size - 1; x++) {
			const c = m[y][x];
			if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
		}
	}
	const darkCount = m.reduce((n, row) => n + row.filter(Boolean).length, 0);
	const total = size * size;
	score += (Math.ceil(Math.abs(darkCount * 20 - total * 10) / total) - 1) * 10;
	return score;
}

/** The modules of a QR code for `text`: rows of booleans, true for dark. */
export function qrMatrix(text) {
	const bytes = [...new TextEncoder().encode(String(text))];
	const { ver, codewords } = encodeData(bytes);
	const all = interleave(ver, codewords);
	let best = null;
	for (let mask = 0; mask < 8; mask++) {
		const m = build(ver, all, mask);
		const score = penalty(m);
		if (!best || score < best.score) best = { m, score };
	}
	return best.m;
}

/** An SVG of the code, with the four-module quiet zone a scanner needs. */
export function qrSvg(text, { label = 'QR code' } = {}) {
	const m = qrMatrix(text);
	const size = m.length + 8;
	let path = '';
	m.forEach((row, y) => row.forEach((on, x) => { if (on) path += `M${x + 4} ${y + 4}h1v1h-1z`; }));
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="${label.replace(/[<>&"]/g, '')}"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}
