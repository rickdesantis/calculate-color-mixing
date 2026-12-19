/*
 * Color conversions and color-difference utilities.
 * All "rgb" values are sRGB 0-255 unless stated otherwise; "lin" values are
 * linear-light sRGB 0-1. Lab uses the D65 white point.
 */
(function (global) {
  'use strict';

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const DEG = Math.PI / 180;

  // ---- sRGB <-> linear ----------------------------------------------------
  function srgbToLinear(c) {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  function linearToSrgb(c) {
    c = clamp(c, 0, 1);
    const v = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return v * 255;
  }
  function rgbToLin(rgb) {
    return [srgbToLinear(rgb[0]), srgbToLinear(rgb[1]), srgbToLinear(rgb[2])];
  }
  function linToRgb(lin) {
    return [linearToSrgb(lin[0]), linearToSrgb(lin[1]), linearToSrgb(lin[2])];
  }

  // ---- HEX ----------------------------------------------------------------
  function hexToRgb(hex) {
    if (typeof hex !== 'string') return null;
    let h = hex.trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgbToHex(rgb) {
    return '#' + rgb.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  // ---- linear RGB <-> XYZ <-> Lab (D65) -----------------------------------
  const WHITE = [0.95047, 1.0, 1.08883];

  function linToXyz(l) {
    return [
      0.4124564 * l[0] + 0.3575761 * l[1] + 0.1804375 * l[2],
      0.2126729 * l[0] + 0.7151522 * l[1] + 0.072175 * l[2],
      0.0193339 * l[0] + 0.119192 * l[1] + 0.9503041 * l[2],
    ];
  }
  function xyzToLin(x) {
    return [
      3.2404542 * x[0] - 1.5371385 * x[1] - 0.4985314 * x[2],
      -0.969266 * x[0] + 1.8760108 * x[1] + 0.041556 * x[2],
      0.0556434 * x[0] - 0.2040259 * x[1] + 1.0572252 * x[2],
    ];
  }
  const EPS = 216 / 24389;
  const KAPPA = 24389 / 27;
  function xyzToLab(x) {
    const f = (t) => (t > EPS ? Math.cbrt(t) : (KAPPA * t + 16) / 116);
    const fx = f(x[0] / WHITE[0]);
    const fy = f(x[1] / WHITE[1]);
    const fz = f(x[2] / WHITE[2]);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  function labToXyz(lab) {
    const fy = (lab[0] + 16) / 116;
    const fx = fy + lab[1] / 500;
    const fz = fy - lab[2] / 200;
    const inv = (f) => (f * f * f > EPS ? f * f * f : (116 * f - 16) / KAPPA);
    const y = lab[0] > KAPPA * EPS ? fy * fy * fy : lab[0] / KAPPA;
    return [inv(fx) * WHITE[0], y * WHITE[1], inv(fz) * WHITE[2]];
  }
  const linToLab = (l) => xyzToLab(linToXyz(l));
  const rgbToLab = (rgb) => linToLab(rgbToLin(rgb));
  const labToRgb = (lab) => linToRgb(xyzToLin(labToXyz(lab)));

  // ---- HSL / HSV / CMYK ---------------------------------------------------
  function rgbToHsl(rgb) {
    const [r, g, b] = rgb.map((v) => v / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    let h = 0, s = 0;
    const d = max - min;
    if (d !== 0) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return [h, s * 100, l * 100];
  }
  function hslToRgb(hsl) {
    const h = ((hsl[0] % 360) + 360) % 360, s = clamp(hsl[1], 0, 100) / 100, l = clamp(hsl[2], 0, 100) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let rgb;
    if (h < 60) rgb = [c, x, 0];
    else if (h < 120) rgb = [x, c, 0];
    else if (h < 180) rgb = [0, c, x];
    else if (h < 240) rgb = [0, x, c];
    else if (h < 300) rgb = [x, 0, c];
    else rgb = [c, 0, x];
    return rgb.map((v) => (v + m) * 255);
  }
  function rgbToHsv(rgb) {
    const [r, g, b] = rgb.map((v) => v / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const d = max - min;
    const hsl = rgbToHsl(rgb);
    return [hsl[0], max === 0 ? 0 : (d / max) * 100, max * 100];
  }
  function hsvToRgb(hsv) {
    const s = clamp(hsv[1], 0, 100) / 100, v = clamp(hsv[2], 0, 100) / 100;
    const l = v * (1 - s / 2);
    const sl = l === 0 || l === 1 ? 0 : (v - l) / Math.min(l, 1 - l);
    return hslToRgb([hsv[0], sl * 100, l * 100]);
  }
  function rgbToCmyk(rgb) {
    const [r, g, b] = rgb.map((v) => v / 255);
    const k = 1 - Math.max(r, g, b);
    if (k >= 1) return [0, 0, 0, 100];
    return [((1 - r - k) / (1 - k)) * 100, ((1 - g - k) / (1 - k)) * 100, ((1 - b - k) / (1 - k)) * 100, k * 100];
  }
  function cmykToRgb(cmyk) {
    const [c, m, y, k] = cmyk.map((v) => clamp(v, 0, 100) / 100);
    return [255 * (1 - c) * (1 - k), 255 * (1 - m) * (1 - k), 255 * (1 - y) * (1 - k)];
  }

  // ---- CIEDE2000 ----------------------------------------------------------
  const P25_7 = Math.pow(25, 7);
  function deltaE2000(lab1, lab2) {
    const [L1, a1, b1] = lab1;
    const [L2, a2, b2] = lab2;
    const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
    const Cb7 = Math.pow((C1 + C2) / 2, 7);
    const G = 0.5 * (1 - Math.sqrt(Cb7 / (Cb7 + P25_7)));
    const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
    const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
    const hue = (b, a) => {
      if (b === 0 && a === 0) return 0;
      const h = Math.atan2(b, a) / DEG;
      return h < 0 ? h + 360 : h;
    };
    const h1p = hue(b1, a1p), h2p = hue(b2, a2p);
    const dLp = L2 - L1, dCp = C2p - C1p;
    let dhp = 0;
    if (C1p * C2p !== 0) {
      dhp = h2p - h1p;
      if (dhp > 180) dhp -= 360;
      else if (dhp < -180) dhp += 360;
    }
    const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * DEG);
    const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
    let hbp;
    if (C1p * C2p === 0) hbp = h1p + h2p;
    else if (Math.abs(h1p - h2p) <= 180) hbp = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) hbp = (h1p + h2p + 360) / 2;
    else hbp = (h1p + h2p - 360) / 2;
    const T = 1 - 0.17 * Math.cos((hbp - 30) * DEG) + 0.24 * Math.cos(2 * hbp * DEG)
      + 0.32 * Math.cos((3 * hbp + 6) * DEG) - 0.2 * Math.cos((4 * hbp - 63) * DEG);
    const dTheta = 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2));
    const Cbp7 = Math.pow(Cbp, 7);
    const Rc = 2 * Math.sqrt(Cbp7 / (Cbp7 + P25_7));
    const Lm = (Lbp - 50) * (Lbp - 50);
    const Sl = 1 + (0.015 * Lm) / Math.sqrt(20 + Lm);
    const Sc = 1 + 0.045 * Cbp;
    const Sh = 1 + 0.015 * Cbp * T;
    const Rt = -Math.sin(2 * dTheta * DEG) * Rc;
    const x = dLp / Sl, y = dCp / Sc, z = dHp / Sh;
    return Math.sqrt(x * x + y * y + z * z + Rt * y * z);
  }

  function deltaELabel(de) {
    if (de < 1) return { text: 'Indistinguibile', cls: 'q-perfect' };
    if (de < 2) return { text: 'Ottimo', cls: 'q-great' };
    if (de < 3.5) return { text: 'Buono', cls: 'q-good' };
    if (de < 6) return { text: 'Discreto', cls: 'q-fair' };
    if (de < 12) return { text: 'Approssimato', cls: 'q-poor' };
    return { text: 'Fuori gamma', cls: 'q-bad' };
  }

  // Pick readable text color for a background.
  function textOn(rgb) {
    const l = rgbToLab(rgb)[0];
    return l > 60 ? '#111' : '#fff';
  }

  global.Color = {
    clamp, srgbToLinear, linearToSrgb, rgbToLin, linToRgb,
    hexToRgb, rgbToHex, linToXyz, xyzToLin, xyzToLab, labToXyz,
    linToLab, rgbToLab, labToRgb,
    rgbToHsl, hslToRgb, rgbToHsv, hsvToRgb, rgbToCmyk, cmykToRgb,
    deltaE2000, deltaELabel, textOn,
  };
})(window);
