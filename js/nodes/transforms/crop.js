// js/nodes/crop.js - crop box: top-left position (x, y) plus width and height in pixels
(function () {
'use strict';

// Upper bound shared by all params; also the default size, meaning "up to the image edge"
const MAX_SIZE = 16384;

NodeRegistry.register({
type: 'crop',
label: 'Crop',
category: 'transform',
inputs: ['image'],
outputs: ['image'],
params: {
x: { kind: 'number', label: 'X (px)', default: 0, min: 0, max: MAX_SIZE },
y: { kind: 'number', label: 'Y (px)', default: 0, min: 0, max: MAX_SIZE },
width: { kind: 'number', label: 'Width (px)', default: MAX_SIZE, min: 1, max: MAX_SIZE },
height: { kind: 'number', label: 'Height (px)', default: MAX_SIZE, min: 1, max: MAX_SIZE }
},
process([img], p) {
// Keep the origin inside the image so at least 1 pixel always remains
const x = Math.min(Math.max(0, Math.floor(Number(p.x))), img.width - 1);
const y = Math.min(Math.max(0, Math.floor(Number(p.y))), img.height - 1);
// Clamp the requested size to what is left to the right and below the origin
const w = Math.max(1, Math.min(Math.floor(Number(p.width)), img.width - x));
const h = Math.max(1, Math.min(Math.floor(Number(p.height)), img.height - y));
const out = new OffscreenCanvas(w, h);
// drawImage keeps the alpha channel untouched
out.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
return out;
}
});
})();
// [EOF]
