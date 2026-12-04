// export-img.js - output box: downloads the incoming image as PNG, JPEG, WebP, BMP, GIF,
// TIFF, TGA or ICO and passes on an image that shows what the chosen format will keep.
(function () {
	'use strict';

	// Whitelist of formats: the select value is never used as-is in a MIME type
	const FORMATS = {
		png: { mime: 'image/png', ext: 'png' },
		jpeg: { mime: 'image/jpeg', ext: 'jpg' },
		webp: { mime: 'image/webp', ext: 'webp' },
		bmp: { mime: 'image/bmp', ext: 'bmp' },
		gif: { mime: 'image/gif', ext: 'gif' },
		tiff: { mime: 'image/tiff', ext: 'tif' },
		tga: { mime: 'image/x-tga', ext: 'tga' },
		ico: { mime: 'image/x-icon', ext: 'ico' }
	};

	const DEFAULT_BASE_NAME = 'export'; // used when the typed name is empty or unusable
	const MAX_BASE_NAME = 100; // longest base name kept, extension excluded
	const MAX_ICO_SIZE = 256; // largest side allowed in an ICO entry
	const MAX_TGA_SIZE = 65535; // largest side allowed by the TGA header (16-bit fields)

	// ---------------------------------------------------------------------------
	// Shared helpers
	// ---------------------------------------------------------------------------

	// Draw any image source on a NEW canvas, optionally over an opaque background.
	function toCanvas(img, background) {
		const canvas = new OffscreenCanvas(img.width, img.height);
		const ctx = canvas.getContext('2d');
		if (background) {
			ctx.fillStyle = background;
			ctx.fillRect(0, 0, canvas.width, canvas.height);
		}
		ctx.drawImage(img, 0, 0);
		return canvas;
	}

	// Formats without alpha (JPEG, BMP): composite on white to avoid a black background.
	function flatten(img) {
		return toCanvas(img, '#ffffff');
	}

	// Read the pixels of an image as straight (non-premultiplied) RGBA.
	// Returns an ImageData: { width, height, data }.
	function getPixels(img, background) {
		const canvas = toCanvas(img, background);
		return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
	}

	// Encode a canvas with the browser encoder (PNG, JPEG, WebP).
	// Some browsers silently fall back to PNG when they cannot encode the requested type,
	// so the type of the result is checked to avoid a ".webp" file that holds a PNG.
	async function canvasToBlob(canvas, format, quality) {
		const mime = FORMATS[format].mime;
		const blob = await canvas.convertToBlob({ type: mime, quality: quality / 100 });
		if (blob.type !== mime) {
			throw new Error('This browser cannot encode ' + format.toUpperCase() + ' images.');
		}
		return blob;
	}

	// Build a safe download file name from the text typed by the user.
	// - control characters and path or reserved characters become "_" (no path can be injected)
	// - an extension typed by hand (.png, .jpg...) is dropped: the real one comes from the format
	// - leading and trailing dots and spaces are removed (invalid on Windows)
	// - an empty result falls back to the default name
	function buildFileName(rawName, ext) {
		let base = typeof rawName === 'string' ? rawName : '';
		base = base.replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, '_');
		base = base.replace(/\.(png|jpe?g|webp|bmp|gif|tiff?|tga|ico)$/i, '');
		base = base.replace(/^[.\s]+|[.\s]+$/g, '').slice(0, MAX_BASE_NAME);
		base = base.replace(/[.\s]+$/g, ''); // the cut may have left a trailing dot or space
		return (base || DEFAULT_BASE_NAME) + '.' + ext;
	}

	// ---------------------------------------------------------------------------
	// BMP: uncompressed 24-bit, bottom-up rows, each row padded to a multiple of 4 bytes
	// ---------------------------------------------------------------------------
	function encodeBmp(img) {
		const { width: w, height: h, data: px } = getPixels(img, '#ffffff');
		const rowSize = Math.ceil((w * 3) / 4) * 4;
		const dataSize = rowSize * h;
		const buffer = new ArrayBuffer(54 + dataSize); // zero-filled: padding stays 0
		const view = new DataView(buffer);
		const bytes = new Uint8Array(buffer);

		// File header (14 bytes)
		bytes[0] = 0x42; // 'B'
		bytes[1] = 0x4D; // 'M'
		view.setUint32(2, 54 + dataSize, true); // total file size
		view.setUint32(10, 54, true); // offset of the pixel data

		// BITMAPINFOHEADER (40 bytes); compression, resolution and palette fields stay 0
		view.setUint32(14, 40, true);
		view.setInt32(18, w, true);
		view.setInt32(22, h, true); // positive height = bottom-up
		view.setUint16(26, 1, true); // color planes
		view.setUint16(28, 24, true); // bits per pixel
		view.setUint32(34, dataSize, true);

		// Pixel data: BGR order, last image row first
		for (let y = 0; y < h; y++) {
			const srcRow = (h - 1 - y) * w;
			const dstRow = 54 + y * rowSize;
			for (let x = 0; x < w; x++) {
				const s = (srcRow + x) * 4;
				const d = dstRow + x * 3;
				bytes[d] = px[s + 2];
				bytes[d + 1] = px[s + 1];
				bytes[d + 2] = px[s];
			}
		}
		return new Blob([buffer], { type: FORMATS.bmp.mime });
	}

	// ---------------------------------------------------------------------------
	// GIF: fixed 6x7x6 color cube (252 colors) + 1 transparent index, no dithering
	// ---------------------------------------------------------------------------
	const TRANSPARENT = 252; // palette index reserved for transparent pixels

	// Global palette (256 entries x RGB). Entries 252..255 stay black.
	const PALETTE = new Uint8Array(768);
	for (let i = 0; i < 252; i++) {
		PALETTE[i * 3] = Math.round((Math.floor(i / 42) * 255) / 5);
		PALETTE[i * 3 + 1] = Math.round(((Math.floor(i / 6) % 7) * 255) / 6);
		PALETTE[i * 3 + 2] = Math.round(((i % 6) * 255) / 5);
	}

	// Map every pixel to a palette index. Alpha below 128 becomes fully transparent.
	function quantize(img) {
		const { width: w, height: h, data: px } = getPixels(img);
		const indices = new Uint8Array(w * h);
		let hasTransparency = false;
		for (let i = 0, j = 0; j < indices.length; i += 4, j++) {
			if (px[i + 3] < 128) {
				indices[j] = TRANSPARENT;
				hasTransparency = true;
			} else {
				indices[j] = Math.round((px[i] * 5) / 255) * 42
					+ Math.round((px[i + 1] * 6) / 255) * 6
					+ Math.round((px[i + 2] * 5) / 255);
			}
		}
		return { w, h, indices, hasTransparency };
	}

	// Rebuild an image from the quantized data: exactly what a GIF viewer will show.
	function quantizedCanvas(img) {
		const q = quantize(img);
		const out = new OffscreenCanvas(q.w, q.h);
		const ctx = out.getContext('2d');
		const data = ctx.createImageData(q.w, q.h);
		for (let j = 0; j < q.indices.length; j++) {
			const idx = q.indices[j];
			if (idx === TRANSPARENT) continue; // ImageData starts fully transparent
			data.data[j * 4] = PALETTE[idx * 3];
			data.data[j * 4 + 1] = PALETTE[idx * 3 + 1];
			data.data[j * 4 + 2] = PALETTE[idx * 3 + 2];
			data.data[j * 4 + 3] = 255;
		}
		ctx.putImageData(data, 0, 0);
		return out;
	}

	// Variable-width LZW with an 8-bit minimum code size. Returns an array of bytes.
	function lzwEncode(indices) {
		const CLEAR = 256;
		const EOI = 257;
		const bytes = [];
		let acc = 0;
		let accBits = 0;
		let size = 9;
		let next = 258;
		let dict = new Map();

		const emit = (code) => {
			acc |= code << accBits;
			accBits += size;
			while (accBits >= 8) {
				bytes.push(acc & 255);
				acc >>>= 8;
				accBits -= 8;
			}
		};

		emit(CLEAR);
		let prefix = indices[0];
		for (let i = 1; i < indices.length; i++) {
			const k = indices[i];
			const key = (prefix << 8) | k;
			const hit = dict.get(key);
			if (hit !== undefined) {
				prefix = hit;
				continue;
			}
			emit(prefix);
			if (next === 4096) { // table full: restart it
				emit(CLEAR);
				dict = new Map();
				next = 258;
				size = 9;
			} else {
				if (next >= (1 << size)) size++; // the decoder grows its code size at the same moment
				dict.set(key, next++);
			}
			prefix = k;
		}
		emit(prefix);
		if (size < 12 && next >= (1 << size)) size++; // same timing rule before the end code
		emit(EOI);
		if (accBits > 0) bytes.push(acc & 255);
		return bytes;
	}

	function encodeGif(img) {
		const q = quantize(img);
		const lzw = lzwEncode(q.indices);
		const out = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]; // "GIF89a"
		const u16 = (n) => out.push(n & 255, (n >> 8) & 255);

		// Logical screen descriptor: global color table of 256 entries
		u16(q.w);
		u16(q.h);
		out.push(0xF7, 0, 0);
		for (let i = 0; i < PALETTE.length; i++) out.push(PALETTE[i]);

		// Graphic control extension, only needed to declare the transparent index
		if (q.hasTransparency) out.push(0x21, 0xF9, 0x04, 0x01, 0, 0, TRANSPARENT, 0);

		// Image descriptor, then LZW data split in sub-blocks of at most 255 bytes
		out.push(0x2C);
		u16(0);
		u16(0);
		u16(q.w);
		u16(q.h);
		out.push(0, 8); // no local table, minimum code size 8
		for (let i = 0; i < lzw.length; i += 255) {
			const n = Math.min(255, lzw.length - i);
			out.push(n);
			for (let j = 0; j < n; j++) out.push(lzw[i + j]);
		}
		out.push(0, 0x3B); // block terminator, trailer
		return new Blob([Uint8Array.from(out)], { type: FORMATS.gif.mime });
	}

	// ---------------------------------------------------------------------------
	// TIFF: uncompressed 8-bit RGBA, little-endian, one strip, straight (unassociated) alpha
	// ---------------------------------------------------------------------------
	const TIFF_SHORT = 3;
	const TIFF_LONG = 4;
	const TIFF_RATIONAL = 5;
	const TIFF_ENTRY_COUNT = 13;

	function encodeTiff(img) {
		const { width: w, height: h, data } = getPixels(img);

		// Layout: header (8) | IFD | BitsPerSample (8) | XResolution (8) | YResolution (8) | pixels
		const ifdOffset = 8;
		const ifdSize = 2 + TIFF_ENTRY_COUNT * 12 + 4;
		const bitsOffset = ifdOffset + ifdSize;
		const xResOffset = bitsOffset + 8;
		const yResOffset = xResOffset + 8;
		const dataOffset = yResOffset + 8;
		const dataSize = w * h * 4;

		const buffer = new ArrayBuffer(dataOffset + dataSize); // zero-filled: next IFD offset stays 0
		const view = new DataView(buffer);
		const bytes = new Uint8Array(buffer);

		// Header: "II" (little-endian), magic number 42, offset of the first IFD
		bytes[0] = 0x49;
		bytes[1] = 0x49;
		view.setUint16(2, 42, true);
		view.setUint32(4, ifdOffset, true);

		// IFD: entries must be sorted by tag number
		view.setUint16(ifdOffset, TIFF_ENTRY_COUNT, true);
		let pos = ifdOffset + 2;
		const entry = (tag, type, count, value) => {
			view.setUint16(pos, tag, true);
			view.setUint16(pos + 2, type, true);
			view.setUint32(pos + 4, count, true);
			if (type === TIFF_SHORT) view.setUint16(pos + 8, value, true); // left-justified
			else view.setUint32(pos + 8, value, true);
			pos += 12;
		};
		entry(256, TIFF_LONG, 1, w); // ImageWidth
		entry(257, TIFF_LONG, 1, h); // ImageLength
		entry(258, TIFF_SHORT, 4, bitsOffset); // BitsPerSample (4 values: stored out of line)
		entry(259, TIFF_SHORT, 1, 1); // Compression: none
		entry(262, TIFF_SHORT, 1, 2); // PhotometricInterpretation: RGB
		entry(273, TIFF_LONG, 1, dataOffset); // StripOffsets
		entry(277, TIFF_SHORT, 1, 4); // SamplesPerPixel: R, G, B, A
		entry(278, TIFF_LONG, 1, h); // RowsPerStrip: the whole image in one strip
		entry(279, TIFF_LONG, 1, dataSize); // StripByteCounts
		entry(282, TIFF_RATIONAL, 1, xResOffset); // XResolution
		entry(283, TIFF_RATIONAL, 1, yResOffset); // YResolution
		entry(296, TIFF_SHORT, 1, 2); // ResolutionUnit: inch
		entry(338, TIFF_SHORT, 1, 2); // ExtraSamples: unassociated alpha

		// Out-of-line values
		for (let i = 0; i < 4; i++) view.setUint16(bitsOffset + i * 2, 8, true);
		view.setUint32(xResOffset, 72, true); // 72 / 1 dpi
		view.setUint32(xResOffset + 4, 1, true);
		view.setUint32(yResOffset, 72, true);
		view.setUint32(yResOffset + 4, 1, true);

		// Pixel data: ImageData is already straight RGBA, top row first
		bytes.set(data, dataOffset);
		return new Blob([buffer], { type: FORMATS.tiff.mime });
	}

	// ---------------------------------------------------------------------------
	// TGA: uncompressed 32-bit true color with alpha, bottom-up rows, BGRA order
	// ---------------------------------------------------------------------------
	function encodeTga(img) {
		const { width: w, height: h, data: px } = getPixels(img);
		if (w > MAX_TGA_SIZE || h > MAX_TGA_SIZE) {
			throw new Error('TGA supports at most ' + MAX_TGA_SIZE + ' pixels per side.');
		}
		const buffer = new ArrayBuffer(18 + w * h * 4);
		const view = new DataView(buffer);
		const bytes = new Uint8Array(buffer);

		// Header (18 bytes); ID length, color map fields and origins stay 0
		bytes[2] = 2; // image type: uncompressed true color
		view.setUint16(12, w, true);
		view.setUint16(14, h, true);
		bytes[16] = 32; // bits per pixel
		bytes[17] = 0x08; // 8 alpha bits, bottom-left origin

		// Pixel data: BGRA order, last image row first
		for (let y = 0; y < h; y++) {
			const srcRow = (h - 1 - y) * w;
			const dstRow = 18 + y * w * 4;
			for (let x = 0; x < w; x++) {
				const s = (srcRow + x) * 4;
				const d = dstRow + x * 4;
				bytes[d] = px[s + 2];
				bytes[d + 1] = px[s + 1];
				bytes[d + 2] = px[s];
				bytes[d + 3] = px[s + 3];
			}
		}
		return new Blob([buffer], { type: FORMATS.tga.mime });
	}

	// ---------------------------------------------------------------------------
	// ICO: one entry holding a PNG, 256 x 256 pixels at most
	// ---------------------------------------------------------------------------

	// Scale the image down (aspect ratio kept) so that no side exceeds 256 pixels.
	// Smaller images are kept as they are. Always returns a NEW canvas.
	function iconCanvas(img) {
		const scale = Math.min(1, MAX_ICO_SIZE / Math.max(img.width, img.height));
		const w = Math.max(1, Math.round(img.width * scale));
		const h = Math.max(1, Math.round(img.height * scale));
		const canvas = new OffscreenCanvas(w, h);
		const ctx = canvas.getContext('2d');
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(img, 0, 0, w, h);
		return canvas;
	}

	async function encodeIco(img) {
		const icon = iconCanvas(img);
		const png = new Uint8Array(await (await canvasToBlob(icon, 'png', 100)).arrayBuffer());
		const buffer = new ArrayBuffer(22 + png.length);
		const view = new DataView(buffer);
		const bytes = new Uint8Array(buffer);

		// ICONDIR (6 bytes): reserved 0, type 1 (icon), one image
		view.setUint16(2, 1, true);
		view.setUint16(4, 1, true);

		// ICONDIRENTRY (16 bytes); a size of 256 is stored as 0
		bytes[6] = icon.width === MAX_ICO_SIZE ? 0 : icon.width;
		bytes[7] = icon.height === MAX_ICO_SIZE ? 0 : icon.height;
		view.setUint16(10, 1, true); // color planes
		view.setUint16(12, 32, true); // bits per pixel
		view.setUint32(14, png.length, true); // size of the image data
		view.setUint32(18, 22, true); // offset of the image data

		bytes.set(png, 22);
		return new Blob([buffer], { type: FORMATS.ico.mime });
	}

	// ---------------------------------------------------------------------------
	// Node
	// ---------------------------------------------------------------------------

	// Encode the image in the chosen format. Always returns a Promise<Blob>
	// (an async function turns any thrown error into a rejection).
	async function encode(img, format, quality) {
		switch (format) {
			case 'bmp': return encodeBmp(img);
			case 'gif': return encodeGif(img);
			case 'tiff': return encodeTiff(img);
			case 'tga': return encodeTga(img);
			case 'ico': return encodeIco(img);
			case 'jpeg': return canvasToBlob(flatten(img), format, quality);
			default: return canvasToBlob(toCanvas(img), format, quality); // png, webp
		}
	}

	function download(img, params) {
		const format = FORMATS[params.format] ? params.format : 'png';
		encode(img, format, Number(params.quality)).then((blob) => {
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = buildFileName(params.filename, FORMATS[format].ext);
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		}).catch((err) => {
			console.error(err);
			window.alert('Export failed: ' + err.message);
		});
	}

	NodeRegistry.register({
		type: 'export',
		label: 'Export Image',
		category: 'output',
		inputs: ['image'],
		outputs: ['image'],
		params: {
			filename: { kind: 'text', label: 'File name', default: DEFAULT_BASE_NAME, maxLength: MAX_BASE_NAME },
			format: { kind: 'select', label: 'Format', default: 'png', options: Object.keys(FORMATS) },
			quality: { kind: 'range', label: 'Quality % (JPEG, WebP)', default: 90, min: 10, max: 100 }
		},
		// Output = the image as the chosen format will store it (synchronous).
		process([img], p) {
			const format = FORMATS[p.format] ? p.format : 'png';
			if (format === 'gif') return quantizedCanvas(img); // 252 colors, 1-bit alpha
			if (format === 'ico') return iconCanvas(img); // 256 x 256 pixels at most
			if (format === 'jpeg' || format === 'bmp') return flatten(img); // no alpha
			return img; // png, webp, tiff, tga: stored as is
		},
		actions: [{ label: 'Download', run: download }]
	});
})();
// [EOF]
