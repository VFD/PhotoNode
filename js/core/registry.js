
// Global registry: every node file calls NodeRegistry.register() once.
// The definition is validated here, so a mistake fails at script load time
// (with the faulty node in the message) instead of later, while the DOM is built.
const NodeRegistry = (function () {
	'use strict';

	const types = new Map();
	const TYPE_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
	const CATEGORY_PATTERN = /^[a-z][a-z0-9-]{0,19}$/; // the category ends up in a CSS class name
	const PARAM_KINDS = ['number', 'range', 'select', 'color', 'text', 'textarea', 'file'];
	const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
	const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;
	const CONTROL_CHARS_ALL = /[\u0000-\u001f\u007f-\u009f]/g;
	// Same ranges, but TAB (\u0009) and LINE FEED (\u000a) are allowed (multi-line text)
	const BLOCK_CONTROL_CHARS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;
	const BLOCK_CONTROL_CHARS_ALL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
	const MAX_TEXT_LENGTH = 1000; // upper bound for the "maxLength" of a text parameter
	const MAX_TEXTAREA_LENGTH = 20000; // upper bound for the "maxLength" of a textarea parameter
	const ROLES = ['group-input', 'group-output']; // special boxes that only live inside a group

	// Port types. A port name that is not a value type carries an image
	// (existing boxes name their ports freely: 'image', 'red', 'mask'...).
	const VALUE_TYPES = ['number', 'color', 'text'];

	// Parameter kinds that can receive a link, and the type of value they accept.
	// "select", "textarea" and "file" have no matching generator box, so they stay manual.
	const PARAM_PORT_TYPES = { number: 'number', range: 'number', color: 'color', text: 'text' };

	const isStringList = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string');

	// Type carried by an input or output port, from its declared name
	const portType = (name) => (VALUE_TYPES.includes(name) ? name : 'image');

	// Type accepted by a parameter port, or null when the parameter cannot be linked
	// ("linkable: false" in the spec removes the port)
	const paramPortType = (spec) => (spec.linkable === false ? null : (PARAM_PORT_TYPES[spec.kind] || null));

	/**
	 * Make a text safe: control characters (including line breaks) are removed,
	 * then the result is cut to "maxLength" characters (not UTF-16 units).
	 */
	function cleanText(value, maxLength) {
		return Array.from(String(value).replace(CONTROL_CHARS_ALL, '')).slice(0, maxLength).join('');
	}

	/**
	 * Same as cleanText, but line feeds and tabs are kept (multi-line text).
	 * Carriage returns are removed, so every line break is a plain "\n".
	 */
	function cleanTextBlock(value, maxLength) {
		return Array.from(String(value).replace(BLOCK_CONTROL_CHARS_ALL, '')).slice(0, maxLength).join('');
	}

	// Freeze a definition recursively so that one node cannot alter another one's schema.
	function deepFreeze(value) {
		if (value && typeof value === 'object' && !Object.isFrozen(value)) {
			Object.freeze(value);
			Object.values(value).forEach(deepFreeze);
		}
		return value;
	}

	// Check one parameter schema; throws an error naming the node and the parameter.
	function checkParam(type, key, spec) {
		const fail = (why) => {
			throw new Error('Invalid param "' + key + '" in node "' + type + '": ' + why);
		};
		if (!spec || !PARAM_KINDS.includes(spec.kind)) fail('unknown kind');
		switch (spec.kind) {
			case 'number':
			case 'range':
				if (!Number.isFinite(spec.default)) fail('a numeric "default" is required');
				break;
			case 'select':
				if (!Array.isArray(spec.options) || spec.options.length === 0 || !spec.options.includes(spec.default)) {
					fail('"default" must be one of "options"');
				}
				break;
			case 'color':
				if (typeof spec.default !== 'string' || !HEX_COLOR.test(spec.default)) {
					fail('"default" must look like #rrggbb');
				}
				break;
			case 'text':
				// A bounded single line: "maxLength" is mandatory, so a text can never grow without limit
				if (!Number.isInteger(spec.maxLength) || spec.maxLength < 1 || spec.maxLength > MAX_TEXT_LENGTH) {
					fail('"maxLength" must be an integer between 1 and ' + MAX_TEXT_LENGTH);
				}
				if (typeof spec.default !== 'string' || CONTROL_CHARS.test(spec.default) ||
					Array.from(spec.default).length > spec.maxLength) {
					fail('"default" must be a single line of at most "maxLength" characters');
				}
				break;
			case 'textarea':
				// A bounded multi-line text, edited in a popup: same rule, higher limit
				if (!Number.isInteger(spec.maxLength) || spec.maxLength < 1 || spec.maxLength > MAX_TEXTAREA_LENGTH) {
					fail('"maxLength" must be an integer between 1 and ' + MAX_TEXTAREA_LENGTH);
				}
				if (typeof spec.default !== 'string' || BLOCK_CONTROL_CHARS.test(spec.default) ||
					Array.from(spec.default).length > spec.maxLength) {
					fail('"default" must be a text of at most "maxLength" characters (only line feeds and tabs as control characters)');
				}
				break;
			default:
				break; // "file": the default is not an image, nothing to check
		}
	}

	// Check the group-related fields ("role" and "subgraph"); throws on any mistake.
	function checkGroupFields(def) {
		const fail = (why) => {
			throw new Error('Invalid group definition in node "' + def.type + '": ' + why);
		};
		const isImage = (name) => portType(name) === 'image';
		if (def.role !== undefined) {
			if (!ROLES.includes(def.role)) fail('unknown role');
			if (def.subgraph) fail('a box cannot have both "role" and "subgraph"');
			if (def.role === 'group-input' && !(def.inputs.length === 0 && def.outputs.length === 1 && isImage(def.outputs[0]))) {
				fail('a group-input box needs no input and one image output');
			}
			if (def.role === 'group-output' && !(def.inputs.length === 1 && isImage(def.inputs[0]) && def.outputs.length === 0)) {
				fail('a group-output box needs one image input and no output');
			}
		}
		if (def.subgraph !== undefined) {
			if (def.subgraph !== true) fail('"subgraph" must be true when present');
			if (!(def.inputs.length === 1 && isImage(def.inputs[0]) && def.outputs.length === 1 && isImage(def.outputs[0]))) {
				fail('a group box needs one image input and one image output');
			}
		}
	}

	/**
	 * Register a node type.
	 * Required: type (string), process (function).
	 * Optional: label, category, inputs, outputs, params, actions,
	 * role ("group-input" | "group-output"), subgraph (true for a group box).
	 * A value box (number, color, text) declares outputs: ['number'], ['color'] or ['text']
	 * and returns the plain value.
	 */
	function register(def) {
		if (!def || typeof def.type !== 'string' || typeof def.process !== 'function') {
			throw new Error('Invalid node definition: "type" and "process" are required');
		}
		if (!TYPE_PATTERN.test(def.type)) {
			throw new Error('Invalid node type name: ' + def.type);
		}
		if (types.has(def.type)) {
			throw new Error('Node type already registered: ' + def.type);
		}
		const full = Object.assign(
			{ label: def.type, category: 'transform', inputs: [], outputs: [], params: {}, actions: [] },
			def
		);
		if (!CATEGORY_PATTERN.test(full.category)) {
			throw new Error('Invalid category in node "' + full.type + '": ' + full.category);
		}
		if (!isStringList(full.inputs) || !isStringList(full.outputs)) {
			throw new Error('"inputs" and "outputs" must be arrays of names in node "' + full.type + '"');
		}
		if (!Array.isArray(full.actions)) {
			throw new Error('"actions" must be an array in node "' + full.type + '"');
		}
		if (!full.params || typeof full.params !== 'object') {
			throw new Error('"params" must be an object in node "' + full.type + '"');
		}
		Object.keys(full.params).forEach((key) => checkParam(full.type, key, full.params[key]));
		checkGroupFields(full);
		types.set(full.type, deepFreeze(full));
	}

	const get = (type) => types.get(type);
	const all = () => Array.from(types.values());

	return { register, get, all, portType, paramPortType, cleanText, cleanTextBlock };
})();
// [EOF]
