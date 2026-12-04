/**
 * Pixelate node: replaces each square block of pixels by its average color.
 * Colors are averaged weighted by alpha, so transparent pixels do not
 * darken the block. Edge blocks may be smaller than the block size.
 * Self-contained: no dependency on other modules.
 */
(function () {
  'use strict';

  NodeRegistry.register({
    type: 'pixelate',
    label: 'Pixelate',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      size: { kind: 'range', label: 'Block size (px)', default: 8, min: 1, max: 256, step: 1 }
    },
    process: function (inputs, p) {
      const img = inputs[0];
      const width = img.width;
      const height = img.height;
      // Block size must be a whole number of pixels, at least 1.
      const size = Math.max(1, Math.round(p.size));

      const out = new OffscreenCanvas(width, height);
      const ctx = out.getContext('2d');
      ctx.drawImage(img, 0, 0);
      if (size === 1) return out; // Nothing to average.

      const imageData = ctx.getImageData(0, 0, width, height);
      const px = imageData.data;

      for (let by = 0; by < height; by += size) {
        const y1 = Math.min(by + size, height);
        for (let bx = 0; bx < width; bx += size) {
          const x1 = Math.min(bx + size, width);

          // First pass: alpha-weighted sums over the block.
          let r = 0, g = 0, b = 0, aSum = 0;
          for (let y = by; y < y1; y++) {
            for (let x = bx; x < x1; x++) {
              const i = (y * width + x) * 4;
              const a = px[i + 3];
              r += px[i] * a;
              g += px[i + 1] * a;
              b += px[i + 2] * a;
              aSum += a;
            }
          }
          const count = (y1 - by) * (x1 - bx);
          // Fully transparent block: colors are irrelevant, keep black.
          const avgR = aSum > 0 ? r / aSum : 0;
          const avgG = aSum > 0 ? g / aSum : 0;
          const avgB = aSum > 0 ? b / aSum : 0;
          const avgA = aSum / count;

          // Second pass: fill the block (Uint8ClampedArray rounds the values).
          for (let y = by; y < y1; y++) {
            for (let x = bx; x < x1; x++) {
              const i = (y * width + x) * 4;
              px[i] = avgR;
              px[i + 1] = avgG;
              px[i + 2] = avgB;
              px[i + 3] = avgA;
            }
          }
        }
      }
      ctx.putImageData(imageData, 0, 0);
      return out;
    }
  });
})();
// [EOF]
