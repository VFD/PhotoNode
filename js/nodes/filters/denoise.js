// js/nodes/filters/denoise.js - Denoise: median filter with a strength mix.
// Median of each (2r+1) x (2r+1) window, computed per R, G, B channel; alpha untouched.
(function () {
  'use strict';
  /**
   * Apply a median filter to an image.
   * - radius: integer, window side = 2 * radius + 1
   * - mix: 0..1, 0 = original pixel, 1 = full median
   * Edges are handled by clamping coordinates (the border pixel is repeated).
   * Returns a new OffscreenCanvas; the input is never modified.
   */
  function median(img, radius, mix) {
    const w = img.width;
    const h = img.height;
    const out = new OffscreenCanvas(w, h);
    const ctx = out.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const src = ctx.getImageData(0, 0, w, h).data;
    const dstData = ctx.createImageData(w, h);
    const dst = dstData.data;
    const side = 2 * radius + 1;
    const count = side * side;
    const mid = (count - 1) >> 1; // count is odd, so this is the exact middle
    // One reusable window per channel
    const windows = [new Uint8Array(count), new Uint8Array(count), new Uint8Array(count)];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let n = 0;
        for (let ky = -radius; ky <= radius; ky++) {
          const sy = Math.min(h - 1, Math.max(0, y + ky));
          for (let kx = -radius; kx <= radius; kx++) {
            const sx = Math.min(w - 1, Math.max(0, x + kx));
            const i = (sy * w + sx) * 4;
            windows[0][n] = src[i];
            windows[1][n] = src[i + 1];
            windows[2][n] = src[i + 2];
            n++;
          }
        }
        const o = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          // Typed array sort() is numeric
          const m = windows[c].sort()[mid];
          // Uint8ClampedArray rounds and clamps on write
          dst[o + c] = src[o + c] + (m - src[o + c]) * mix;
        }
        dst[o + 3] = src[o + 3]; // alpha untouched
      }
    }
    ctx.putImageData(dstData, 0, 0);
    return out;
  }
  NodeRegistry.register({
    type: 'denoise',
    label: 'Denoise',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      // 1 = 3x3 window, 2 = 5x5, 3 = 7x7 (cost grows with the square of the side)
      radius: { kind: 'range', label: 'Radius (px)', default: 1, min: 1, max: 3, step: 1 },
      // 0 % = identical image, 100 % = full median
      amount: { kind: 'range', label: 'Strength %', default: 100, min: 0, max: 100 }
    },
    process([img], p) {
      const radius = Math.min(3, Math.max(1, Math.round(Number(p.radius))));
      const mix = Math.min(1, Math.max(0, Number(p.amount) / 100));
      return median(img, radius, mix);
    }
  });
})();
// [EOF]
