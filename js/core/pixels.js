
// js/core/pixels.js - shared pixel loops used by the pixel-based nodes (DRY).
// Must be loaded after registry.js and before convolution.js, colorspace.js and the node files.
const PixelOps = (function () {
  'use strict';

  // Same ceiling as the editor image loader (CWE-400: unbounded memory use).
  const MAX_PIXELS = 40000000;

  /**
   * Copy an image into a new canvas, let fn edit its RGBA bytes in place,
   * and return the new canvas. The source image is never modified.
   * fn receives a Uint8ClampedArray laid out as [r, g, b, a, r, g, b, a, ...].
   */
  function map(img, fn) {
    const width = img.width;
    const height = img.height;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
      throw new Error('PixelOps: the image has no pixels');
    }
    if (width * height > MAX_PIXELS) {
      throw new Error('PixelOps: image too large (' + width + 'x' + height + ', max ' + MAX_PIXELS + ' pixels)');
    }
    const out = new OffscreenCanvas(width, height);
    // willReadFrequently keeps the canvas on the CPU, which is faster for getImageData/putImageData.
    const ctx = out.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, width, height);
    fn(imageData.data);
    ctx.putImageData(imageData, 0, 0);
    return out;
  }

  /**
   * Apply a 256-entry lookup table to the R, G and B channels (alpha untouched).
   * Building the table once is much cheaper than computing each pixel.
   */
  function applyLut(img, lut) {
    return map(img, (d) => {
      for (let i = 0; i < d.length; i += 4) {
        d[i] = lut[d[i]];
        d[i + 1] = lut[d[i + 1]];
        d[i + 2] = lut[d[i + 2]];
      }
    });
  }

  /** Build a 256-entry lookup table from a function value (0-255) -> value (0-255). */
  function makeLut(fn) {
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) lut[v] = fn(v);
    return lut;
  }

  /** Perceived brightness (Rec. 601 weights), 0-255. */
  const luminance = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

  return { MAX_PIXELS, map, applyLut, makeLut, luminance };
})();
// [EOF]
