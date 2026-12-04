// js/nodes/edge.js - edge detection box (8-neighbor Laplacian), built on Convolution.apply
// Requires js/core/convolution.js to be loaded BEFORE this file.
(function () {
'use strict';

// Laplacian kernel: the sum of all weights is 0, so flat areas become black
const KERNEL = [
-1, -1, -1,
-1,  8, -1,
-1, -1, -1
];

NodeRegistry.register({
type: 'edge',
label: 'Edge detect',
category: 'filter',
inputs: ['image'],
outputs: ['image'],
params: {
// Used as the "factor" of the convolution: higher values reveal weaker edges
strength: { kind: 'range', label: 'Strength', default: 1, min: 1, max: 10, step: 1 }
},
process([img], p) {
// size 3, factor = strength, bias 0; alpha is copied unchanged by Convolution.apply
return Convolution.apply(img, KERNEL, 3, Number(p.strength), 0);
}
});
})();
// [EOF]
