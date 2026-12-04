
// js/nodes/threshold.js - turns the image into pure black and white.
// A pixel becomes white when its luminance is >= the threshold, black otherwise.
(function () {
  'use strict';

  NodeRegistry.register({
    type: 'threshold',
    label: 'Threshold',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      threshold: { kind: 'range', label: 'Threshold', default: 128, min: 0, max: 255, step: 1 }
    },
    process([img], p) {
      const limit = Number(p.threshold);
      return PixelOps.map(img, (d) => {
        for (let i = 0; i < d.length; i += 4) {
          const value = PixelOps.luminance(d[i], d[i + 1], d[i + 2]) >= limit ? 255 : 0;
          d[i] = d[i + 1] = d[i + 2] = value; // alpha (d[i + 3]) is left as is
        }
      });
    }
  });
})();
// [EOF]
