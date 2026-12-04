/**
 * Border node: enlarges the image by adding a border of a chosen color and size.
 * Border opacity 0 gives a fully transparent border.
 * No dependency on other modules besides NodeRegistry.
 */
(function () {
  'use strict';

  // Keep the output within the canvas size limit used by the other nodes.
  const MAX_DIMENSION = 16384;

  // Parse '#rgb' or '#rrggbb' into [r, g, b]. Falls back to black if invalid.
  function parseHexColor(value) {
    const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value).trim());
    if (!match) return [0, 0, 0];
    let hex = match[1];
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16)
    ];
  }

  NodeRegistry.register({
    type: 'border',
    label: 'Border',
    category: 'transform',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      size: { kind: 'range', label: 'Border size (px)', default: 20, min: 0, max: 500 },
      color: { kind: 'color', label: 'Border color', default: '#ffffff' },
      opacity: { kind: 'range', label: 'Border opacity (%)', default: 100, min: 0, max: 100 }
    },
    process: function (inputs, p) {
      const img = inputs[0];
      const size = Math.max(0, Math.round(p.size));
      const width = img.width + 2 * size;
      const height = img.height + 2 * size;
      if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
        throw new Error('Border: output would exceed ' + MAX_DIMENSION + ' px');
      }

      const out = new OffscreenCanvas(width, height);
      const ctx = out.getContext('2d');

      // The border is the background; the source image is drawn on top, centered.
      const alpha = Math.max(0, Math.min(1, p.opacity / 100));
      if (alpha > 0 && size > 0) {
        const rgb = parseHexColor(p.color);
        ctx.fillStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + alpha + ')';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(img, size, size);
      return out;
    }
  });
})();
// [EOF]
