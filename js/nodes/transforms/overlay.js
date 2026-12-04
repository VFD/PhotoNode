// js/nodes/overlay.js - overlay box: stacks two images, centered, with adjustable opacity
(function () {
'use strict';

NodeRegistry.register({
	type: 'overlay',
	label: 'Overlay',
	category: 'transform',
	inputs: ['bottom', 'top'], // slot 0 = base (bottom), slot 1 = overlay (top)
	outputs: ['image'],
	params: {
		opacity: { kind: 'range', label: 'Overlay opacity %', default: 50, min: 0, max: 100 }
	},
	process([base, top], p) {
		// Output size = largest width and largest height among both images.
		// A portrait image on a landscape one therefore gives a canvas that fits both.
		const width = Math.max(base.width, top.width);
		const height = Math.max(base.height, top.height);

		// A new OffscreenCanvas is fully transparent: uncovered areas stay transparent
		const out = new OffscreenCanvas(width, height);
		const ctx = out.getContext('2d');

		// Centered placement; rounded to whole pixels to avoid blurry resampling
		const place = (img, alpha) => {
			ctx.globalAlpha = alpha;
			ctx.drawImage(
				img,
				Math.round((width - img.width) / 2),
				Math.round((height - img.height) / 2)
			);
		};

		place(base, 1);
		place(top, Number(p.opacity) / 100);
		ctx.globalAlpha = 1;
		return out;
	}
});
})();
// [EOF]
