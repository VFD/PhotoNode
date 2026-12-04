
// js/core/exifdialog.js - modal dialog listing every field of an EXIF JSON, one text line each.
// Same contract as TextDialog.open, plus "stored" (the edits saved in the param):
// ExifDialog.open({ title, text, stored, maxLength, onSave })
//   text   : the box's current output (EXIF JSON with the edits already applied)
//   stored : the "edits" param value (JSON text), used to know which fields are already edited
// onSave receives the new "edits" JSON text, and is called only on Save.
const ExifDialog = (function () {
	'use strict';

	const MAX_DEPTH = 6; // nested objects deeper than this are not listed
	const MAX_FIELDS = 500; // upper bound of listed fields, keeps the DOM small
	const MAX_VALUE_LENGTH = 1000; // upper bound of one typed value
	const FORBIDDEN_KEY = '__proto__';

	const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

	function parseJson(text) {
		try { return JSON.parse(text); } catch (e) { return undefined; }
	}

	// List the leaves of the JSON as { path: [keys], value }. Arrays are leaves (edited as JSON).
	function flatten(obj, prefix, out) {
		Object.keys(obj).forEach((key) => {
			if (key === FORBIDDEN_KEY || out.length >= MAX_FIELDS) return;
			const path = prefix.concat(key);
			const value = obj[key];
			if (!isPlainObject(value)) out.push({ path, value });
			else if (path.length < MAX_DEPTH) flatten(value, path, out);
		});
		return out;
	}

	// Read the stored edits (same shape as in exifEdit.js)
	function readStored(raw) {
		const list = raw ? parseJson(raw) : [];
		return Array.isArray(list)
			? list.filter((e) => e && Array.isArray(e.path) && e.path.length > 0 && 'value' in e)
			: [];
	}

	// Text shown in a field
	function toText(value) {
		if (value === null) return '';
		if (typeof value === 'string') return value;
		if (Array.isArray(value)) return JSON.stringify(value);
		return String(value);
	}

	// Convert typed text back to a value of the same type as the current one.
	// Returns { ok, value }.
	function fromText(text, sample) {
		if (typeof sample === 'number') {
			const n = Number(text);
			return text.trim() !== '' && Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
		}
		if (typeof sample === 'boolean') {
			const t = text.trim().toLowerCase();
			return t === 'true' || t === 'false' ? { ok: true, value: t === 'true' } : { ok: false };
		}
		if (Array.isArray(sample)) {
			const parsed = parseJson(text);
			return Array.isArray(parsed) ? { ok: true, value: parsed } : { ok: false };
		}
		return { ok: true, value: text }; // string or null: plain text
	}

	// Small DOM helper
	function el(tag, text, styles) {
		const node = document.createElement(tag);
		if (text) node.textContent = text;
		if (styles) Object.assign(node.style, styles);
		return node;
	}

	function open(options) {
		const data = parseJson(options.text);
		const fields = isPlainObject(data) ? flatten(data, [], []) : [];
		const storedList = readStored(options.stored);
		const storedKeys = new Set(storedList.map((e) => JSON.stringify(e.path)));

		const dialog = el('dialog', '', { width: 'min(46rem, 94vw)', maxWidth: '94vw' });
		dialog.setAttribute('aria-label', options.title || 'Edit EXIF');
		dialog.appendChild(el('h2', options.title || 'Edit EXIF', { fontSize: '1.1rem', margin: '0 0 0.5rem' }));

		const message = el('p', '', { color: '#b00020', minHeight: '1.2em', margin: '0.25rem 0' });
		message.setAttribute('role', 'alert');

		const rows = []; // { field, key, input, initialText, reset }
		const list = el('div', '', {
			display: 'grid', gridTemplateColumns: 'minmax(8em, 30%) 1fr auto',
			gap: '0.35rem 0.5rem', alignItems: 'center', maxHeight: '60vh', overflow: 'auto'
		});

		if (fields.length === 0) {
			dialog.appendChild(el('p', 'No EXIF data received. Link a JSON text and run the graph first.'));
		}

		fields.forEach((field, index) => {
			const key = JSON.stringify(field.path);
			const edited = storedKeys.has(key);
			const label = el('label', field.path.join(' \u203a ') + (edited ? ' (edited)' : ''), { overflowWrap: 'anywhere' });
			const input = el('input');
			input.type = 'text';
			input.id = 'exif-field-' + index;
			input.maxLength = MAX_VALUE_LENGTH;
			input.autocomplete = 'off';
			input.spellcheck = false;
			input.value = toText(field.value);
			label.htmlFor = input.id;
			const row = { field, key, input, initialText: input.value, reset: false };
			rows.push(row);
			list.appendChild(label);
			list.appendChild(input);
			if (edited) {
				// Drops the saved edit: the field takes the received value again at the next run
				const revert = el('button', 'Revert');
				revert.type = 'button';
				revert.addEventListener('click', () => {
					row.reset = !row.reset;
					input.disabled = row.reset;
					revert.textContent = row.reset ? 'Keep' : 'Revert';
				});
				list.appendChild(revert);
			} else {
				list.appendChild(el('span'));
			}
		});
		if (fields.length > 0) dialog.appendChild(list);
		dialog.appendChild(message);

		const buttons = el('div', '', { display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', marginTop: '0.5rem' });
		const cancel = el('button', 'Cancel');
		cancel.type = 'button';
		cancel.addEventListener('click', () => dialog.close());
		buttons.appendChild(cancel);

		if (fields.length > 0) {
			const save = el('button', 'Save');
			save.type = 'button';
			save.addEventListener('click', () => {
				// Start from the stored edits, minus the reverted ones; orphan edits are kept untouched
				const edits = new Map();
				const reverted = new Set(rows.filter((r) => r.reset).map((r) => r.key));
				storedList.forEach((e) => {
					const k = JSON.stringify(e.path);
					if (!reverted.has(k)) edits.set(k, e);
				});
				let invalid = null;
				rows.forEach((row) => {
					row.input.removeAttribute('aria-invalid');
					if (row.reset || row.input.value === row.initialText) return; // untouched field
					const parsed = fromText(row.input.value, row.field.value);
					if (!parsed.ok) {
						row.input.setAttribute('aria-invalid', 'true');
						if (!invalid) invalid = row;
						return;
					}
					edits.set(row.key, { path: row.field.path, value: parsed.value });
				});
				if (invalid) {
					message.textContent = 'Invalid value for "' + invalid.field.path.join(' \u203a ') + '" (same type as the received value expected).';
					invalid.input.focus();
					return;
				}
				const json = edits.size > 0 ? JSON.stringify(Array.from(edits.values())) : '';
				if (json.length > options.maxLength) {
					message.textContent = 'Too many edits: ' + json.length + ' / ' + options.maxLength + ' characters.';
					return;
				}
				options.onSave(json);
				dialog.close();
			});
			buttons.appendChild(save);
		}

		dialog.appendChild(buttons);
		dialog.addEventListener('close', () => dialog.remove()); // Esc and Cancel change nothing
		document.body.appendChild(dialog);
		dialog.showModal();
	}

	return { open };
})();
// [EOF]
