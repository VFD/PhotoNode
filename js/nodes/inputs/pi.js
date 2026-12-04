/**
 * Number node: generates a constant number that can feed any numeric parameter.
 * The output type is "number", so it only connects to number or range parameters.
 */
(function () {
  'use strict';
  NodeRegistry.register({
    type: 'pi',
    label: 'PI',
    category: 'inputs',
    inputs: [],
    outputs: ['number'],
    params: {
      // linkable: false -> no link port on this field (a Number box feeding itself is useless)
      value: { kind: 'number', label: 'Value', default: Math.PI, min: Math.PI, max: Math.PI, step: 0.01, linkable: false }
    },
    // A value box returns the plain value instead of a canvas
    process: function (inputs, p) {
      return p.value;
    }
  });
})();
// [EOF]
