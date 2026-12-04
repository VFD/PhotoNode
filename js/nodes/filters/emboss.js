// js/nodes/emboss.js - emboss box: directional 3x3 relief via Convolution.apply
// Requires js/core/convolution.js to be loaded before this file.
(function () {
'use strict';

// Light directions, clockwise from the top, in 45-degree steps.
// Each entry is the (dx, dy) offset of the pixel that faces the light.
const DIRECTIONS = [
[0, -1], [1, -1], [1, 0], [1, 1],
[0, 1], [-1, 1], [-1, 0], [-1, -1]
];

// Mid-gray: flat areas become neutral gray, relief goes lighter or darker
const BIAS = 128;

/**
* Build the 3x3 kernel (row-major) for one light direction.
* Neighbors on the light side get negative weights, the opposite side positive ones.
* Axis directions use Sobel-like weights (the middle line counts double),
* diagonal directions use the classic emboss weights (corners count double).
* The center is 0, so the sum of the weights is 0 and flat areas stay at BIAS.
*/
function buildKernel(dx, dy) {
const kernel = [];
for (let ny = -1; ny <= 1; ny++) {
for (let nx = -1; nx <= 1; nx++) {
const isDiagonal = dx !== 0 && dy !== 0;
// Offset of the neighbor perpendicular to the light axis (axis directions only)
const perpendicular = dx === 0 ? nx : ny;
const factor = isDiagonal ? 1 : 2 - Math.abs(perpendicular);
const weight = -(nx * dx + ny * dy) * factor;
kernel.push(weight === 0 ? 0 : weight); // avoids -0
}
}
return kernel;
}

// Kernels are computed once at load time, not for every evaluation
const KERNELS = DIRECTIONS.map(([dx, dy]) => buildKernel(dx, dy));

NodeRegistry.register({
type: 'emboss',
label: 'Emboss',
category: 'filter',
inputs: ['image'],
outputs: ['image'],
params: {
angle: { kind: 'range', label: 'Light from (0 = top, clockwise)', default: 315, min: 0, max: 315, step: 45 },
depth: { kind: 'range', label: 'Depth', default: 1, min: 1, max: 10, step: 1 }
},
process([img], p) {
// Snap to the nearest 45-degree step, whatever value was typed or imported
const index = ((Math.round(Number(p.angle) / 45) % 8) + 8) % 8;
const depth = Number(p.depth);
// Factor scales the relief; the kernel itself stays integer
return Convolution.apply(img, KERNELS[index], 3, depth / 2, BIAS);
}
});
})();
// [EOF]
