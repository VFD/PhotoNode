
// js/core/convolution.js - shared square-kernel convolution (used by Sharpen, later Custom kernel)
// Requires PixelOps (pixels.js), which must be loaded first.
(function () {
  'use strict';

  // Largest kernel side accepted: keeps the cost per pixel bounded (81 taps)
  const MAX_SIZE = 9;

  /**
   * For each coordinate 0..length-1 and each kernel offset, precompute the clamped
   * source coordinate multiplied by `stride`. Clamping once here keeps Math.min/Math.max
   * out of the per-pixel loop (the border pixel is repeated).
   */
  function buildOffsets(length, size, half, stride) {
    const table = new Int32Array(length * size);
    for (let p = 0; p < length; p++) {
      for (let k = 0; k < size; k++) {
        const s = Math.min(length - 1, Math.max(0, p + k - half));
        table[p * size + k] = s * stride;
      }
    }
    return table;
  }

  /**
   * Convolve an image with a square kernel.
   * - img: any drawable source with width/height (ImageBitmap, OffscreenCanvas)
   * - kernel: array of size*size finite numbers, row-major
   * - size: odd integer, 1..MAX_SIZE
   * - factor / bias: result = sum * factor + bias (applied to R, G, B only)
   * Edges are handled by clamping coordinates (the border pixel is repeated).
   * The alpha channel is copied unchanged, like every other pixel box.
   * Returns a new OffscreenCanvas; the input is never modified.
   */
  function apply(img, kernel, size, factor, bias) {
    if (!Number.isInteger(size) || size < 1 || size > MAX_SIZE || size % 2 === 0) {
      throw new Error('Kernel size must be an odd integer between 1 and ' + MAX_SIZE);
    }
    if (!Array.isArray(kernel) || kernel.length !== size * size || !kernel.every((v) => Number.isFinite(v))) {
      throw new Error('Kernel must contain ' + (size * size) + ' finite numbers');
    }
    const scale = Number.isFinite(factor) ? factor : 1;
    const shift = Number.isFinite(bias) ? bias : 0;
    const w = img.width;
    const h = img.height;
    const half = (size - 1) / 2;
    const taps = Float64Array.from(kernel);
    const colOffsets = buildOffsets(w, size, half, 4); // byte offset of a source column
    const rowOffsets = buildOffsets(h, size, half, w * 4); // byte offset of a source row

    return PixelOps.map(img, (d) => {
      // The result is written into d, so the original bytes are read from a copy.
      const src = d.slice();
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let r = 0;
          let g = 0;
          let b = 0;
          for (let ky = 0; ky < size; ky++) {
            const rowBase = rowOffsets[y * size + ky];
            const tapBase = ky * size;
            for (let kx = 0; kx < size; kx++) {
              const i = rowBase + colOffsets[x * size + kx];
              const k = taps[tapBase + kx];
              r += src[i] * k;
              g += src[i + 1] * k;
              b += src[i + 2] * k;
            }
          }
          const o = (y * w + x) * 4;
          // Uint8ClampedArray rounds and clamps to 0..255 on write; alpha (o + 3) is untouched.
          d[o] = r * scale + shift;
          d[o + 1] = g * scale + shift;
          d[o + 2] = b * scale + shift;
        }
      }
    });
  }

  window.Convolution = { MAX_SIZE, apply };
})();
// [EOF]
