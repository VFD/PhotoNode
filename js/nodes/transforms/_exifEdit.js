
// js/nodes/transforms/exifEdit.js - receives an EXIF JSON text, replaces the fields
// the user edited, and outputs the whole JSON again.
// The edits live in the "edits" param as JSON text: [{ "path": ["GPS", "Latitude"], "value": 48.8 }, ...].
// A path is an array of keys, so key names containing dots or arrows are never ambiguous.
(function () {
	'use strict';

	const MAX_INPUT_LENGTH = 1000000; // refuse absurdly large inputs
	const FORBIDDEN_KEY = '__proto__'; // never walk or write this key

	const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
	const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

	// JSON.parse that returns undefined instead of throwing
	function parseJson(text) {
		try { return JSON.parse(text); } catch (e) { return undefined; }
	}

	// Read the stored edits; anything malformed is silently dropped
	function readEdits(raw) {
		const list = raw ? parseJson(raw) : [];
		if (!Array.isArray(list)) return [];
		return list.filter((e) =>
			e && Array.isArray(e.path) && e.path.length > 0 &&
			e.path.every((k) => typeof k === 'string' && k !== FORBIDDEN_KEY) &&
			'value' in e && !isPlainObject(e.value)
		);
	}

	// Replace one existing leaf. A path that does not exist (another image, for example)
	// is ignored: edits never add fields.
	function applyEdit(root, path, value) {
		let parent = root;
		for (let i = 0; i < path.length - 1; i++) {
			const key = path[i];
			if (!own(parent, key) || !isPlainObject(parent[key])) return;
			parent = parent[key];
		}
		const last = path[path.length - 1];
		if (own(parent, last) && !isPlainObject(parent[last])) parent[last] = value;
	}

	NodeRegistry.register({
		type: 'exif-edit',
		label: 'Edit EXIF',
		category: 'transform',
		inputs: ['text'],
		outputs: ['text'],
		params: {
			// Edited through the EXIF dialog (see js/core/exifdialog.js) instead of the plain text dialog
			edits: { kind: 'textarea', label: 'Fields', maxLength: 20000, default: '', dialog: 'exif' }
		},
		process(inputs, params) {
			const text = inputs[0];
			if (typeof text !== 'string' || text.length > MAX_INPUT_LENGTH) return null;
			const data = parseJson(text);
			if (!isPlainObject(data)) return null; // not an EXIF JSON object: no output
			readEdits(params.edits).forEach((e) => applyEdit(data, e.path, e.value));
			return JSON.stringify(data, null, 2); // 2-space indentation, same content as the input
		}
	});
})();
// [EOF]
