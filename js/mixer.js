/*
 * Filament mixing models and the solver that searches the closest mix.
 *
 * Every model is expressed as: transform each filament color into a space
 * where mixing is linear, take the weighted sum, transform back.
 */
(function (global) {
  'use strict';
  const C = global.Color;

  // Floor for reflectance: avoids log(0) / infinite K/S for pure black or fully
  // saturated channels. KM needs a higher floor or black dominates everything.
  const R_MIN_SUB = 0.002;
  const R_MIN_KM = 0.02;

  const MODELS = {
    subtractive: {
      label: 'Sottrattivo (filtri)',
      help: 'Media geometrica delle riflettanze: si comporta come filtri trasparenti sovrapposti. Predefinito: buona approssimazione per plastiche colorate miscelate nell\'ugello.',
      fwd: (r) => Math.log(Math.max(R_MIN_SUB, r)),
      inv: (v) => Math.exp(v),
    },
    km: {
      label: 'Kubelka-Munk (pigmenti)',
      help: 'Modello sottrattivo usato per vernici e plastiche pigmentate: il nero e i colori saturi "coprono" molto più del bianco. Applicato ai soli canali RGB tende a sovrastimarne l\'effetto.',
      fwd: (r) => { r = Math.max(R_MIN_KM, r); return ((1 - r) * (1 - r)) / (2 * r); },
      inv: (ks) => 1 + ks - Math.sqrt(ks * ks + 2 * ks),
    },
    additive: {
      label: 'Ottico (dithering / strati)',
      help: 'Media lineare della luce: è ciò che vede l\'occhio quando colori diversi sono alternati in strati o pattern molto fini.',
      fwd: (r) => r,
      inv: (v) => v,
    },
  };

  function prepare(filaments, modelKey) {
    const m = MODELS[modelKey] || MODELS.subtractive;
    return filaments.map((f) => {
      const lin = C.rgbToLin(C.hexToRgb(f.hex));
      return { ...f, t: lin.map(m.fwd) };
    });
  }

  // weights: array of numbers (any scale), same length as prepared filaments
  function mixPrepared(prepared, weights, modelKey) {
    const m = MODELS[modelKey] || MODELS.subtractive;
    let sum = 0;
    for (const w of weights) sum += w;
    if (sum <= 0) return null;
    const acc = [0, 0, 0];
    for (let i = 0; i < prepared.length; i++) {
      const w = weights[i] / sum;
      if (!w) continue;
      const t = prepared[i].t;
      acc[0] += w * t[0]; acc[1] += w * t[1]; acc[2] += w * t[2];
    }
    return [m.inv(acc[0]), m.inv(acc[1]), m.inv(acc[2])];
  }

  function mix(filaments, weights, modelKey) {
    const lin = mixPrepared(prepare(filaments, modelKey), weights, modelKey);
    return lin ? C.linToRgb(lin) : null;
  }

  // All k-combinations of indices [0..n)
  function combinations(n, k) {
    const out = [];
    const cur = [];
    (function rec(start) {
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (let i = start; i < n; i++) { cur.push(i); rec(i + 1); cur.pop(); }
    })(0);
    return out;
  }

  // All ways to split `total` units into k parts, each >= minPart
  function compositions(total, k, minPart, cb) {
    const parts = new Array(k);
    (function rec(idx, remaining) {
      if (idx === k - 1) {
        if (remaining >= minPart) { parts[idx] = remaining; cb(parts); }
        return;
      }
      const maxHere = remaining - minPart * (k - 1 - idx);
      for (let v = minPart; v <= maxHere; v++) { parts[idx] = v; rec(idx + 1, remaining - v); }
    })(0, total);
  }

  /*
   * opts: { maxMix, step (%), minShare (%), model, limit }
   * Returns results sorted by deltaE: { items:[{index, name, hex, pct}], rgb, hex, dE }
   * One result per filament combination (its best ratio), so suggestions are diverse.
   */
  function solve(targetRgb, filaments, opts) {
    const model = opts.model || 'subtractive';
    const step = Math.max(1, opts.step || 1);
    const total = Math.round(100 / step);
    const minPart = Math.max(1, Math.ceil((opts.minShare || 0) / step));
    const targetLab = C.rgbToLab(targetRgb);
    const prepared = prepare(filaments, model);
    const m = MODELS[model] || MODELS.subtractive;
    const n = prepared.length;
    const maxMix = Math.min(opts.maxMix || 3, n);
    const results = [];
    let evaluated = 0;

    for (let k = 1; k <= maxMix; k++) {
      if (k * minPart > total) break;
      for (const combo of combinations(n, k)) {
        let best = null;
        const ts = combo.map((i) => prepared[i].t);
        compositions(total, k, minPart, (parts) => {
          evaluated++;
          let r = 0, g = 0, b = 0;
          for (let j = 0; j < k; j++) {
            const w = parts[j] / total, t = ts[j];
            r += w * t[0]; g += w * t[1]; b += w * t[2];
          }
          const lin = [m.inv(r), m.inv(g), m.inv(b)];
          const dE = C.deltaE2000(targetLab, C.linToLab(lin));
          if (!best || dE < best.dE) best = { dE, parts: parts.slice(), lin };
        });
        if (!best) continue;
        const rgb = C.linToRgb(best.lin);
        results.push({
          dE: best.dE,
          rgb,
          hex: C.rgbToHex(rgb),
          items: combo.map((i, j) => ({
            index: i,
            name: prepared[i].name,
            hex: prepared[i].hex,
            pct: (best.parts[j] * 100) / total,
          })).sort((a, b) => b.pct - a.pct),
        });
      }
    }

    // Prefer fewer filaments when the difference is not perceptible.
    results.sort((a, b) => (Math.abs(a.dE - b.dE) < 0.05 ? a.items.length - b.items.length : a.dE - b.dE));
    return { results: results.slice(0, opts.limit || 8), evaluated };
  }

  // Rough count of evaluations, to warn before heavy searches
  function estimateWork(n, maxMix, step, minShare) {
    const total = Math.round(100 / step);
    const minPart = Math.max(1, Math.ceil((minShare || 0) / step));
    const binom = (a, b) => { if (b < 0 || b > a) return 0; let r = 1; for (let i = 1; i <= b; i++) r = (r * (a - b + i)) / i; return r; };
    let sum = 0;
    for (let k = 1; k <= Math.min(maxMix, n); k++) {
      const free = total - k * minPart;
      if (free < 0) break;
      sum += binom(n, k) * binom(free + k - 1, k - 1);
    }
    return sum;
  }

  global.Mixer = { MODELS, mix, solve, estimateWork };
})(window);
