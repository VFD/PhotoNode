
// js/nodes/filters/brightness.js - Brightness: exposure in stops (EV), applied in linear light.
// +1 EV doubles the light, -1 EV halves it. 0 leaves the image unchanged.
(function () {
    'use strict';

    // sRGB transfer functions (input and output in the 0..1 range)
    const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const linearToSrgb = (l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055);

    /**
     * Build the 256-entry lookup table for a given exposure.
     * PixelOps.makeLut stores into a Uint8ClampedArray, which rounds and clamps to 0..255.
     */
    function buildLut(exposure) {
        const gain = Math.pow(2, exposure);
        return PixelOps.makeLut((v) => 255 * linearToSrgb(srgbToLinear(v / 255) * gain));
    }

    NodeRegistry.register({
        type: 'brightness',
        label: 'Brightness',
        category: 'filter',
        inputs: ['image'],
        outputs: ['image'],
        params: {
            exposure: { kind: 'range', label: 'Exposure (EV)', default: 0, min: -5, max: 5, step: 0.01 }
        },
        process([img], p) {
            // Number() guards against a non-numeric value slipping through
            return PixelOps.applyLut(img, buildLut(Number(p.exposure)));
        }
    });
})();
// [EOF]
