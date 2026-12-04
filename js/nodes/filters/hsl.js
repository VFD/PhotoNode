/**
 * HSL node: hue shift, saturation and lightness adjustment.
 * Requires js/core/colorspace.js to be loaded first.
 */
(function () {
  'use strict';

  NodeRegistry.register({
    type: 'hsl',
    label: 'HSL',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      hue: { kind: 'range', label: 'Hue shift (deg)', default: 0, min: -180, max: 180 },
      saturation: { kind: 'range', label: 'Saturation (%)', default: 0, min: -100, max: 100 },
      lightness: { kind: 'range', label: 'Lightness (%)', default: 0, min: -100, max: 100 }
    },
    process: function (inputs, p) {
      return ColorSpace.adjust(inputs[0], 'hsl', p.hue, p.saturation, p.lightness);
    }
  });
})();
// [EOF]
