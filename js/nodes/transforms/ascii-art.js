
/**
 * ASCII art node: converts an image into text made of printable ASCII characters only
 * (codes 32 to 126). The grid size (columns x rows) is chosen by the user.
 * Outputs: "image" (the text drawn in a monospace font) and "text" (the raw text,
 * one line per row, ready for a text export box).
 * Requires the "text" port type in registry.js.
 */
(function () {
    'use strict';

    // Density ramps, from the lightest ink (space) to the heaviest
    const RAMPS = {
        simple: ' .:-=+*#%@',
        detailed: ' .\'`^",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$'
    };
    const MAX_DIMENSION = 16384;
    const MAX_PIXELS = 40000000; // same ceiling as the other nodes
    const FONT_FAMILY = 'Consolas, "Courier New", monospace';

    const clamp = (value, min, max) => Math.min(max, Math.max(min, Math.round(value)));

    /**
     * Shrink the image to cols x rows by halving it step by step.
     * Halving first gives a real average of the pixels, where a single big
     * drawImage would skip most of them (aliasing).
     */
    function shrink(img, cols, rows) {
        let source = img;
        let width = img.width;
        let height = img.height;
        while (width > cols * 2 || height > rows * 2) {
            width = Math.max(cols, Math.ceil(width / 2));
            height = Math.max(rows, Math.ceil(height / 2));
            const step = new OffscreenCanvas(width, height);
            const stepCtx = step.getContext('2d');
            stepCtx.imageSmoothingQuality = 'high';
            stepCtx.drawImage(source, 0, 0, width, height);
            source = step;
        }
        const small = new OffscreenCanvas(cols, rows);
        const ctx = small.getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(source, 0, 0, cols, rows);
        return ctx.getImageData(0, 0, cols, rows).data;
    }

    /**
     * Build the text rows. Ink density of a pixel:
     * - light on dark: brightness (bright pixel = heavy character)
     * - dark on light: 1 - brightness (dark pixel = heavy character)
     * A transparent pixel always gives a blank, whatever the mode.
     */
    function buildRows(data, cols, rows, ramp, lightOnDark) {
        const lines = [];
        for (let y = 0; y < rows; y++) {
            let line = '';
            for (let x = 0; x < cols; x++) {
                const i = (y * cols + x) * 4;
                const brightness = PixelOps.luminance(data[i], data[i + 1], data[i + 2]) / 255;
                const density = (lightOnDark ? brightness : 1 - brightness) * (data[i + 3] / 255);
                line += ramp[Math.min(ramp.length - 1, Math.floor(density * ramp.length))];
            }
            lines.push(line);
        }
        return lines;
    }

    // Draw the rows in a monospace font and return the canvas
    function drawRows(lines, fontSize, lightOnDark) {
        const font = fontSize + 'px ' + FONT_FAMILY;
        // Measure one glyph on a scratch canvas to size the output before creating it
        const probe = new OffscreenCanvas(1, 1).getContext('2d');
        probe.font = font;
        const cellWidth = probe.measureText('M').width;
        const cellHeight = Math.round(fontSize * 1.15);
        const width = Math.ceil(lines[0].length * cellWidth);
        const height = lines.length * cellHeight;
        if (width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS) {
            throw new Error('ASCII art: output would be too large, lower the font size or the grid');
        }
        const out = new OffscreenCanvas(width, height);
        const ctx = out.getContext('2d');
        ctx.fillStyle = lightOnDark ? '#000000' : '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = lightOnDark ? '#ffffff' : '#000000';
        ctx.font = font;
        ctx.textBaseline = 'top';
        // One fillText per row keeps the columns aligned
        lines.forEach((line, row) => ctx.fillText(line, 0, row * cellHeight));
        return out;
    }

    NodeRegistry.register({
        type: 'ascii-art',
        label: 'ASCII art',
        category: 'transform',
        inputs: ['image'],
        // Port names are port types in this project: an image and a text
        outputs: ['image', 'text'],
        params: {
            columns: { kind: 'range', label: 'Columns', default: 80, min: 1, max: 300, step: 1 },
            rows: { kind: 'range', label: 'Rows', default: 40, min: 1, max: 200, step: 1 },
            charset: { kind: 'select', label: 'Character set', default: 'simple', options: Object.keys(RAMPS) },
            mode: { kind: 'select', label: 'Mode', default: 'light on dark', options: ['light on dark', 'dark on light'] },
            fontSize: { kind: 'range', label: 'Font size (px)', default: 12, min: 6, max: 24, step: 1 }
        },
        // Returns one value per output: [image, text]
        process: function (inputs, p) {
            const cols = clamp(p.columns, 1, 300);
            const rows = clamp(p.rows, 1, 200);
            const lightOnDark = p.mode === 'light on dark';
            const ramp = RAMPS[p.charset] || RAMPS.simple;
            const lines = buildRows(shrink(inputs[0], cols, rows), cols, rows, ramp, lightOnDark);
            const image = drawRows(lines, clamp(p.fontSize, 6, 24), lightOnDark);
            return [image, lines.join('\n') + '\n'];
        }
    });
})();
// [EOF]
