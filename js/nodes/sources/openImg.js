// js/nodes/sources/openImg.js - source box: loads an image file chosen by the user
// and exposes the image, its width and height (in pixels), its ratio and its EXIF data (JSON text).
(function () {
	'use strict';

	NodeRegistry.register({
		type: 'load',
		label: 'Load image',
		category: 'source',
		inputs: [],
		// A port named 'number' is a number port, 'text' a text port; outputLabels sets the displayed names
		outputs: ['image', 'number', 'number', 'number', 'text'],
		outputLabels: ['image', 'Width', 'Height', 'ratio', 'EXIF (JSON)'],
		params: {
			// The editor stores the decoded ImageBitmap in this param
			image: { kind: 'file', label: 'File', default: null }
		},
		// Must return exactly one value per output: [image, width, height, ratio, exif]
		process(_inputs, params) {
			const img = params.image;
			if (!img) return [null, null, null, null, null]; // no file chosen yet: no value on any output
			const ratio = img.width > img.height ? img.width / img.height : img.height / img.width;
			return [img, img.width, img.height, ratio, Exif.of(img)];
		}
	});
})();
// [EOF]
