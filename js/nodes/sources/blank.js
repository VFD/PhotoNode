// Node "Blank image": creates an empty image with a solid color or a transparent background.
// Size comes from a paper preset (ISO A, US Letter/Legal/Tabloid) or from custom width/height.
(function () {
  'use strict';

  const MAX_SIDE = 8192;        // hard limit per side, keeps memory use reasonable
  const MM_PER_INCH = 25.4;
  const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

  // Paper sizes in millimeters, portrait orientation (width x height)
  const PAPER_MM = {
    'A2': [420, 594],
    'A3': [297, 420],
    'A4': [210, 297],
    'A5': [148, 210],
    'A6': [105, 148],
    'US Letter': [215.9, 279.4],
    'US Legal': [215.9, 355.6],
    'US Tabloid': [279.4, 431.8]
  };

  const CUSTOM = 'Custom';

  function clampSide(value) {
    return Math.min(MAX_SIDE, Math.max(1, Math.round(value)));
  }

  // Compute the pixel size from the parameters (pure function, no DOM involved)
  function computeSize(params) {
    const paper = PAPER_MM[params.format];
    if (!paper) {
      return { width: clampSide(params.width), height: clampSide(params.height) };
    }
    const dpi = Number(params.dpi) || 150;
    let w = (paper[0] / MM_PER_INCH) * dpi;
    let h = (paper[1] / MM_PER_INCH) * dpi;
    if (params.orientation === 'Landscape') { const t = w; w = h; h = t; }
    return { width: clampSide(w), height: clampSide(h) };
  }

  NodeRegistry.register({
    type: 'blank',
    label: 'Blank image',
    category: 'source',
    inputs: [],
    outputs: ['image'],
    params: {
      format: {
        kind: 'select', label: 'Format', default: 'A4',
        options: [CUSTOM].concat(Object.keys(PAPER_MM))
      },
      orientation: {
        kind: 'select', label: 'Orientation (presets)', default: 'Portrait',
        options: ['Portrait', 'Landscape']
      },
      dpi: {
        kind: 'select', label: 'Resolution (dpi, presets)', default: '150',
        options: ['72', '96', '150', '300']
      },
      width: {
        kind: 'number', label: 'Width (px, Custom)', default: 800, min: 1, max: MAX_SIDE
      },
      height: {
        kind: 'number', label: 'Height (px, Custom)', default: 600, min: 1, max: MAX_SIDE
      },
      background: {
        kind: 'select', label: 'Background', default: 'Color',
        options: ['Color', 'Transparent']
      },
      color: { kind: 'color', label: 'Color', default: '#ffffff' }
    },
    process: function (inputs, params) {
      const size = computeSize(params);
      const canvas = new OffscreenCanvas(size.width, size.height);
      if (params.background !== 'Transparent') {
        const ctx = canvas.getContext('2d');
        // Never trust the stored value: fall back to white on anything unexpected
        ctx.fillStyle = COLOR_PATTERN.test(params.color) ? params.color : '#ffffff';
        ctx.fillRect(0, 0, size.width, size.height);
      }
      return canvas; // a fresh canvas is fully transparent by default
    }
  });
})();
// [EOF]
