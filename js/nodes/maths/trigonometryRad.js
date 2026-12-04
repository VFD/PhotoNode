/**
 * Trigonometry node:
 * X can be fed by a Number box
 * or by another Math box. The output type is "number".
 */
(function () {
  'use strict';

  // Operations by name. Each one takes two finite numbers and returns a number.
  const OPERATIONS = {
    sin: (x) => Math.sin(x),
    cos: (x) => Math.cos(x),
    tan: (x) => Math.tan(x),
    asin: (x) => Math.asin(x),
    acos: (x) => Math.acos(x),
    atan: (x) => Math.atan(x),
    sinh: (x) => Math.sinh(x),
    cosh: (x) => Math.cosh(x),
    tanh: (x) => Math.tanh(x),
    asinh: (x) => Math.asinh(x),
    acosh: (x) => Math.acosh(x),
    atanh: (x) => Math.atanh(x),
    sec: (x) => 1 / Math.cos(x),
    csc: (x) => 1 / Math.sin(x),
    cot: (x) => 1 / Math.tan(x),
    sech: (x) => 1 / Math.cosh(x),
    csch: (x) => 1 / Math.sinh(x),
    coth: (x) => Math.cosh(x) / Math.sinh(x),
    asech: (x) => Math.log((1 + Math.sqrt(1 - x * x)) / x),
    acsch: (x) => Math.log( Math.sign(x) * Math.sqrt(x * x + 1) / x + 1 / x ),
    acoth: (x) => Math.log((x + 1) / (x - 1)) / 2
  };

  // Bounds applied to the inputs (1e6 * 1e6 = 1e12 stays finite)
  const LIMIT = 1000000;

  NodeRegistry.register({
    type: 'trigonometryRad',
    label: 'Trigonometry (rad)',
    category: 'maths',
    inputs: [],
    outputs: ['number'],
    params: {
      x: { kind: 'number', label: 'x', default: 0, min: -LIMIT, max: LIMIT, step: 0.01 },
      operation: { kind: 'select', label: 'Operation', default: 'sin', options: Object.keys(OPERATIONS) },
    },
    // A value box returns the plain value instead of a canvas
    process: function (inputs, p) {
      const operation = OPERATIONS[p.operation];
      if (!operation) throw new Error('Unknown operation: ' + p.operation);

      const result = operation(p.x);
      // Overflow, Infinity and NaN (e.g. power) are replaced by 0
      if (!Number.isFinite(result)) return 0;

      // Round to 6 decimals so that 0.1 + 0.2 shows 0.3 instead of 0.30000000000000004
      return Number(result.toFixed(6));
    }
  });
})();
// [EOF]

