/**
 * Math node: combines two numbers with a chosen operation.
 * A and B both have a parameter port, so each one can be fed by a Number box
 * or by another Math box. The output type is "number".
 */
(function () {
  'use strict';

  // Operations by name. Each one takes two finite numbers and returns a number.
  const OPERATIONS = {
	exp: (x) => Math.exp(x),
	expm1: (x) => Math.expm1(x),
	log: (x) => Math.log(x),
	log1p: (x) => Math.log1p(x),
	log10: (x) => Math.log10(x),
	log2: (x) => Math.log2(x)
  };

  // Bounds applied to the inputs (1e6 * 1e6 = 1e12 stays finite)
  const LIMIT = 1000000;

  NodeRegistry.register({
    type: 'logExp',
    label: 'Log & Exp',
    category: 'maths',
    inputs: [],
    outputs: ['number'],
    params: {
      x: { kind: 'number', label: 'x', default: 0, min: -LIMIT, max: LIMIT, step: 0.01 },
      operation: { kind: 'select', label: 'Operation', default: 'exp', options: Object.keys(OPERATIONS) },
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

