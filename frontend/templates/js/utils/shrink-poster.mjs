// An event's poster, made small in the browser: the organiser's form and the
// admin's calendar editor both send one this way.

import { openImage } from '/js/utils/open-image.mjs';

// A poster is made small here, on the phone, before it is sent: no wider or
// taller than 1200px, WebP where the browser can write it, else JPEG, and
// under the server's limit. A phone photo of a flyer is often 4MB; this is
// usually 150KB.
const POSTER_PX = 1200;
const POSTER_BYTES = 420000;

/** @returns {Promise<string>} a data URL */
export async function shrinkPoster(file) {
	if (!/^image\//.test(file.type)) throw new Error('That is not a picture. Choose a JPEG or PNG.');
	let img;
	try {
		img = await openImage(file);
	} catch {
		throw new Error('That picture could not be opened. Try a JPEG or PNG.');
	}
	const scale = Math.min(1, POSTER_PX / Math.max(img.width, img.height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(img.width * scale));
	canvas.height = Math.max(1, Math.round(img.height * scale));
	const ctx = canvas.getContext('2d');
	ctx.fillStyle = '#ffffff';
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.drawImage(img.source, 0, 0, canvas.width, canvas.height);
	img.source.close?.();
	for (const type of ['image/webp', 'image/jpeg']) {
		for (const q of [0.82, 0.7, 0.58, 0.46]) {
			const data = canvas.toDataURL(type, q);
			if (!data.startsWith(`data:${type}`)) break;
			if ((data.length - data.indexOf(',') - 1) * 0.75 <= POSTER_BYTES) return data;
		}
	}
	throw new Error('That picture is too detailed to send. Try a smaller one.');
}
