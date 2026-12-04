
// js/nodes/filter.js - filter box: blur, brightness, contrast, grayscale via ctx.filter
(function () {
  'use strict';

  NodeRegistry.register({
    type: 'filter',
    label: 'Basic Filters',
    category: 'filter',
    inputs: ['image'],
    outputs: ['image'],
    params: {
      blur:       { kind: 'range', label: 'Blur (px)',      default: 0,   min: 0, max: 20 },
      brightness: { kind: 'range', label: 'Brightness %',   default: 100, min: 0, max: 200 },
      contrast:   { kind: 'range', label: 'Contrast %',     default: 100, min: 0, max: 200 },
      grayscale:  { kind: 'range', label: 'Grayscale %',    default: 0,   min: 0, max: 100 }
    },
    process([img], p) {
      const out = new OffscreenCanvas(img.width, img.height);
      const ctx = out.getContext('2d');
      // Values are coerced to numbers, so the filter string cannot carry injected content
      ctx.filter = 'blur(' + Number(p.blur) + 'px) brightness(' + Number(p.brightness) +
        '%) contrast(' + Number(p.contrast) + '%) grayscale(' + Number(p.grayscale) + '%)';
      ctx.drawImage(img, 0, 0);
      return out;
    }
  });
})();
// [EOF]
