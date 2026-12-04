// js/nodes/transforms/exifEdit.js - ETL-style EXIF editor.
// The box shows one text input per base field. On run:
//   - a field filled in by the user takes priority and overwrites the received value;
//   - an empty field keeps the value received in the input JSON (if any);
//   - every other received field passes through untouched.
// The input is optional: without it, the output only contains the filled-in fields.
(function () {
	'use strict';

	const MAX_INPUT_LENGTH = 1000000; // refuse absurdly large inputs
	const MAX_FIELD_LENGTH = 200;     // max characters of one field input

	// One entry per input shown on the box.
	// key: param name, label: UI label, path: location in the EXIF JSON, type: 'string' or 'number'.
	const FIELDS = [
		{ key: 'make', label: 'Make', path: ['Make'], type: 'string' },
		{ key: 'model', label: 'Model', path: ['Model'], type: 'string' },
		{ key: 'lensModel', label: 'LensModel', path: ['LensModel'], type: 'string' },
		{ key: 'software', label: 'Software', path: ['Software'], type: 'string' },
		{ key: 'artist', label: 'Artist', path: ['Artist'], type: 'string' },
		{ key: 'copyright', label: 'Copyright', path: ['Copyright'], type: 'string' },
		{ key: 'imageDescription', label: 'ImageDescription', path: ['ImageDescription'], type: 'string' },
		{ key: 'dateTimeOriginal', label: 'DateTimeOriginal', path: ['DateTimeOriginal'], type: 'string' },
		{ key: 'exposureTime', label: 'ExposureTime', path: ['ExposureTime'], type: 'number' },
		{ key: 'fNumber', label: 'FNumber', path: ['FNumber'], type: 'number' },
		{ key: 'iso', label: 'ISO', path: ['ISO'], type: 'number' },
		{ key: 'focalLength', label: 'FocalLength', path: ['FocalLength'], type: 'number' },
		{ key: 'gpsLatitude', label: 'GPS Latitude', path: ['GPS', 'Latitude'], type: 'number' },
		{ key: 'gpsLongitude', label: 'GPS Longitude', path: ['GPS', 'Longitude'], type: 'number' },
		{ key: 'gpsAltitude', label: 'GPS Altitude', path: ['GPS', 'Altitude'], type: 'number' }
	];

	const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
	const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

	// JSON.parse that returns undefined instead of throwing
	function parseJson(text) {
		try { return JSON.parse(text); } catch (e) { return undefined; }
	}

	// Convert the typed text to the field type; undefined means "invalid, ignore this field"
	function convert(text, type) {
		if (type === 'string') return text;
		const n = Number(text);
		return Number.isFinite(n) ? n : undefined;
	}

	// Write a value at a path, creating intermediate objects when they are missing
	function setAtPath(root, path, value) {
		let parent = root;
		for (let i = 0; i < path.length - 1; i++) {
			const key = path[i];
			if (!own(parent, key) || !isPlainObject(parent[key])) parent[key] = {};
			parent = parent[key];
		}
		parent[path[path.length - 1]] = value;
	}

	// Build the params schema from the field table (no link port: these are plain inputs)
	const params = {};
	FIELDS.forEach((f) => {
		params[f.key] = { kind: 'text', label: f.label, maxLength: MAX_FIELD_LENGTH, default: '', linkable: false };
	});

	NodeRegistry.register({
		type: 'exif-edit',
		label: 'Edit EXIF',
		category: 'transform',
		inputs: ['text'],
		outputs: ['text'],
		params: params,
		process(inputs, params) {
			const text = inputs[0];
			let data = {};
			if (typeof text === 'string') {
				if (text.length > MAX_INPUT_LENGTH) return null;
				data = parseJson(text);
				if (!isPlainObject(data)) return null; // received text is not an EXIF JSON object
			}
			FIELDS.forEach((f) => {
				const typed = String(params[f.key] === undefined ? '' : params[f.key]).trim();
				if (typed === '') return; // empty: the received value (if any) stays
				const value = convert(typed, f.type);
				if (value !== undefined) setAtPath(data, f.path, value);
			});
			return JSON.stringify(data, null, 2); // 2-space indentation
		}
	});
})();
// [EOF]
