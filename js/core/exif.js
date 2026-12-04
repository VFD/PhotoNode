
// js/core/exif.js - minimal EXIF reader (JPEG, PNG, WebP) that returns every tag as a JSON text.
// The EXIF block is lost when a file is decoded to an ImageBitmap, so the editor reads it from the
// original file (Exif.read) and attaches it to the bitmap (Exif.remember). Nodes then call Exif.of(bitmap).
// Requires NodeRegistry (registry.js) for cleanText: load this file after registry.js.
const Exif = (function () {
	'use strict';

	const MAX_BYTES = 50 * 1024 * 1024; // larger files are not parsed (memory exhaustion, CWE-400)
	const MAX_ENTRIES = 500; // tags read per IFD (a corrupt file cannot make us loop for long)
	const MAX_VALUES = 32; // items kept for a multi-value tag
	const MAX_TEXT = 200; // characters kept for a text tag
	const MAX_BINARY = 256; // bytes inspected for an UNDEFINED tag
	// Main fields: always present in the JSON, empty when the file does not carry them
	const BASELINE = ['Make', 'Model', 'Orientation', 'DateTimeOriginal', 'ExposureTime',
		'FNumber', 'ISO', 'FocalLength', 'Software'];
	// TIFF value sizes in bytes, indexed by type (0 and 13+ are unknown)
	const TYPE_SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
	const TAG_EXIF_IFD = 0x8769;
	const TAG_GPS_IFD = 0x8825;

	// Tag names for IFD0 and the Exif sub-IFD (their numbers never clash)
	const TAGS = {
		0x010E: 'ImageDescription', 0x010F: 'Make', 0x0110: 'Model', 0x0112: 'Orientation',
		0x011A: 'XResolution', 0x011B: 'YResolution', 0x0128: 'ResolutionUnit', 0x0131: 'Software',
		0x0132: 'DateTime', 0x013B: 'Artist', 0x0213: 'YCbCrPositioning', 0x8298: 'Copyright',
		0x829A: 'ExposureTime', 0x829D: 'FNumber', 0x8822: 'ExposureProgram', 0x8827: 'ISO',
		0x9000: 'ExifVersion', 0x9003: 'DateTimeOriginal', 0x9004: 'DateTimeDigitized',
		0x9010: 'OffsetTime', 0x9011: 'OffsetTimeOriginal', 0x9012: 'OffsetTimeDigitized',
		0x9101: 'ComponentsConfiguration', 0x9201: 'ShutterSpeedValue', 0x9202: 'ApertureValue',
		0x9203: 'BrightnessValue', 0x9204: 'ExposureBiasValue', 0x9205: 'MaxApertureValue',
		0x9206: 'SubjectDistance', 0x9207: 'MeteringMode', 0x9208: 'LightSource', 0x9209: 'Flash',
		0x920A: 'FocalLength', 0x9286: 'UserComment', 0x9290: 'SubSecTime',
		0x9291: 'SubSecTimeOriginal', 0x9292: 'SubSecTimeDigitized', 0xA000: 'FlashpixVersion',
		0xA001: 'ColorSpace', 0xA002: 'PixelXDimension', 0xA003: 'PixelYDimension',
		0xA20E: 'FocalPlaneXResolution', 0xA20F: 'FocalPlaneYResolution',
		0xA210: 'FocalPlaneResolutionUnit', 0xA217: 'SensingMethod', 0xA300: 'FileSource',
		0xA301: 'SceneType', 0xA401: 'CustomRendered', 0xA402: 'ExposureMode',
		0xA403: 'WhiteBalance', 0xA404: 'DigitalZoomRatio', 0xA405: 'FocalLengthIn35mmFilm',
		0xA406: 'SceneCaptureType', 0xA407: 'GainControl', 0xA408: 'Contrast',
		0xA409: 'Saturation', 0xA40A: 'Sharpness', 0xA420: 'ImageUniqueID',
		0xA430: 'CameraOwnerName', 0xA431: 'BodySerialNumber', 0xA432: 'LensSpecification',
		0xA433: 'LensMake', 0xA434: 'LensModel', 0xA435: 'LensSerialNumber'
	};
	// Tag names of the GPS sub-IFD
	const GPS_TAGS = {
		0: 'GPSVersionID', 1: 'GPSLatitudeRef', 2: 'GPSLatitude', 3: 'GPSLongitudeRef',
		4: 'GPSLongitude', 5: 'GPSAltitudeRef', 6: 'GPSAltitude', 7: 'GPSTimeStamp',
		12: 'GPSSpeedRef', 13: 'GPSSpeed', 16: 'GPSImgDirectionRef', 17: 'GPSImgDirection',
		29: 'GPSDateStamp'
	};

	const tagName = (table, tag) => table[tag] || 'Tag_0x' + tag.toString(16).toUpperCase().padStart(4, '0');

	// ---------- Locating the TIFF block inside the file ----------
	// ASCII text of "length" bytes at "at" (empty string when out of range)
	function ascii(bytes, at, length) {
		if (at < 0 || at + length > bytes.length) return '';
		return String.fromCharCode.apply(null, bytes.subarray(at, at + length));
	}

	const EXIF_HEADER = 'Exif\0\0';

	// Return { start, end } of the TIFF block, or null when the file has none
	function findTiff(bytes) {
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const len = bytes.length;
		// JPEG: walk the marker segments until the image data (SOS) or the end (EOI)
		if (len > 3 && bytes[0] === 0xFF && bytes[1] === 0xD8) {
			let pos = 2;
			while (pos + 4 <= len && bytes[pos] === 0xFF) {
				const marker = bytes[pos + 1];
				if (marker === 0xFF) { pos++; continue; } // fill byte
				if (marker === 0xDA || marker === 0xD9) break;
				const size = view.getUint16(pos + 2);
				if (size < 2) break;
				if (marker === 0xE1 && ascii(bytes, pos + 4, 6) === EXIF_HEADER) {
					return { start: pos + 10, end: Math.min(pos + 2 + size, len) };
				}
				pos += 2 + size;
			}
			return null;
		}
		// PNG: walk the chunks looking for "eXIf"
		if (ascii(bytes, 1, 3) === 'PNG') {
			let pos = 8;
			while (pos + 12 <= len) {
				const size = view.getUint32(pos);
				const type = ascii(bytes, pos + 4, 4);
				if (type === 'eXIf') return { start: pos + 8, end: Math.min(pos + 8 + size, len) };
				if (type === 'IEND') break;
				pos += 12 + size;
			}
			return null;
		}
		// WebP: RIFF container, look for the "EXIF" chunk (it may start with the "Exif" header)
		if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
			let pos = 12;
			while (pos + 8 <= len) {
				const size = view.getUint32(pos + 4, true);
				if (ascii(bytes, pos, 4) === 'EXIF') {
					const start = pos + 8 + (ascii(bytes, pos + 8, 6) === EXIF_HEADER ? 6 : 0);
					return { start, end: Math.min(pos + 8 + size, len) };
				}
				pos += 8 + size + (size & 1); // chunks are padded to an even size
			}
		}
		return null;
	}

	// ---------- TIFF decoding ----------
	// Round to 8 significant digits so 1/250 gives 0.004 and not 0.004000000000000000083
	const tidy = (n) => Number(n.toPrecision(8));
	const ratio = (n, d) => (d === 0 ? null : tidy(n / d));

	function readNumber(view, at, type, little) {
		switch (type) {
			case 1: case 7: return view.getUint8(at);
			case 6: return view.getInt8(at);
			case 3: return view.getUint16(at, little);
			case 8: return view.getInt16(at, little);
			case 4: return view.getUint32(at, little);
			case 9: return view.getInt32(at, little);
			case 11: return tidy(view.getFloat32(at, little));
			case 12: return tidy(view.getFloat64(at, little));
			case 5: return ratio(view.getUint32(at, little), view.getUint32(at + 4, little));
			default: return ratio(view.getInt32(at, little), view.getInt32(at + 4, little)); // 10
		}
	}

	// Text of "size" bytes at "where", cut at the first NUL
	function readText(view, where, size) {
		const raw = new Uint8Array(view.buffer, view.byteOffset + where, Math.min(size, MAX_BINARY));
		const nul = raw.indexOf(0);
		const text = new TextDecoder().decode(nul < 0 ? raw : raw.subarray(0, nul));
		return NodeRegistry.cleanText(text.trim(), MAX_TEXT);
	}

	// UNDEFINED data: text when printable (NULs ignored), small list of bytes otherwise
	function readBinary(view, where, size) {
		if (size > MAX_BINARY) return '[binary ' + size + ' bytes]';
		const raw = new Uint8Array(view.buffer, view.byteOffset + where, size);
		if (raw.every((b) => b === 0 || (b >= 32 && b < 127))) return readText(view, where, size).replace(/\0/g, '');
		return size <= MAX_VALUES ? Array.from(raw) : '[binary ' + size + ' bytes]';
	}

	// Decode the value of the 12-byte entry that starts at "at"
	function readValue(view, at, little) {
		const type = view.getUint16(at + 2, little);
		const count = view.getUint32(at + 4, little);
		const unit = TYPE_SIZES[type];
		if (!unit || count === 0) return '';
		const size = unit * count;
		const where = size <= 4 ? at + 8 : view.getUint32(at + 8, little);
		if (where + size > view.byteLength) return ''; // points outside the block: corrupt
		if (type === 2) return readText(view, where, size);
		if (type === 7) return readBinary(view, where, size);
		const list = [];
		for (let i = 0; i < Math.min(count, MAX_VALUES); i++) list.push(readNumber(view, where + i * unit, type, little));
		return list.length === 1 ? list[0] : list;
	}

	// Entries of one IFD, as [tag, value] pairs
	function readIfd(view, offset, little) {
		const entries = [];
		if (offset + 2 > view.byteLength) return entries;
		const count = Math.min(view.getUint16(offset, little), MAX_ENTRIES);
		for (let i = 0; i < count; i++) {
			const at = offset + 2 + i * 12;
			if (at + 12 > view.byteLength) break;
			entries.push([view.getUint16(at, little), readValue(view, at, little)]);
		}
		return entries;
	}

	// Fill "data" from the TIFF block. Throws on a truncated file: the caller keeps what was read.
	function fill(data, buffer, found) {
		const view = new DataView(buffer, found.start, found.end - found.start);
		if (view.byteLength < 8) return;
		const order = view.getUint16(0);
		if (order !== 0x4949 && order !== 0x4D4D) return;
		const little = order === 0x4949;
		if (view.getUint16(2, little) !== 42) return;
		let exifAt = 0;
		let gpsAt = 0;
		readIfd(view, view.getUint32(4, little), little).forEach(([tag, value]) => {
			if (tag === TAG_EXIF_IFD) exifAt = value;
			else if (tag === TAG_GPS_IFD) gpsAt = value;
			else data[tagName(TAGS, tag)] = value;
		});
		if (typeof exifAt === 'number' && exifAt > 0) {
			readIfd(view, exifAt, little).forEach(([tag, value]) => { data[tagName(TAGS, tag)] = value; });
		}
		if (typeof gpsAt === 'number' && gpsAt > 0) {
			const gps = {};
			readIfd(view, gpsAt, little).forEach(([tag, value]) => { gps[tagName(GPS_TAGS, tag)] = value; });
			data.GPS = gps;
		}
	}

	// ---------- Public API ----------
	const toJson = (data) => JSON.stringify(data, null, '\t');

	function extract(buffer) {
		const data = {};
		BASELINE.forEach((name) => { data[name] = ''; });
		try {
			const found = findTiff(new Uint8Array(buffer));
			if (found) fill(data, buffer, found);
		} catch (e) {
			// Truncated or corrupt EXIF: keep the fields read so far
		}
		return toJson(data);
	}

	const EMPTY_JSON = extract(new ArrayBuffer(0));
	const store = new WeakMap(); // ImageBitmap -> JSON text

	/** Read the EXIF of a File or Blob. Always resolves with a JSON text, never rejects. */
	function read(blob) {
		if (!blob || blob.size > MAX_BYTES) return Promise.resolve(EMPTY_JSON);
		return blob.arrayBuffer().then(extract).catch(() => EMPTY_JSON);
	}

	/** Attach the EXIF JSON to a decoded bitmap. */
	function remember(bitmap, json) { store.set(bitmap, json); }

	/** EXIF JSON of a bitmap (all fields empty when unknown, e.g. image restored from a save file). */
	function of(bitmap) { return store.get(bitmap) || EMPTY_JSON; }

	return { read, remember, of };
})();
// [EOF]
