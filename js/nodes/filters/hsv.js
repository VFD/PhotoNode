
/**
 * HSV node: hue shift, saturation and value adjustment.
 * Requires js/core/colorspace.js to be loaded first.
 */
(function () {
  'use strict';

  NodeRegistry.register({
    type: 'hsv',
    label: 'HSV',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      hue: { kind: 'range', label: 'Hue shift (deg)', default: 0, min: -180, max: 180 },
      saturation: { kind: 'range', label: 'Saturation (%)', default: 0, min: -100, max: 100 },
      value: { kind: 'range', label: 'Value (%)', default: 0, min: -100, max: 100 }
    },
    process: function (inputs, p) {
      return ColorSpace.adjust(inputs[0], 'hsv', p.hue, p.saturation, p.value);
    }
  });
})();
// [EOF]
