/*
 * Persistent configuration (localStorage) for presets and app settings.
 */
(function (global) {
  'use strict';

  const KEY = 'filament-mixer.v1';

  const DEFAULT_SETTINGS = {
    maxSlots: 7,      // filaments the printer can hold
    maxMix: 3,        // filaments combined in one mix
    step: 1,          // ratio granularity in %
    minShare: 0,      // minimum share of each filament in a mix (%)
    model: 'subtractive', // mixing model
    limit: 8,         // results shown
  };

  // Hex values from Bambu Lab PLA Basic color references.
  function defaultPresets() {
    return [
      {
        id: 'cmykw',
        name: 'CMYKW',
        filaments: [
          { name: 'Cyan', hex: '#0086D6', enabled: true },
          { name: 'Magenta', hex: '#EC008C', enabled: true },
          { name: 'Yellow', hex: '#F4EE2A', enabled: true },
          { name: 'Black', hex: '#000000', enabled: true },
          { name: 'White', hex: '#FFFFFF', enabled: true },
        ],
      },
    ];
  }

  function defaultState() {
    return {
      version: 1,
      settings: { ...DEFAULT_SETTINGS },
      presets: defaultPresets(),
      activePresetId: 'cmykw',
      target: '#2E8B57',
    };
  }

  function sanitize(s) {
    const d = defaultState();
    if (!s || typeof s !== 'object') return d;
    const out = {
      version: 1,
      settings: { ...DEFAULT_SETTINGS, ...(s.settings || {}) },
      presets: Array.isArray(s.presets) ? s.presets : d.presets,
      activePresetId: s.activePresetId,
      target: typeof s.target === 'string' && global.Color.hexToRgb(s.target) ? s.target : d.target,
    };
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      if (typeof out.settings[k] !== typeof v) out.settings[k] = v;
    }
    if (!global.Mixer.MODELS[out.settings.model]) out.settings.model = DEFAULT_SETTINGS.model;
    out.presets = out.presets
      .filter((p) => p && typeof p.name === 'string' && Array.isArray(p.filaments))
      .map((p) => ({
        id: String(p.id || uid()),
        name: p.name,
        filaments: p.filaments
          .filter((f) => f && global.Color.hexToRgb(f.hex))
          .map((f) => ({ name: String(f.name || ''), hex: global.Color.rgbToHex(global.Color.hexToRgb(f.hex)), enabled: f.enabled !== false })),
      }));
    if (!out.presets.some((p) => p.id === out.activePresetId)) {
      out.activePresetId = out.presets.length ? out.presets[0].id : null;
    }
    return out;
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? sanitize(JSON.parse(raw)) : defaultState();
    } catch (e) {
      console.warn('Config non leggibile, uso i valori predefiniti', e);
      return defaultState();
    }
  }

  function save(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('Salvataggio fallito', e); }
  }

  function uid() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  global.Store = { load, save, sanitize, uid, defaultPresets, defaultState, DEFAULT_SETTINGS };
})(window);
