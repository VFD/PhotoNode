// js/nodes/channels.js - split an image into R, G, B channels and merge them back.
// A channel is a grayscale image, so it works with every other box (filter, resize, export).
(function () {
  'use strict';

  // Read the pixels of an image, scaled to width x height
  function readPixels(img, width, height) {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height);
  }

  // Build an opaque canvas from ImageData
  function toCanvas(imageData) {
    const canvas = new OffscreenCanvas(imageData.width, imageData.height);
    canvas.getContext('2d').putImageData(imageData, 0, 0);
    return canvas;
  }

  NodeRegistry.register({
    type: 'split-rgb',
    label: 'Split RGB',
    category: 'transform',
    inputs: ['image'],
    outputs: ['R', 'G', 'B'],
    params: {},
    // Returns one grayscale image per output, in the order of "outputs"
    process([img]) {
      const src = readPixels(img, img.width, img.height);
      const outs = [0, 1, 2].map(() => new ImageData(src.width, src.height));
      for (let i = 0; i < src.data.length; i += 4) {
        for (let c = 0; c < 3; c++) {
          const v = src.data[i + c];
          const d = outs[c].data;
          d[i] = v;
          d[i + 1] = v;
          d[i + 2] = v;
          d[i + 3] = 255;
        }
      }
      return outs.map(toCanvas);
    }
  });

  NodeRegistry.register({
    type: 'merge-rgb',
    label: 'Merge RGB',
    category: 'transform',
    inputs: ['R', 'G', 'B'],
    outputs: ['image'],
    params: {},
    // Each input provides its red value as the channel (a grayscale image is the expected case).
    // The size of the R input is the reference: the others are scaled to it.
    process([r, g, b]) {
      const w = r.width;
      const h = r.height;
      const rd = readPixels(r, w, h).data;
      const gd = readPixels(g, w, h).data;
      const bd = readPixels(b, w, h).data;
      const out = new ImageData(w, h);
      for (let i = 0; i < out.data.length; i += 4) {
        out.data[i] = rd[i];
        out.data[i + 1] = gd[i];
        out.data[i + 2] = bd[i];
        out.data[i + 3] = 255;
      }
      return toCanvas(out);
    }
  });
})();
// [EOF]
