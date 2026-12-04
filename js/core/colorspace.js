/**
 * ColorSpace - RGB <-> HSV / HSL conversions and a per-pixel adjustment helper.
 * Internal module (no node). Requires PixelOps (pixels.js). Must be loaded before hsv.js / hsl.js.
 *
 * Conventions:
 * - RGB channels are in 0..255.
 * - h is in degrees [0, 360), s / v / l are in 0..1.
 */
(function () {
  'use strict';

  // Normalize an angle to [0, 360).
  function wrapHue(h) {
    return ((h % 360) + 360) % 360;
  }

  // Clamp a number to [0, 1].
  function clamp01(x) {
    return x < 0 ? 0 : (x > 1 ? 1 : x);
  }

  // Return x when it is a finite number, otherwise the fallback (NaN would silently turn pixels black).
  function finiteOr(x, fallback) {
    return Number.isFinite(x) ? x : fallback;
  }

  // Hue in degrees from r, g, b in 0..1 (same formula for HSV and HSL).
  function hueOf(r, g, b, max, delta) {
    if (delta === 0) return 0;
    let h;
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    return wrapHue(h * 60);
  }

  // Channel helpers are top-level functions: no closure is allocated per pixel.
  function hsvChannel(n, h, s, v) {
    const k = (n + h / 60) % 6;
    return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255;
  }

  function hslChannel(n, h, a, l) {
    const k = (n + h / 30) % 12;
    return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  }

  // The *Into functions write into a caller-provided array so that the pixel loops allocate nothing.
  // The public functions below wrap them, so each formula exists only once.
  function rgbToHsvInto(r, g, b, out) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const delta = max - Math.min(r, g, b);
    out[0] = hueOf(r, g, b, max, delta);
    out[1] = max === 0 ? 0 : delta / max;
    out[2] = max;
  }

  function hsvToRgbInto(h, s, v, out) {
    h = wrapHue(h);
    out[0] = hsvChannel(5, h, s, v);
    out[1] = hsvChannel(3, h, s, v);
    out[2] = hsvChannel(1, h, s, v);
  }

  function rgbToHslInto(r, g, b, out) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    const l = (max + min) / 2;
    const denom = 1 - Math.abs(2 * l - 1);
    out[0] = hueOf(r, g, b, max, delta);
    out[1] = delta === 0 || denom === 0 ? 0 : delta / denom;
    out[2] = l;
  }

  function hslToRgbInto(h, s, l, out) {
    h = wrapHue(h);
    const a = s * Math.min(l, 1 - l);
    out[0] = hslChannel(0, h, a, l);
    out[1] = hslChannel(8, h, a, l);
    out[2] = hslChannel(4, h, a, l);
  }

  // RGB (0..255) -> [h (0..360), s (0..1), v (0..1)].
  function rgbToHsv(r, g, b) {
    const out = [0, 0, 0];
    rgbToHsvInto(r, g, b, out);
    return out;
  }

  // [h, s, v] -> [r, g, b] (0..255, not rounded).
  function hsvToRgb(h, s, v) {
    const out = [0, 0, 0];
    hsvToRgbInto(h, s, v, out);
    return out;
  }

  // RGB (0..255) -> [h (0..360), s (0..1), l (0..1)].
  function rgbToHsl(r, g, b) {
    const out = [0, 0, 0];
    rgbToHslInto(r, g, b, out);
    return out;
  }

  // [h, s, l] -> [r, g, b] (0..255, not rounded).
  function hslToRgb(h, s, l) {
    const out = [0, 0, 0];
    hslToRgbInto(h, s, l, out);
    return out;
  }

  // Move x toward 1 (t > 0) or toward 0 (t < 0). t is in -1..1.
  function shiftToward(x, t) {
    return t >= 0 ? x + (1 - x) * t : x * (1 + t);
  }

  // Everything that differs between the two models, in one place.
  // keep(r, g, b) is the third component (V or L, 0..1) computed without the hue.
  const MODELS = {
    hsv: {
      fromRgb: rgbToHsvInto,
      toRgb: hsvToRgbInto,
      keep: (r, g, b) => Math.max(r, g, b) / 255
    },
    hsl: {
      fromRgb: rgbToHslInto,
      toRgb: hslToRgbInto,
      keep: (r, g, b) => (Math.max(r, g, b) + Math.min(r, g, b)) / 510
    }
  };

  function getModel(model, caller) {
    if (!Object.hasOwn(MODELS, model)) {
      throw new Error('ColorSpace.' + caller + ': unknown model "' + model + '"');
    }
    return MODELS[model];
  }

  // Convert a percent (-100..100) to a factor in -1..1; invalid input counts as 0.
  function percentToUnit(percent) {
    return Math.max(-1, Math.min(1, finiteOr(percent, 0) / 100));
  }

  /**
   * Adjust an image in HSV or HSL space and return a NEW OffscreenCanvas.
   * The alpha channel is never modified.
   *
   * @param {CanvasImageSource} img Source image.
   * @param {'hsv'|'hsl'} model Color model.
   * @param {number} hueShift Degrees (any value, wrapped on the circle).
   * @param {number} saturation Percent -100..100. Multiplies S, so grays stay gray.
   * @param {number} third Percent -100..100. Value (HSV) or Lightness (HSL),
   *   pushed toward max (+) or toward 0 (-).
   */
  function adjust(img, model, hueShift, saturation, third) {
    const m = getModel(model, 'adjust');
    const shift = finiteOr(hueShift, 0);
    const satFactor = Math.max(0, 1 + finiteOr(saturation, 0) / 100);
    const thirdT = percentToUnit(third);
    const hsx = new Float64Array(3); // reused for every pixel
    const rgb = new Float64Array(3);

    return PixelOps.map(img, (px) => {
      for (let i = 0; i < px.length; i += 4) {
        m.fromRgb(px[i], px[i + 1], px[i + 2], hsx);
        m.toRgb(
          hsx[0] + shift,
          clamp01(hsx[1] * satFactor),
          clamp01(shiftToward(hsx[2], thirdT)),
          rgb
        );
        // Uint8ClampedArray rounds and clamps; alpha (i + 3) is left untouched.
        px[i] = rgb[0];
        px[i + 1] = rgb[1];
        px[i + 2] = rgb[2];
      }
    });
  }

  /**
   * Colorize an image and return a NEW OffscreenCanvas.
   * Every pixel keeps its Value (HSV) or Lightness (HSL) but takes the given hue and saturation.
   * The alpha channel is never modified.
   *
   * @param {CanvasImageSource} img Source image.
   * @param {'hsv'|'hsl'} model Color model.
   * @param {number} hue Degrees (wrapped on the circle).
   * @param {number} saturation Percent 0..100 (absolute value, not an offset).
   * @param {number} third Percent -100..100. Value (HSV) or Lightness (HSL),
   *   pushed toward max (+) or toward 0 (-).
   */
  function colorize(img, model, hue, saturation, third) {
    const m = getModel(model, 'colorize');
    const targetHue = finiteOr(hue, 0);
    const sat = clamp01(finiteOr(saturation, 0) / 100);
    const thirdT = percentToUnit(third);
    const rgb = new Float64Array(3); // reused for every pixel

    return PixelOps.map(img, (px) => {
      for (let i = 0; i < px.length; i += 4) {
        const keep = m.keep(px[i], px[i + 1], px[i + 2]);
        m.toRgb(targetHue, sat, clamp01(shiftToward(keep, thirdT)), rgb);
        px[i] = rgb[0];
        px[i + 1] = rgb[1];
        px[i + 2] = rgb[2];
      }
    });
  }

  window.ColorSpace = { rgbToHsv, hsvToRgb, rgbToHsl, hslToRgb, shiftToward, adjust, colorize };
})();
// [EOF]
