/**
 * Gradient map node: replaces each pixel by a color picked from a
 * three-stop gradient (shadows -> midtones -> highlights), using the
 * pixel luminance as the position on the gradient.
 * The alpha channel is never modified.
 */
(function () {
  'use strict';

  // Fallback colors if a color param does not look like "#rrggbb".
  const FALLBACK = [0, 0, 0];

  // Parse "#rrggbb" or "#rgb" into [r, g, b] (0..255).
  function parseHex(value) {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value).trim());
    if (!m) return FALLBACK;
    let hex = m[1];
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    const n = parseInt(hex, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  // Linear mix of two RGB triplets, u in 0..1.
  function mix(a, b, u) {
    return [
      a[0] + (b[0] - a[0]) * u,
      a[1] + (b[1] - a[1]) * u,
      a[2] + (b[2] - a[2]) * u
    ];
  }

  // Build a 256-entry lookup table (one RGB triplet per luminance level).
  function buildLut(shadows, midtones, highlights, midpointPercent) {
    // Keep the midpoint strictly inside (0, 1) to avoid a division by zero.
    const mid = Math.max(0.01, Math.min(0.99, midpointPercent / 100));
    const lut = new Array(256);
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      lut[i] = t <= mid
        ? mix(shadows, midtones, t / mid)
        : mix(midtones, highlights, (t - mid) / (1 - mid));
    }
    return lut;
  }

  NodeRegistry.register({
    type: 'gradient-map',
    label: 'Gradient map',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      shadows: { kind: 'color', label: 'Shadows', default: '#101030' },
      midtones: { kind: 'color', label: 'Midtones', default: '#c03030' },
      highlights: { kind: 'color', label: 'Highlights', default: '#fff0b0' },
      midpoint: { kind: 'range', label: 'Midpoint (%)', default: 50, min: 1, max: 99 }
    },
    process: function (inputs, p) {
      const img = inputs[0];
      const width = img.width;
      const height = img.height;
      const lut = buildLut(
        parseHex(p.shadows), parseHex(p.midtones), parseHex(p.highlights), p.midpoint
      );

      const out = new OffscreenCanvas(width, height);
      const ctx = out.getContext('2d');
      ctx.drawImage(img, 0, 0);

      const imageData = ctx.getImageData(0, 0, width, height);
      const px = imageData.data;
      for (let i = 0; i < px.length; i += 4) {
        // Rec. 709 luminance, rounded to a LUT index.
        const y = Math.round(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]);
        const c = lut[y];
        // Uint8ClampedArray rounds and clamps; alpha (i + 3) is left untouched.
        px[i] = c[0];
        px[i + 1] = c[1];
        px[i + 2] = c[2];
      }
      ctx.putImageData(imageData, 0, 0);
      return out;
    }
  });
})();
// [EOF]
