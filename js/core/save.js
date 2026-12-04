
// Project save: turns the graph (groups included) into a JSON file.
// Uses only the public API of the engine and the registry, no editor state.
//
// File layout (version 4):
//   { format, version, nodes: [ { id, type, x, y, params, inputs, paramInputs, sub? } ] }
// "sub" holds the inner graph of a group box: { nodes: [ ... ] }.
// Box ids are renumbered (n1, n2...) in each graph, so a file never depends on
// the internal id counter of the engine.
// Decoded images are only written when "embed" is true, as PNG data URLs.
const ProjectSave = (function () {
	'use strict';

	const FORMAT = 'photo-nodes';
	const VERSION = 4;
	const DOWNLOAD_NAME = 'photo-nodes.json';
	const REVOKE_DELAY_MS = 10000; // keep the object URL alive long enough for big files

	// Encode an ImageBitmap as a PNG data URL
	async function bitmapToDataUrl(bitmap) {
		const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		canvas.getContext('2d').drawImage(bitmap, 0, 0);
		const blob = await canvas.convertToBlob({ type: 'image/png' });
		return new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(reader.result);
			reader.onerror = () => reject(reader.error);
			reader.readAsDataURL(blob);
		});
	}

	// Serialize the boxes of one graph (recursively for groups).
	// Every image found is pushed to "images" as { params, key, bitmap }, so the
	// caller can fill params[key] later when the images must be embedded.
	function serializeGraph(graph, images) {
		const nodes = graph.allNodes();
		const ids = new Map(nodes.map((node, index) => [node.id, 'n' + (index + 1)]));
		const toLink = (link) => ({ id: ids.get(link.id), out: link.out });

		return nodes.map((node) => {
			const specs = NodeRegistry.get(node.type).params;
			const params = {};
			Object.keys(specs).forEach((key) => {
				if (specs[key].kind !== 'file') {
					params[key] = node.params[key];
				} else if (node.params[key]) {
					images.push({ params, key, bitmap: node.params[key] });
				}
			});

			const entry = {
				id: ids.get(node.id),
				type: node.type,
				x: node.x,
				y: node.y,
				params,
				inputs: node.inputs.map((link) => (link ? toLink(link) : null)),
				paramInputs: {}
			};
			Object.keys(node.paramLinks).forEach((key) => {
				entry.paramInputs[key] = toLink(node.paramLinks[key]);
			});
			if (node.sub) entry.sub = { nodes: serializeGraph(node.sub, images) };
			return entry;
		});
	}

	// Build the plain object to write. One image at a time, to keep memory low.
	async function build(root, embed) {
		const images = [];
		const data = { format: FORMAT, version: VERSION, nodes: serializeGraph(root, images) };
		if (embed) {
			for (const { params, key, bitmap } of images) {
				params[key] = await bitmapToDataUrl(bitmap);
			}
		}
		return data;
	}

	// Offer the data as a file download
	function download(data) {
		const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = DOWNLOAD_NAME;
		document.body.appendChild(link); // some browsers ignore clicks on detached links
		link.click();
		link.remove();
		setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
	}

	// Save the whole project (root graph and every group inside it)
	async function save(root, embed) {
		download(await build(root, embed));
	}

	return { FORMAT, VERSION, build, download, save };
})();
// [EOF]
