// js/nodes/posterize.js - reduces each channel to a limited number of levels.
(function () {
  'use strict';

  NodeRegistry.register({
    type: 'posterize',
    label: 'Posterize',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      levels: { kind: 'range', label: 'Levels', default: 4, min: 2, max: 32, step: 1 }
    },
    process([img], p) {
      const steps = Math.max(2, Math.round(Number(p.levels))) - 1; // number of intervals
      // Snap each value to the nearest of (steps + 1) evenly spaced levels
      const lut = PixelOps.makeLut((v) => Math.round(Math.round((v / 255) * steps) * (255 / steps)));
      return PixelOps.applyLut(img, lut);
    }
  });
})();
// [EOF]
