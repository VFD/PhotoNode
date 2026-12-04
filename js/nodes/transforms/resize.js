
// js/nodes/resize.js - transform box: scales the image to a fixed size
(function () {
  'use strict';

  NodeRegistry.register({
    type: 'resize',
    label: 'Resize',
    category: 'transform',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      width:  { kind: 'number', label: 'Width (px)',  default: 400, min: 1, max: 8192 },
      height: { kind: 'number', label: 'Height (px)', default: 300, min: 1, max: 8192 }
    },
    process([img], { width, height }) {
      const out = new OffscreenCanvas(Math.round(width), Math.round(height));
      out.getContext('2d').drawImage(img, 0, 0, out.width, out.height);
      return out;
    }
  });
})();
// [EOF]
