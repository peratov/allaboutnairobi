// Opens a picture the reader chose, ready to draw on a canvas.
//
// Never through URL.createObjectURL: the site's CSP allows `data:` images but
// not `blob:` ones, so an <img> given a blob URL fails to load on the live
// site - and only there, since the dev server sends no CSP. That is how every
// logo and poster upload came to say "could not be used". createImageBitmap
// reads the file directly; where it is missing or refuses, the file is read
// as a data URL, which the policy allows.

const readAsDataURL = (file) => new Promise((resolve, reject) => {
	const reader = new FileReader();
	reader.onload = () => resolve(reader.result);
	reader.onerror = () => reject(reader.error);
	reader.readAsDataURL(file);
});

/** @returns {Promise<{ source: CanvasImageSource, width: number, height: number }>} */
export async function openImage(file) {
	if ('createImageBitmap' in window) {
		try {
			const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
			return { source: bitmap, width: bitmap.width, height: bitmap.height };
		} catch {
			// Older Safari takes no options, and some formats decode only in an <img>.
		}
	}
	const src = await readAsDataURL(file);
	const img = await new Promise((resolve, reject) => {
		const i = new Image();
		i.onload = () => resolve(i);
		i.onerror = reject;
		i.src = src;
	});
	return { source: img, width: img.naturalWidth, height: img.naturalHeight };
}
