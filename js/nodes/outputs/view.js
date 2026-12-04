
// js/nodes/view.js - View box: thumbnail in the box + full-screen zoomable viewer.
// Styles go through el.style[prop] only (strict CSP friendly), DOM built without innerHTML.
(function () {
'use strict';

const MIN_SCALE = 0.02;   // 2 %
const MAX_SCALE = 32;     // 3200 %
const STEP = 1.25;        // zoom factor per click / wheel notch

// Apply a map of CSS properties to an element
function style(el, props) {
  Object.keys(props).forEach((key) => { el.style[key] = props[key]; });
  return el;
}

function button(label, title, onClick) {
  const b = document.createElement('button');
  b.textContent = label;
  b.title = title;
  b.addEventListener('click', onClick);
  return style(b, { padding: '4px 12px', cursor: 'pointer' });
}

// Open the viewer on an image (OffscreenCanvas / ImageBitmap). The image is never modified.
function openViewer(image) {
  const iw = image.width;
  const ih = image.height;

  // ----- DOM -----
  const overlay = style(document.createElement('div'), {
    position: 'fixed', left: '0', top: '0', right: '0', bottom: '0',
    zIndex: '1000', background: 'rgba(0, 0, 0, 0.9)',
    display: 'flex', flexDirection: 'column'
  });
  const toolbar = style(document.createElement('div'), {
    display: 'flex', gap: '8px', alignItems: 'center', padding: '8px', color: '#fff',
    font: '13px sans-serif'
  });
  const label = style(document.createElement('span'), { minWidth: '140px' });
  const viewport = style(document.createElement('div'), {
    flex: '1', position: 'relative', overflow: 'hidden', cursor: 'grab', touchAction: 'none'
  });
  const canvas = style(document.createElement('canvas'), { display: 'block' });
  viewport.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  // ----- View state: scale and position of the image top-left corner, in canvas pixels -----
  let scale = 1;
  let offX = 0;
  let offY = 0;

  function draw() {
    const cw = canvas.width;
    const ch = canvas.height;
    ctx.fillStyle = '#222';
    ctx.fillRect(0, 0, cw, ch);
    // Only the visible part of the source is drawn: cheap even at a huge zoom level
    const sx = Math.max(0, -offX / scale);
    const sy = Math.max(0, -offY / scale);
    const ex = Math.min(iw, (cw - offX) / scale);
    const ey = Math.min(ih, (ch - offY) / scale);
    if (ex > sx && ey > sy) {
      ctx.imageSmoothingEnabled = scale < 1;  // smooth when shrinking, crisp pixels when magnifying
      ctx.drawImage(image, sx, sy, ex - sx, ey - sy,
        offX + sx * scale, offY + sy * scale, (ex - sx) * scale, (ey - sy) * scale);
    }
    label.textContent = Math.round(scale * 100) + ' %  -  ' + iw + ' x ' + ih + ' px';
  }

  function resizeCanvas() {
    canvas.width = Math.max(1, viewport.clientWidth);
    canvas.height = Math.max(1, viewport.clientHeight);
    draw();
  }

  // Centered, never enlarged above 100 %
  function fit() {
    scale = Math.min(1, canvas.width / iw, canvas.height / ih);
    offX = (canvas.width - iw * scale) / 2;
    offY = (canvas.height - ih * scale) / 2;
    draw();
  }

  // Zoom keeping the image point under (px, py) fixed
  function zoomAt(factor, px, py) {
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * factor));
    const ratio = next / scale;
    offX = px - (px - offX) * ratio;
    offY = py - (py - offY) * ratio;
    scale = next;
    draw();
  }

  function setScale(value) {  // zoom around the viewport center
    zoomAt(value / scale, canvas.width / 2, canvas.height / 2);
  }

  // ----- Interactions -----
  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    zoomAt(e.deltaY < 0 ? STEP : 1 / STEP, e.clientX - rect.left, e.clientY - rect.top);
  }, { passive: false });

  viewport.addEventListener('pointerdown', (e) => {
    viewport.setPointerCapture(e.pointerId);
    viewport.style.cursor = 'grabbing';
    let lastX = e.clientX;
    let lastY = e.clientY;
    const move = (ev) => {
      offX += ev.clientX - lastX;
      offY += ev.clientY - lastY;
      lastX = ev.clientX;
      lastY = ev.clientY;
      draw();
    };
    const up = () => {
      viewport.style.cursor = 'grab';
      viewport.removeEventListener('pointermove', move);
      viewport.removeEventListener('pointerup', up);
    };
    viewport.addEventListener('pointermove', move);
    viewport.addEventListener('pointerup', up);
  });

  viewport.addEventListener('dblclick', fit);

  function close() {
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', resizeCanvas);
    overlay.remove();
  }

  function onKey(e) {
    if (e.key === 'Escape') close();
    else if (e.key === '+' || e.key === '=') setScale(scale * STEP);
    else if (e.key === '-') setScale(scale / STEP);
    else if (e.key === '0') setScale(1);
    else if (e.key === 'f' || e.key === 'F') fit();
  }

  toolbar.appendChild(button('\u2212', 'Zoom out (-)', () => setScale(scale / STEP)));
  toolbar.appendChild(button('+', 'Zoom in (+)', () => setScale(scale * STEP)));
  toolbar.appendChild(button('Fit', 'Fit to window (F or double-click)', fit));
  toolbar.appendChild(button('100%', 'Actual pixels (0)', () => setScale(1)));
  toolbar.appendChild(label);
  toolbar.appendChild(style(document.createElement('span'), { flex: '1' }));
  toolbar.appendChild(button('Close', 'Close (Esc)', close));

  overlay.appendChild(toolbar);
  overlay.appendChild(viewport);
  document.body.appendChild(overlay);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', resizeCanvas);

  resizeCanvas();  // the viewport has a size only once attached to the document
  fit();
}

NodeRegistry.register({
  type: 'view',
  label: 'View',
  category: 'output',   // use the same category as export.js so the box gets an existing cat-* color
  inputs: ['image'],
  outputs: [],
  params: {},
  // Pass-through: the editor shows the thumbnail, the action opens the zoomable viewer
  process: ([img]) => img,
  actions: [{ label: 'Open viewer', run: (image) => openViewer(image) }]
});
})();
// [EOF]
