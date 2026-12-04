
// js/nodes/invert.js - inverts the colors (negative). Alpha is preserved.
(function () {
  'use strict';

  // The table does not depend on any parameter, so it is built once
  const LUT = PixelOps.makeLut((v) => 255 - v);

  NodeRegistry.register({
    type: 'invert',
    label: 'Invert',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {},
    process([img]) {
      return PixelOps.applyLut(img, LUT);
    }
  });
})();
// [EOF]
