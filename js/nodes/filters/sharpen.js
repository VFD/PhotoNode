// js/nodes/filters/sharpen.js - sharpen box: 3x3 Laplacian "cross" kernel scaled by an amount
// Requires js/core/convolution.js (Convolution) to be loaded first.
(function () {
  'use strict';

  NodeRegistry.register({
    type: 'sharpen',
    label: 'Sharpen',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      // 0 % = identical image, 100 % = classic sharpen, 300 % = very aggressive
      amount: { kind: 'range', label: 'Amount %', default: 100, min: 0, max: 300 }
    },
    process([img], p) {
      // Number() guards against a non-numeric value slipping through
      const a = Number(p.amount) / 100;
      // The kernel sums to 1, so the overall brightness is preserved:
      // identity + a * (4 * center - 4 neighbours)
      const kernel = [
         0,    -a,        0,
        -a, 1 + 4 * a,   -a,
         0,    -a,        0
      ];
      return Convolution.apply(img, kernel, 3);
    }
  });
})();
// [EOF]
