/*
 * UI wiring: presets, filaments, settings, target color input, results and manual mixer.
 */
(function () {
  'use strict';
  const C = window.Color, M = window.Mixer, S = window.Store;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v, d = 0) => Number(v).toFixed(d).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');

  let state = S.load();
  let inputModel = 'hex';
  let manualWeights = []; // per filament index of active preset
  let lastResults = [];

  const persist = () => S.save(state);
  const activePreset = () => state.presets.find((p) => p.id === state.activePresetId) || null;
  const targetRgb = () => C.hexToRgb(state.target);

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // =========================== PRESETS ===========================
  function renderPresets() {
    const sel = $('preset-select');
    sel.innerHTML = state.presets.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${p.filaments.length})</option>`).join('');
    sel.value = state.activePresetId || '';
    const p = activePreset();
    $('preset-name').value = p ? p.name : '';
    $('preset-name').disabled = !p;
    $('btn-preset-del').disabled = !p;
    $('btn-preset-dup').disabled = !p;
  }

  $('preset-select').addEventListener('change', (e) => {
    state.activePresetId = e.target.value;
    manualWeights = [];
    persist();
    renderAll();
  });
  $('preset-name').addEventListener('input', (e) => {
    const p = activePreset();
    if (!p) return;
    p.name = e.target.value;
    persist();
    const opt = $('preset-select').selectedOptions[0];
    if (opt) opt.textContent = `${p.name} (${p.filaments.length})`;
  });
  $('btn-preset-new').addEventListener('click', () => {
    const p = { id: S.uid(), name: 'Nuovo preset', filaments: [{ name: 'Bianco', hex: '#FFFFFF', enabled: true }] };
    state.presets.push(p);
    state.activePresetId = p.id;
    persist();
    renderAll();
    $('preset-name').select();
  });
  $('btn-preset-dup').addEventListener('click', () => {
    const src = activePreset();
    if (!src) return;
    const p = { id: S.uid(), name: src.name + ' (copia)', filaments: src.filaments.map((f) => ({ ...f })) };
    state.presets.push(p);
    state.activePresetId = p.id;
    persist();
    renderAll();
  });
  $('btn-preset-del').addEventListener('click', () => {
    const p = activePreset();
    if (!p || !confirm(`Eliminare il preset "${p.name}"?`)) return;
    state.presets = state.presets.filter((x) => x.id !== p.id);
    state.activePresetId = state.presets[0] ? state.presets[0].id : null;
    persist();
    renderAll();
  });
  $('btn-preset-reset').addEventListener('click', () => {
    const def = S.defaultPresets()[0];
    const existing = state.presets.find((p) => p.id === def.id);
    if (existing) {
      if (!confirm('Il preset CMYKW esiste già: sovrascriverlo con i valori originali?')) return;
      Object.assign(existing, def);
    } else {
      state.presets.unshift(def);
    }
    state.activePresetId = def.id;
    persist();
    renderAll();
    toast('Preset CMYKW ripristinato');
  });

  // =========================== FILAMENTS ===========================
  function renderFilaments() {
    const p = activePreset();
    const list = $('filament-list');
    const max = state.settings.maxSlots;
    if (!p) {
      list.innerHTML = '<li class="empty">Nessun preset. Creane uno nuovo.</li>';
      $('btn-fil-add').disabled = true;
      $('slot-count').textContent = '';
      $('slot-warn').hidden = true;
      return;
    }
    list.innerHTML = p.filaments.map((f, i) => `
      <li class="fil ${f.enabled ? '' : 'off'} ${i >= max ? 'over' : ''}" data-i="${i}">
        <span class="slot" title="Slot">${i + 1}</span>
        <input type="checkbox" data-k="enabled" ${f.enabled ? 'checked' : ''} aria-label="Usa nel calcolo">
        <input type="color" data-k="hex" value="${f.hex.toLowerCase()}" aria-label="Colore">
        <input type="text" data-k="hexText" value="${esc(f.hex)}" class="hex" maxlength="7" spellcheck="false" aria-label="Codice HEX">
        <input type="text" data-k="name" value="${esc(f.name)}" class="name" placeholder="Nome" aria-label="Nome filamento">
        <span class="mv">
          <button type="button" class="icon" data-act="up" title="Sposta su" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button type="button" class="icon" data-act="down" title="Sposta giù" ${i === p.filaments.length - 1 ? 'disabled' : ''}>▼</button>
        </span>
        <button type="button" class="icon del" data-act="del" title="Rimuovi">✕</button>
      </li>`).join('') || '<li class="empty">Nessun filamento.</li>';

    $('slot-count').textContent = `${p.filaments.length} / ${max} slot`;
    $('btn-fil-add').disabled = p.filaments.length >= max;
    const over = p.filaments.length - max;
    $('slot-warn').hidden = over <= 0;
    if (over > 0) $('slot-warn').textContent = `Il preset ha ${over} filament${over === 1 ? 'o' : 'i'} oltre gli slot disponibili (${max}): quelli evidenziati non vengono usati.`;
  }

  const filList = $('filament-list');
  filList.addEventListener('input', (e) => {
    const li = e.target.closest('li.fil');
    const p = activePreset();
    if (!li || !p) return;
    const f = p.filaments[+li.dataset.i];
    const k = e.target.dataset.k;
    if (k === 'hex') {
      f.hex = e.target.value.toUpperCase();
      li.querySelector('[data-k=hexText]').value = f.hex;
    } else if (k === 'hexText') {
      const rgb = C.hexToRgb(e.target.value);
      e.target.classList.toggle('invalid', !rgb);
      if (!rgb) return;
      f.hex = C.rgbToHex(rgb);
      li.querySelector('[data-k=hex]').value = f.hex.toLowerCase();
    } else if (k === 'name') {
      f.name = e.target.value;
    } else if (k === 'enabled') {
      f.enabled = e.target.checked;
      li.classList.toggle('off', !f.enabled);
    }
    persist();
    renderManual();
    scheduleCompute();
  });
  filList.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    const p = activePreset();
    if (!btn || !p) return;
    const i = +btn.closest('li.fil').dataset.i;
    const act = btn.dataset.act;
    if (act === 'del') {
      p.filaments.splice(i, 1);
    } else {
      const j = act === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= p.filaments.length) return;
      [p.filaments[i], p.filaments[j]] = [p.filaments[j], p.filaments[i]];
    }
    manualWeights = [];
    persist();
    renderAll();
  });
  $('btn-fil-add').addEventListener('click', () => {
    const p = activePreset();
    if (!p || p.filaments.length >= state.settings.maxSlots) return;
    p.filaments.push({ name: 'Filamento ' + (p.filaments.length + 1), hex: '#808080', enabled: true });
    persist();
    renderAll();
    const names = filList.querySelectorAll('input.name');
    if (names.length) names[names.length - 1].select();
  });

  // Filaments the solver can use: enabled and within the slot limit
  function usableFilaments() {
    const p = activePreset();
    if (!p) return [];
    return p.filaments
      .map((f, i) => ({ ...f, slot: i + 1 }))
      .filter((f) => f.enabled && f.slot <= state.settings.maxSlots);
  }

  // =========================== SETTINGS ===========================
  const SETTING_IDS = ['maxSlots', 'maxMix', 'step', 'minShare', 'limit', 'model'];
  $('set-model').innerHTML = Object.entries(M.MODELS).map(([k, m]) => `<option value="${k}">${esc(m.label)}</option>`).join('');

  function renderSettings() {
    for (const k of SETTING_IDS) $('set-' + k).value = state.settings[k];
    $('model-help').textContent = M.MODELS[state.settings.model].help;
    const s = state.settings;
    const work = M.estimateWork(Math.min(s.maxSlots, 16), s.maxMix, s.step, s.minShare);
    $('work-warn').hidden = work < 1e6;
    $('work-warn').textContent = `Ricerca pesante (~${Math.round(work / 1e6)} milioni di miscele con ${s.maxSlots} filamenti): il calcolo può richiedere alcuni secondi. Aumenta la granularità per velocizzare.`;
  }
  for (const k of SETTING_IDS) {
    $('set-' + k).addEventListener('change', (e) => {
      const el = e.target;
      let v = k === 'model' ? el.value : Number(el.value);
      if (k !== 'model') {
        if (!Number.isFinite(v)) v = S.DEFAULT_SETTINGS[k];
        const min = el.getAttribute('min'), max = el.getAttribute('max');
        if (min !== null) v = Math.max(Number(min), v);
        if (max !== null) v = Math.min(Number(max), v);
        v = Math.round(v);
      }
      state.settings[k] = v;
      persist();
      renderSettings();
      renderFilaments();
      renderManual();
      scheduleCompute();
    });
  }
  $('btn-settings-reset').addEventListener('click', () => {
    state.settings = { ...S.DEFAULT_SETTINGS };
    persist();
    renderAll();
  });

  // =========================== TARGET INPUT ===========================
  const INPUT_MODELS = {
    hex: { label: 'HEX', fields: [{ k: 'hex', label: 'HEX', type: 'text' }] },
    rgb: { label: 'RGB', fields: [['R', 0, 255], ['G', 0, 255], ['B', 0, 255]],
      from: (rgb) => rgb, to: (v) => v },
    hsl: { label: 'HSL', fields: [['H', 0, 360, '°'], ['S', 0, 100, '%'], ['L', 0, 100, '%']],
      from: C.rgbToHsl, to: C.hslToRgb },
    hsv: { label: 'HSV', fields: [['H', 0, 360, '°'], ['S', 0, 100, '%'], ['V', 0, 100, '%']],
      from: C.rgbToHsv, to: C.hsvToRgb },
    cmyk: { label: 'CMYK', fields: [['C', 0, 100, '%'], ['M', 0, 100, '%'], ['Y', 0, 100, '%'], ['K', 0, 100, '%']],
      from: C.rgbToCmyk, to: C.cmykToRgb },
    lab: { label: 'Lab', fields: [['L', 0, 100], ['a', -128, 127], ['b', -128, 127]],
      from: C.rgbToLab, to: C.labToRgb },
  };

  $('model-tabs').innerHTML = Object.entries(INPUT_MODELS)
    .map(([k, m]) => `<button type="button" role="tab" data-m="${k}">${m.label}</button>`).join('');
  $('model-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-m]');
    if (!b) return;
    inputModel = b.dataset.m;
    renderTargetFields();
  });

  function renderTargetFields() {
    document.querySelectorAll('#model-tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.m === inputModel));
    const m = INPUT_MODELS[inputModel];
    const box = $('target-fields');
    if (inputModel === 'hex') {
      box.innerHTML = `<label class="f wide">HEX<input type="text" id="tf-hex" maxlength="7" spellcheck="false" value="${state.target}"></label>`;
    } else {
      const vals = m.from(targetRgb());
      const dec = inputModel === 'rgb' ? 0 : 1;
      box.innerHTML = m.fields.map(([lbl, min, max, unit], i) => `
        <label class="f">${lbl}${unit ? ` <small>${unit}</small>` : ''}
          <input type="number" data-i="${i}" min="${min}" max="${max}" step="${dec ? 0.1 : 1}" value="${fmt(vals[i], dec)}">
        </label>`).join('');
    }
  }

  $('target-fields').addEventListener('input', (e) => {
    const m = INPUT_MODELS[inputModel];
    let rgb;
    let outOfGamut = false;
    if (inputModel === 'hex') {
      rgb = C.hexToRgb(e.target.value);
      e.target.classList.toggle('invalid', !rgb);
    } else {
      const vals = [...$('target-fields').querySelectorAll('input')].map((x) => Number(x.value));
      if (vals.some((v) => !Number.isFinite(v))) return;
      rgb = m.to(vals);
      outOfGamut = rgb.some((v) => v < -0.5 || v > 255.5);
    }
    if (!rgb) return;
    $('gamut-warn').hidden = !outOfGamut;
    setTarget(C.rgbToHex(rgb), { keepFields: true });
  });

  $('target-picker').addEventListener('input', (e) => {
    $('gamut-warn').hidden = true;
    setTarget(e.target.value.toUpperCase());
  });

  if ('EyeDropper' in window) {
    const b = $('btn-eyedropper');
    b.hidden = false;
    b.addEventListener('click', async () => {
      try {
        const r = await new window.EyeDropper().open();
        setTarget(r.sRGBHex.toUpperCase());
      } catch (_) { /* cancelled */ }
    });
  }

  function setTarget(hex, opts = {}) {
    state.target = hex;
    persist();
    if (!opts.keepFields) renderTargetFields();
    renderTargetInfo();
    renderManual();
    scheduleCompute();
  }

  function renderTargetInfo() {
    const rgb = targetRgb();
    const sw = $('target-swatch');
    sw.style.background = state.target;
    sw.style.color = C.textOn(rgb);
    $('target-swatch-label').textContent = state.target;
    $('target-picker').value = state.target.toLowerCase();

    const r = rgb.map((v) => Math.round(v));
    const hsl = C.rgbToHsl(rgb), hsv = C.rgbToHsv(rgb), cmyk = C.rgbToCmyk(rgb), lab = C.rgbToLab(rgb);
    const rows = [
      ['HEX', state.target],
      ['RGB', `rgb(${r.join(', ')})`],
      ['HSL', `hsl(${fmt(hsl[0])}, ${fmt(hsl[1])}%, ${fmt(hsl[2])}%)`],
      ['HSV', `${fmt(hsv[0])}°, ${fmt(hsv[1])}%, ${fmt(hsv[2])}%`],
      ['CMYK', cmyk.map((v) => fmt(v) + '%').join(', ')],
      ['Lab', `${fmt(lab[0], 1)}, ${fmt(lab[1], 1)}, ${fmt(lab[2], 1)}`],
    ];
    $('conversions').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd><button type="button" class="copy" title="Copia">${esc(v)}</button></dd></div>`).join('');
  }
  $('conversions').addEventListener('click', (e) => {
    const b = e.target.closest('button.copy');
    if (!b) return;
    navigator.clipboard?.writeText(b.textContent).then(() => toast('Copiato: ' + b.textContent));
  });

  // =========================== SOLVER ===========================
  let computeTimer = null;
  function scheduleCompute() {
    clearTimeout(computeTimer);
    computeTimer = setTimeout(compute, 120);
  }

  function compute() {
    const fils = usableFilaments();
    const s = state.settings;
    const warn = $('result-warn');
    const list = $('results');
    warn.hidden = true;

    if (!fils.length) {
      list.innerHTML = '<li class="empty">Aggiungi o abilita almeno un filamento.</li>';
      $('calc-meta').textContent = '';
      lastResults = [];
      return;
    }
    if (s.minShare * Math.min(s.maxMix, fils.length) > 100) {
      warn.hidden = false;
      warn.textContent = 'La quota minima per filamento è troppo alta per il numero di filamenti per miscela: alcune combinazioni sono escluse.';
    }

    const work = M.estimateWork(fils.length, s.maxMix, s.step, s.minShare);
    $('calc-meta').textContent = 'Calcolo…';
    // Let the UI paint before heavy searches
    setTimeout(() => {
      const t0 = performance.now();
      const { results, evaluated } = M.solve(targetRgb(), fils, s);
      const ms = performance.now() - t0;
      lastResults = results.map((r) => ({ ...r, items: r.items.map((it) => ({ ...it, slot: fils[it.index].slot })) }));
      $('calc-meta').textContent = `${evaluated.toLocaleString('it-IT')} miscele valutate in ${fmt(ms)} ms`;
      renderResults();
      if (lastResults[0] && lastResults[0].dE >= 6) {
        warn.hidden = false;
        warn.textContent = 'Il colore è fuori dalla gamma raggiungibile con questi filamenti: viene mostrata l\'approssimazione migliore.';
      }
    }, work > 300000 ? 30 : 0);
  }

  function renderResults() {
    const target = state.target;
    $('results').innerHTML = lastResults.map((r, idx) => {
      const q = C.deltaELabel(r.dE);
      const bar = r.items.map((it) => `<span style="flex:${it.pct};background:${it.hex}" title="${esc(it.name)} ${fmt(it.pct, 1)}%"></span>`).join('');
      const items = r.items.map((it) => `
        <li>
          <span class="dot" style="background:${it.hex}"></span>
          <span class="nm">${esc(it.name || 'Senza nome')}</span>
          <span class="sl">slot ${it.slot}</span>
          <strong>${fmt(it.pct, 1)}%</strong>
        </li>`).join('');
      return `
        <li class="result">
          <div class="compare small">
            <div class="half" style="background:${target}"></div>
            <div class="half" style="background:${r.hex}"></div>
          </div>
          <div class="r-body">
            <div class="r-head">
              <span class="rank">#${idx + 1}</span>
              <span class="q ${q.cls}">${q.text}</span>
              <span class="de" title="Differenza colore CIEDE2000: sotto 1 è impercettibile, sotto 2-3 è difficile da notare">ΔE ${fmt(r.dE, 2)}</span>
              <span class="hexv">${r.hex}</span>
            </div>
            <div class="bar">${bar}</div>
            <ul class="items">${items}</ul>
          </div>
          <button type="button" class="btn small" data-load="${idx}">Apri nel mixer</button>
        </li>`;
    }).join('');
  }
  $('results').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-load]');
    if (!b) return;
    const r = lastResults[+b.dataset.load];
    const p = activePreset();
    manualWeights = p.filaments.map(() => 0);
    for (const it of r.items) manualWeights[it.slot - 1] = it.pct;
    renderManual();
    document.querySelector('.manual').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  // =========================== MANUAL MIXER ===========================
  function renderManual() {
    const p = activePreset();
    const box = $('manual-sliders');
    const fils = usableFilaments();
    if (!p || !fils.length) {
      box.innerHTML = '<p class="empty">Nessun filamento disponibile.</p>';
      updateManualOutput();
      return;
    }
    while (manualWeights.length < p.filaments.length) manualWeights.push(0);
    const sum = fils.reduce((a, f) => a + manualWeights[f.slot - 1], 0);
    box.innerHTML = fils.map((f) => {
      const w = manualWeights[f.slot - 1];
      return `
      <label class="ms">
        <span class="dot" style="background:${f.hex}"></span>
        <span class="nm">${esc(f.name || 'Slot ' + f.slot)}</span>
        <input type="range" min="0" max="100" step="1" value="${w}" data-slot="${f.slot}">
        <output>${sum ? fmt((w * 100) / sum, 1) : 0}%</output>
      </label>`;
    }).join('');
    updateManualOutput();
  }
  $('manual-sliders').addEventListener('input', (e) => {
    if (!e.target.matches('input[type=range]')) return;
    manualWeights[+e.target.dataset.slot - 1] = Number(e.target.value);
    const fils = usableFilaments();
    const sum = fils.reduce((a, f) => a + manualWeights[f.slot - 1], 0);
    $('manual-sliders').querySelectorAll('input[type=range]').forEach((el) => {
      el.nextElementSibling.textContent = (sum ? fmt((manualWeights[+el.dataset.slot - 1] * 100) / sum, 1) : 0) + '%';
    });
    updateManualOutput();
  });
  $('btn-manual-clear').addEventListener('click', () => { manualWeights = []; renderManual(); });

  function updateManualOutput() {
    const fils = usableFilaments();
    const weights = fils.map((f) => manualWeights[f.slot - 1] || 0);
    const rgb = M.mix(fils, weights, state.settings.model);
    $('manual-target').style.background = state.target;
    $('manual-target').style.color = C.textOn(targetRgb());
    const res = $('manual-result');
    const info = $('manual-info');
    if (!rgb) {
      res.style.background = 'repeating-linear-gradient(45deg,#ddd 0 8px,#eee 8px 16px)';
      res.style.color = '#333';
      info.innerHTML = '<span class="hint">Muovi uno slider per iniziare.</span>';
      return;
    }
    const hex = C.rgbToHex(rgb);
    res.style.background = hex;
    res.style.color = C.textOn(rgb);
    const dE = C.deltaE2000(C.rgbToLab(targetRgb()), C.rgbToLab(rgb));
    const q = C.deltaELabel(dE);
    const used = weights.filter((w) => w > 0).length;
    info.innerHTML = `<strong>${hex}</strong> · ΔE ${fmt(dE, 2)} <span class="q ${q.cls}">${q.text}</span>`
      + (used > state.settings.maxMix ? `<div class="warn inline">Stai usando ${used} filamenti: la stampante ne miscela al massimo ${state.settings.maxMix}.</div>` : '');
  }

  // =========================== IMPORT / EXPORT ===========================
  $('btn-export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'filament-mixer-config.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('file-import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.presets)) throw new Error('formato non valido');
      if (!confirm('Sostituire la configurazione attuale con quella importata?')) return;
      state = S.sanitize(data);
      manualWeights = [];
      persist();
      renderAll();
      toast('Configurazione importata');
    } catch (err) {
      alert('Impossibile importare il file: ' + err.message);
    }
  });

  // =========================== INIT ===========================
  function renderAll() {
    renderPresets();
    renderFilaments();
    renderSettings();
    renderTargetFields();
    renderTargetInfo();
    renderManual();
    scheduleCompute();
  }
  renderAll();
})();
