
// js/nodes/rotate.js - rotate box: free angle, clockwise, canvas grows to fit the result
(function () {
'use strict';

// Tolerance so that exact quarter turns do not gain a spurious extra pixel
// (cos(90 deg) is 6e-17 in floating point, not 0)
const EPSILON = 1e-6;

NodeRegistry.register({
  type: 'rotate',
  label: 'Rotate',
  category: 'transform',
  inputs: ['image'],
  outputs: ['image'],
  params: {
    angle: { kind: 'range', label: 'Angle (deg)', default: 90, min: -180, max: 180, step: 1 }
  },
  process([img], p) {
    const rad = (Number(p.angle) * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));

    // Bounding box of the rotated rectangle: the whole image stays visible
    const width = Math.max(1, Math.ceil(img.width * cos + img.height * sin - EPSILON));
    const height = Math.max(1, Math.ceil(img.width * sin + img.height * cos - EPSILON));

    const out = new OffscreenCanvas(width, height);
    const ctx = out.getContext('2d');

    // Rotate around the center of the output; uncovered corners stay transparent
    ctx.translate(width / 2, height / 2);
    ctx.rotate(rad); // positive angle = clockwise
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    return out;
  }
});
})();
// [EOF]
