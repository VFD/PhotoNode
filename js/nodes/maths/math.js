/**
 * Math node: combines two numbers with a chosen operation.
 * A and B both have a parameter port, so each one can be fed by a Number box
 * or by another Math box. The output type is "number".
 */
(function () {
  'use strict';

  // Operations by name. Each one takes two finite numbers and returns a number.
  const OPERATIONS = {
    add: (a, b) => a + b,
    subtract: (a, b) => a - b,
    multiply: (a, b) => a * b,
    // Division by zero returns 0 instead of Infinity or NaN, so the result is always usable
    divide: (a, b) => (b === 0 ? 0 : a / b),
    // A negative base with a fractional exponent gives NaN, and 0 ** negative gives Infinity:
    // both are caught by the finite check in process()
    power: (a, b) => Math.pow(a, b),
    min: (a, b) => Math.min(a, b),
    max: (a, b) => Math.max(a, b)
  };

  // Bounds applied to the inputs (1e6 * 1e6 = 1e12 stays finite)
  const LIMIT = 1000000;

  NodeRegistry.register({
    type: 'math',
    label: 'Math',
    category: 'maths',
    inputs: [],
    outputs: ['number'],
    params: {
      a: { kind: 'number', label: 'a', default: 0, min: -LIMIT, max: LIMIT, step: 0.01 },
      operation: { kind: 'select', label: 'Operation', default: 'add', options: Object.keys(OPERATIONS) },
      b: { kind: 'number', label: 'b', default: 0, min: -LIMIT, max: LIMIT, step: 0.01 }
    },
    // A value box returns the plain value instead of a canvas
    process: function (inputs, p) {
      const operation = OPERATIONS[p.operation];
      if (!operation) throw new Error('Unknown operation: ' + p.operation);

      const result = operation(p.a, p.b);
      // Overflow, Infinity and NaN (e.g. power) are replaced by 0
      if (!Number.isFinite(result)) return 0;

      // Round to 6 decimals so that 0.1 + 0.2 shows 0.3 instead of 0.30000000000000004
      return Number(result.toFixed(6));
    }
  });
})();
// [EOF]

