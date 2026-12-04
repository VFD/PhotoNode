/**
 * Color node: generates a color (#rrggbb) that can feed any color parameter.
 * The color picker gives the base color. The R, G and B parameters are optional
 * overrides: -1 means "use the picker", any value from 0 to 255 (typed or
 * received through a number link) replaces that component only.
 * The output type is "color", so it only connects to color parameters.
 */
(function () {
    'use strict';

    // Sentinel meaning "this component is not overridden"
    const FROM_PICKER = -1;

    // Clamp to 0-255 and round, so a linked value (for instance from Math) is always valid
    function toByte(value) {
        const n = Math.round(Number(value));
        return Number.isFinite(n) ? Math.min(255, Math.max(0, n)) : 0;
    }

    // One byte -> two hexadecimal digits
    const hex2 = (value) => toByte(value).toString(16).padStart(2, '0');

    // "#rrggbb" -> byte at the given component index (0 = red, 1 = green, 2 = blue)
    function pickerByte(color, index) {
        return parseInt(String(color).slice(1 + index * 2, 3 + index * 2), 16);
    }

    // Override when it is a valid byte (0-255), otherwise the picker component
    function resolve(override, color, index) {
        const n = Number(override);
        return Number.isFinite(n) && n >= 0 ? toByte(n) : toByte(pickerByte(color, index));
    }

    NodeRegistry.register({
        type: 'color',
        label: 'Color',
        category: 'inputs',
        inputs: [],
        outputs: ['color'],
        params: {
            // linkable: false -> no link port on the picker (a Color box feeding itself is useless)
            color: { kind: 'color', label: 'Color', default: '#ff0000', linkable: false },
            r: { kind: 'range', label: 'R (-1 = picker)', min: -1, max: 255, step: 1, default: FROM_PICKER },
            g: { kind: 'range', label: 'G (-1 = picker)', min: -1, max: 255, step: 1, default: FROM_PICKER },
            b: { kind: 'range', label: 'B (-1 = picker)', min: -1, max: 255, step: 1, default: FROM_PICKER }
        },

        // A value box returns the plain value instead of a canvas
        process: function (inputs, p) {
            return '#' +
                hex2(resolve(p.r, p.color, 0)) +
                hex2(resolve(p.g, p.color, 1)) +
                hex2(resolve(p.b, p.color, 2));
        }
    });
})();
// [EOF]
