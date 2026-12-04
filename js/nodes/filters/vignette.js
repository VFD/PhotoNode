// Vignette node: darkens (or lightens) the edges of an image.
// Pixel-wise operation: no neighbor access, alpha is never modified.
(function () {
  'use strict';

  // Tiny gap that keeps the smoothstep denominator non-zero when softness is 0
  var EPSILON = 1e-6;

  // Smoothstep: 0 below edge0, 1 above edge1, smooth S-curve in between
  function smoothstep(edge0, edge1, x) {
    var t = (x - edge0) / (edge1 - edge0);
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t * t * (3 - 2 * t);
  }

  NodeRegistry.register({
    type: 'vignette',
    label: 'Vignette',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      // Positive = darken edges, negative = lighten edges
      strength: { kind: 'range', label: 'Strength (%)', default: 50, min: -100, max: 100 },
      // Normalized distance (0 = center, 100 = corners) where the effect starts
      radius: { kind: 'range', label: 'Radius (%)', default: 50, min: 0, max: 100 },
      // Width of the transition between the untouched center and the full effect
      softness: { kind: 'range', label: 'Softness (%)', default: 50, min: 0, max: 100 }
    },
    process: function (inputs, p) {
      var img = inputs[0];
      var w = img.width;
      var h = img.height;

      var out = new OffscreenCanvas(w, h);
      var ctx = out.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);

      var amount = p.strength / 100;
      if (amount === 0) return out; // Nothing to do

      var imageData = ctx.getImageData(0, 0, w, h);
      var data = imageData.data;

      // Effect starts at "inner" and reaches full strength at "outer"
      var inner = p.radius / 100;
      var outer = inner + (p.softness / 100) * (1 - inner);
      if (outer - inner < EPSILON) outer = inner + EPSILON;

      var lighten = amount < 0;
      var weight = Math.abs(amount);

      // Elliptical distance: 0 at the center, 1 at the corners, whatever the aspect ratio
      var halfW = w / 2;
      var halfH = h / 2;
      var norm = Math.SQRT2;

      for (var y = 0; y < h; y++) {
        var ny = (y + 0.5 - halfH) / halfH;
        var ny2 = ny * ny;
        for (var x = 0; x < w; x++) {
          var nx = (x + 0.5 - halfW) / halfW;
          var d = Math.sqrt(nx * nx + ny2) / norm;
          var k = weight * smoothstep(inner, outer, d); // 0..1 effect intensity
          if (k === 0) continue;

          var i = (y * w + x) * 4;
          for (var c = 0; c < 3; c++) {
            var v = data[i + c];
            // Darken: scale toward black. Lighten: blend toward white.
            data[i + c] = lighten ? v + (255 - v) * k : v * (1 - k);
          }
          // data[i + 3] (alpha) is intentionally left untouched
        }
      }

      ctx.putImageData(imageData, 0, 0);
      return out;
    }
  });
})();
// [EOF]
