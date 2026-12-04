
/**
 * Gaussian blur node (separable: one horizontal pass, then one vertical pass).
 * Colors are weighted by alpha (premultiplied) so transparent pixels
 * do not darken the edges of opaque areas.
 * Edges of the image are handled by clamping coordinates.
 */
(function () {
  'use strict';

  // Build a normalized 1D Gaussian kernel covering +/- 3 sigma.
  function buildKernel(sigma) {
    const radius = Math.ceil(sigma * 3);
    const kernel = new Float32Array(2 * radius + 1);
    let sum = 0;
    for (let i = 0; i < kernel.length; i++) {
      const x = i - radius;
      kernel[i] = Math.exp(-(x * x) / (2 * sigma * sigma));
      sum += kernel[i];
    }
    for (let i = 0; i < kernel.length; i++) kernel[i] /= sum;
    return { kernel, radius };
  }

  // One 1D pass over a 4-channel float buffer (horizontal or vertical).
  function blurPass(src, dst, width, height, kernel, radius, horizontal) {
    const along = horizontal ? width : height;       // Length of one line
    const across = horizontal ? height : width;      // Number of lines
    const step = horizontal ? 4 : width * 4;         // Offset between samples of a line
    const lineStep = horizontal ? width * 4 : 4;     // Offset between lines

    for (let line = 0; line < across; line++) {
      const base = line * lineStep;
      for (let pos = 0; pos < along; pos++) {
        let r = 0, g = 0, b = 0, a = 0;
        for (let j = -radius; j <= radius; j++) {
          const p = Math.min(along - 1, Math.max(0, pos + j)); // Clamp at the edges
          const idx = base + p * step;
          const w = kernel[j + radius];
          r += src[idx] * w;
          g += src[idx + 1] * w;
          b += src[idx + 2] * w;
          a += src[idx + 3] * w;
        }
        const o = base + pos * step;
        dst[o] = r;
        dst[o + 1] = g;
        dst[o + 2] = b;
        dst[o + 3] = a;
      }
    }
  }

  function gaussianBlur(img, sigma) {
    const width = img.width;
    const height = img.height;
    const out = new OffscreenCanvas(width, height);
    const ctx = out.getContext('2d');
    ctx.drawImage(img, 0, 0);

    const imageData = ctx.getImageData(0, 0, width, height);
    const px = imageData.data;

    // Premultiply: color channels are scaled by alpha (0..1).
    const bufA = new Float32Array(px.length);
    const bufB = new Float32Array(px.length);
    for (let i = 0; i < px.length; i += 4) {
      const a = px[i + 3] / 255;
      bufA[i] = px[i] * a;
      bufA[i + 1] = px[i + 1] * a;
      bufA[i + 2] = px[i + 2] * a;
      bufA[i + 3] = px[i + 3];
    }

    const { kernel, radius } = buildKernel(sigma);
    blurPass(bufA, bufB, width, height, kernel, radius, true);
    blurPass(bufB, bufA, width, height, kernel, radius, false);

    // Un-premultiply; Uint8ClampedArray rounds and clamps on write.
    for (let i = 0; i < px.length; i += 4) {
      const alpha = bufA[i + 3];
      const k = alpha > 0 ? 255 / alpha : 0;
      px[i] = bufA[i] * k;
      px[i + 1] = bufA[i + 1] * k;
      px[i + 2] = bufA[i + 2] * k;
      px[i + 3] = alpha;
    }
    ctx.putImageData(imageData, 0, 0);
    return out;
  }

  NodeRegistry.register({
    type: 'gaussian-blur',
    label: 'Gaussian blur',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      sigma: { kind: 'range', label: 'Sigma (px)', default: 2, min: 0.1, max: 30, step: 0.1 }
    },
    process: function (inputs, p) {
      return gaussianBlur(inputs[0], p.sigma);
    }
  });
})();
// [EOF]
