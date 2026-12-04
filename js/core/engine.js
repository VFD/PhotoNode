
// Graph model and evaluation. No DOM access here, so it can be tested alone.
// A box has one or more named outputs. Each input slot holds a link {id, out}
// (source box id + output index) or null.
// A parameter can be fed by a link too: "paramLinks" maps a parameter key to
// such a link. While it exists, the received value replaces the typed one.
//
// "Engine" is the root graph, and "Engine.create()" builds an independent graph.
// A box whose definition has "subgraph: true" owns such a graph ("node.sub"),
// pre-filled with one group input box and one group output box
// (definitions with role "group-input" / "group-output").
//
// Saving and loading live in save.js and load.js (they only use the public API below).
const Engine = (function () {
	'use strict';

	const MAX_GROUP_DEPTH = 4; // the root graph is level 0, its groups' graphs are level 1...
	const GROUP_INPUT_TYPE = 'GroupInput';
	const GROUP_OUTPUT_TYPE = 'GroupOutput';

	// Shared by every graph, never reset: every computed result and every change
	// gets a unique number, so a stamp can never be reused by accident.
	let versionCounter = 0;

	const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

	/**
	 * Return a safe value for a parameter, according to its schema.
	 * Used for editor inputs, linked values and untrusted JSON files alike.
	 * "file" values (decoded images) are never read from JSON: the editor restores them.
	 */
	function coerceParam(spec, value) {
		switch (spec.kind) {
			case 'number':
			case 'range': {
				// An empty field or null must fall back to the default, not become 0
				const empty = value === null || (typeof value === 'string' && value.trim() === '');
				let v = empty ? NaN : Number(value);
				if (!Number.isFinite(v)) v = spec.default;
				if (spec.min !== undefined) v = Math.max(spec.min, v);
				if (spec.max !== undefined) v = Math.min(spec.max, v);
				return v;
			}
			case 'select':
				return spec.options.includes(value) ? value : spec.default;
			case 'color':
				return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : spec.default;
			case 'text':
				// One line, no control characters, cut to "maxLength" characters
				return typeof value === 'string' ? NodeRegistry.cleanText(value, spec.maxLength) : spec.default;
			case 'textarea':
				// Several lines: line feeds and tabs are kept, other control characters are removed
				return typeof value === 'string' ? NodeRegistry.cleanTextBlock(value, spec.maxLength) : spec.default;
			default:
				return spec.default;
		}
	}

	// Every link that feeds a box: image inputs and parameter links
	const linksOf = (node) => node.inputs.filter(Boolean).concat(Object.values(node.paramLinks));

	// Check that "link" (an output of an existing box) can feed a port of type "wanted".
	// Returns an error message or null. Shared by connect and connectParam.
	function linkError(link, source, wanted) {
		if (!source) return 'Unknown source box';
		const outputs = NodeRegistry.get(source.type).outputs;
		if (outputs.length === 0) return 'This box has no output';
		if (!Number.isInteger(link.out) || link.out < 0 || link.out >= outputs.length) return 'Invalid output';
		const given = NodeRegistry.portType(outputs[link.out]);
		return given === wanted ? null : 'Incompatible ports: ' + given + ' cannot feed ' + wanted;
	}

	// Normalize what a process returned into an array of values (images, numbers, colors, texts) or nulls.
	// 0 is a valid number: only undefined and null mean "no value".
	function toValues(result, outputCount) {
		const clean = (v) => (v === undefined ? null : v);
		if (outputCount <= 1) return [clean(result)];
		if (!Array.isArray(result) || result.length !== outputCount) {
			throw new Error('This box must return ' + outputCount + ' values');
		}
		return result.map(clean);
	}

	/**
	 * Build an independent graph. "level" is its nesting depth (0 = root).
	 */
	function create(level) {
		const depth = level || 0;
		const nodes = new Map();
		let nextId = 1;
		let changed = ++versionCounter; // number of the last change made to this graph

		// Image received from the parent graph (only used by the group input box)
		const injected = { value: null, version: 0 };

		// Record a change: the parent group box sees it through stamp()
		const touch = () => { changed = ++versionCounter; };

		// Number of the last change in this graph or in any group nested in it.
		// It is a maximum of global numbers, so it only goes up, even after a deletion.
		function stamp() {
			let latest = changed;
			nodes.forEach((node) => {
				if (node.sub) latest = Math.max(latest, node.sub.stamp());
			});
			return latest;
		}

		// Build the inner graph of a group box: one input box and one output box
		function createSub() {
			const sub = create(depth + 1);
			sub.addNode(GROUP_INPUT_TYPE, 60, 120);
			sub.addNode(GROUP_OUTPUT_TYPE, 460, 120);
			return sub;
		}

		// Build a box (not yet stored in the graph)
		function makeNode(id, type, x, y, params) {
			const def = NodeRegistry.get(type);
			const node = {
				id,
				type,
				x,
				y,
				params,
				inputs: def.inputs.map(() => null), // each slot: null or { id, out }
				paramLinks: {}, // parameter key -> { id, out }
				rev: 0, // bumped on every parameter change, part of the cache stamp
				cache: null // { sig, version, value, values, error, linked }
			};
			if (def.subgraph) node.sub = createSub();
			return node;
		}

		function getNode(id) {
			const node = nodes.get(id);
			if (!node) throw new Error('Unknown node: ' + id);
			return node;
		}

		// Does this graph already hold a box with the given role?
		const hasRole = (role) => Array.from(nodes.values()).some((n) => NodeRegistry.get(n.type).role === role);

		function addNode(type, x, y) {
			const def = NodeRegistry.get(type);
			if (!def) throw new Error('Unknown node type: ' + type);
			if (def.role) {
				if (depth === 0) throw new Error('This box only exists inside a group');
				if (hasRole(def.role)) throw new Error('Only one "' + def.label + '" box per group');
			}
			if (def.subgraph && depth >= MAX_GROUP_DEPTH) {
				throw new Error('Groups cannot be nested deeper than ' + MAX_GROUP_DEPTH + ' levels');
			}
			const params = {};
			Object.keys(def.params).forEach((key) => { params[key] = def.params[key].default; });
			const node = makeNode('n' + nextId++, type, x || 0, y || 0, params);
			nodes.set(node.id, node);
			touch();
			return node;
		}

		function removeNode(id) {
			nodes.delete(id);
			nodes.forEach((n) => {
				n.inputs = n.inputs.map((link) => (link && link.id === id ? null : link));
				Object.keys(n.paramLinks).forEach((key) => {
					if (n.paramLinks[key].id === id) delete n.paramLinks[key];
				});
			});
			touch();
		}

		// True if node "id" is, directly or not, fed by node "targetId" (or is that node).
		// The "seen" set keeps the walk linear even when the graph has many diamonds.
		function dependsOn(id, targetId, seen) {
			const visited = seen || new Set();
			if (id === targetId) return true;
			if (visited.has(id)) return false;
			visited.add(id);
			return linksOf(getNode(id)).some((link) => dependsOn(link.id, targetId, visited));
		}

		// Same as linkError, plus the cycle check
		function liveLinkError(link, toId, wanted) {
			const error = linkError(link, getNode(link.id), wanted);
			if (error) return error;
			return dependsOn(link.id, toId) ? 'Link refused: it would create a cycle' : null;
		}

		/**
		 * Connect output "out" of fromId to the given input slot of toId.
		 * Returns an error message or null.
		 */
		function connect(fromId, toId, slot, out) {
			const to = getNode(toId);
			if (!Number.isInteger(slot) || slot < 0 || slot >= to.inputs.length) return 'Invalid input slot';
			const link = { id: fromId, out: out === undefined ? 0 : out };
			const wanted = NodeRegistry.portType(NodeRegistry.get(to.type).inputs[slot]);
			const error = liveLinkError(link, toId, wanted);
			if (error) return error;
			to.inputs[slot] = link;
			touch();
			return null;
		}

		function disconnect(toId, slot) {
			getNode(toId).inputs[slot] = null;
			touch();
		}

		/**
		 * Feed the parameter "key" of toId with output "out" of fromId.
		 * Returns an error message or null.
		 */
		function connectParam(fromId, toId, key, out) {
			const to = getNode(toId);
			const params = NodeRegistry.get(to.type).params;
			const wanted = has(params, key) ? NodeRegistry.paramPortType(params[key]) : null;
			if (!wanted) return 'This parameter cannot receive a link';
			const link = { id: fromId, out: out === undefined ? 0 : out };
			const error = liveLinkError(link, toId, wanted);
			if (error) return error;
			to.paramLinks[key] = link;
			touch();
			return null;
		}

		function disconnectParam(toId, key) {
			delete getNode(toId).paramLinks[key];
			touch();
		}

		function setParam(id, key, value) {
			const node = getNode(id);
			// Only declared parameters can be written (also blocks keys such as "__proto__")
			if (!has(node.params, key)) {
				throw new Error('Unknown parameter: ' + key);
			}
			node.params[key] = value;
			node.rev++;
			touch();
		}

		// Give this graph the image coming from the parent group box.
		// The version only changes when the image itself changes.
		function setInput(value) {
			if (value !== injected.value) {
				injected.value = value;
				injected.version = ++versionCounter;
			}
		}

		// Evaluate the group output box and return the image it received.
		// Throws when the graph has no output box (the parent box then shows the error).
		function readOutput() {
			const output = Array.from(nodes.values()).find((n) => NodeRegistry.get(n.type).role === 'group-output');
			if (!output) throw new Error('This group has no output box');
			const result = evaluate(output.id, new Map());
			if (result.error) throw new Error(result.error);
			return result.value;
		}

		// Run one box. Group boxes delegate to their inner graph, the group input box
		// returns the injected image, every other box runs its own process.
		function run(node, def, inputs, params) {
			if (def.role === 'group-input') return injected.value;
			if (node.sub) {
				node.sub.setInput(inputs[0]);
				return node.sub.readOutput();
			}
			return def.process(inputs, params);
		}

		// Extra part of the cache stamp for boxes whose result depends on more than their links
		function extraStamp(node, def) {
			if (def.role === 'group-input') return '@' + injected.version;
			if (node.sub) return '@' + node.sub.stamp();
			return '';
		}

		/**
		 * Evaluate a node with memoization.
		 * Cache stamp = node revision + version of each input result (and the output index used),
		 * image inputs and parameter links alike (+ the inner graph stamp for a group box).
		 * A result gets a new unique version only when it is recomputed, so the stamp stays short
		 * and only the nodes downstream of a change are recomputed.
		 * "pass" is an optional Map shared by one refresh: a node is then visited once per pass,
		 * even when it is reached through several paths (diamonds).
		 * A failing process is captured in "error".
		 * Result: { sig, version, value (first output), values[], error, linked }
		 * where "linked" holds the coerced value received by each linked parameter.
		 */
		function evaluate(id, pass) {
			const memo = pass || new Map();
			if (memo.has(id)) return memo.get(id);
			const node = getNode(id);
			const def = NodeRegistry.get(node.type);
			const ins = node.inputs.map((link) => (link ? evaluate(link.id, memo) : null));
			const keys = Object.keys(node.paramLinks).sort(); // sorted: a stable stamp
			const pins = keys.map((key) => evaluate(node.paramLinks[key].id, memo));
			const sig = node.rev + '(' +
				ins.map((r, k) => (r ? r.version + '#' + node.inputs[k].out : '-')).join(',') + ')' +
				keys.map((key, k) => '|' + key + '=' + pins[k].version + '#' + node.paramLinks[key].out).join('') +
				extraStamp(node, def);
			if (!node.cache || node.cache.sig !== sig) {
				let values = [];
				let error = null;
				const linked = {};
				keys.forEach((key, k) => {
					const received = pins[k].values[node.paramLinks[key].out];
					if (received !== undefined && received !== null) {
						linked[key] = coerceParam(def.params[key], received);
					}
				});
				const pick = (r, k) => r.values[node.inputs[k].out];
				const ready = ins.every((r, k) => r && pick(r, k)) && Object.keys(linked).length === keys.length;
				if (ready) {
					try {
						// Linked values replace the typed ones, without touching node.params
						const result = run(node, def, ins.map(pick), Object.assign({}, node.params, linked));
						values = toValues(result, def.outputs.length);
					} catch (e) {
						error = e.message;
						values = [];
					}
				}
				const first = values.length > 0 ? values[0] : null;
				node.cache = { sig, version: ++versionCounter, value: first, values, error, linked };
			}
			memo.set(id, node.cache);
			return node.cache;
		}

		// Evaluate the whole graph in one pass. Returns a Map: node id -> result.
		function evaluateAll() {
			const pass = new Map();
			nodes.forEach((node, id) => evaluate(id, pass));
			return pass;
		}

		const allNodes = () => Array.from(nodes.values());

		return {
			level: depth,
			addNode, removeNode, connect, disconnect, connectParam, disconnectParam, setParam,
			evaluate, evaluateAll, allNodes, getNode,
			setInput, readOutput, stamp,
			coerceParam
		};
	}

	// The root graph keeps the historical API, plus "create" for independent graphs
	return Object.assign(create(0), { create });
})();
// [EOF]
