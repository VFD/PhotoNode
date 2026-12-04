// js/nodes/flip.js - flip box: mirror the image horizontally, vertically or both
(function () {
'use strict';

// Mode -> scale factors applied on each axis (-1 mirrors the axis)
const MODES = {
  Horizontal: [-1, 1],
  Vertical: [1, -1],
  Both: [-1, -1]
};

NodeRegistry.register({
  type: 'flip',
  label: 'Flip',
  category: 'transform',
  inputs: ['image'],
  outputs: ['image'],
  params: {
    mode: { kind: 'select', label: 'Mode', default: 'Horizontal', options: Object.keys(MODES) }
  },
  process([img], p) {
    // Unknown value (e.g. hand-edited file): fall back to Horizontal
    const [sx, sy] = MODES[p.mode] || MODES.Horizontal;

    const out = new OffscreenCanvas(img.width, img.height);
    const ctx = out.getContext('2d');

    // Move the origin to the far edge of each mirrored axis, then flip the axis
    ctx.translate(sx < 0 ? img.width : 0, sy < 0 ? img.height : 0);
    ctx.scale(sx, sy);
    ctx.drawImage(img, 0, 0);
    return out;
  }
});
})();
// [EOF]
