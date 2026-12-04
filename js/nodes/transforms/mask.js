/**
 * Mask node: blends two images through a grayscale mask.
 *   input 1 = background, input 2 = top, input 3 = mask.
 * Where the mask is white the top image shows, where it is black the
 * background shows, gray values blend the two.
 * Output size = max widths x max heights of the three inputs, every input
 * centered (same rule as Overlay). Outside the mask image the mask is
 * black, so the background shows there.
 */
(function () {
  'use strict';

  // Draw src centered on a w x h canvas (optionally over an opaque fill)
  // and return the raw RGBA pixels.
  function readCentered(src, w, h, fill) {
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(src, Math.round((w - src.width) / 2), Math.round((h - src.height) / 2));
    return ctx.getImageData(0, 0, w, h).data;
  }

  NodeRegistry.register({
    type: 'mask',
    label: 'Mask',
    category: 'transform',
    inputs: ['background', 'foreground', 'mask'],
    outputs: ['image'],
    params: {},
    process: function (inputs) {
      const [bgImg, topImg, maskImg] = inputs;
      const w = Math.max(bgImg.width, topImg.width, maskImg.width);
      const h = Math.max(bgImg.height, topImg.height, maskImg.height);

      const bg = readCentered(bgImg, w, h);
      const top = readCentered(topImg, w, h);
      // Drawn over opaque black: transparency and uncovered areas count as 0.
      const mask = readCentered(maskImg, w, h, '#000');

      const out = new OffscreenCanvas(w, h);
      const ctx = out.getContext('2d');
      const result = ctx.createImageData(w, h);
      const px = result.data;

      for (let i = 0; i < px.length; i += 4) {
        // Rec. 709 luminance of the mask, 0..1.
        const m = (0.2126 * mask[i] + 0.7152 * mask[i + 1] + 0.0722 * mask[i + 2]) / 255;
        const aBg = bg[i + 3] / 255 * (1 - m);
        const aTop = top[i + 3] / 255 * m;
        const a = aBg + aTop;
        if (a > 0) {
          // Blend in premultiplied space so transparent pixels do not bleed color.
          px[i] = (bg[i] * aBg + top[i] * aTop) / a;
          px[i + 1] = (bg[i + 1] * aBg + top[i + 1] * aTop) / a;
          px[i + 2] = (bg[i + 2] * aBg + top[i + 2] * aTop) / a;
        }
        px[i + 3] = a * 255;
      }
      ctx.putImageData(result, 0, 0);
      return out;
    }
  });
})();
// [EOF]
