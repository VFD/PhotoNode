/**
 * Chroma key node: makes pixels close to a key hue transparent.
 * Requires js/core/colorspace.js to be loaded first.
 *
 * A pixel is keyed out only if ALL of these hold:
 *   - its saturation is at least minSaturation (grays are never keyed),
 *   - its value is at least minValue (near-black pixels are never keyed),
 *   - its hue is within `tolerance` degrees of the key hue.
 * Between `tolerance` and `tolerance + softness` degrees, the alpha ramps
 * linearly from 0 back to its original value, which softens the edges.
 */
(function () {
  'use strict';

  // Shortest distance between two hues on the circle, in degrees (0..180).
  function hueDistance(a, b) {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
  }

  NodeRegistry.register({
    type: 'chromakey',
    label: 'Chroma key',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      hue: { kind: 'range', label: 'Key hue (deg)', default: 120, min: 0, max: 360 },
      tolerance: { kind: 'range', label: 'Tolerance (deg)', default: 40, min: 0, max: 180 },
      softness: { kind: 'range', label: 'Softness (deg)', default: 20, min: 0, max: 90 },
      minSaturation: { kind: 'range', label: 'Min saturation (%)', default: 25, min: 0, max: 100 },
      minValue: { kind: 'range', label: 'Min value (%)', default: 15, min: 0, max: 100 }
    },
    process: function (inputs, p) {
      const img = inputs[0];
      const width = img.width;
      const height = img.height;
      const out = new OffscreenCanvas(width, height);
      const ctx = out.getContext('2d');
      ctx.drawImage(img, 0, 0);

      const imageData = ctx.getImageData(0, 0, width, height);
      const px = imageData.data;
      const minSat = p.minSaturation / 100;
      const minVal = p.minValue / 100;

      for (let i = 0; i < px.length; i += 4) {
        const hsv = ColorSpace.rgbToHsv(px[i], px[i + 1], px[i + 2]);
        // Grays and near-black pixels have no reliable hue: keep them.
        if (hsv[1] < minSat || hsv[2] < minVal) continue;

        const dist = hueDistance(hsv[0], p.hue);
        if (dist >= p.tolerance + p.softness) continue;

        // 0 inside the tolerance, ramping up to 1 across the softness band.
        const keep = dist <= p.tolerance ? 0 : (dist - p.tolerance) / p.softness;
        // Only the alpha channel changes; RGB is left untouched.
        px[i + 3] = px[i + 3] * keep;
      }
      ctx.putImageData(imageData, 0, 0);
      return out;
    }
  });
})();
// [EOF]
