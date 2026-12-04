
// Project load: reads an UNTRUSTED JSON file and rebuilds the graph (groups included).
// Uses only the public API of the engine and the registry, no editor state.
//
// Safety strategy:
//   1. The file is first rebuilt in a temporary graph (Engine.create(0)). The engine
//      itself checks port types and cycles through connect() / connectParam().
//   2. Only when that dry run succeeds, the real graph is emptied and rebuilt.
// On any problem an error message is returned and the current graph is left untouched.
// Images are not part of the structure: they are decoded afterwards by restoreImages().
const ProjectLoad = (function () {
	'use strict';

	const MAX_JSON_BYTES = 100 * 1024 * 1024;
	const MAX_NODES_PER_GRAPH = 200;
	const MAX_TOTAL_NODES = 1000; // all graphs together, groups included
	const MAX_COORD = 10000;
	const ID_PATTERN = /^n[0-9]{1,6}$/;
	const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp'];

	const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
	const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
	const clampPos = (value) => (Number.isFinite(value) ? Math.min(MAX_COORD, Math.max(0, value)) : 0);

	// Read and parse a file picked by the user. Throws an Error with a displayable message.
	async function readFile(file) {
		if (file.size > MAX_JSON_BYTES) throw new Error('File too large');
		try {
			return JSON.parse(await file.text());
		} catch (e) {
			throw new Error('Invalid JSON file');
		}
	}

	// Strict decoding of an untrusted data URL: whitelisted MIME type, base64 only
	function dataUrlToBlob(url) {
		if (typeof url !== 'string') return null;
		const comma = url.indexOf(',');
		if (comma < 0) return null;
		const header = url.slice(0, comma);
		const mime = IMAGE_MIMES.find((m) => header === 'data:' + m + ';base64');
		if (!mime) return null;
		try {
			const bin = atob(url.slice(comma + 1));
			const bytes = new Uint8Array(bin.length);
			for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
			return new Blob([bytes], { type: mime });
		} catch (e) {
			return null;
		}
	}

	// Turn one untrusted link entry into { id, out } where id is the id of the NEW box
	// (or null when the entry is malformed or points to an unknown box)
	function readLink(raw, created) {
		if (!isObject(raw) || typeof raw.id !== 'string' || !created.has(raw.id)) return null;
		if (!Number.isInteger(raw.out)) return null;
		return { id: created.get(raw.id).id, out: raw.out };
	}

	// Create one box in "target" from a file entry. Returns an error message or null.
	function createBox(target, entry, depth, created, roles, ctx) {
		if (!isObject(entry) || typeof entry.id !== 'string' || !ID_PATTERN.test(entry.id) || created.has(entry.id)) {
			return 'Invalid or duplicate box id';
		}
		const def = NodeRegistry.get(entry.type);
		if (!def) return 'Unknown box type: ' + String(entry.type).slice(0, 40);

		const x = clampPos(entry.x);
		const y = clampPos(entry.y);
		let node;
		if (def.role) {
			// Group Input / Group Output already exist in a new group: reuse them
			if (depth === 0 || roles.has(def.role)) return 'Misplaced or duplicate group box: ' + entry.type;
			roles.add(def.role);
			node = target.allNodes().find((n) => NodeRegistry.get(n.type).role === def.role);
			if (!node) return 'Missing group box: ' + entry.type;
			node.x = x;
			node.y = y;
		} else {
			try {
				node = target.addNode(entry.type, x, y); // refuses groups nested too deeply
			} catch (e) {
				return e.message;
			}
		}

		// Only the params declared by the box type are read, each one coerced by its schema
		const raw = isObject(entry.params) ? entry.params : {};
		Object.keys(def.params).forEach((key) => {
			const spec = def.params[key];
			if (!has(raw, key)) return;
			if (spec.kind === 'file') {
				// Images are decoded later; here we only remember where they belong
				if (typeof raw[key] === 'string') ctx.images.push({ graph: target, nodeId: node.id, key, url: raw[key] });
			} else {
				target.setParam(node.id, key, Engine.coerceParam(spec, raw[key]));
			}
		});

		// Inner graph of a group box
		if (entry.sub !== undefined) {
			if (!node.sub || !isObject(entry.sub)) return 'Invalid group content on box ' + entry.id;
			const error = fillGraph(node.sub, entry.sub.nodes, depth + 1, ctx);
			if (error) return error;
		}
		created.set(entry.id, node);
		return null;
	}

	// Create every link of the graph. The engine refuses bad ports, bad outputs and cycles.
	function linkBoxes(target, entries, created) {
		for (const entry of entries) {
			const node = created.get(entry.id);
			const slots = Array.isArray(entry.inputs) ? entry.inputs : [];
			for (let slot = 0; slot < node.inputs.length; slot++) {
				if (slots[slot] === null || slots[slot] === undefined) continue;
				const link = readLink(slots[slot], created);
				const error = link ? target.connect(link.id, node.id, slot, link.out) : 'Malformed link';
				if (error) return 'Invalid link on box ' + entry.id + ': ' + error;
			}
			const paramLinks = isObject(entry.paramInputs) ? entry.paramInputs : {};
			for (const key of Object.keys(paramLinks)) {
				const link = readLink(paramLinks[key], created);
				const error = link ? target.connectParam(link.id, node.id, key, link.out) : 'Malformed link';
				if (error) return 'Invalid parameter link on box ' + entry.id + ': ' + error;
			}
		}
		return null;
	}

	// Fill an (empty) graph with the boxes and links of a file. Returns an error message or null.
	// "ctx" collects the images to decode and counts the boxes created so far.
	function fillGraph(target, entries, depth, ctx) {
		if (!Array.isArray(entries) || entries.length > MAX_NODES_PER_GRAPH) {
			return 'Invalid node list (or more than ' + MAX_NODES_PER_GRAPH + ' boxes in one graph)';
		}
		ctx.total += entries.length;
		if (ctx.total > MAX_TOTAL_NODES) return 'Too many boxes in the file';

		const created = new Map(); // file id -> box of the target graph
		const roles = new Set();
		for (const entry of entries) {
			const error = createBox(target, entry, depth, created, roles, ctx);
			if (error) return error;
		}
		return linkBoxes(target, entries, created);
	}

	// Run a full build into "target"; returns { error, images }
	function build(target, data) {
		const ctx = { total: 0, images: [] };
		const error = fillGraph(target, data.nodes, 0, ctx);
		return { error, images: ctx.images };
	}

	/**
	 * Replace the root graph with the content of an untrusted, already parsed file.
	 * Returns { error, images }: "error" is null on success, "images" lists the embedded
	 * images to decode with restoreImages().
	 */
	function replaceGraph(data) {
		if (!isObject(data) || data.format !== ProjectSave.FORMAT || data.version !== ProjectSave.VERSION) {
			return { error: 'Not a Photo Nodes file (format or version mismatch)', images: [] };
		}
		// Dry run: nothing is touched if the file is not valid
		const dryRun = build(Engine.create(0), data);
		if (dryRun.error) return dryRun;

		Engine.allNodes().forEach((node) => Engine.removeNode(node.id));
		return build(Engine, data);
	}

	/**
	 * Decode the embedded images and give them to their boxes.
	 * "decode" turns a Blob into an ImageBitmap (promise).
	 * "isCurrent" tells whether the graph is still the one being restored: when it is not,
	 * late images are released instead of landing on the wrong boxes.
	 * Returns the number of images that could not be restored.
	 */
	async function restoreImages(images, decode, isCurrent) {
		let failed = 0;
		await Promise.all(images.map(async ({ graph, nodeId, key, url }) => {
			const blob = dataUrlToBlob(url);
			if (!blob) { failed++; return; }
			let bitmap = null;
			try {
				bitmap = await decode(blob);
				if (!isCurrent()) { bitmap.close(); return; }
				graph.setParam(nodeId, key, bitmap);
			} catch (e) {
				failed++;
				if (bitmap) bitmap.close(); // the box vanished meanwhile: do not leak the image
			}
		}));
		return failed;
	}

	return { IMAGE_MIMES, readFile, replaceGraph, restoreImages };
})();
// [EOF]
