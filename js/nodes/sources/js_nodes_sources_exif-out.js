// js/nodes/sources/exif-out.js - source box: reads the basic EXIF fields of an image file.
// The file is NOT decoded: the editor hands the raw bytes to read() below, and the box
// outputs one text per field (the first output is the file name).
// Needs the "data-file" param kind (registry.js + editor.js).
(function () {
	'use strict';

	const MAX_FILE_BYTES = 50 * 1024 * 1024; // refuse larger files (memory exhaustion, CWE-400)
	const MAX_ENTRIES = 500; // upper bound of entries read per IFD (corrupted files)
	const MAX_TEXT = 100; // longest text kept per field

	// TIFF value types handled here, with their size in bytes
	const TYPE_SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8 }; // BYTE, ASCII, SHORT, LONG, RATIONAL

	const ORIENTATIONS = [
		'Normal', 'Mirror horizontal', 'Rotate 180', 'Mirror vertical',
		'Mirror horizontal, rotate 270 CW', 'Rotate 90 CW', 'Mirror horizontal, rotate 90 CW', 'Rotate 270 CW'
	];

	// ---------------------------------------------------------------------------
	// Safe byte helpers (every access is bounds-checked, no exception on bad data)
	// ---------------------------------------------------------------------------

	// ASCII text of "length" bytes, or '' when the range leaves the buffer
	function ascii(view, pos, length) {
		if (pos < 0 || length < 0 || pos + length > view.byteLength) return '';
		let out = '';
		for (let i = 0; i < length; i++) out += String.fromCharCode(view.getUint8(pos + i));
		return out;
	}

	// A DataView on a part of another one, or null when the range is invalid
	function slice(view, start, length) {
		if (start < 0 || length < 0 || start + length > view.byteLength) return null;
		return new DataView(view.buffer, view.byteOffset + start, length);
	}

	// "Exif" followed by two NUL bytes
	function isExifHeader(view, pos) {
		return ascii(view, pos, 4) === 'Exif' && pos + 6 <= view.byteLength && view.getUint16(pos + 4) === 0;
	}

	// ---------------------------------------------------------------------------
	// Containers: find the TIFF block that holds the EXIF data
	// ---------------------------------------------------------------------------

	function findInJpeg(v) {
		let pos = 2;
		while (pos + 4 <= v.byteLength && v.getUint8(pos) === 0xFF) {
			const marker = v.getUint8(pos + 1);
			if (marker === 0xFF) { pos++; continue; } // fill byte
			if (marker === 0xDA || marker === 0xD9) break; // start of scan / end of image: no EXIF after
			const size = v.getUint16(pos + 2); // includes the 2 length bytes
			if (size < 2) break;
			if (marker === 0xE1 && size > 8 && isExifHeader(v, pos + 4)) return slice(v, pos + 10, size - 8);
			pos += 2 + size;
		}
		return null;
	}

	function findInPng(v) {
		let pos = 8; // after the signature
		while (pos + 12 <= v.byteLength) {
			const size = v.getUint32(pos);
			const type = ascii(v, pos + 4, 4);
			if (type === 'eXIf') return slice(v, pos + 8, size);
			if (type === 'IEND') break;
			pos += 12 + size; // length + type + data + CRC
		}
		return null;
	}

	function findInWebp(v) {
		let pos = 12; // after "RIFF" size "WEBP"
		while (pos + 8 <= v.byteLength) {
			const size = v.getUint32(pos + 4, true);
			if (ascii(v, pos, 4) === 'EXIF') {
				const skip = isExifHeader(v, pos + 8) ? 6 : 0; // some writers add the "Exif" prefix
				return slice(v, pos + 8 + skip, size - skip);
			}
			pos += 8 + size + (size & 1); // chunks are padded to an even size
		}
		return null;
	}

	// Detect the format from the magic bytes (the file type given by the browser is not trusted)
	function findTiff(v) {
		if (v.byteLength < 12) return null;
		if (v.getUint16(0) === 0xFFD8) return findInJpeg(v);
		if (v.getUint32(0) === 0x89504E47) return findInPng(v);
		if (ascii(v, 0, 4) === 'RIFF' && ascii(v, 8, 4) === 'WEBP') return findInWebp(v);
		return null;
	}

	// ---------------------------------------------------------------------------
	// TIFF structure: IFD entries
	// ---------------------------------------------------------------------------

	// First value of an entry: a string, a number or { n, d } for a rational
	function readValue(tiff, le, type, pos, count) {
		switch (type) {
			case 1: return tiff.getUint8(pos);
			case 2: {
				const bytes = new Uint8Array(tiff.buffer, tiff.byteOffset + pos, Math.min(count, 1000));
				const end = bytes.indexOf(0); // NUL-terminated
				return new TextDecoder().decode(end < 0 ? bytes : bytes.subarray(0, end));
			}
			case 3: return tiff.getUint16(pos, le);
			case 4: return tiff.getUint32(pos, le);
			case 5: return { n: tiff.getUint32(pos, le), d: tiff.getUint32(pos + 4, le) };
			default: return null;
		}
	}

	// All the entries of one IFD, as a Map tag -> first value
	function readIfd(tiff, le, offset) {
		const tags = new Map();
		if (offset + 2 > tiff.byteLength) return tags;
		const entries = Math.min(tiff.getUint16(offset, le), MAX_ENTRIES);
		for (let i = 0; i < entries; i++) {
			const entry = offset + 2 + i * 12;
			if (entry + 12 > tiff.byteLength) break;
			const unit = TYPE_SIZES[tiff.getUint16(entry + 2, le)];
			const count = tiff.getUint32(entry + 4, le);
			if (!unit || count === 0) continue;
			const total = unit * count;
			// A value of 4 bytes or less is stored in the entry itself, otherwise at an offset
			const pos = total <= 4 ? entry + 8 : tiff.getUint32(entry + 8, le);
			if (pos + total > tiff.byteLength) continue;
			const value = readValue(tiff, le, tiff.getUint16(entry + 2, le), pos, count);
			if (value !== null) tags.set(tiff.getUint16(entry, le), value);
		}
		return tags;
	}

	// Main IFD and EXIF sub-IFD of a TIFF block
	function parseTiff(tiff) {
		if (tiff.byteLength < 8) return null;
		const mark = tiff.getUint16(0);
		const le = mark === 0x4949; // "II" = little endian, "MM" = big endian
		if (!le && mark !== 0x4D4D) return null;
		if (tiff.getUint16(2, le) !== 42) return null;
		const main = readIfd(tiff, le, tiff.getUint32(4, le));
		const pointer = main.get(0x8769);
		const exif = typeof pointer === 'number' ? readIfd(tiff, le, pointer) : new Map();
		return { main, exif };
	}

	// ---------------------------------------------------------------------------
	// Fields: each one returns a display text ('' when the tag is missing)
	// ---------------------------------------------------------------------------

	const text = (v) => (typeof v === 'string' ? NodeRegistry.cleanText(v, MAX_TEXT).trim() : '');
	const ratio = (r) => (r && typeof r === 'object' && r.d !== 0 ? r.n / r.d : null);
	const round1 = (x) => String(Number(x.toFixed(1)));

	const FIELDS = [
		{ label: 'Make', read: (main) => text(main.get(0x010F)) },
		{ label: 'Model', read: (main) => text(main.get(0x0110)) },
		{
			label: 'Date taken',
			read: (main, exif) => text(exif.get(0x9003) || main.get(0x0132))
				.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3') // 2024:05:01 -> 2024-05-01
		},
		{
			label: 'Orientation',
			read: (main) => {
				const v = main.get(0x0112);
				return Number.isInteger(v) && v >= 1 && v <= 8 ? v + ' (' + ORIENTATIONS[v - 1] + ')' : '';
			}
		},
		{
			label: 'Exposure time',
			read: (main, exif) => {
				const t = ratio(exif.get(0x829A));
				if (t === null || t <= 0) return '';
				return (t < 1 ? '1/' + Math.round(1 / t) : round1(t)) + ' s';
			}
		},
		{
			label: 'F-number',
			read: (main, exif) => {
				const f = ratio(exif.get(0x829D));
				return f === null ? '' : 'f/' + round1(f);
			}
		},
		{ label: 'ISO', read: (main, exif) => (Number.isInteger(exif.get(0x8827)) ? String(exif.get(0x8827)) : '') },
		{
			label: 'Focal length',
			read: (main, exif) => {
				const f = ratio(exif.get(0x920A));
				return f === null ? '' : round1(f) + ' mm';
			}
		},
		{ label: 'Software', read: (main) => text(main.get(0x0131)) }
	];

	// Called by the editor with the raw bytes of the chosen file.
	// Returns the value stored in the param: the file name, then one text per field.
	function read(buffer, fileName) {
		let main = new Map();
		let exif = new Map();
		try {
			const tiff = findTiff(new DataView(buffer));
			const tags = tiff ? parseTiff(tiff) : null;
			if (tags) { main = tags.main; exif = tags.exif; }
		} catch (e) {
			// Corrupted EXIF: the fields simply stay empty
		}
		return [NodeRegistry.cleanText(fileName, MAX_TEXT)].concat(FIELDS.map((field) => field.read(main, exif)));
	}

	const OUTPUT_COUNT = FIELDS.length + 1;

	NodeRegistry.register({
		type: 'exif-out',
		label: 'EXIF',
		category: 'source',
		inputs: [],
		outputs: new Array(OUTPUT_COUNT).fill('text'),
		outputLabels: ['File name'].concat(FIELDS.map((field) => field.label)),
		params: {
			// The editor stores the array returned by read() in this param (no image, no preview)
			source: { kind: 'data-file', label: 'File', default: null, maxBytes: MAX_FILE_BYTES, read }
		},
		// null on every output until a file is chosen; '' for a field missing from the file
		process(_inputs, params) {
			return params.source ? params.source.slice() : new Array(OUTPUT_COUNT).fill(null);
		}
	});
})();
// [EOF]
</pre-canvas>
