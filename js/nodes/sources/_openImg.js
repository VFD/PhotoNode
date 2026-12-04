// js/nodes/sources/openImg.js - source box: loads an image file chosen by the user
// and exposes the image together with its width and height (in pixels).
(function () {
	'use strict';

	NodeRegistry.register({
		type: 'load',
		label: 'Load image',
		category: 'source',
		inputs: [],
		// A port named 'number' is a number port; outputLabels sets the displayed names
		outputs: ['image', 'number', 'number', 'number'],
		outputLabels: ['image', 'Width', 'Height', 'ratio'],
		params: {
			// The editor stores the decoded ImageBitmap in this param
			image: { kind: 'file', label: 'File', default: null }
		},
		// Must return exactly one value per output: [image, width, height]
		process(_inputs, params) {
			const img = params.image;
			const ratio = img.width > img.height ? img.width / img.height : img.height / img.width;
			if (!img) return [null, null, null]; // no file chosen yet: no value on any output
			return [img, img.width, img.height, ratio];
		}
	});
})();
// [EOF]
