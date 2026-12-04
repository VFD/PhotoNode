/**
 * Quadratic node: solves a * x^2 + b * x + c = 0.
 * The three outputs are numbers, in this order: x1, x2, delta.
 * x1 <= x2 whatever the sign of a. When there is no real solution
 * (delta < 0, or a = 0 so the equation is not quadratic), x1 and x2 are NaN.
 * delta is always returned.
 */
(function () {
  'use strict';

  // Bounds applied to the parameters (1e6 * 1e6 * 4 stays finite)
  const LIMIT = 1000000;

  // Round to 6 decimals to hide floating point noise; NaN stays NaN
  const round = (value) => Number(value.toFixed(6));

  NodeRegistry.register({
    type: 'quadratic',
    label: 'Quadratic',
    category: 'maths',
    inputs: [],
    // Port names define the port type: they must be "number" to carry a number
    outputs: ['number', 'number', 'number'],
    // Displayed names of the outputs (used by the editor for ports and status)
    outputLabels: ['x1', 'x2', 'delta'],
    params: {
      a: { kind: 'number', label: 'a', default: 1, min: -LIMIT, max: LIMIT, step: 0.01 },
      b: { kind: 'number', label: 'b', default: -3, min: -LIMIT, max: LIMIT, step: 0.01 },
      c: { kind: 'number', label: 'c', default: 2, min: -LIMIT, max: LIMIT, step: 0.01 }
    },
    // Returns one value per output: [x1, x2, delta]
    process: function (inputs, p) {
      const delta = p.b * p.b - 4 * p.a * p.c;
      let x1 = NaN;
      let x2 = NaN;

      // No real solution when a = 0 (not quadratic) or delta < 0
      if (p.a !== 0 && delta >= 0) {
        const root = Math.sqrt(delta);
        const r1 = (-p.b - root) / (2 * p.a);
        const r2 = (-p.b + root) / (2 * p.a);
        // Sort the roots so that x1 <= x2 even when a is negative
        x1 = Math.min(r1, r2);
        x2 = Math.max(r1, r2);
      }

      return [round(x1), round(x2), round(delta)];
    }
  });
})();
// [EOF]
