
// js/nodes/filters/levels.js - Levels: input black/white points, gamma, output black/white points
// Requires js/core/pixels.js (PixelOps) to be loaded first.
(function () {
  'use strict';

  const clamp01 = (t) => Math.min(1, Math.max(0, t));

  /**
   * Build the 256-entry lookup table.
   * t   = clamp((v - inBlack) / (inWhite - inBlack))
   * out = outBlack + t^(1 / gamma) * (outWhite - outBlack)
   * A gamma above 1 brightens the midtones (same convention as most photo editors).
   */
  function buildLut(p) {
    const inBlack = Number(p.inBlack);
    // Keep at least 1 level between the input points to avoid a division by zero
    const inWhite = Math.max(Number(p.inWhite), inBlack + 1);
    const outBlack = Number(p.outBlack);
    const outWhite = Number(p.outWhite);
    const invGamma = 1 / Math.max(Number(p.gamma), 0.01);

    // makeLut stores into a Uint8ClampedArray, which rounds and clamps to 0..255
    return PixelOps.makeLut((v) => {
      const t = clamp01((v - inBlack) / (inWhite - inBlack));
      return outBlack + Math.pow(t, invGamma) * (outWhite - outBlack);
    });
  }

  NodeRegistry.register({
    type: 'levels',
    label: 'Levels',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      inBlack: { kind: 'range', label: 'Input black', default: 0, min: 0, max: 254 },
      inWhite: { kind: 'range', label: 'Input white', default: 255, min: 1, max: 255 },
      gamma: { kind: 'range', label: 'Gamma', default: 1, min: 0.1, max: 3, step: 0.01 },
      outBlack: { kind: 'range', label: 'Output black', default: 0, min: 0, max: 255 },
      outWhite: { kind: 'range', label: 'Output white', default: 255, min: 0, max: 255 }
    },
    process([img], p) {
      // applyLut returns a new canvas and leaves the input untouched
      return PixelOps.applyLut(img, buildLut(p));
    }
  });
})();
// [EOF]
