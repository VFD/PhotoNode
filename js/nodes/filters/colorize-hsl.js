/**
 * Colorize (HSL) node: every pixel keeps its Lightness but takes a fixed hue and saturation.
 * Requires js/core/colorspace.js to be loaded first.
 */
(function () {
  'use strict';

  NodeRegistry.register({
    type: 'colorize-hsl',
    label: 'Colorize HSL',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      hue: { kind: 'range', label: 'Hue (deg)', default: 30, min: 0, max: 360 },
      saturation: { kind: 'range', label: 'Saturation (%)', default: 50, min: 0, max: 100 },
      lightness: { kind: 'range', label: 'Lightness (%)', default: 0, min: -100, max: 100 }
    },
    process: function (inputs, p) {
      return ColorSpace.colorize(inputs[0], 'hsl', p.hue, p.saturation, p.lightness);
    }
  });
})();
// [EOF]
