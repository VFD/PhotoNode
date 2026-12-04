
// Editor: builds the box DOM from node definitions, handles drag and links.
// Only textContent is used (never innerHTML) and dynamic styles go through el.style[prop].
// The board shows one graph at a time: the root graph, or the inner graph of a group
// (a group box owns "node.sub"). Entering a group replaces the board content.
// Saving and loading are delegated to ProjectSave (save.js) and ProjectLoad (load.js).
// Multi-line text parameters ("textarea") are edited in a popup (textdialog.js).
(function () {
	'use strict';

	const SVG_NS = 'http://www.w3.org/2000/svg';
	const MAX_COORD = 10000; // same limit as ProjectLoad, so a saved position is never moved
	const WORLD_MARGIN = 300; // free space kept to the right of and below the farthest box
	const PREVIEW_SIZE = 200; // longest side of a preview, in pixels
	const MAX_PIXELS = 40 * 1000 * 1000; // refuse larger decoded images (memory exhaustion, CWE-400)
	const IMAGE_MIMES = ProjectLoad.IMAGE_MIMES;
	const MAX_STATUS_TEXT = 40; // longest text shown as is in a status line

	// Outline color of a port, by type (images keep the default look)
	const PORT_COLORS = { number: '#e0a030', color: '#c050c0', text: '#4fc08d' };

	const board = document.getElementById('board');
	const world = document.getElementById('world');
	const linksSvg = document.getElementById('links');
	const palette = document.getElementById('palette');
	const message = document.getElementById('message');
	const embedBox = document.getElementById('embed-images');
	const loadInput = document.getElementById('load-input');
	const playBtn = document.getElementById('play-btn');
	const onceBtn = document.getElementById('once-btn');
	const modeLabel = document.getElementById('mode');

	// Graph currently shown: the root engine, or the inner graph of the last group in "path".
	// Both expose the same methods (addNode, getNode, allNodes, connect, evaluateAll...).
	let graph = Engine;
	const path = []; // group boxes entered so far, from the root to the current graph

	// node id -> { el, inPorts[], outPorts[], controls: Map(key -> { input, numberBox, port }), previews[], status, lastResult }
	// Only the boxes of the displayed graph have a view.
	const views = new Map();

	// Decoded image -> name of the file it came from. A WeakMap, so it never keeps an image alive,
	// and the name survives the rebuild of the boxes when entering or leaving a group.
	const fileNames = new WeakMap();

	let pendingFrom = null; // { id, out } of the output port that was clicked
	let frame = 0; // pending requestAnimationFrame id (0 = none)
	let needRefresh = false; // an update is waiting for the next frame
	let ticket = 0; // order of load requests: the latest one wins
	let graphId = 0; // bumped each time a loaded or cleared graph replaces the current one
	let playing = false; // paused by default: only positions and links are handled
	let spawned = 0; // number of boxes created from the palette (drives the cascade offset)

	const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

	function make(tag, className, text) {
		const e = document.createElement(tag);
		if (className) e.className = className;
		if (text !== undefined) e.textContent = text;
		return e;
	}

	function say(text) { message.textContent = text || ''; }

	// ---------- Images: decoding and release ----------

	// Decode an image Blob, refusing images with too many pixels.
	// The EXIF block is read from the original bytes in parallel (it is lost once the file
	// is decoded to an ImageBitmap) and attached to the bitmap, so that the 'Load image'
	// node can output it with Exif.of(bitmap).
	// Note: the size is known only once decoded, so this protects the processing
	// pipeline and the previews rather than the decoder itself.
	function decodeImage(blob) {
		// Exif.read never rejects: a file without EXIF gives a JSON with empty fields
		return Promise.all([createImageBitmap(blob), Exif.read(blob)]).then(([bitmap, exifJson]) => {
			if (bitmap.width * bitmap.height > MAX_PIXELS) {
				bitmap.close();
				throw new Error('Image too large');
			}
			Exif.remember(bitmap, exifJson);
			return bitmap;
		});
	}

	// Keys of the params that hold a decoded image for a given box type
	function fileKeys(type) {
		const params = NodeRegistry.get(type).params;
		return Object.keys(params).filter((key) => params[key].kind === 'file');
	}

	// Decoded images held by the given nodes, including the ones inside nested groups
	// (to release their memory)
	function collectBitmaps(nodeList) {
		const found = [];
		nodeList.forEach((node) => {
			fileKeys(node.type).forEach((key) => {
				const value = node.params[key];
				if (value && typeof value.close === 'function') found.push(value);
			});
			if (node.sub) found.push(...collectBitmaps(node.sub.allNodes()));
		});
		return found;
	}

	function closeBitmaps(bitmaps) { bitmaps.forEach((bitmap) => bitmap.close()); }

	// ---------- Redraw scheduling ----------

	// Sliders and drags fire many events per frame: redraw at most once per frame.
	function flush() {
		frame = 0;
		if (needRefresh) {
			needRefresh = false;
			update(); // evaluates only while playing; always redraws the links
		} else {
			drawLinks();
		}
	}

	function requestFrame(withUpdate) {
		if (withUpdate) needRefresh = true;
		if (!frame) frame = requestAnimationFrame(flush);
	}

	// ---------- Ports ----------

	// One port element. The outline color tells its type; it works with the keyboard too.
	function makePort(isOutput, type, description, onClick) {
		const port = make('span', isOutput ? 'port port-out' : 'port port-in');
		port.title = description;
		port.tabIndex = 0;
		port.setAttribute('role', 'button');
		port.setAttribute('aria-label', description);
		if (PORT_COLORS[type]) {
			port.style.outline = '2px solid ' + PORT_COLORS[type];
			port.style.outlineOffset = '1px';
		}
		port.addEventListener('click', onClick);
		port.addEventListener('keydown', (e) => {
			if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); }
		});
		return port;
	}

	// ---------- Parameter controls (generated from the declarative schema) ----------

	// Returns { row, control }. "control" is set only for parameters that can receive a link.
	function buildControl(node, key, spec) {
		const owner = graph; // the graph that holds this box (the displayed one at build time)
		const row = make('div', 'param');
		const linkType = NodeRegistry.paramPortType(spec);
		const label = spec.label || key;

		// Parameter port: a link coming here replaces the value typed below
		const port = linkType
			? makePort(false, linkType, 'Parameter: ' + label + ' (' + linkType + ')', () => onParamClick(node, key))
			: null;
		if (port) row.appendChild(port);
		row.appendChild(make('label', '', label));

		let input; // main control (slider, number, select, color, text, button, file)
		let numberBox = null; // editable number field paired with a range slider

		// Apply a value to the engine and update on the next frame
		const commit = (value) => { owner.setParam(node.id, key, value); requestFrame(true); };

		switch (spec.kind) {
			case 'number':
			case 'range': {
				input = make('input');
				input.type = spec.kind;
				if (spec.min !== undefined) input.min = spec.min;
				if (spec.max !== undefined) input.max = spec.max;
				if (spec.step !== undefined) input.step = spec.step;
				input.value = node.params[key];

				// Sliders get a companion number field for direct editing
				if (spec.kind === 'range') {
					numberBox = make('input', 'param-value');
					numberBox.type = 'number';
					if (spec.min !== undefined) numberBox.min = spec.min;
					if (spec.max !== undefined) numberBox.max = spec.max;
					if (spec.step !== undefined) numberBox.step = spec.step;
					numberBox.value = node.params[key];
				}

				// Single handler: coerce once, sync both controls, then commit
				const apply = (source) => {
					const v = Engine.coerceParam(spec, source.value);
					input.value = v;
					if (numberBox) numberBox.value = v;
					commit(v);
				};
				// Slider: live update while dragging. Number input: on Enter or blur
				input.addEventListener(spec.kind === 'range' ? 'input' : 'change', () => apply(input));
				if (numberBox) numberBox.addEventListener('change', () => apply(numberBox));
				break;
			}
			case 'select': {
				input = make('select');
				spec.options.forEach((opt) => {
					const o = make('option', '', opt);
					o.value = opt;
					input.appendChild(o);
				});
				input.value = node.params[key];
				input.addEventListener('change', () => commit(input.value));
				break;
			}
			case 'color': {
				input = make('input');
				input.type = 'color';
				input.value = node.params[key];
				input.addEventListener('input', () => commit(input.value));
				break;
			}
			case 'text': {
				input = make('input');
				input.type = 'text';
				input.maxLength = spec.maxLength; // the browser stops the typing; coerceParam stays the real guard
				input.autocomplete = 'off';
				input.spellcheck = false;
				input.value = node.params[key];
				// On Enter or blur, like number fields
				input.addEventListener('change', () => {
					const v = Engine.coerceParam(spec, input.value);
					input.value = v;
					commit(v);
				});
				break;
			}
			case 'textarea': {
				// Multi-line text: a button opens a popup, the text itself is not shown in the box.
				// The parameter has no link port, so this control never gets disabled by a link.
				input = make('button', 'textarea-edit', 'Edit\u2026');
				input.type = 'button';
				input.title = 'Edit the text in a popup';
				const myGraphId = graphId;
				input.addEventListener('click', () => {
					// Starting point: what the box currently outputs (edited text, else received text).
					// The box is evaluated even while paused, like an action button does.
					const shown = owner.evaluate(node.id).value;
					const initial = typeof shown === 'string' ? shown : node.params[key];
					TextDialog.open({
						title: label,
						text: initial,
						maxLength: spec.maxLength,
						onSave: (value) => {
							// The box may have been removed or the graph replaced while the popup was open
							if (myGraphId !== graphId || !owner.allNodes().includes(node)) return;
							commit(Engine.coerceParam(spec, value));
						}
					});
				});
				break;
			}
			case 'file': {
				// The native file input is hidden: a button opens it, and a read-only field
				// below shows the name of the chosen file (browsers never expose the full path).
				input = make('input');
				input.type = 'file';
				input.accept = IMAGE_MIMES.join(','); // same whitelist as the load path
				input.style.display = 'none';
				row.classList.add('param-file');

				const pick = make('button', 'file-pick', 'Choose file...');
				pick.type = 'button';
				pick.addEventListener('click', () => input.click());

				const nameField = make('input', 'file-name');
				nameField.type = 'text';
				nameField.readOnly = true;
				nameField.tabIndex = -1;
				nameField.setAttribute('aria-label', label + ' file name');

				// Show the name of the image currently held by the box (empty when unknown)
				const showName = () => {
					const current = node.params[key];
					const name = (current && fileNames.get(current)) || '';
					nameField.value = name;
					nameField.title = name; // full name on hover when it is cut by the ellipsis
				};
				showName();

				row.appendChild(pick);
				row.appendChild(nameField);

				const myGraphId = graphId;
				input.addEventListener('change', () => {
					const file = input.files[0];
					input.value = ''; // allows choosing the same file twice in a row
					if (!file || !IMAGE_MIMES.includes(file.type)) { say('Please select a PNG, JPEG or WebP image'); return; }
					decodeImage(file).then((bitmap) => {
						// The box may have been removed or the graph replaced while decoding
						if (myGraphId !== graphId || !owner.allNodes().includes(node)) { bitmap.close(); return; }
						const previous = node.params[key];
						fileNames.set(bitmap, file.name);
						owner.setParam(node.id, key, bitmap);
						showName();
						update(); // update first, then release the old image
						if (previous && typeof previous.close === 'function') previous.close();
						say('');
					}).catch(() => say('Unable to decode this image (or image too large)'));
				});
				break;
			}
			default:
				throw new Error('Unknown param kind: ' + spec.kind);
		}

		row.appendChild(input);
		if (numberBox) row.appendChild(numberBox);
		return { row, control: port ? { input, numberBox, port } : null };
	}

	// Show a linked parameter as read-only with the value received, otherwise restore the typed one.
	// "res" is null while paused: a linked control then keeps the value it already shows.
	function syncControls(node, view, res) {
		view.controls.forEach((control, key) => {
			const linked = has(node.paramLinks, key);
			const shown = linked ? (res ? res.linked[key] : undefined) : node.params[key];
			control.input.disabled = linked;
			if (control.numberBox) control.numberBox.disabled = linked;
			if (shown !== undefined) {
				control.input.value = shown;
				if (control.numberBox) control.numberBox.value = shown;
			}
		});
	}

	// ---------- Box construction ----------

	function placeNode(node, box) {
		box.style.left = node.x + 'px';
		box.style.top = node.y + 'px';
	}

	function enableDrag(node, header, box) {
		header.addEventListener('pointerdown', (e) => {
			if (e.target.closest('button')) return;
			header.setPointerCapture(e.pointerId);
			const dx = e.clientX - node.x;
			const dy = e.clientY - node.y;
			const move = (ev) => {
				node.x = Math.min(MAX_COORD, Math.max(0, ev.clientX - dx));
				node.y = Math.min(MAX_COORD, Math.max(0, ev.clientY - dy));
				placeNode(node, box);
				requestFrame(false); // links are redrawn once per frame, nothing is evaluated
			};
			const end = () => {
				header.removeEventListener('pointermove', move);
				header.removeEventListener('pointerup', end);
				header.removeEventListener('pointercancel', end); // the browser may cancel the gesture
			};
			header.addEventListener('pointermove', move);
			header.addEventListener('pointerup', end);
			header.addEventListener('pointercancel', end);
		});
	}

	// Displayed name of an output: its label when the definition gives one, otherwise its port name
	function outputLabel(def, index) {
		return (def.outputLabels && def.outputLabels[index]) || def.outputs[index];
	}

	// A column of ports: one row per port, made of the port itself and its name.
	// Inputs read "port name", outputs read "name port".
	// "names" give the port types (a port named "number" is a number port),
	// "labels" give the text displayed next to each port.
	function buildPortColumn(names, labels, isOutput, onClick) {
		const column = make('div');
		column.style.display = 'flex';
		column.style.flexDirection = 'column';
		column.style.gap = '6px';
		column.style.alignItems = isOutput ? 'flex-end' : 'flex-start';
		const ports = names.map((name, index) => {
			const row = make('div');
			row.style.display = 'flex';
			row.style.alignItems = 'center';
			row.style.gap = '4px';
			const text = labels[index] || name;
			const description = (isOutput ? 'Output: ' : 'Input: ') + text;
			const port = makePort(isOutput, NodeRegistry.portType(name), description, () => onClick(index, port));
			const label = make('span', '', text);
			label.style.fontSize = '11px';
			if (isOutput) { row.appendChild(label); row.appendChild(port); }
			else { row.appendChild(port); row.appendChild(label); }
			column.appendChild(row);
			return port;
		});
		return { column, ports };
	}

	function buildView(node) {
		const def = NodeRegistry.get(node.type);
		const box = make('div', 'node cat-' + def.category);
		placeNode(node, box);

		const header = make('div', 'node-header');
		header.appendChild(make('span', '', def.label));
		// Group Input / Group Output come with the group: they cannot be removed by hand
		if (!def.role) {
			const removeBtn = make('button', 'node-remove', '\u00d7');
			removeBtn.title = 'Remove this box';
			removeBtn.addEventListener('click', () => removeNode(node.id));
			header.appendChild(removeBtn);
		}
		box.appendChild(header);

		const body = make('div', 'node-body');

		// Ports row: inputs on the left, outputs on the right
		const portsRow = make('div', 'ports');
		const ins = buildPortColumn(def.inputs, def.inputs, false, (slot) => onInputClick(node, slot));
		const outs = buildPortColumn(def.outputs, def.outputLabels || def.outputs, true, (out, port) => onOutputClick(node, out, port));
		portsRow.appendChild(ins.column);
		portsRow.appendChild(outs.column);
		body.appendChild(portsRow);

		const controls = new Map();
		Object.keys(def.params).forEach((key) => {
			const built = buildControl(node, key, def.params[key]);
			body.appendChild(built.row);
			if (built.control) controls.set(key, built.control);
		});

		// One preview per output (at least one, so boxes without output can still show their result)
		const previews = [];
		for (let i = 0; i < Math.max(1, def.outputs.length); i++) {
			const preview = make('canvas', 'preview');
			preview.hidden = true;
			preview.title = outputLabel(def, i) || '';
			body.appendChild(preview);
			previews.push(preview);
		}

		// A box that was never evaluated says so while the editor is paused
		const status = make('div', 'status', playing ? '' : 'Not evaluated yet');
		body.appendChild(status);

		if (def.actions.length > 0 || node.sub) {
			const actions = make('div', 'actions');
			def.actions.forEach((action) => {
				const btn = make('button', '', action.label);
				btn.addEventListener('click', () => {
					// An explicit action: the box is evaluated even while paused
					const res = graph.evaluate(node.id);
					if (res.value) action.run(res.value, node.params);
					else say('Nothing to export yet');
				});
				actions.appendChild(btn);
			});
			// A group box opens its inner graph
			if (node.sub) {
				const editBtn = make('button', '', 'Edit');
				editBtn.title = 'Open the inner graph of this group';
				editBtn.addEventListener('click', () => enterGroup(node));
				actions.appendChild(editBtn);
			}
			body.appendChild(actions);
		}

		box.appendChild(body);
		world.appendChild(box);
		enableDrag(node, header, box);
		views.set(node.id, { el: box, inPorts: ins.ports, outPorts: outs.ports, controls, previews, status, lastResult: null });
	}

	// ---------- Links ----------

	function clearPending() {
		pendingFrom = null;
		views.forEach((v) => v.outPorts.forEach((p) => p.classList.remove('pending')));
	}

	function onOutputClick(node, out, port) {
		say('');
		clearPending();
		pendingFrom = { id: node.id, out };
		port.classList.add('pending');
	}

	// Click on an input or parameter port: connect the pending output, or unlink when none is pending
	function onTargetClick(connectFrom, disconnect) {
		if (pendingFrom) {
			say(connectFrom(pendingFrom));
			clearPending();
		} else {
			disconnect();
		}
		update();
	}

	function onInputClick(node, slot) {
		onTargetClick(
			(from) => graph.connect(from.id, node.id, slot, from.out),
			() => graph.disconnect(node.id, slot)
		);
	}

	function onParamClick(node, key) {
		onTargetClick(
			(from) => graph.connectParam(from.id, node.id, key, from.out),
			() => graph.disconnectParam(node.id, key)
		);
	}

	function portCenter(port) {
		const r = port.getBoundingClientRect();
		const b = world.getBoundingClientRect(); // follows the scroll, so the offset stays correct
		return { x: r.left - b.left + r.width / 2, y: r.top - b.top + r.height / 2 };
	}

	// Make the world large enough for every box plus a margin: the board then shows scrollbars
	function fitWorld() {
		let width = 0;
		let height = 0;
		views.forEach((view, id) => {
			const node = graph.getNode(id);
			width = Math.max(width, node.x + view.el.offsetWidth);
			height = Math.max(height, node.y + view.el.offsetHeight);
		});
		world.style.minWidth = (width + WORLD_MARGIN) + 'px';
		world.style.minHeight = (height + WORLD_MARGIN) + 'px';
	}

	// One bezier curve between two port centers
	function drawCurve(a, b) {
		const dx = Math.max(40, Math.abs(b.x - a.x) / 2);
		const curve = document.createElementNS(SVG_NS, 'path'); // not named "path": that name is the group stack above
		curve.setAttribute('d', 'M' + a.x + ',' + a.y + ' C' + (a.x + dx) + ',' + a.y +
			' ' + (b.x - dx) + ',' + b.y + ' ' + b.x + ',' + b.y);
		curve.setAttribute('class', 'link');
		linksSvg.appendChild(curve);
	}

	function drawLinks() {
		fitWorld();
		while (linksSvg.firstChild) linksSvg.removeChild(linksSvg.firstChild);
		graph.allNodes().forEach((node) => {
			const view = views.get(node.id);
			node.inputs.forEach((link, slot) => {
				if (!link) return;
				drawCurve(portCenter(views.get(link.id).outPorts[link.out]), portCenter(view.inPorts[slot]));
			});
			view.controls.forEach((control, key) => {
				if (!has(node.paramLinks, key)) return;
				const link = node.paramLinks[key];
				drawCurve(portCenter(views.get(link.id).outPorts[link.out]), portCenter(control.port));
			});
		});
	}

	// ---------- Refresh: evaluate the graph once (cached) and redraw what changed ----------

	function drawPreview(canvas, image) {
		if (!image || !image.width || !image.height) { canvas.hidden = true; return; }
		// Limit the longest side, so tall images stay small too
		const scale = Math.min(1, PREVIEW_SIZE / Math.max(image.width, image.height));
		canvas.width = Math.max(1, Math.round(image.width * scale));
		canvas.height = Math.max(1, Math.round(image.height * scale));
		canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
		canvas.hidden = false;
	}

	// Status line of a result: the value itself for numbers and short texts (colors included),
	// a summary for long or multi-line texts, the size for images
	function describeValue(value) {
		if (typeof value === 'number') return String(value);
		if (typeof value === 'string') {
			if (value === '') return '(empty)';
			if (value.includes('\n')) {
				const lines = value.replace(/\n$/, '').split('\n').length;
				return lines + ' line(s), ' + value.length + ' chars';
			}
			return value.length > MAX_STATUS_TEXT
				? value.slice(0, MAX_STATUS_TEXT) + '... (' + value.length + ' chars)'
				: value;
		}
		return value.width + ' x ' + value.height + ' px';
	}

	// True when a box has several outputs and every one of them carries a plain value
	function hasValueOutputs(def) {
		return def.outputs.length > 1 && def.outputs.every((name) => NodeRegistry.portType(name) !== 'image');
	}

	// Status text of a box: "x1 = 1 | x2 = 2 | delta = 1" for multi-value boxes, the first output otherwise
	function describeResult(def, res) {
		const complete = res.values.length >= def.outputs.length &&
			def.outputs.every((name, i) => res.values[i] !== null && res.values[i] !== undefined);
		if (hasValueOutputs(def) && complete) {
			return def.outputs
				.map((name, i) => outputLabel(def, i) + ' = ' + describeValue(res.values[i]))
				.join(' | ');
		}
		return describeValue(res.value);
	}

	// Evaluate everything now. Called when playing, and by "Play once".
	function refresh() {
		board.classList.remove('stale'); // previews are up to date again
		// Inside a group, the root graph runs first: it hands the group input image
		// down to the inner graphs. Every result is cached, so this costs little.
		if (graph !== Engine) Engine.evaluateAll();
		const results = graph.evaluateAll(); // one pass: each box is evaluated at most once
		views.forEach((view, id) => {
			const res = results.get(id);
			if (res === view.lastResult) return; // cached result: nothing to redraw
			view.lastResult = res;
			const node = graph.getNode(id);
			syncControls(node, view, res);
			view.status.classList.toggle('error', Boolean(res.error));
			view.previews.forEach((canvas, i) => drawPreview(canvas, res.values[i]));
			if (res.value !== null) {
				view.status.textContent = describeResult(NodeRegistry.get(node.type), res);
			} else {
				view.status.textContent = res.error ? 'Error: ' + res.error : 'Waiting for input';
			}
		});
		drawLinks();
	}

	// Single entry point after any change to the graph.
	// Playing: evaluate. Paused: keep the last previews (dimmed) and only redraw the structure.
	function update() {
		if (playing) {
			refresh();
			return;
		}
		board.classList.add('stale');
		views.forEach((view, id) => syncControls(graph.getNode(id), view, null));
		drawLinks();
	}

	function removeNode(id) {
		const bitmaps = collectBitmaps([graph.getNode(id)]);
		graph.removeNode(id);
		views.get(id).el.remove();
		views.delete(id);
		clearPending();
		update();
		closeBitmaps(bitmaps); // release the images once nothing displays them
	}

	// Remove every box and every link of the displayed graph: the editor goes back to an empty board.
	// Inside a group, the Group Input and Group Output boxes are kept.
	// The run mode (Play / Pause) is left as it is.
	function clearGraph() {
		const nodes = graph.allNodes().filter((node) => !NodeRegistry.get(node.type).role);
		if (nodes.length === 0) { say('Nothing to clear'); return; }
		const where = path.length > 0 ? 'of this group' : 'of the graph';
		if (!window.confirm('Remove every box and link ' + where + '? This cannot be undone.')) return;
		ticket++; // a load request still reading its file must not land on the empty board
		graphId++; // images still being decoded for the old graph are discarded
		const bitmaps = collectBitmaps(nodes);
		// Removing the boxes one by one also drops every link that points to them
		nodes.forEach((node) => {
			graph.removeNode(node.id);
			views.get(node.id).el.remove();
			views.delete(node.id);
		});
		clearPending();
		spawned = 0; // new boxes cascade again from the top left corner
		update();
		if (views.size === 0) board.classList.remove('stale'); // nothing is left to be out of date
		closeBitmaps(bitmaps); // release the images once nothing displays them
		say('Graph cleared');
	}

	// ---------- Navigation between graphs ----------

	// Breadcrumb bar: Back button, then "Main graph > Group Nodes n3 > ..."
	// It is built here and sticks to the top of the board, so index.html does not need to change.
	const crumbs = make('div', 'crumbs');
	crumbs.style.position = 'sticky';
	crumbs.style.top = '0';
	crumbs.style.left = '0';
	crumbs.style.zIndex = '10';
	crumbs.style.display = 'flex';
	crumbs.style.flexWrap = 'wrap';
	crumbs.style.alignItems = 'center';
	crumbs.style.gap = '6px';
	crumbs.style.padding = '4px 8px';
	crumbs.style.background = 'rgba(30, 30, 30, 0.85)';
	crumbs.style.color = '#ddd';
	board.insertBefore(crumbs, board.firstChild);

	function renderCrumbs() {
		while (crumbs.firstChild) crumbs.removeChild(crumbs.firstChild);
		const back = make('button', '', '\u2190 Back');
		back.disabled = path.length === 0;
		back.addEventListener('click', () => goToLevel(path.length - 1));
		crumbs.appendChild(back);
		const names = ['Main graph'].concat(path.map((node) => NodeRegistry.get(node.type).label + ' ' + node.id));
		names.forEach((name, level) => {
			if (level > 0) crumbs.appendChild(make('span', '', '\u203a'));
			if (level === path.length) {
				crumbs.appendChild(make('strong', '', name)); // the graph being shown
			} else {
				const item = make('button', '', name);
				item.addEventListener('click', () => goToLevel(level));
				crumbs.appendChild(item);
			}
		});
	}

	// Replace the board content with the boxes of the current graph
	function showGraph() {
		views.forEach((v) => v.el.remove());
		views.clear();
		clearPending();
		spawned = 0;
		graph.allNodes().forEach((node) => buildView(node));
		renderCrumbs();
		board.scrollTop = 0;
		board.scrollLeft = 0;
		say('');
		update();
	}

	function enterGroup(node) {
		path.push(node);
		graph = node.sub;
		showGraph();
	}

	// Go back to the given level (0 = main graph)
	function goToLevel(level) {
		if (level < 0 || level >= path.length) return;
		path.length = level;
		graph = level === 0 ? Engine : path[level - 1].sub;
		showGraph();
	}

	// ---------- Save / load (the work is done by save.js and load.js) ----------

	// Always saves the whole project (root graph and groups), wherever the user is
	async function saveGraph() {
		try {
			await ProjectSave.save(Engine, embedBox.checked);
			say('Graph saved');
		} catch (e) {
			say('Unable to save the graph');
		}
	}

	async function loadGraphFile(file) {
		if (!file) return;
		const myTicket = ++ticket;
		let data;
		try {
			data = await ProjectLoad.readFile(file);
		} catch (e) {
			say(e.message);
			return;
		}
		if (myTicket !== ticket) return; // a more recent load request (or a Clear) supersedes this one
		const previous = collectBitmaps(Engine.allNodes()); // groups included
		const result = ProjectLoad.replaceGraph(data); // validates everything first
		if (result.error) { say(result.error); return; }
		const id = ++graphId;
		// A loaded file always replaces the main graph: go back to it
		path.length = 0;
		graph = Engine;
		showGraph();
		closeBitmaps(previous); // the old graph is gone: release its images
		const failed = await ProjectLoad.restoreImages(result.images, decodeImage, () => id === graphId);
		if (id !== graphId) return; // another graph replaced this one meanwhile
		update();
		say(failed ? failed + ' embedded image(s) could not be restored' : 'Graph loaded');
	}

	document.getElementById('save-btn').addEventListener('click', saveGraph);
	document.getElementById('load-btn').addEventListener('click', () => loadInput.click());
	document.getElementById('clear-btn').addEventListener('click', clearGraph);
	loadInput.addEventListener('change', () => {
		const file = loadInput.files[0];
		loadInput.value = ''; // allows loading the same file twice in a row
		loadGraphFile(file);
	});

	// ---------- Run mode: Pause (deferred) or Play (real time) ----------

	// The button shows the action to take; the label next to it shows the current state
	function showMode() {
		playBtn.textContent = playing ? 'Pause' : 'Play';
		modeLabel.textContent = playing ? 'Live' : 'Paused';
		modeLabel.classList.toggle('live', playing);
		onceBtn.disabled = playing; // nothing to do once: everything is already live
	}

	function setPlaying(value) {
		playing = value;
		showMode();
		if (playing) refresh(); // back to real time: bring every preview up to date
	}

	playBtn.addEventListener('click', () => setPlaying(!playing));
	onceBtn.addEventListener('click', refresh); // evaluate once and stay paused
	showMode();

	// ---------- Palette ----------

	// Boxes are grouped by category (collapsible sections) and filtered by a search field.
	// The search field is created here, so index.html does not need to change.
	// Boxes with a "role" (Group Input / Group Output) are never listed: the engine creates them with each group.
	const CATEGORY_ORDER = ['source', 'transform', 'filter', 'maths', 'inputs', 'groups', 'output']; // display order of known categories
	const CATEGORY_TITLES = { source: 'Sources', transform: 'Transforms', filter: 'Filters', maths: 'Maths', inputs: 'Inputs', groups: 'Groups', output: 'Outputs' };

	// Add a box to the displayed graph. The engine refuses it when a limit is reached
	// (group depth, number of boxes): the reason is then shown instead of thrown.
	function createNode(type) {
		const offset = (spawned % 8) * 30;
		let node;
		try {
			node = graph.addNode(type, 20 + offset, 20 + offset);
		} catch (e) {
			say(e.message);
			return;
		}
		spawned++;
		say('');
		buildView(node);
		update();
	}

	// Readable title for a category; unknown categories get a capitalized name
	function categoryTitle(category) {
		return CATEGORY_TITLES[category] || category.charAt(0).toUpperCase() + category.slice(1);
	}

	// Group the registered definitions by category, known categories first, boxes sorted by label
	function groupByCategory() {
		const groups = new Map();
		CATEGORY_ORDER.forEach((category) => groups.set(category, []));
		NodeRegistry.all().forEach((def) => {
			if (def.role) return; // created by the engine, never by hand
			if (!groups.has(def.category)) groups.set(def.category, []);
			groups.get(def.category).push(def);
		});
		groups.forEach((defs) => defs.sort((a, b) => a.label.localeCompare(b.label)));
		return groups;
	}

	// Build one collapsible section; returns what the search needs to show or hide it
	function buildPaletteSection(category, defs) {
		const section = make('details');
		section.open = true;
		const summary = make('summary', '', categoryTitle(category) + ' (' + defs.length + ')');
		summary.style.cursor = 'pointer';
		summary.style.fontWeight = 'bold';
		summary.style.marginBottom = '4px';
		section.appendChild(summary);
		section.style.marginBottom = '8px';
		const items = defs.map((def) => {
			const btn = make('button', '', '+ ' + def.label);
			btn.style.display = 'block';
			btn.style.width = '100%';
			btn.style.marginBottom = '4px';
			btn.addEventListener('click', () => createNode(def.type));
			section.appendChild(btn);
			// The search matches both the label and the technical type
			return { btn, text: (def.label + ' ' + def.type).toLowerCase() };
		});
		return { section, items };
	}

	// Show only the matching boxes; sections without any match are hidden
	function filterPalette(sections, query) {
		const q = query.trim().toLowerCase();
		sections.forEach(({ section, items }) => {
			let matches = 0;
			items.forEach(({ btn, text }) => {
				const visible = q === '' || text.indexOf(q) !== -1;
				btn.style.display = visible ? 'block' : 'none';
				if (visible) matches++;
			});
			section.style.display = matches > 0 ? '' : 'none';
			if (q !== '' && matches > 0) section.open = true; // reveal the matches
		});
	}

	function buildPalette() {
		const search = make('input', 'palette-search');
		search.type = 'search';
		search.placeholder = 'Search a box...';
		search.setAttribute('aria-label', 'Search a box');
		search.style.width = '100%';
		search.style.boxSizing = 'border-box';
		search.style.marginBottom = '8px';
		palette.parentNode.insertBefore(search, palette);

		const sections = [];
		groupByCategory().forEach((defs, category) => {
			if (defs.length === 0) return; // skip empty known categories
			const built = buildPaletteSection(category, defs);
			palette.appendChild(built.section);
			sections.push(built);
		});

		search.addEventListener('input', () => filterPalette(sections, search.value));
		search.addEventListener('keydown', (e) => {
			if (e.key === 'Escape') { search.value = ''; filterPalette(sections, ''); }
		});
	}

	buildPalette();
	renderCrumbs();

	// Click on the empty board cancels a pending link
	board.addEventListener('click', (e) => {
		if (e.target === board || e.target === world) { clearPending(); say(''); }
	});

	window.addEventListener('resize', () => requestFrame(false));
})();
// [EOF]
