/* ============================================================
   HyperPad — application logic
   ============================================================ */

(function () {
  'use strict';

  const HP = window.HP;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = HP.clamp;

  const bridge = window.hyperpad || {
    minimize() {},
    toggleMaximize() {},
    close() {},
    appInfo: async () => ({}),
    toggleOverlay: async () => true,
    setOverlayConfig: async () => true,
    resizeOverlay: async () => true,
    onOverlayState() {},
    onOverlayConfig() {},
    onMaximized() {},
    bootStep() {},
    bootDone() {},
    setLightTicker: async () => false,
    onMinimized() {},
    onLightTick() {}
  };

  const KEY = {
    profiles: 'hyperpad.profiles.v2',
    theme: 'hyperpad.theme.v1',
    macros: 'hyperpad.macros.v1',
    overlay: 'hyperpad.overlay.v1',
    light: 'hyperpad.light.v1'
  };

  const demo = {
    keys: new Set(),
    held: new Set(),
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }))
  };

  let profiles = { list: [], activeId: null };
  let tuning = HP.defaultTuning();
  let remap = { enabled: false, map: {}, swapSticks: false, invertY: false };
  let feel = HP.defaultFeel();
  let feelNorm = Object.assign(HP.normalizeFeel(feel), { __normalized: true });
  let feelState = {};
  let macros = [];

  const state = {
    tab: 'live',
    theme: 'neon',
    viewMode: 'tuned',
    demo: false,
    appVersion: '',
    pad: null,
    padKey: '',
    type: 'xbox',
    raw: HP.emptyView(),
    view: HP.emptyView(),
    prevPressed: Array(18).fill(false),
    stats: { presses: 0, travel: 0, times: [], peak: 0, sessionStart: performance.now() },
    lab: { tested: new Set(), triggerMax: [0, 0] },
    diag: { items: [], score: 0, at: 0, busy: false },
    cal: { active: false, step: 0, stepStart: 0, noise: [0, 0], ranges: null, trig: [0, 0], pressed: new Set(), done: false, rec: null },
    scope: { samples: [], window: 6, frozen: false },
    triggerLab: { zones: [0, 0, 0, 0, 3, 5, 5, 3, 0, 0], dragging: false },
    drift: { active: false, till: 0, points: [], done: false, max: 0, avg: 0, leftMax: 0, rightMax: 0 },
    rate: { lastKey: '', lastChange: 0, intervals: [], fps: 60, lastFrame: 0, lastDraw: 0 },
    activity: [],
    capture: null,
    macro: { recording: false, start: 0, frames: [], clip: null, playing: false, playStart: 0, speed: 1, loop: false, playT: 0, drawT: 0, zoom: 1, pan: 0, seek: 0 },
    overlayOn: false,
    feelBypass: false,
    feelGroup: 'response',
    feelInspect: 'innerDead',
    feelSearch: '',
    feelBench: {
      running: true,
      source: 'auto',
      pattern: 'orbit',
      t: 0,
      left: { x: 0, y: 0 },
      right: { x: 0, y: 0 },
      triggers: [0, 0],
      buttons: Array.from({ length: 18 }, () => false),
      fs: {},
      out: null,
      trailL: [],
      trailR: [],
      history: [],
      slew: 0,
      prevOut: 0,
      hapticFlash: 0,
      lastDraw: 0,
      lastDom: 0
    },
    overlayScale: 1,
    overlayPos: 'br',
    overlayOpacity: 1,
    light: { color: '#22d3ee', brightness: 2, mode: 'solid' },
    hidSide: 'right',
    hid: {
      right: { mode: 'feedback', start: 3, end: 7, strength: 5, freq: 40 },
      left: { mode: 'off', start: 3, end: 7, strength: 5, freq: 40 }
    },
    lbTimer: null,
    lbTicks: 0,
    feelFbAt: 0,
    minimized: false,
    frameTimes: [],
    frames: 0,
    lastUi: 0,
    lastSample: 0,
    lastChrome: 0
  };

  const ui = { tune: {}, ghost: [], virtual: [], tests: new Map(), bench: null };

  const FEEL_LAB_NAME = 'FEEL LAB';

  const TAB_META = {
    live: { idx: '01', name: 'Live Pad' },
    lab: { idx: '02', name: 'Test Lab' },
    tuning: { idx: '03', name: 'Stick Tuning' },
    remap: { idx: '04', name: 'Button Remap' },
    macros: { idx: '05', name: 'Macro Recorder' },
    dualsense: { idx: '06', name: 'DualSense Effects' },
    feel: { idx: '07', name: FEEL_LAB_NAME }
  };

  /* ============================================================ */
  /* Storage                                                      */
  /* ============================================================ */

  function makeProfile(name) {
    return {
      id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: name || 'Profile',
      tuning: HP.defaultTuning(),
      remap: { enabled: false, map: {}, swapSticks: false, invertY: false },
      feel: HP.defaultFeel(),
      created: Date.now()
    };
  }

  function normalizeProfile(p) {
    const hadFeel = !!(p.feel && typeof p.feel === 'object');
    p.feel = HP.normalizeFeel(p.feel);
    // Migrate pre-FEEL profiles without silently enabling a new response layer
    // or haptics; new profiles are created with an explicit feel object.
    if (!hadFeel) p.feel.enabled = false;
    p.tuning = Object.assign(HP.defaultTuning(), p.tuning || {});
    p.tuning.left = Object.assign(HP.defaultStick(), p.tuning.left || {});
    p.tuning.right = Object.assign(HP.defaultStick(), p.tuning.right || {});
    p.remap = Object.assign({ enabled: false, map: {}, swapSticks: false, invertY: false }, p.remap || {});
    if (!p.remap.map || typeof p.remap.map !== 'object') p.remap.map = {};
    if (!p.id) p.id = 'p' + Math.random().toString(36).slice(2, 8);
    if (!p.name) p.name = 'Profile';
    return p;
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(KEY.profiles);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.list) && parsed.list.length) {
          profiles = parsed;
        }
      }
    } catch (_) {
      /* corrupted storage — start fresh */
    }

    if (!profiles.list.length) {
      const p = makeProfile('Default');
      profiles = { list: [p], activeId: p.id };
    }

    profiles.list = profiles.list.map(normalizeProfile);
    if (!profiles.activeId || !profiles.list.some((p) => p.id === profiles.activeId)) {
      profiles.activeId = profiles.list[0].id;
    }

    bindProfile();
  }

  function bindProfile() {
    const p = activeProfile();
    tuning = p.tuning;
    remap = p.remap;
    feel = HP.normalizeFeel(p.feel);
    feelNorm = Object.assign(HP.normalizeFeel(feel), { __normalized: true });
    feelState = {};
    syncFeelUI();
    if (!feelOn()) clearFeelChrome();
  }

  function activeProfile() {
    return profiles.list.find((p) => p.id === profiles.activeId) || profiles.list[0];
  }

  let saveTimer = null;
  function saveProfiles() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(KEY.profiles, JSON.stringify(profiles));
      } catch (_) {
        /* quota */
      }
    }, 120);
  }

  function loadMacros() {
    try {
      const raw = localStorage.getItem(KEY.macros);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        macros = parsed
          .filter(
            (m) => m && Array.isArray(m.frames) && m.frames.length && m.frames.every((f) => f && Array.isArray(f.b))
          )
          .map((m) => {
            // 1.2.0 stored time in ms; 1.3.0 uses seconds. Migrate saved clips.
            const scale = Number(m.duration) > 300 ? 0.001 : 1;
            if (scale === 1) return m;
            return Object.assign({}, m, {
              duration: Number(m.duration) * scale,
              frames: m.frames.map((f) => Object.assign({}, f, { t: (Number(f.t) || 0) * scale })),
              segments: undefined
            });
          });
      }
    } catch (_) {
      macros = [];
    }
  }

  function saveMacros() {
    try {
      localStorage.setItem(KEY.macros, JSON.stringify(macros));
    } catch (_) {
      toast('Could not save clip — storage is full.', 'err');
    }
  }

  function loadOverlayPrefs() {
    try {
      const raw = localStorage.getItem(KEY.overlay);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p.scale === 'number') state.overlayScale = p.scale;
        if (p && typeof p.position === 'string') state.overlayPos = p.position;
        if (p && typeof p.opacity === 'number') state.overlayOpacity = p.opacity;
      }
    } catch (_) {
      /* ignore */
    }
    const sel = $('#overlaySize');
    if (sel) sel.value = String(state.overlayScale);
    const pos = $('#overlayPos');
    if (pos) pos.value = state.overlayPos;
    const opacity = $('#overlayOpacity');
    if (opacity) opacity.value = String(state.overlayOpacity);
    const opacityVal = $('#overlayOpacityVal');
    if (opacityVal) opacityVal.textContent = `${Math.round(state.overlayOpacity * 100)}%`;
  }

  function saveOverlayPrefs() {
    try {
      localStorage.setItem(
        KEY.overlay,
        JSON.stringify({
          scale: state.overlayScale,
          position: state.overlayPos,
          opacity: state.overlayOpacity
        })
      );
    } catch (_) {
      /* ignore */
    }
  }

  /* ============================================================ */
  /* Small helpers                                                */
  /* ============================================================ */

  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  function toast(message, kind, action) {
    const host = $('#toasts');
    if (!host) return;
    while (host.children.length >= 4) host.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = 'toast' + (kind === 'err' ? ' err' : '');

    const text = document.createElement('span');
    text.className = 'toast-text';
    text.textContent = message;
    el.appendChild(text);

    if (action && action.label && typeof action.run === 'function') {
      const btn = document.createElement('button');
      btn.className = 'toast-action';
      btn.textContent = action.label;
      btn.addEventListener('click', () => {
        el.remove();
        action.run();
      });
      el.appendChild(btn);
    }

    host.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 260);
    }, action ? 6500 : 3400);
  }

  function fit(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function hexToRgb(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
    if (!m) return [34, 211, 238];
    return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  }

  /* ============================================================ */
  /* Gamepad input                                                */
  /* ============================================================ */

  const DEMO_KEYS = {
    Space: 0,
    KeyE: 1,
    KeyQ: 2,
    KeyR: 3,
    Digit1: 4,
    Digit2: 5,
    Digit3: 6,
    Digit4: 7,
    Backspace: 8,
    Enter: 9,
    KeyG: 16,
    KeyT: 17
  };

  function updateDemoPad() {
    const k = demo.keys;
    const smooth = 0.24;
    const tx = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const ty = (k.has('KeyS') ? 1 : 0) - (k.has('KeyW') ? 1 : 0);
    const rx = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0);
    const ry = (k.has('ArrowDown') ? 1 : 0) - (k.has('ArrowUp') ? 1 : 0);

    demo.axes[0] += (tx - demo.axes[0]) * smooth;
    demo.axes[1] += (ty - demo.axes[1]) * smooth;
    demo.axes[2] += (rx - demo.axes[2]) * smooth;
    demo.axes[3] += (ry - demo.axes[3]) * smooth;

    const fromKeys = new Set();
    for (const code in DEMO_KEYS) {
      if (k.has(code)) fromKeys.add(DEMO_KEYS[code]);
    }

    demo.buttons.forEach((b, i) => {
      const pressed = demo.held.has(i) || fromKeys.has(i);
      b.pressed = pressed;
      b.value = pressed ? 1 : 0;
    });
  }

  function demoPad() {
    return {
      id: 'HyperPad Virtual Controller (DEMO)',
      index: -1,
      connected: true,
      mapping: 'standard',
      demo: true,
      axes: demo.axes.slice(),
      buttons: demo.buttons.map((b) => ({ pressed: b.pressed, value: b.value })),
      vibrationActuator: null
    };
  }

  function readPads() {
    if (!navigator.getGamepads) return [];
    let list = [];
    try {
      list = Array.from(navigator.getGamepads());
    } catch (_) {
      return [];
    }
    return list.filter((p) => p && p.connected);
  }

  function pickPad(pads) {
    if (!pads.length) return null;
    const prevIndex = state.pad ? state.pad.index : -1;
    const same = pads.find((p) => p.index === prevIndex);
    if (same) return same;
    return pads.find((p) => p.mapping === 'standard') || pads[0];
  }

  function readRaw(pad) {
    const axes = [pad.axes[0] || 0, pad.axes[1] || 0, pad.axes[2] || 0, pad.axes[3] || 0];
    const buttons = [];
    for (let i = 0; i < 18; i++) {
      const b = pad.buttons[i];
      buttons.push({
        pressed: !!(b && b.pressed),
        value: b && typeof b.value === 'number' ? b.value : b && b.pressed ? 1 : 0
      });
    }
    return {
      axes,
      buttons,
      sticks: {
        left: { x: axes[0], y: axes[1], mag: Math.hypot(axes[0], axes[1]) },
        right: { x: axes[2], y: axes[3], mag: Math.hypot(axes[2], axes[3]) }
      }
    };
  }

  function remapButtons(rawButtons) {
    if (!remap.enabled) return rawButtons;
    const out = rawButtons.map((b) => ({ pressed: b.pressed, value: b.value }));
    const sources = new Set(Object.keys(remap.map).map(Number));

    rawButtons.forEach((b, i) => {
      if (i < 18 && sources.has(i)) out[i].pressed = false;
    });

    for (const src in remap.map) {
      const target = Number(remap.map[src]);
      const s = Number(src);
      if (target >= 0 && target < 18 && rawButtons[s] && rawButtons[s].pressed) {
        out[target].pressed = true;
        out[target].value = Math.max(out[target].value, rawButtons[s].value || 1);
      }
    }

    return out;
  }

  function buildView(raw) {
    const leftCfg = tuning.enabled ? tuning.left : null;
    const rightCfg = tuning.enabled ? tuning.right : null;

    let left = HP.shapeStick(raw.axes[0], raw.axes[1], leftCfg);
    let right = HP.shapeStick(raw.axes[2], raw.axes[3], rightCfg);

    if (remap.enabled && remap.swapSticks) {
      const tmp = left;
      left = right;
      right = tmp;
    }
    if (remap.enabled && remap.invertY) {
      left = Object.assign({}, left, { y: -left.y });
      right = Object.assign({}, right, { y: -right.y });
    }

    const base = {
      buttons: remapButtons(raw.buttons),
      sticks: { left, right },
      axes: [left.x, left.y, right.x, right.y]
    };

    if (!feelOn()) return base;
    const shaped = HP.applyFeel(base, feelNorm, feelState, state.lastFeelDt || 16.7);
    return Object.assign(base, shaped, { meta: shaped.meta });
  }

  /* ============================================================ */
  /* Pad + panels                                                 */
  /* ============================================================ */

  function rebuildPad() {
    HP.buildPad($('#padHost'), state.type);
    syncEmptyState();
    const probe = $('#padHost');
    if (probe) probe.classList.toggle('is-empty', !state.pad);
  }

  function syncEmptyState() {
    $('#padHost').classList.toggle('is-empty', !state.pad);
  }

  function setPad(pad) {
    const key = pad ? `${pad.id}#${pad.index}` : '';
    if (key !== state.padKey) {
      const prevType = state.type;
      state.padKey = key;
      state.pad = pad;

      if (!pad) {
        state.type = 'xbox';
        state.labels = HP.buttonList(state.type);
        if (prevType !== 'xbox' || key === '') rebuildPad();
        buildButtonList();
        buildTestGrid();
        buildRemapTable();
        buildVirtualOut();
        buildGhost();
      } else {
        state.type = HP.detect(pad);
        state.labels = HP.buttonList(state.type);
        if (state.type !== prevType) {
          rebuildPad();
          buildButtonList();
          buildTestGrid();
          buildRemapTable();
          buildVirtualOut();
          buildGhost();
        }
        rebuildPadLabels();
      }

      // Pad identity changed: re-evaluate anything gated on a live controller,
      // including the FEEL bench's Live source button.
      if (ui.bench) {
        syncFeelBenchControls();
        syncStatusbar();
      }
      syncEmptyState();
      updateDevicePanel();
      updateRumbleStatus();
      pushOverlayConfig();
    } else {
      state.pad = pad;
    }
  }

  function rebuildPadLabels() {
    // Face labels are baked into the SVG; no-op unless labels changed.
  }

  function syncPadPreview() {
    const host = $('#padHost');
    if (!host) return;
    const ledBtn = $('#playerLeds button.active');
    const mask = ledBtn ? Number(ledBtn.dataset.leds) : 31;
    const mic = !!($('#micLed') && $('#micLed').checked);
    HP.paintPad(host, { color: state.light.color, leds: mask, mic });
  }

  function wirePadHover() {
    const host = $('#padHost');
    if (!host) return;

    host.addEventListener('pointermove', (e) => {
      const box = host.querySelector('[data-padtip]');
      if (!box) return;
      const el = e.target.closest('[data-b], [data-stick], [data-nav]');
      if (!el) {
        box.classList.remove('on');
        return;
      }
      const label = el.dataset.stick
        ? `${el.dataset.stick === 'left' ? 'Left' : 'Right'} stick — click to tune`
        : el.dataset.nav
        ? `${el.dataset.tip || 'Settings'} — click to open`
        : `${HP.tipFor(state.type, Number(el.dataset.b))} — click to inspect`;
      box.textContent = label;
      const rect = host.getBoundingClientRect();
      box.style.left = `${Math.round(e.clientX - rect.left + 16)}px`;
      box.style.top = `${Math.round(e.clientY - rect.top - 6)}px`;
      box.classList.add('on');
    });

    host.addEventListener('pointerleave', () => {
      const box = host.querySelector('[data-padtip]');
      if (box) box.classList.remove('on');
    });
  }

  function updateDevicePanel() {
    const pad = state.pad;
    const connected = !!pad;
    const label = connected ? HP.typeLabel(state.type, pad) : 'No controller';

    document.body.classList.toggle('is-live', connected);
    $('#deviceChip').classList.toggle('on', connected);
    $('#deviceChipText').textContent = connected ? label.toUpperCase() : 'NO CONTROLLER';
    $('#devicePill').textContent = connected ? 'ONLINE' : 'OFFLINE';
    $('#devicePill').classList.toggle('on', connected);
    $('#tDevice').textContent = label;
    $('#tType').textContent = pad && pad.demo ? 'DEMO' : state.type === 'playstation' ? 'PlayStation' : 'Xbox / generic';
    $('#tMapping').textContent = pad ? pad.mapping || 'non-standard' : '—';
    $('#tAxes').textContent = pad ? `${pad.axes.length} / ${Math.min(pad.buttons.length, 18)}` : '—';
  }

  /* ============================================================ */
  /* Live UI                                                      */
  /* ============================================================ */

  function buildAxisGrid() {
    const defs = [
      { id: 'LX', label: 'LEFT X', stick: true },
      { id: 'LY', label: 'LEFT Y', stick: true },
      { id: 'RX', label: 'RIGHT X', stick: true },
      { id: 'RY', label: 'RIGHT Y', stick: true },
      { id: 'L2', label: 'L2', trigger: true },
      { id: 'R2', label: 'R2', trigger: true }
    ];
    $('#axisGrid').innerHTML = defs
      .map(
        (d) => `<div class="axis ${d.trigger ? 'trigger' : ''}" data-axis="${d.id}">
        <div class="axis-top"><span>${d.label}</span><b>0.00</b></div>
        <div class="axis-track"><i class="axis-fill"></i></div>
      </div>`
      )
      .join('');
  }

  function buildButtonList() {
    const list = HP.buttonList(state.type);
    $('#buttonList').innerHTML = list
      .map(
        (b) => `<div class="bchip" data-bchip="${b.index}">
        <i class="led"></i><span class="bname">${b.label}</span><b class="bval">0</b>
      </div>`
      )
      .join('');
  }

  function buildTestGrid() {
    const list = HP.buttonList(state.type).filter((b) => b.index < 17);
    $('#testGrid').innerHTML = list
      .map(
        (b) => `<div class="test-cell" data-test="${b.index}">
        <span class="t-name">${b.label}</span><span class="t-idx">${String(b.index).padStart(2, '0')}</span>
      </div>`
      )
      .join('');
    ui.tests = new Map();
    $$('#testGrid .test-cell').forEach((el) => ui.tests.set(Number(el.dataset.test), el));
    updateTestUI();
  }

  function updateTestUI() {
    const total = 17;
    const done = Array.from(state.lab.tested).filter((i) => i < 17).length;
    $('#testPercent').textContent = `${Math.round((done / total) * 100)}% verified`;
    $('#testProgress').style.width = `${(done / total) * 100}%`;
    ui.tests.forEach((el, idx) => {
      const tested = state.lab.tested.has(idx);
      el.classList.toggle('hit', tested);
      el.classList.toggle('done', tested);
    });
  }

  function updateLiveUI() {
    const raw = state.raw;
    const view = state.viewMode === 'tuned' ? state.view : raw;

    const axisVals = {
      LX: view.sticks.left.x,
      LY: view.sticks.left.y,
      RX: view.sticks.right.x,
      RY: view.sticks.right.y,
      L2: view.buttons[6] ? view.buttons[6].value : 0,
      R2: view.buttons[7] ? view.buttons[7].value : 0
    };

    $$('#axisGrid .axis').forEach((el) => {
      const key = el.dataset.axis;
      const v = axisVals[key];
      const num = el.querySelector('b');
      const fill = el.querySelector('.axis-fill');
      num.textContent = key === 'L2' || key === 'R2' ? clamp(v, 0, 1).toFixed(2) : HP.fmt(v);

      if (key === 'L2' || key === 'R2') {
        fill.style.left = '0%';
        fill.style.width = `${clamp(v, 0, 1) * 100}%`;
      } else {
        const signed = clamp(v, -1, 1);
        fill.style.left = `${signed >= 0 ? 50 : 50 + signed * 50}%`;
        fill.style.width = `${Math.abs(signed) * 50}%`;
      }
    });

    let pressed = 0;
    $$('.bchip').forEach((el) => {
      const idx = Number(el.dataset.bchip);
      const b = view.buttons[idx] || { pressed: false, value: 0 };
      if (b.pressed) pressed++;
      el.classList.toggle('pressed', b.pressed);
      const valueEl = el.querySelector('.bval');
      if (valueEl) valueEl.textContent = b.pressed ? (b.value >= 0.99 ? '1' : b.value.toFixed(2)) : '0';
    });
    $('#pressedCount').textContent = `${pressed} / 17`;

    $('#tRate').textContent = state.rate.intervals.length ? `${observedHz()} Hz` : 'idle';
  }

  function observedHz() {
    const arr = state.rate.intervals;
    if (!arr.length) return 0;
    const sorted = arr.slice().sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    return median ? Math.round(1000 / median) : 0;
  }

  function updateSessionStats(now) {
    state.stats.times = state.stats.times.filter((t) => now - t < 60000);
    const apm = state.stats.times.length;
    if (apm > state.stats.peak) state.stats.peak = apm;

    $('#statPresses').textContent = state.stats.presses.toLocaleString();
    $('#statApm').textContent = state.stats.peak;
    $('#statTravel').textContent = Math.round(state.stats.travel).toLocaleString();
  }

  /* ============================================================ */
  /* Activity spark                                               */
  /* ============================================================ */

  function drawActivity() {
    const f = fit($('#activityCanvas'));
    if (!f) return;
    const { ctx, w, h } = f;
    const data = state.activity;
    const accent = cssVar('--accent') || '#22d3ee';

    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = (h / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (data.length < 2) return;
    const max = Math.max(1, ...data);
    const step = w / 63;

    ctx.beginPath();
    data.forEach((v, i) => {
      const x = i * step;
      const y = h - 6 - (v / max) * (h - 16);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, accent);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.lineTo((data.length - 1) * step, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.beginPath();
    data.forEach((v, i) => {
      const x = i * step;
      const y = h - 6 - (v / max) * (h - 16);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  /* ============================================================ */
  /* Drift lab                                                    */
  /* ============================================================ */

  function startDrift(ms) {
    if (!state.pad) {
      toast('Connect a controller first.', 'err');
      return;
    }
    const span = Number(ms) > 0 ? Number(ms) : 6000;
    state.drift = { active: true, till: performance.now() + span, points: [], done: false, max: 0, avg: 0, leftMax: 0, rightMax: 0 };
    $('#driftBtn').textContent = 'Scanning…';
    $('#driftBtn').disabled = true;
    $('#driftVerdict').className = 'verdict';
    $('#driftVerdict').textContent = 'scanning';
    $('#driftMax').textContent = '—';
    $('#driftAvg').textContent = '—';
    drawDrift();
  }

  function sampleDrift(now) {
    if (!state.drift.active) return;
    if (state.raw) {
      const p = {
        lx: state.raw.axes[0],
        ly: state.raw.axes[1],
        rx: state.raw.axes[2],
        ry: state.raw.axes[3]
      };
      if (state.drift.points.length < 2400) state.drift.points.push(p);
    }
    if (now >= state.drift.till) finishDrift();
  }

  function finishDrift() {
    const pts = state.drift.points;
    state.drift.active = false;
    state.drift.done = true;
    $('#driftBtn').textContent = 'Start 6s scan';
    $('#driftBtn').disabled = false;

    if (!pts.length) {
      $('#driftVerdict').className = 'verdict idle';
      $('#driftVerdict').textContent = 'no samples';
      return;
    }

    let lMax = 0;
    let rMax = 0;
    let sum = 0;
    for (const p of pts) {
      const l = Math.hypot(p.lx, p.ly);
      const r = Math.hypot(p.rx, p.ry);
      lMax = Math.max(lMax, l);
      rMax = Math.max(rMax, r);
      sum += Math.max(l, r);
    }

    const max = Math.max(lMax, rMax);
    const avg = sum / pts.length;
    state.drift.max = max;
    state.drift.avg = avg;
    state.drift.leftMax = lMax;
    state.drift.rightMax = rMax;

    const verdict = $('#driftVerdict');
    let cls = 'good';
    let text = 'clean';

    if (max >= 0.16) {
      cls = 'bad';
      text = 'drifting';
    } else if (max >= 0.09) {
      cls = 'warn';
      text = 'worn';
    } else if (max >= 0.04) {
      cls = 'warn';
      text = 'minor';
    }

    verdict.className = `verdict ${cls}`;
    verdict.textContent = text;
    $('#driftMax').textContent = `${(max * 100).toFixed(1)}%`;
    $('#driftAvg').textContent = `${(avg * 100).toFixed(1)}%`;
    $('#triggerVerdict').textContent = 'Squeeze both triggers fully to measure true travel.';

    if (max >= 0.09) {
      toast(`Stick drift detected (${(max * 100).toFixed(1)}%). Raise the deadzone in Stick Tuning.`, 'err');
    }

    drawDrift();
    updateHealth();
  }

  function drawDrift() {
    const f = fit($('#driftCanvas'));
    if (!f) return;
    const { ctx, w, h } = f;
    const accent = cssVar('--accent') || '#22d3ee';
    const accent2 = cssVar('--accent-2') || '#a855f7';
    const rings = [
      { r: 0.04, color: 'rgba(52,211,153,0.55)', label: 'clean' },
      { r: 0.09, color: 'rgba(251,191,36,0.5)', label: 'minor' },
      { r: 0.16, color: 'rgba(251,113,133,0.5)', label: 'drift' }
    ];

    const half = w / 2;
    const R = Math.max(26, Math.min(half * 0.3, h * 0.36));
    const cy = h / 2 + 6;

    const arenas = [
      { cx: half * 0.54, label: 'LEFT', color: accent, x: 'lx', y: 'ly' },
      { cx: half * 1.46, label: 'RIGHT', color: accent2, x: 'rx', y: 'ry' }
    ];

    // legend
    ctx.font = '8px Consolas, monospace';
    let lx = 14;
    rings.forEach((ring) => {
      ctx.fillStyle = ring.color;
      ctx.fillRect(lx, 11, 8, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillText(`${ring.label} < ${ring.r * 100}%`, lx + 12, 15);
      lx += 96;
    });

    arenas.forEach((arena) => {
      const { cx } = arena;

      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.055)';
      ctx.lineWidth = 1;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * R, cy - R);
        ctx.lineTo(cx + i * R, cy + R);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - R, cy + i * R);
        ctx.lineTo(cx + R, cy + i * R);
        ctx.stroke();
      }

      rings.forEach((ring) => {
        ctx.beginPath();
        ctx.arc(cx, cy, Math.min(R * 1.6, ring.r * R * 3.4), 0, Math.PI * 2);
        ctx.strokeStyle = ring.color;
        ctx.setLineDash([3, 5]);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
      });

      ctx.fillStyle = arena.color;
      ctx.globalAlpha = 0.5;
      state.drift.points.forEach((p, i) => {
        if (i % 2) return;
        ctx.fillRect(cx + p[arena.x] * R, cy + p[arena.y] * R, 1.7, 1.7);
      });
      ctx.globalAlpha = 1;

      ctx.beginPath();
      ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
      ctx.fillStyle = arena.color;
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.font = '8px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(arena.label, cx, cy + R + 18);
      ctx.textAlign = 'left';

      if (state.drift.done) {
        const max = arena.label === 'LEFT' ? state.drift.leftMax : state.drift.rightMax;
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = '9px Consolas, monospace';
        ctx.fillText(`${(max * 100).toFixed(1)}%`, cx + R + 8, cy + 3);
      }

      ctx.restore();
    });

    if (!state.drift.points.length) {
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.font = '10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Press "Start 6s scan" and keep hands off the sticks.', w / 2, h - 5);
      ctx.textAlign = 'left';
    }
  }

  /* ============================================================ */
  /* Health                                                       */
  /* ============================================================ */

  function updateHealth() {
    let got = 0;
    let max = 0;

    if (Array.from(state.lab.tested).some((i) => i < 17)) {
      max += 60;
      got += 60 * (Array.from(state.lab.tested).filter((i) => i < 17).length / 17);
    }
    if (state.drift.done) {
      max += 30;
      const m = state.drift.max;
      const rating = m < 0.04 ? 1 : m < 0.09 ? 0.7 : m < 0.16 ? 0.35 : 0;
      got += 30 * rating;
    }
    const testedCount = Array.from(state.lab.tested).filter((i) => i < 17).length;
    if (state.lab.triggerMax[0] > 0.05 || state.lab.triggerMax[1] > 0.05) {
      max += 10;
      got += 10 * Math.min(1, Math.max(state.lab.triggerMax[0], state.lab.triggerMax[1]) / 0.95);
    }

    const arc = $('#healthArc');
    const C = 2 * Math.PI * 52;

    if (!max) {
      $('#healthScore').textContent = '--';
      $('#healthNote').textContent = 'Run the button check and drift scan to score this pad.';
      arc.style.strokeDashoffset = C;
      return;
    }

    const score = Math.round((got / max) * 100);
    $('#healthScore').textContent = score;
    arc.style.strokeDashoffset = String(C * (1 - score / 100));
    arc.style.stroke = score >= 75 ? cssVar('--good') : score >= 45 ? cssVar('--warn') : cssVar('--bad');

    let note = '';
    if (testedCount > 0 && testedCount < 17) {
      note = `${17 - testedCount} button${17 - testedCount === 1 ? '' : 's'} untested. `;
    }
    if (state.drift.done) {
      note += `Max drift ${(state.drift.max * 100).toFixed(1)}%. `;
    }
    $('#healthNote').textContent = note || 'Looking good. Keep testing to raise confidence.';
  }

  /* ============================================================ */
  /* Rate / trigger lab                                           */
  /* ============================================================ */

  function sampleRate(now) {
    const raw = state.raw;
    if (!state.pad) return;

    const key =
      raw.axes.map((a) => a.toFixed(3)).join(',') +
      '|' +
      raw.buttons.map((b) => (b.pressed ? 1 : 0)).join('');

    if (key !== state.rate.lastKey) {
      if (state.rate.lastChange && now - state.rate.lastChange > 0.5) {
        state.rate.intervals.push(now - state.rate.lastChange);
        if (state.rate.intervals.length > 90) state.rate.intervals.shift();
      }
      state.rate.lastKey = key;
      state.rate.lastChange = now;
    }

    const summary = $('#rateSummary');
    if (summary) summary.textContent = `${state.rate.intervals.length} samples · ${state.pad.demo ? 'demo' : 'live'}`;

    const arr = state.rate.intervals;
    if (arr.length > 3) {
      const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
      const jitter = Math.sqrt(arr.reduce((a, b) => a + (b - mean) ** 2, 0) / arr.length);
      $('#rateAvg').textContent = observedHz();
      $('#rateJitter').textContent = jitter.toFixed(1);
    }
    $('#rateFrames').textContent = Math.round(state.rate.fps);
  }

  function drawRate() {
    if (state.tab !== 'lab') return;
    const f = fit($('#rateCanvas'));
    if (!f) return;
    const { ctx, w, h } = f;
    const accent = cssVar('--accent') || '#22d3ee';
    const arr = state.rate.intervals.slice(-70);

    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const y = (h / 4) * i + 8;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (!arr.length) {
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.font = '11px "Segoe UI", sans-serif';
      ctx.fillText('Move a stick to sample the input stream…', 12, h / 2);
      return;
    }

    const maxVal = Math.max(33, ...arr);
    const slot = w / Math.max(40, arr.length);
    arr.forEach((v, i) => {
      const bh = Math.max(2, (v / maxVal) * (h - 24));
      const x = i * slot + slot * 0.2;
      const bw = Math.max(1.5, slot * 0.62);
      const grad = ctx.createLinearGradient(0, h - bh, 0, h);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, 'rgba(0,0,0,0.1)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, h - bh - 6, bw, bh);
    });

    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = '8px Consolas, monospace';
    ctx.fillText(`${maxVal.toFixed(0)} ms`, 6, 12);
  }

  function drawFrame() {
    if (state.tab !== 'lab') return;
    const f = fit($('#frameCanvas'));
    if (!f) return;
    const { ctx, w, h } = f;
    const accent = cssVar('--accent') || '#22d3ee';
    const warn = cssVar('--warn') || '#fbbf24';
    const bad = cssVar('--bad') || '#fb7185';
    const arr = state.frameTimes.slice(-140);
    const budget = 16.7;
    const max = Math.max(20, ...arr);

    [budget, budget * 2].forEach((ms, i) => {
      const y = h - 8 - (ms / max) * (h - 22);
      ctx.strokeStyle = i ? 'rgba(251,113,133,0.22)' : 'rgba(255,255,255,0.12)';
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      ctx.font = '8px Consolas, monospace';
      ctx.fillText(`${ms.toFixed(0)} ms`, 4, y - 3);
    });

    if (!arr.length) return;

    const slot = w / 140;
    arr.forEach((ms, i) => {
      const bh = Math.max(1, (ms / max) * (h - 22));
      ctx.fillStyle = ms <= budget ? accent : ms <= budget * 2 ? warn : bad;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(i * slot, h - 8 - bh, Math.max(1, slot * 0.72), bh);
    });
    ctx.globalAlpha = 1;
  }

  function updateFrameHud() {
    const arr = state.frameTimes.slice(-140);
    if (!arr.length) return;
    const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
    const sorted = arr.slice().sort((a, b) => a - b);
    const p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))];

    $('#frameAvg').textContent = `${avg.toFixed(1)} ms`;
    $('#frameP99').textContent = `${p99.toFixed(1)} ms`;
    $('#frameBudget').textContent = `${Math.round((avg / 16.7) * 100)}%`;
    $('#frameSummary').textContent =
      avg < 17.5 ? 'smooth · 60 fps' : avg < 26 ? 'stable' : 'heavy frame';
    drawFrame();
  }

  function updateTriggerLab() {
    const l = state.raw.buttons[6] ? state.raw.buttons[6].value : 0;
    const r = state.raw.buttons[7] ? state.raw.buttons[7].value : 0;
    state.lab.triggerMax[0] = Math.max(state.lab.triggerMax[0], l);
    state.lab.triggerMax[1] = Math.max(state.lab.triggerMax[1], r);

    $('#trigLBar').style.width = `${clamp(l, 0, 1) * 100}%`;
    $('#trigRBar').style.width = `${clamp(r, 0, 1) * 100}%`;
    $('#trigLVal').textContent = `${Math.round(l * 100)}%`;
    $('#trigRVal').textContent = `${Math.round(r * 100)}%`;
  }

  /* ============================================================ */
  /* Diagnostics                                                  */
  /* ============================================================ */

  function computeDiagnostics() {
    const pad = state.pad;
    const tested = Array.from(state.lab.tested).filter((i) => i < 17).length;
    const hz = observedHz();
    const maxTrig = Math.max(state.lab.triggerMax[0], state.lab.triggerMax[1]);
    const frames = state.frameTimes.slice(-140);
    const avg = frames.length ? frames.reduce((a, b) => a + b, 0) / frames.length : 0;
    const hid = HP.hid.info();
    const zoneL = Number(tuning.left.precisionZone) || 0;
    const zoneR = Number(tuning.right.precisionZone) || 0;

    return [
      {
        label: 'Controller link',
        status: pad ? 'pass' : 'fail',
        note: pad ? (pad.demo ? 'demo pad' : 'live pad') : 'no controller'
      },
      {
        label: 'Button coverage',
        status: tested >= 17 ? 'pass' : tested >= 10 ? 'warn' : pad ? 'fail' : 'idle',
        note: `${tested}/17 tested`
      },
      {
        label: 'Stick drift',
        status: !state.drift.done ? 'idle' : state.drift.max < 0.04 ? 'pass' : state.drift.max < 0.09 ? 'warn' : 'fail',
        note: state.drift.done ? `${(state.drift.max * 100).toFixed(1)}% max` : 'run a scan'
      },
      {
        label: 'Trigger travel',
        status: maxTrig >= 0.9 ? 'pass' : maxTrig >= 0.5 ? 'warn' : maxTrig > 0.05 ? 'fail' : 'idle',
        note: `L ${Math.round(state.lab.triggerMax[0] * 100)}% · R ${Math.round(state.lab.triggerMax[1] * 100)}%`
      },
      {
        label: 'Input rate',
        status: hz >= 55 ? 'pass' : hz >= 30 ? 'warn' : 'idle',
        note: hz ? `${hz} Hz` : 'move a stick'
      },
      {
        label: 'HID link',
        status: hid.connected ? 'pass' : 'na',
        note: hid.connected ? hid.name : 'not connected'
      },
      {
        label: 'Frame pacing',
        status: !avg ? 'idle' : avg <= 17.5 ? 'pass' : avg <= 26 ? 'warn' : 'fail',
        note: avg ? `${avg.toFixed(1)} ms avg` : 'warming up'
      },
      {
        label: 'Precision zone',
        status: zoneL || zoneR ? 'pass' : 'na',
        note: zoneL || zoneR ? `L ${Math.round(zoneL * 100)}% · R ${Math.round(zoneR * 100)}%` : 'not used'
      }
    ];
  }

  function renderDiagnostics() {
    const list = $('#diagList');
    if (!list) return { items: state.diag.items, score: state.diag.score };
    const items = computeDiagnostics();
    const scored = items.filter((i) => i.status !== 'idle' && i.status !== 'na');
    const score = scored.length
      ? Math.round((scored.reduce((a, i) => a + (i.status === 'pass' ? 1 : i.status === 'warn' ? 0.5 : 0), 0) / scored.length) * 100)
      : 0;

    state.diag.items = items;
    state.diag.score = score;
    list.innerHTML = items
      .map(
        (i) => `<div class="diag-item ${i.status}">
          <i class="diag-dot"></i><b>${escapeHtml(i.label)}</b><small>${escapeHtml(i.note)}</small>
          <span class="diag-state">${i.status === 'na' ? 'n/a' : i.status}</span>
        </div>`
      )
      .join('');

    const pill = $('#diagPill');
    if (pill) {
      const text = state.diag.busy ? 'SCANNING' : !scored.length ? 'IDLE' : score >= 90 ? 'PASS' : score >= 60 ? 'WARN' : 'ISSUES';
      pill.textContent = text;
      pill.classList.toggle('on', !state.diag.busy && text === 'PASS');
      pill.classList.toggle('warn', text === 'WARN');
      pill.classList.toggle('bad', text === 'ISSUES');
    }

    return { items, score };
  }

  function diagnosticReport() {
    const { items, score } = renderDiagnostics();
    const pad = state.pad;
    const hid = HP.hid.info();
    const lines = [
      `HyperPad${state.appVersion ? ` ${state.appVersion}` : ''} — controller report`,
      `Device: ${pad ? HP.typeLabel(state.type, pad) : 'none'}`,
      `HID: ${hid.connected ? hid.name : 'not connected'}`,
      `Score: ${items.some((i) => i.status !== 'idle' && i.status !== 'na') ? `${score}/100` : 'no data'}`,
      ''
    ];
    items.forEach((i) => lines.push(`[${i.status.toUpperCase()}] ${i.label}: ${i.note}`));
    return lines.join('\n');
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {
      /* fall back below */
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  function runDiagnostics() {
    if (state.diag.busy) return;
    if (!state.pad) {
      renderDiagnostics();
      toast('Connect a controller to run the full check.', 'err');
      return;
    }
    state.diag.busy = true;
    renderDiagnostics();
    if (!state.drift.active) startDrift(3000);
    setTimeout(() => {
      state.diag.busy = false;
      const res = renderDiagnostics();
      toast(
        res.score >= 90 ? `Diagnostics clean — ${res.score}/100.` : `Diagnostics finished — ${res.score}/100. Check the amber rows.`,
        res.score >= 90 ? null : 'err'
      );
    }, 3400);
  }

  /* ============================================================ */
  /* Calibration wizard                                           */
  /* ============================================================ */

  const CAL_STEPS = [
    { name: 'Centre check', hint: 'Hands off both sticks', dur: 1200 },
    { name: 'Left stick circle', hint: 'Roll it around the rim', dur: 2600 },
    { name: 'Right stick circle', hint: 'Roll it around the rim', dur: 2600 },
    { name: 'Trigger sweep', hint: 'Squeeze L2 and R2 fully', dur: 2400 },
    { name: 'Button sweep', hint: 'Press every button once', dur: 4200 }
  ];

  function buildCalUI() {
    const host = $('#calSteps');
    if (!host) return;
    host.innerHTML = CAL_STEPS.map(
      (s, i) => `<div class="cal-step" data-calstep="${i}">
        <i class="cs-dot"></i>
        <div><b>${s.name}</b><small>${s.hint}</small></div>
        <span class="cs-state">waiting</span>
      </div>`
    ).join('');
    updateCalUI();
  }

  function updateCalUI() {
    const c = state.cal;
    const step = CAL_STEPS[c.step];
    $$('#calSteps .cal-step').forEach((row, i) => {
      row.classList.toggle('done', c.done || i < c.step);
      row.classList.toggle('active', c.active && i === c.step);
      const st = row.querySelector('.cs-state');
      if (st) st.textContent = c.done || i < c.step ? 'done' : c.active && i === c.step ? 'now' : 'waiting';
    });
    const label = $('#calStepLabel');
    if (label) {
      label.textContent = c.active && step ? `step ${c.step + 1} / ${CAL_STEPS.length} · ${step.name.toLowerCase()}` : c.done ? 'complete' : 'idle';
    }
    const bar = $('#calBar');
    if (bar) {
      const frac = c.active && step
        ? (c.step + clamp((performance.now() - c.stepStart) / step.dur, 0, 1)) / CAL_STEPS.length
        : c.done
        ? 1
        : 0;
      bar.style.width = `${Math.round(frac * 100)}%`;
    }
  }

  function startCalibration() {
    if (!state.pad) return toast('Connect a controller first.', 'err');
    state.cal = {
      active: true,
      step: 0,
      stepStart: performance.now(),
      noise: [0, 0],
      ranges: [
        { minX: 1, maxX: -1, minY: 1, maxY: -1 },
        { minX: 1, maxX: -1, minY: 1, maxY: -1 }
      ],
      trig: [0, 0],
      pressed: new Set(),
      done: false,
      rec: null
    };
    $('#calApply').disabled = true;
    $('#calResult').textContent = 'Sampling…';
    updateCalUI();
    toast('Calibration started — hands off the sticks for the centre check.');
  }

  function sampleCalibration(now) {
    const c = state.cal;
    if (!c.active) return;
    const raw = state.raw;

    if (c.step === 0) {
      c.noise[0] = Math.max(c.noise[0], Math.hypot(raw.axes[0], raw.axes[1]));
      c.noise[1] = Math.max(c.noise[1], Math.hypot(raw.axes[2], raw.axes[3]));
    } else if (c.step === 1 || c.step === 2) {
      const base = c.step === 1 ? 0 : 2;
      const r = c.ranges[base / 2];
      r.minX = Math.min(r.minX, raw.axes[base]);
      r.maxX = Math.max(r.maxX, raw.axes[base]);
      r.minY = Math.min(r.minY, raw.axes[base + 1]);
      r.maxY = Math.max(r.maxY, raw.axes[base + 1]);
    } else if (c.step === 3) {
      c.trig[0] = Math.max(c.trig[0], (raw.buttons[6] && raw.buttons[6].value) || 0);
      c.trig[1] = Math.max(c.trig[1], (raw.buttons[7] && raw.buttons[7].value) || 0);
    } else if (c.step === 4) {
      for (let i = 0; i < 17; i++) if (raw.buttons[i] && raw.buttons[i].pressed) c.pressed.add(i);
    }

    if (c.step === 4 && c.pressed.size >= 17) return finishCalibration();
    if (now - c.stepStart >= CAL_STEPS[c.step].dur) nextCalStep(now);
  }

  function nextCalStep(now) {
    const c = state.cal;
    if (!c.active) return;
    if (c.step >= CAL_STEPS.length - 1) return finishCalibration();
    c.step++;
    c.stepStart = now;
    updateCalUI();
    toast(`Calibration: ${CAL_STEPS[c.step].hint.toLowerCase()}.`);
  }

  function finishCalibration() {
    const c = state.cal;
    c.active = false;
    c.done = true;
    const noise = Math.max(c.noise[0], c.noise[1]);
    const deadzone = clamp(Math.round((noise + 0.02) * 100) / 100, 0.05, 0.18);
    c.rec = { deadzone, noise, trig: c.trig.slice(), pressed: c.pressed.size };
    $('#calApply').disabled = false;
    $('#calResult').textContent = `deadzone ${deadzone.toFixed(2)} · buttons ${c.pressed.size}/17 · triggers ${Math.round(Math.max(c.trig[0], c.trig[1]) * 100)}%`;
    updateCalUI();
    toast(`Calibration done — recommended deadzone ${deadzone.toFixed(2)}.`);
  }

  function applyCalibration() {
    const rec = state.cal.rec;
    if (!rec) return;
    for (const side of ['left', 'right']) tuning[side].deadzone = rec.deadzone;
    tuning.preset = 'custom';
    syncTuneUI();
    drawTuning(true);
    saveProfiles();
    pushOverlayConfig();
    toast(`Deadzone ${rec.deadzone.toFixed(2)} applied to both sticks.`);
  }

  /* ============================================================ */
  /* Input monitor                                                */
  /* ============================================================ */

  function sampleScope(now) {
    if (state.scope.frozen) return;
    const raw = state.raw;
    const arr = state.scope.samples;
    arr.push({
      t: now,
      lx: raw.axes[0],
      ly: raw.axes[1],
      rx: raw.axes[2],
      ry: raw.axes[3],
      tl: (raw.buttons[6] && raw.buttons[6].value) || 0,
      tr: (raw.buttons[7] && raw.buttons[7].value) || 0
    });
    const cutoff = now - state.scope.window * 1000 - 1200;
    while (arr.length && arr[0].t < cutoff) arr.shift();
    if (arr.length > 2400) arr.splice(0, arr.length - 2400);
  }

  function drawMonitor() {
    if (state.tab !== 'lab') return;
    const f = fit($('#monitorCanvas'));
    if (!f) return;
    const { ctx, w, h } = f;
    const accent = cssVar('--accent') || '#22d3ee';
    const accent2 = cssVar('--accent-2') || '#a855f7';
    const accent3 = cssVar('--accent-3') || '#f472b6';
    const warn = cssVar('--warn') || '#fbbf24';
    const win = state.scope.window * 1000;
    const arr = state.scope.samples;
    const now = arr.length ? arr[arr.length - 1].t : performance.now();
    const top = 12;
    const bottom = h - 34;
    const trigTop = h - 26;
    const mid = (top + bottom) / 2;
    const half = (bottom - top) / 2 - 4;
    const xAt = (t) => w - ((now - t) / win) * w;

    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = top + ((bottom - top) / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let i = 1; i <= 4; i++) {
      const x = (w / 4) * i;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(0, mid);
    ctx.lineTo(w, mid);
    ctx.stroke();
    ctx.setLineDash([]);

    if (arr.length > 1) {
      const traces = [
        { key: 'lx', color: accent, dash: [], alpha: 0.95 },
        { key: 'ly', color: accent, dash: [3, 3], alpha: 0.45 },
        { key: 'rx', color: accent2, dash: [], alpha: 0.95 },
        { key: 'ry', color: accent2, dash: [3, 3], alpha: 0.45 }
      ];
      traces.forEach((tr) => {
        ctx.beginPath();
        arr.forEach((s, i) => {
          const x = xAt(s.t);
          const y = mid - (s[tr.key] || 0) * half;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = tr.color;
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = tr.alpha;
        ctx.setLineDash(tr.dash);
        ctx.shadowColor = tr.color;
        ctx.shadowBlur = tr.dash.length ? 0 : 6;
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
      });

      const trig = (key, color) => {
        ctx.beginPath();
        ctx.moveTo(xAt(arr[0].t), trigTop + 18);
        arr.forEach((s) => ctx.lineTo(xAt(s.t), trigTop + 18 - (s[key] || 0) * 16));
        ctx.lineTo(xAt(arr[arr.length - 1].t), trigTop + 18);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.5;
        ctx.fill();
        ctx.globalAlpha = 1;
      };
      trig('tl', accent3);
      trig('tr', warn);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.font = '11px "Segoe UI", sans-serif';
      ctx.fillText('Move the sticks to feed the monitor…', 12, mid);
    }

    const last = arr[arr.length - 1];
    const readout = $('#monitorReadout');
    if (readout) {
      readout.textContent = last
        ? `L ${Math.hypot(last.lx, last.ly).toFixed(2)} · R ${Math.hypot(last.rx, last.ry).toFixed(2)} · T ${Math.round(Math.max(last.tl, last.tr) * 100)}%`
        : 'L 0.00 · R 0.00 · T 0%';
    }
    const freeze = $('#monitorFreeze');
    if (freeze) {
      freeze.textContent = state.scope.frozen ? 'Resume' : 'Freeze';
      freeze.classList.toggle('on', state.scope.frozen);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.font = '8px Consolas, monospace';
    ctx.fillText(state.scope.frozen ? 'FROZEN' : 'LIVE', 6, 9);
    ctx.textAlign = 'right';
    ctx.fillText(`${(win / 1000).toFixed(0)}s window`, w - 6, 9);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillText('L2', 6, h - 4);
    ctx.fillText('R2', 30, h - 4);
  }

  /* ============================================================ */
  /* Tuning UI                                                    */
  /* ============================================================ */

  function buildTuningUI() {
    const mk = (side) => `
      <div class="card tune-card" data-tune="${side}">
        <div class="card-head">
          <span class="label">${side === 'left' ? 'LEFT STICK' : 'RIGHT STICK'}</span>
          <span class="pill" data-pill="${side}">0.00 → 0.00</span>
        </div>
        <div class="tune-top">
          <canvas class="stick-visual" data-stickvisual="${side}"></canvas>
          <canvas class="curve-visual" data-curve="${side}"></canvas>
        </div>
        <div class="tune-meta"><span>RAW</span><span>CURVE</span><span>SHAPED</span></div>
        <div class="slider-row"><span>Deadzone</span><input type="range" data-cfg="deadzone" min="0" max="0.4" step="0.01" /><b data-val="deadzone"></b></div>
        <div class="slider-row"><span>Curve</span><input type="range" data-cfg="exponent" min="0.4" max="3" step="0.05" /><b data-val="exponent"></b></div>
        <div class="slider-row"><span>Sens</span><input type="range" data-cfg="sensitivity" min="0.5" max="2" step="0.01" /><b data-val="sensitivity"></b></div>
        <div class="zone-block">
          <div class="zone-head"><span class="label tiny">PRECISION ZONE</span><span class="muted tiny" data-zonebadge="${side}">off</span></div>
          <div class="slider-row"><span>Zone</span><input type="range" data-cfg="precisionZone" min="0" max="0.85" step="0.01" /><b data-val="precisionZone"></b></div>
          <div class="slider-row"><span>Micro damp</span><input type="range" data-cfg="precisionDamping" min="0" max="0.9" step="0.01" /><b data-val="precisionDamping"></b></div>
        </div>
        <div class="tune-toggles">
          <label class="tune-toggle"><input type="checkbox" data-cfg="invertX" /> Invert X</label>
          <label class="tune-toggle"><input type="checkbox" data-cfg="invertY" /> Invert Y</label>
          <button class="btn small subtle tune-reset" data-reset="${side}">Reset</button>
        </div>
      </div>`;

    $('#tuneGrid').innerHTML = mk('left') + mk('right');

    $$('#tuneGrid .tune-card').forEach((card) => {
      const side = card.dataset.tune;
      ui.tune[side] = {
        card,
        stick: card.querySelector('[data-stickvisual]'),
        curve: card.querySelector('[data-curve]'),
        pill: card.querySelector('[data-pill]')
      };

      card.querySelectorAll('[data-cfg]').forEach((input) => {
        input.addEventListener('input', () => {
          const cfg = tuning[side];
          const key = input.dataset.cfg;
          cfg[key] = input.type === 'checkbox' ? input.checked : Number(input.value);
          tuning.preset = 'custom';
          syncTuneUI();
          drawTuning(true);
          saveProfiles();
          pushOverlayConfig();
        });
      });

      card.querySelector('[data-reset]').addEventListener('click', () => {
        tuning[side] = HP.defaultStick();
        syncTuneUI();
        drawTuning(true);
        saveProfiles();
        pushOverlayConfig();
      });
    });
  }

  function syncTuneUI() {
    $('#tuningEnabled').checked = !!tuning.enabled;

    for (const side of ['left', 'right']) {
      const refs = ui.tune[side];
      if (!refs) continue;
      const cfg = tuning[side];
      refs.card.querySelectorAll('[data-cfg]').forEach((input) => {
        const key = input.dataset.cfg;
        if (input.type === 'checkbox') input.checked = !!cfg[key];
        else input.value = cfg[key];
      });
      refs.card.querySelector('[data-val="deadzone"]').textContent = Number(cfg.deadzone).toFixed(2);
      refs.card.querySelector('[data-val="exponent"]').textContent = `${Number(cfg.exponent).toFixed(2)}×`;
      refs.card.querySelector('[data-val="sensitivity"]').textContent = `${Number(cfg.sensitivity).toFixed(2)}×`;
      refs.card.querySelector('[data-val="precisionZone"]').textContent = `${Math.round((Number(cfg.precisionZone) || 0) * 100)}%`;
      refs.card.querySelector('[data-val="precisionDamping"]').textContent = `${Math.round((Number(cfg.precisionDamping) || 0) * 100)}%`;
      const zoneOn = (Number(cfg.precisionZone) || 0) > 0.001;
      const badge = refs.card.querySelector('[data-zonebadge]');
      if (badge) badge.textContent = zoneOn ? `aim ×${(1 - (Number(cfg.precisionDamping) || 0)).toFixed(2)}` : 'off';
    }

    $$('.preset-row [data-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === tuning.preset);
    });

    $$('[data-aimzone]').forEach((btn) => {
      const p = HP.AIM_PRESETS[btn.dataset.aimzone];
      const match =
        p &&
        ['left', 'right'].every(
          (side) =>
            Math.abs((Number(tuning[side].precisionZone) || 0) - p.zone) < 0.001 &&
            Math.abs((Number(tuning[side].precisionDamping) || 0) - p.damping) < 0.001
        );
      btn.classList.toggle('active', !!match);
    });
  }

  function drawTuning(force) {
    if (state.tab !== 'tuning' && !force) return;

    for (const side of ['left', 'right']) {
      const refs = ui.tune[side];
      if (!refs) continue;
      const cfg = tuning[side];
      const rawX = side === 'left' ? state.raw.axes[0] : state.raw.axes[2];
      const rawY = side === 'left' ? state.raw.axes[1] : state.raw.axes[3];
      const rawMag = Math.hypot(rawX, rawY);
      const shaped = HP.shapeStick(rawX, rawY, cfg);
      refs.pill.textContent = `${rawMag.toFixed(2)} → ${shaped.mag.toFixed(2)}`;

      drawStickVisual(refs.stick, cfg, rawX, rawY, shaped);
      drawCurve(refs.curve, cfg, rawMag, shaped.mag);
    }
  }

  function drawStickVisual(canvas, cfg, rawX, rawY, shaped) {
    const f = fit(canvas);
    if (!f) return;
    const { ctx, w, h } = f;
    const accent = cssVar('--accent') || '#22d3ee';
    const accent2 = cssVar('--accent-2') || '#a855f7';
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) / 2 - 12;

    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, cfg.deadzone * R), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.setLineDash([2, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    const zone = clamp(Number(cfg.precisionZone) || 0, 0, 0.9);
    if (zone > 0.001) {
      ctx.beginPath();
      ctx.arc(cx, cy, zone * R, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(244,114,182,0.05)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(244,114,182,0.55)';
      ctx.setLineDash([3, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + rawX * R, cy + rawY * R);
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx + rawX * R, cy + rawY * R, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + shaped.x * R, cy + shaped.y * R);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx + shaped.x * R, cy + shaped.y * R, 5, 0, Math.PI * 2);
    ctx.fillStyle = accent2;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.font = '8px Consolas, monospace';
    ctx.fillText('DEADZONE', 10, h - 9);
    if (zone > 0.001) {
      ctx.fillStyle = 'rgba(244,114,182,0.75)';
      ctx.fillText('PRECISION', 10, h - 20);
    }
  }

  function drawCurve(canvas, cfg, rawMag, shapedMag) {
    const f = fit(canvas);
    if (!f) return;
    const { ctx, w, h } = f;
    const accent = cssVar('--accent') || '#22d3ee';
    const pad = 14;
    const plotW = w - pad * 2;
    const plotH = h - pad * 2 - 8;

    const px = (v) => pad + v * plotW;
    const py = (v) => pad + (1 - v) * plotH;

    ctx.strokeStyle = 'rgba(255,255,255,0.055)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(px(i / 4), pad);
      ctx.lineTo(px(i / 4), pad + plotH);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pad, py(i / 4));
      ctx.lineTo(pad + plotW, py(i / 4));
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(px(0), py(0));
    ctx.lineTo(px(1), py(1));
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.setLineDash([4, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    const zone = clamp(Number(cfg.precisionZone) || 0, 0, 0.9);
    if (zone > 0.001) {
      ctx.fillStyle = 'rgba(244,114,182,0.055)';
      ctx.fillRect(px(0), pad, px(zone) - px(0), plotH);
      ctx.strokeStyle = 'rgba(244,114,182,0.5)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(px(zone), pad);
      ctx.lineTo(px(zone), pad + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(244,114,182,0.75)';
      ctx.font = '7px Consolas, monospace';
      ctx.fillText('AIM ZONE', px(zone) + 4, pad + 9);
    }

    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const input = i / 60;
      const out = clamp(Math.pow(input, cfg.exponent) * cfg.sensitivity, 0, 1);
      const x = px(input);
      const y = py(out);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const input = i / 60;
      const out = HP.shapeMag(input, cfg);
      const x = px(input);
      const y = py(out);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;

    const dotX = px(clamp(rawMag, 0, 1));
    const dotY = py(clamp(shapedMag, 0, 1));
    ctx.beginPath();
    ctx.arc(dotX, dotY, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(dotX, dotY, 8, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.font = '8px Consolas, monospace';
    ctx.fillText('INPUT', pad + plotW - 32, h - 3);
    ctx.save();
    ctx.translate(9, pad + 38);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('OUTPUT', 0, 0);
    ctx.restore();
  }

  function applyPreset(name) {
    const p = HP.PRESETS[name];
    if (!p) return;
    for (const side of ['left', 'right']) {
      tuning[side].deadzone = p.deadzone;
      tuning[side].exponent = p.exponent;
      tuning[side].sensitivity = p.sensitivity;
    }
    tuning.preset = name;
    syncTuneUI();
    drawTuning(true);
    saveProfiles();
    pushOverlayConfig();
    toast(`${p.name} curve applied to both sticks.`);
  }

  function applyAimPreset(name) {
    const p = HP.AIM_PRESETS[name];
    if (!p) return;
    for (const side of ['left', 'right']) {
      tuning[side].precisionZone = p.zone;
      tuning[side].precisionDamping = p.damping;
    }
    tuning.preset = 'custom';
    syncTuneUI();
    drawTuning(true);
    saveProfiles();
    pushOverlayConfig();
    toast(
      p.zone
        ? `${p.name} precision zone applied — small corrections are damped, flicks stay fast.`
        : 'Precision zone off — raw curve restored.'
    );
  }

  /* ============================================================ */
  /* Remap UI                                                     */
  /* ============================================================ */

  function buildRemapTable() {
    const list = HP.buttonList(state.type);
    const options = ['<option value="-1">— keep —</option>']
      .concat(list.map((b) => `<option value="${b.index}">${b.label}</option>`))
      .join('');

    $('#remapTable').innerHTML = list
      .map((b) => {
        const mapped = Object.prototype.hasOwnProperty.call(remap.map, b.index);
        const target = mapped ? Number(remap.map[b.index]) : -1;
        return `<div class="remap-row ${mapped ? 'mapped' : ''}" data-row="${b.index}">
          <span class="remap-index">${String(b.index).padStart(2, '0')}</span>
          <span class="remap-src">${b.label}</span>
          <span class="remap-arrow">→</span>
          <select data-target="${b.index}">
            ${options.replace(`value="${target}"`, `value="${target}" selected`)}
          </select>
          <button class="remap-listen" data-listen="${b.index}">learn</button>
        </div>`;
      })
      .join('');

    $('#remapEnable').checked = !!remap.enabled;
    $('#remapSwap').checked = !!remap.swapSticks;
    $('#remapInvY').checked = !!remap.invertY;
  }

  function setMapping(src, target) {
    if (target == null || target < 0 || target === src) delete remap.map[src];
    else remap.map[src] = target;
    buildRemapTable();
    saveProfiles();
    pushOverlayConfig();
  }

  function applyRemapPreset(name) {
    if (name === 'default') {
      remap.map = {};
      remap.swapSticks = false;
      remap.invertY = false;
    } else if (name === 'swapab') {
      remap.map = { 0: 1, 1: 0 };
    } else if (name === 'southpaw') {
      remap.swapSticks = true;
    } else if (name === 'claw') {
      remap.map = { 4: 0 };
    }
    buildRemapTable();
    saveProfiles();
    pushOverlayConfig();
    toast(`Remap preset: ${name}.`);
  }

  function buildVirtualOut() {
    $('#virtualOut').innerHTML = HP.buttonList(state.type)
      .map((b) => `<span class="vchip" data-vchip="${b.index}">${b.label}<small>${b.index}</small></span>`)
      .join('');
    ui.virtual = $$('#virtualOut .vchip');
  }

  function updateVirtualOut() {
    const b = state.view.buttons;
    ui.virtual.forEach((el) => {
      el.classList.toggle('on', !!(b[Number(el.dataset.vchip)] && b[Number(el.dataset.vchip)].pressed));
    });
  }

  function setCapture(next) {
    state.capture = next;
    $$('.remap-row').forEach((row) => row.classList.remove('capturing'));

    if (!next) {
      $('#remapHint').textContent = 'Press Listen, then hit a button on your pad. Pick a target to complete the swap.';
      return;
    }

    if (next.row != null) {
      const row = $(`.remap-row[data-row="${next.row}"]`);
      if (row) row.classList.add('capturing');
      $('#remapHint').textContent = `Listening — press the target button for "${HP.buttonList(state.type)[next.row].label}".`;
    } else {
      $('#remapHint').textContent = 'Listening — press the button you want to remap.';
    }
  }

  function handleCapture(pressedIdx) {
    if (!state.capture) return;
    if (state.capture.row == null) {
      setCapture({ row: pressedIdx });
    } else {
      setMapping(state.capture.row, pressedIdx);
      toast(`Remapped ${HP.buttonList(state.type)[state.capture.row].label} → ${HP.buttonList(state.type)[pressedIdx].label}.`);
      setCapture(null);
    }
  }

  /* ============================================================ */
  /* Macros                                                       */
  /* ============================================================ */

  function prepareClip(clip) {
    if (!clip || !clip.frames || !clip.frames.length) return clip;
    const segments = [];
    for (let b = 0; b < 17; b++) {
      let startT = null;
      clip.frames.forEach((f, i) => {
        const on = !!(f.b && f.b[b]);
        if (on && startT == null) startT = f.t;
        if (!on && startT != null) {
          segments.push({ b, start: startT, end: f.t });
          startT = null;
        } else if (on && i === clip.frames.length - 1) {
          segments.push({ b, start: startT, end: clip.duration });
          startT = null;
        }
      });
    }
    clip.segments = segments;
    return clip;
  }

  function buildGhost() {
    $('#macroGhost').innerHTML = HP.buttonList(state.type)
      .map((b) => `<div class="gchip" data-gchip="${b.index}">${b.label}</div>`)
      .join('');
    ui.ghost = $$('#macroGhost .gchip');
  }

  function recordMacro() {
    state.macro.recording = true;
    state.macro.playing = false;
    state.macro.start = performance.now();
    state.macro.frames = [];
    state.macro.clip = null;
    state.macro.playT = 0;
    state.macro.seek = 0;
    state.macro.pan = 0;
    $('#macroRec').classList.add('on');
    $('#macroRec').textContent = 'Recording…';
    $('#macroSave').disabled = true;
    ui.ghost.forEach((el) => el.classList.remove('on'));
    toast('Recording — mash your combo.');
  }

  function stopMacro(auto) {
    if (!state.macro.recording) return;
    state.macro.recording = false;
    $('#macroRec').classList.remove('on');
    $('#macroRec').textContent = 'Record';

    if (state.macro.frames.length > 2) {
      const frames = state.macro.frames;
      const clip = prepareClip({
        id: 'm' + Date.now().toString(36),
        name: 'Clip ' + (macros.length + 1),
        duration: frames[frames.length - 1].t,
        frames: frames.slice(),
        created: Date.now()
      });
      state.macro.clip = clip;
      $('#macroSave').disabled = false;
      toast(auto ? 'Recording hit the 20s limit.' : `Clip captured — ${clip.duration.toFixed(2)}s.`);
    } else {
      toast('Clip too short — hold Record a little longer.', 'err');
    }
    drawTimeline(true);
  }

  function sampleMacro(now) {
    const m = state.macro;
    if (m.recording) {
      const t = (now - m.start) / 1000;
      if (t > 20) {
        stopMacro(true);
        return;
      }
      const frame = {
        t,
        b: new Array(17).fill(false),
        a: state.raw.axes.slice(0, 4),
        tr: [
          (state.raw.buttons[6] && state.raw.buttons[6].value) || 0,
          (state.raw.buttons[7] && state.raw.buttons[7].value) || 0
        ]
      };
      for (let i = 0; i < 17; i++) frame.b[i] = !!(state.raw.buttons[i] && state.raw.buttons[i].pressed);
      m.frames.push(frame);
      return;
    }

    if (m.playing && m.clip) {
      const local = ((now - m.playStart) / 1000) * m.speed;
      if (local >= m.clip.duration) {
        if (m.loop) {
          m.playStart = now;
          m.playT = 0;
          return;
        }
        m.playing = false;
        m.playT = 0;
        ui.ghost.forEach((el) => el.classList.remove('on'));
        drawTimeline(true);
        return;
      }
      m.playT = local;
      const frames = m.clip.frames;
      const idx = clamp(Math.round((local / m.clip.duration) * (frames.length - 1)), 0, frames.length - 1);
      const b = frames[idx].b;
      ui.ghost.forEach((el, i) => el.classList.toggle('on', !!b[i]));
    }
  }

  function playMacro(clip) {
    const target = clip || state.macro.clip;
    if (!target) {
      toast('Record or pick a clip first.', 'err');
      return;
    }
    const m = state.macro;
    if (clip) m.seek = 0;
    m.clip = target;
    m.playing = true;
    m.speed = Number($('#macroSpeed').value) || 1;
    m.loop = !!($('#macroLoop') && $('#macroLoop').checked);
    m.playT = clamp(Number(m.seek) || 0, 0, Math.max(0, target.duration - 0.01));
    m.playStart = performance.now() - (m.playT / m.speed) * 1000;
    drawTimeline(true);
  }

  function stopPlayback() {
    state.macro.playing = false;
    state.macro.playT = 0;
    state.macro.seek = 0;
    ui.ghost.forEach((el) => el.classList.remove('on'));
    drawTimeline(true);
  }

  function macroDuration() {
    const m = state.macro;
    return Math.max(0.4, m.recording ? (performance.now() - m.start) / 1000 : m.clip ? m.clip.duration : 1);
  }

  function frameSegments(frames, duration) {
    const out = [];
    for (let b = 0; b < 17; b++) {
      let start = null;
      for (let i = 0; i < frames.length; i++) {
        const on = !!(frames[i].b && frames[i].b[b]);
        if (on && start == null) start = frames[i].t;
        if (!on && start != null) {
          out.push({ b, start, end: frames[i].t });
          start = null;
        } else if (on && i === frames.length - 1 && start != null) {
          out.push({ b, start, end: duration });
          start = null;
        }
      }
    }
    return out;
  }

  function timelineView(duration) {
    const m = state.macro;
    const zoom = clamp(Number(m.zoom) || 1, 1, 16);
    const win = duration / zoom;
    const start = m.recording
      ? Math.max(0, duration - win)
      : clamp(Number(m.pan) || 0, 0, 1) * Math.max(0, duration - win);
    return { zoom, win, start };
  }

  function drawTimeline(force) {
    if (state.tab !== 'macros' && !force) return;
    const m = state.macro;
    const f = fit($('#macroTimeline'));
    if (!f) return;
    const { ctx, w, h } = f;

    if (!m.clip && !m.recording) {
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.font = '11px "Segoe UI", sans-serif';
      ctx.fillText('No clip loaded — press Record and play something.', 16, h / 2);
      return;
    }

    const accent = cssVar('--accent') || '#22d3ee';
    const accent2 = cssVar('--accent-2') || '#a855f7';
    const accent3 = cssVar('--accent-3') || '#f472b6';
    const warn = cssVar('--warn') || '#fbbf24';

    const duration = macroDuration();
    const view = timelineView(duration);
    const padL = 10;
    const padR = 10;
    const laneTop = 12;
    const laneH = 84;
    const trigTop = laneTop + laneH + 4;
    const trigH = 16;
    const stickTop = trigTop + trigH + 10;
    const stickH = Math.max(18, h - stickTop - 26);
    const plotW = w - padL - padR;
    const xAt = (t) => padL + ((t - view.start) / view.win) * plotW;

    ctx.strokeStyle = 'rgba(255,255,255,0.055)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const x = padL + (i / 10) * plotW;
      const t = view.start + (i / 10) * view.win;
      ctx.beginPath();
      ctx.moveTo(x, laneTop);
      ctx.lineTo(x, h - 10);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.font = '8px Consolas, monospace';
      ctx.fillText(`${t.toFixed(t < 10 ? 2 : 1)}s`, Math.min(x + 2, w - 34), h - 1);
    }

    const laneRow = laneH / 17;
    for (let b = 0; b < 17; b++) {
      const y = laneTop + b * laneRow;
      ctx.fillStyle = b % 2 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(padL, y, plotW, Math.max(1, laneRow - 1));
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, laneTop, plotW, h - laneTop - 10);
    ctx.clip();

    const segments = m.recording ? frameSegments(m.frames, duration) : (m.clip && m.clip.segments) || [];
    segments.forEach((s) => {
      if (s.end < view.start || s.start > view.start + view.win) return;
      const x = xAt(Math.max(s.start, view.start));
      const x2 = xAt(Math.min(s.end, view.start + view.win));
      const y = laneTop + s.b * laneRow;
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(x, y + 0.5, Math.max(2, x2 - x), Math.max(1.5, laneRow - 2));
      ctx.globalAlpha = 1;
    });

    const frames = m.recording ? m.frames : m.clip ? m.clip.frames : [];
    const drawTrig = (idx, color, alpha) => {
      if (!frames.length) return;
      ctx.beginPath();
      ctx.moveTo(xAt(frames[0].t), trigTop + trigH);
      frames.forEach((fr) => {
        const v = fr.tr && fr.tr[idx] != null ? fr.tr[idx] : 0;
        ctx.lineTo(xAt(fr.t), trigTop + trigH - v * trigH);
      });
      ctx.lineTo(xAt(frames[frames.length - 1].t), trigTop + trigH);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      ctx.fill();
      ctx.globalAlpha = 1;
    };
    drawTrig(0, accent3, 0.35);
    drawTrig(1, warn, 0.3);

    const drawStick = (which, color) => {
      if (!frames.length) return;
      ctx.beginPath();
      frames.forEach((fr, i) => {
        if (i % 2) return;
        const y = stickTop + stickH / 2 - (fr.a[which * 2 + 1] || 0) * (stickH / 2 - 2);
        const x = xAt(fr.t);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.8;
      ctx.stroke();
      ctx.globalAlpha = 1;
    };

    drawStick(0, accent2);
    drawStick(1, accent3);

    const playT = m.recording
      ? (performance.now() - m.start) / 1000
      : m.playing
      ? m.playT
      : clamp(Number(m.seek) || 0, 0, duration);
    if (playT >= view.start && playT <= view.start + view.win) {
      const x = xAt(playT);
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.moveTo(x, laneTop);
      ctx.lineTo(x, h - 16);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(x, laneTop);
      ctx.lineTo(x - 3, laneTop - 5);
      ctx.lineTo(x + 3, laneTop - 5);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();

    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = '7px Consolas, monospace';
    ctx.fillText('TRIG', padL + 2, trigTop - 1);
    ctx.fillText('STICK', padL + 2, stickTop + 8);
  }

  function setMacroZoom(next) {
    const m = state.macro;
    const duration = macroDuration();
    m.zoom = clamp(Number(next) || 1, 1, 16);
    const cursor = clamp(m.playing ? m.playT : Number(m.seek) || 0, 0, duration);
    if (m.zoom <= 1) {
      m.pan = 0;
    } else {
      const win = duration / m.zoom;
      m.pan = clamp((cursor - win * 0.4) / Math.max(0.001, duration - win), 0, 1);
    }
    const label = $('#macroZoomVal');
    if (label) label.textContent = `${m.zoom.toFixed(m.zoom < 10 ? 1 : 0).replace('.0', '')}×`;
    drawTimeline(true);
  }

  function seekMacroFromEvent(e) {
    const m = state.macro;
    if (!m.clip || m.recording) return;
    const canvas = $('#macroTimeline');
    const rect = canvas.getBoundingClientRect();
    const padL = 10;
    const padR = 10;
    const plotW = Math.max(1, rect.width - padL - padR);
    const view = timelineView(m.clip.duration);
    const t = clamp(view.start + ((e.clientX - rect.left - padL) / plotW) * view.win, 0, m.clip.duration);
    m.seek = t;
    if (m.playing) {
      m.playT = t;
      m.playStart = performance.now() - (t / (m.speed || 1)) * 1000;
    }
    drawTimeline(true);
  }

  function renderMacros() {
    $('#macroCount').textContent = macros.length;
    $('#macroEmpty').style.display = macros.length ? 'none' : 'block';

    $('#macroList').innerHTML = macros
      .map(
        (m) => `<div class="macro-item" data-clip="${m.id}">
          <span class="mi-name">${escapeHtml(m.name)}</span>
          <span class="mi-meta">${Number(m.duration).toFixed(2)}s</span>
          <button data-renameclip="${m.id}" title="Rename">✎</button>
          <button data-dupclip="${m.id}" title="Duplicate">⧉</button>
          <button data-playclip="${m.id}" title="Play">▶</button>
          <button data-delclip="${m.id}" title="Delete">✕</button>
        </div>`
      )
      .join('');
  }

  function exportMacros() {
    if (!macros.length) {
      toast('No clips to export yet.', 'err');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    const payload = { app: 'HyperPad', kind: 'macros', version: 1, clips: macros };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hyperpad-macros-${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Exported ${macros.length} clip${macros.length === 1 ? '' : 's'}.`);
  }

  async function importMacros(file) {
    if (!file) return;
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch (_) {
      toast('That file is not valid JSON.', 'err');
      return;
    }
    const list = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.clips) ? parsed.clips : [];
    const valid = list.filter(
      (m) =>
        m &&
        Array.isArray(m.frames) &&
        m.frames.length > 1 &&
        Number.isFinite(Number(m.duration)) &&
        m.frames.every((f) => f && Array.isArray(f.b))
    );
    if (!valid.length) {
      toast('No usable clips in that file.', 'err');
      return;
    }
    const existing = new Set(macros.map((m) => m.id));
    const imported = valid.map((m) => ({
      id: existing.has(m.id) ? 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) : m.id,
      name: String(m.name || 'Imported clip').slice(0, 60),
      duration: Number(m.duration),
      frames: m.frames.map((f) => ({
        t: Number(f.t) || 0,
        b: Array.from({ length: 17 }, (_, i) => !!f.b[i]),
        a: Array.isArray(f.a) && f.a.length >= 4 ? f.a.slice(0, 4).map(Number) : [0, 0, 0, 0]
      })),
      segments: undefined,
      created: Date.now()
    }));
    macros = [...imported, ...macros];
    saveMacros();
    renderMacros();
    toast(`Imported ${imported.length} clip${imported.length === 1 ? '' : 's'}.`);
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ============================================================ */
  /* HID UI                                                       */
  /* ============================================================ */

  function updateHidUI(info) {
    const i = info || HP.hid.info();
    const badge = $('#hidBadge');
    badge.textContent = i.connected ? 'CONNECTED' : 'DISCONNECTED';
    badge.classList.toggle('on', i.connected);

    $('#hidDevice').textContent = i.connected ? i.name : 'No HID device connected';
    $('#hidDetail').textContent = i.connected
      ? 'Lightbar, player LEDs and adaptive triggers are writable on this pad.'
      : 'Input and rumble work without this. Lighting and trigger effects need WebHID.';

    $('#hidVendor').textContent = i.connected ? `0x${i.vendorId.toString(16).padStart(4, '0')}` : '—';
    $('#hidProduct').textContent = i.connected ? `0x${i.productId.toString(16).padStart(4, '0')}` : '—';
    $('#hidReports').textContent = i.connected ? (i.family === 'ds4' ? 'out 0x05' : 'out 0x02') : '—';

    $('#hidConnect').classList.toggle('primary', !i.connected);
    $('#hidDisconnect').classList.toggle('disabled-block', !i.connected);

    if (i.connected) {
      $('#hidNote').textContent =
        i.family === 'ds4'
          ? 'DualShock 4: lightbar + rumble are available. Adaptive triggers require a DualSense.'
          : 'USB recommended. If writes fail, close Steam Input / DS4Windows and reconnect the pad.';
    } else {
      $('#hidNote').textContent = 'USB recommended. Close Steam / DS4Windows if writes fail. Bluetooth pads expose fewer output reports.';
    }
  }

  function brightLevelLabel(value) {
    return value === 0 ? 'OFF' : value === 1 ? 'LOW' : value === 2 ? 'MED' : 'HIGH';
  }

  function paintLightPreview(hex) {
    $('#lbPreview').style.setProperty('--lb', hex);
    const host = $('#padHost');
    if (host) host.style.setProperty('--lb-color', hex);
  }

  function updateLightPreview() {
    paintLightPreview($('#lightbarColor').value);
  }

  function syncLightHint() {
    const hints = {
      solid: 'One colour, always on.',
      pulse: 'Slowly fades between off and full brightness.',
      breathe: 'A slow, soft glow — like a standby light.',
      rainbow: 'Cycles the full spectrum on the lightbar.',
      reactive: 'Hue follows the left stick; brightness follows the right stick and triggers.',
      party: 'Fast colour cycle with the player LEDs dancing along.'
    };
    const hint = $('#lbModeHint');
    if (hint) hint.textContent = hints[$('#lbMode').value] || '';
  }

  function loadLightPrefs() {
    try {
      const raw = localStorage.getItem(KEY.light);
      if (raw) state.light = Object.assign(state.light, JSON.parse(raw));
    } catch (_) {
      /* ignore */
    }
    const color = $('#lightbarColor');
    const bright = $('#lbBrightness');
    const mode = $('#lbMode');
    if (color) color.value = state.light.color;
    if (bright) bright.value = String(state.light.brightness);
    if (mode) mode.value = state.light.mode;
    const brightVal = $('#lbBrightnessVal');
    if (brightVal) brightVal.textContent = brightLevelLabel(state.light.brightness);
    paintLightPreview(state.light.color);
    $$('#lbPresets button').forEach((b) =>
      b.classList.toggle('active', b.dataset.color === state.light.color)
    );
    syncLightHint();
  }

  function saveLightPrefs() {
    try {
      localStorage.setItem(KEY.light, JSON.stringify(state.light));
    } catch (_) {
      /* ignore */
    }
  }

  function isBackground() {
    return document.hidden || state.minimized;
  }

  /** Keep the shaped input fresh while the window is minimised. rAF is
      paused for hidden windows, so the background light loop polls here. */
  function pollPadBackground() {
    if (!isBackground()) return;
    if (state.demo) setPad(demoPad());
    else setPad(pickPad(readPads()));
    const pad = state.pad;
    state.raw = pad ? readRaw(pad) : HP.emptyView();
    state.view = buildView(state.raw);
  }

  /** rAF while visible, setInterval while minimised (backgroundThrottling
      is off for the main window), so lightbar animations never freeze. */
  function lightLoop(interval, fn) {
    const handle = { id: 0, timer: 0, stopped: false };
    let last = 0;

    const fire = () => {
      if (handle.stopped) return;
      last = performance.now();
      state.lbTicks++;
      if (isBackground()) {
        try {
          pollPadBackground();
        } catch (_) {
          /* never let a pad read stop the animation */
        }
      }
      try {
        fn();
      } catch (_) {
        /* modes handle their own HID failures */
      }
    };

    const timerStep = () => {
      if (handle.stopped || !isBackground()) return;
      if (performance.now() - last >= interval) fire();
    };

    const startTimer = () => {
      if (handle.timer || handle.stopped) return;
      handle.timer = setInterval(timerStep, Math.max(16, Math.min(interval, 50)));
    };

    const stopTimer = () => {
      if (!handle.timer) return;
      clearInterval(handle.timer);
      handle.timer = 0;
    };

    const frameStep = (now) => {
      if (handle.stopped) return;
      if (isBackground()) {
        handle.id = 0;
        startTimer();
        return;
      }
      if (now - last >= interval) fire();
      if (!handle.stopped) handle.id = requestAnimationFrame(frameStep);
    };

    const onVisibility = () => {
      if (handle.stopped) return;
      if (isBackground()) {
        cancelAnimationFrame(handle.id);
        handle.id = 0;
        startTimer();
        fire();
      } else {
        stopTimer();
        cancelAnimationFrame(handle.id);
        last = 0;
        handle.id = requestAnimationFrame(frameStep);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    const offMinimized = bridge.onMinimized((minimized) => {
      state.minimized = !!minimized;
      onVisibility();
    });
    // The main-process ticker is the reliable clock: it keeps firing while
    // the window is minimised or covered by a game, where rAF and renderer
    // timers may be throttled. Gating by `last` avoids double writes when
    // rAF is also running.
    const offTick = bridge.onLightTick(() => {
      if (handle.stopped) return;
      if (performance.now() - last >= interval) fire();
    });

    handle.dispose = () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (offMinimized) offMinimized();
      if (offTick) offTick();
      try {
        bridge.setLightTicker(false);
      } catch (_) {
        /* optional bridge */
      }
    };

    try {
      bridge.setLightTicker(true);
    } catch (_) {
      /* optional bridge */
    }

    if (isBackground()) {
      startTimer();
      fire();
    } else {
      handle.id = requestAnimationFrame(frameStep);
    }

    return handle;
  }

  function stopLightLoop() {
    if (state.lbTimer) {
      state.lbTimer.stopped = true;
      cancelAnimationFrame(state.lbTimer.id);
      if (state.lbTimer.timer) clearInterval(state.lbTimer.timer);
      if (state.lbTimer.dispose) state.lbTimer.dispose();
      state.lbTimer = null;
    }
  }

  function startLightLoop(mode) {
    stopLightLoop();
    const brightness = Number($('#lbBrightness').value);
    let hue = 0;
    let phase = 0;
    let ledIndex = 0;
    const ledMasks = [1, 3, 7, 15, 31, 15, 7, 3];

    // A single failed HID write (device busy, Steam grabbing the pad,
    // suspend/resume) must never kill the animation. The pad is checked
    // before every write, so the loop simply retries on the next tick.
    let warned = false;
    const fail = () => {
      if (warned) return;
      warned = true;
      toast('Lightbar write hiccup — retrying automatically.', 'err');
    };

    if (mode === 'rainbow') {
      state.lbTimer = lightLoop(90, async () => {
        hue = (hue + 8) % 360;
        const rgb = hslToRgb(hue / 360, 1, 0.55);
        const hex = rgbToHex(rgb);
        if (!isBackground()) {
          $('#lightbarColor').value = hex;
          paintLightPreview(hex);
          HP.paintPad($('#padHost'), { color: hex });
        }
        if (!HP.hid.info().connected) return;
        try {
          await HP.hid.setLight(rgb, brightness);
        } catch (err) {
          fail(err);
        }
      });
    } else if (mode === 'pulse') {
      let up = true;
      let level = 1;
      state.lbTimer = lightLoop(180, async () => {
        level += up ? 1 : -1;
        if (level >= 3) up = false;
        if (level <= 0) up = true;
        if (!HP.hid.info().connected) return;
        try {
          await HP.hid.setLight(hexToRgb($('#lightbarColor').value), Math.max(0, level));
        } catch (err) {
          fail(err);
        }
      });
    } else if (mode === 'breathe') {
      state.lbTimer = lightLoop(100, async () => {
        phase += 0.09;
        const level = 1 + Math.round((Math.sin(phase) + 1) / 2 * 2);
        if (!HP.hid.info().connected) return;
        try {
          await HP.hid.setLight(hexToRgb($('#lightbarColor').value), level);
        } catch (err) {
          fail(err);
        }
      });
    } else if (mode === 'reactive') {
      state.lbTimer = lightLoop(80, async () => {
        const left = state.view.sticks.left;
        const right = state.view.sticks.right;
        const leftMag = Math.hypot(left.x, left.y);
        const hueDeg = leftMag < 0.05 ? 190 : ((Math.atan2(left.y, left.x) * 180) / Math.PI + 360) % 360;
        const rightMag = Math.min(1, Math.hypot(right.x, right.y));
        const trigger = Math.max(
          (state.view.buttons[6] && state.view.buttons[6].value) || 0,
          (state.view.buttons[7] && state.view.buttons[7].value) || 0
        );
        const level = clamp(Math.round(1 + rightMag * 2 + trigger), 0, 3);
        const rgb = hslToRgb(hueDeg / 360, 1, 0.55);
        if (!isBackground()) {
          paintLightPreview(rgbToHex(rgb));
          HP.paintPad($('#padHost'), { color: rgbToHex(rgb) });
        }
        if (!HP.hid.info().connected) return;
        try {
          await HP.hid.setLight(rgb, level);
        } catch (err) {
          fail(err);
        }
      });
    } else if (mode === 'party') {
      state.lbTimer = lightLoop(110, async () => {
        hue = (hue + 24) % 360;
        ledIndex = (ledIndex + 1) % ledMasks.length;
        const rgb = hslToRgb(hue / 360, 1, 0.55);
        if (!isBackground()) {
          paintLightPreview(rgbToHex(rgb));
          HP.paintPad($('#padHost'), { color: rgbToHex(rgb), leds: ledMasks[ledIndex] });
        }
        if (!HP.hid.info().connected) return;
        try {
          await HP.hid.setLight(rgb, Math.max(1, brightness));
          await HP.hid.setPlayerLeds(ledMasks[ledIndex]);
        } catch (err) {
          fail(err);
        }
      });
    }
  }

  function hslToRgb(h, s, l) {
    let r;
    let g;
    let b;
    if (s === 0) {
      r = g = b = l;
    } else {
      const hue2rgb = (p, q, t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
      };
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1 / 3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1 / 3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }

  function rgbToHex(rgb) {
    return '#' + rgb.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
  }

  async function applyLightbar() {
    if (!HP.hid.info().connected) {
      toast('Connect a pad on this tab first.', 'err');
      return;
    }
    const rgb = hexToRgb($('#lightbarColor').value);
    const brightness = Number($('#lbBrightness').value);
    const mode = $('#lbMode').value;

    let wrote = true;
    try {
      await HP.hid.setLight(rgb, brightness);
    } catch (_) {
      wrote = false;
    }

    // Start the animation even if this one write failed: the loop retries and
    // recovers on its own instead of leaving the lightbar stuck.
    stopLightLoop();
    if (mode !== 'solid') startLightLoop(mode);

    state.light = { color: $('#lightbarColor').value, brightness, mode };
    HP.paintPad($('#padHost'), { color: state.light.color });
    saveLightPrefs();
    $('#lbStatus').textContent = `${mode} · ${brightLevelLabel(brightness).toLowerCase()}`;
    if (!wrote) toast('Lightbar write hiccup — retrying automatically.', 'err');
  }

  function triggerParams() {
    return state.hid[state.hidSide];
  }

  function syncTriggerUI() {
    const p = triggerParams();
    $('#trigMode').value = p.mode;
    $('#trigStart').value = p.start;
    $('#trigEnd').value = p.end;
    $('#trigStrength').value = p.strength;
    $('#trigFreq').value = p.freq;

    $('#trigStartVal').textContent = p.start;
    $('#trigEndVal').textContent = p.end;
    $('#trigStrengthVal').textContent = p.strength;
    $('#trigFreqVal').textContent = `${p.freq} Hz`;

    const custom = p.mode === 'custom';
    const showStart = p.mode !== 'off' && !custom;
    const showEnd = p.mode === 'weapon' || p.mode === 'slope';
    const showStrength = p.mode !== 'off' && !custom;
    const showFreq = p.mode === 'vibration';

    $('#trigStart').closest('.slider-row').classList.toggle('disabled-block', !showStart);
    $('#trigEnd').closest('.slider-row').classList.toggle('disabled-block', !showEnd);
    $('#trigStrength').closest('.slider-row').classList.toggle('disabled-block', !showStrength);
    $('#trigFreq').closest('.slider-row').classList.toggle('disabled-block', !showFreq);

    const hints = {
      off: 'Effect released — the trigger springs freely.',
      feedback: 'Feedback: constant resistance from the start zone. Great for brakes and heavy triggers.',
      weapon: 'Weapon: a wall between the zones that snaps when you cross it. Perfect for shooters.',
      vibration: 'Vibration: the trigger buzzes from the start zone onward. Engine rumble, ABS, haptics.',
      slope: 'Slope: resistance ramps up across the zones. A progressive, natural pull.',
      custom: 'Custom: paint the 10 zones in Trigger Lab below, then send the curve to L2 or R2.'
    };
    $('#trigHint').textContent = hints[p.mode] || '';

    $$('#triggerSide button').forEach((b) => b.classList.toggle('active', b.dataset.trigger === state.hidSide));
    drawTriggerPreview();
    drawTriggerLab();
  }

  function drawTriggerPreview() {
    const f = fit($('#trigPreview'));
    if (!f) return;
    const { ctx, w, h } = f;
    const accent = cssVar('--accent') || '#22d3ee';
    const accent2 = cssVar('--accent-2') || '#a855f7';
    const p = triggerParams();

    const pad = 18;
    const baseY = h - 30;
    const maxH = h - 70;
    const zoneW = (w - pad * 2) / 10;

    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    ctx.fillRect(pad, 14, w - pad * 2, baseY - 14);

    for (let z = 0; z <= 10; z++) {
      const x = pad + z * zoneW;
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      ctx.moveTo(x, 16);
      ctx.lineTo(x, baseY);
      ctx.stroke();
    }

    if (p.mode === 'off') {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.font = '10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NO EFFECT — pick a mode and send it', w / 2, baseY / 2 + 10);
      ctx.textAlign = 'left';
    }

    for (let z = 0; z < 10; z++) {
      const x = pad + z * zoneW;
      let strength = 0;

      if (p.mode === 'off') strength = 0;
      else if (p.mode === 'custom') strength = Number(state.triggerLab.zones[z]) || 0;
      else if (p.mode === 'feedback' || p.mode === 'vibration') strength = z >= p.start ? p.strength : 0;
      else if (p.mode === 'weapon') strength = z >= p.start && z < p.end ? p.strength : 0;
      else if (p.mode === 'slope') {
        const span = Math.max(1, p.end - p.start);
        const t = clamp((z - p.start) / span, 0, 1);
        strength = z >= p.start ? Math.round(1 + (p.strength - 1) * t) : 0;
      }

      const bh = (strength / 8) * maxH;
      const bh2 = Math.max(2, bh);

      const grad = ctx.createLinearGradient(0, baseY - bh2, 0, baseY);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, accent2);

      ctx.fillStyle = strength ? grad : 'rgba(255,255,255,0.05)';
      roundRect(ctx, x + 3, baseY - bh2, zoneW - 6, bh2, 3);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.font = '7px Consolas, monospace';
      ctx.fillText(String(z), x + zoneW / 2 - 2, baseY + 12);
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.beginPath();
    ctx.moveTo(pad, baseY);
    ctx.lineTo(w - pad, baseY);
    ctx.stroke();

    const liveBtn = state.raw.buttons[state.hidSide === 'left' ? 6 : 7];
    const live = clamp((liveBtn && liveBtn.value) || 0, 0, 1);
    const lx = pad + live * (w - pad * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(lx, 16);
    ctx.lineTo(lx, baseY + 4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '8px Consolas, monospace';
    ctx.textAlign = lx > w - 70 ? 'right' : 'left';
    ctx.fillText(`${Math.round(live * 100)}%`, lx + (lx > w - 70 ? -4 : 4), baseY + 22);
    ctx.textAlign = 'left';

    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = '9px Consolas, monospace';
    ctx.fillText(`${state.hidSide.toUpperCase()} · ${p.mode.toUpperCase()} · ${p.strength}/8`, pad, 10);
  }

  /* ------------------------------------------------------------ */
  /* Trigger Lab                                                  */
  /* ------------------------------------------------------------ */

  const TRIGGER_PRESETS = {
    brake: [0, 0, 0, 3, 4, 5, 6, 7, 8, 8],
    wall: [0, 0, 0, 0, 0, 8, 8, 0, 0, 0],
    ramp: [0, 1, 2, 3, 4, 5, 6, 7, 8, 8],
    rattle: [0, 4, 1, 5, 2, 6, 2, 5, 1, 4],
    bow: [0, 1, 2, 3, 5, 6, 6, 4, 2, 0],
    gallop: [0, 3, 0, 5, 0, 6, 0, 7, 0, 8],
    machine: [7, 1, 7, 1, 7, 1, 7, 1, 7, 1],
    clear: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  };

  function drawTriggerLab() {
    const f = fit($('#trigLabCanvas'));
    if (!f) return;
    const { ctx, w, h } = f;
    const accent = cssVar('--accent') || '#22d3ee';
    const accent2 = cssVar('--accent-2') || '#a855f7';
    const pad = 16;
    const baseY = h - 28;
    const maxH = h - 62;
    const zoneW = (w - pad * 2) / 10;
    const zones = state.triggerLab.zones;

    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    ctx.fillRect(pad, 14, w - pad * 2, baseY - 14);

    for (let z = 0; z <= 10; z++) {
      const x = pad + z * zoneW;
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      ctx.moveTo(x, 16);
      ctx.lineTo(x, baseY);
      ctx.stroke();
    }

    zones.forEach((strength, z) => {
      const x = pad + z * zoneW;
      const bh = Math.max(3, ((Number(strength) || 0) / 8) * maxH);
      const grad = ctx.createLinearGradient(0, baseY - bh, 0, baseY);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, accent2);
      ctx.fillStyle = strength ? grad : 'rgba(255,255,255,0.05)';
      roundRect(ctx, x + 3, baseY - bh, zoneW - 6, bh, 3);
      ctx.fill();

      if (strength) {
        ctx.fillStyle = 'rgba(5,6,12,0.7)';
        ctx.font = '7px Consolas, monospace';
        ctx.fillText(String(strength), x + zoneW / 2 - 2, baseY - 5);
      }

      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.font = '7px Consolas, monospace';
      ctx.fillText(String(z), x + zoneW / 2 - 2, baseY + 12);
    });

    const liveBtn = state.raw.buttons[state.hidSide === 'left' ? 6 : 7];
    const live = clamp((liveBtn && liveBtn.value) || 0, 0, 1);
    const lx = pad + live * (w - pad * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(lx, 16);
    ctx.lineTo(lx, baseY + 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.font = '9px Consolas, monospace';
    ctx.fillText('CUSTOM ZONE CURVE · 0–8 RESISTANCE', pad, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.textAlign = 'right';
    ctx.fillText(`${state.hidSide.toUpperCase()} ${Math.round(live * 100)}%`, w - pad, 10);
    ctx.textAlign = 'left';
  }

  function setTriggerZones(name) {
    const zones = TRIGGER_PRESETS[name];
    if (!zones) return;
    state.triggerLab.zones = zones.slice();
    $$('#trigPresets button').forEach((b) => b.classList.toggle('active', b.dataset.trigpreset === name));
    $('#trigLabStatus').textContent = `${name} curve loaded · ${zones.filter(Boolean).length} active zones`;
    drawTriggerLab();
    drawTriggerPreview();
  }

  async function sendTriggerLab(side) {
    if (!HP.hid.info().connected) return toast('Connect a pad first.', 'err');
    if (HP.hid.info().family !== 'dualsense') return toast('Adaptive triggers require a DualSense.', 'err');
    state.hid[side].mode = 'custom';
    try {
      await HP.hid.setTrigger(side, 'custom', { zones: state.triggerLab.zones });
      syncTriggerUI();
      $('#trigLabResult').textContent = `${side === 'right' ? 'R2' : 'L2'} live · custom zones`;
      toast(`${side === 'right' ? 'R2' : 'L2'} custom trigger sent — squeeze it.`);
    } catch (err) {
      toast(err.message || 'Trigger write failed.', 'err');
    }
  }

  function paintTriggerZone(e) {
    const canvas = $('#trigLabCanvas');
    const rect = canvas.getBoundingClientRect();
    const pad = 16;
    const baseY = rect.height - 28;
    const maxH = Math.max(1, rect.height - 62);
    const zoneW = (rect.width - pad * 2) / 10;
    const zone = clamp(Math.floor((e.clientX - rect.left - pad) / zoneW), 0, 9);
    const strength = clamp(Math.round(((baseY - (e.clientY - rect.top)) / maxH) * 8), 0, 8);
    state.triggerLab.zones[zone] = strength;
    $$('#trigPresets button').forEach((b) => b.classList.remove('active'));
    $('#trigLabStatus').textContent = `zone ${zone} → ${strength}/8 · drag to paint`;
    drawTriggerLab();
    drawTriggerPreview();
  }

  /* ============================================================ */
  /* Overlay                                                      */
  /* ============================================================ */

  let overlayTimer = null;
  function pushOverlayConfig() {
    clearTimeout(overlayTimer);
    overlayTimer = setTimeout(() => {
      bridge.setOverlayConfig({
        tuning,
        remap,
        feel: feelOn() ? feelNorm : null,
        theme: state.theme,
        scale: state.overlayScale,
        position: state.overlayPos,
        opacity: state.overlayOpacity,
        labels: HP.buttonList(state.type),
        type: state.type
      });
    }, 60);
  }

  function setOverlayUI(open) {
    state.overlayOn = open;
    $('#overlayToggle').textContent = open ? 'Hide' : 'Show';
    $('#overlayToggle').classList.toggle('on', open);
    $('#overlayState').textContent = open ? 'ON' : 'OFF';
    $('#overlayState').classList.toggle('on', open);
    const pill = $('#overlayPill');
    if (pill) {
      pill.textContent = open ? 'ON' : 'OFF';
      pill.classList.toggle('on', open);
    }
  }

  async function toggleOverlay() {
    try {
      const open = await bridge.toggleOverlay();
      setOverlayUI(!!open);
      if (open) pushOverlayConfig();
    } catch (err) {
      toast('Could not toggle the overlay.', 'err');
    }
  }

  /* ============================================================ */
  /* Modal                                                        */
  /* ============================================================ */

  let modalResolve = null;

  function openModal(opts) {
    $('#modalLabel').textContent = (opts.label || 'PROFILE').toUpperCase();
    $('#modalTitle').textContent = opts.title || 'Name it';
    $('#modalInput').value = opts.value || '';
    $('#modal').classList.add('open');
    setTimeout(() => {
      $('#modalInput').focus();
      $('#modalInput').select();
    }, 40);
    return new Promise((resolve) => {
      modalResolve = resolve;
    });
  }

  function closeModal(value) {
    $('#modal').classList.remove('open');
    if (modalResolve) {
      modalResolve(value);
      modalResolve = null;
    }
  }

  /* ============================================================ */
  /* Command palette                                              */
  /* ============================================================ */

  const palette = { open: false, index: 0, items: [] };

  function paletteCommands() {
    return [
      { id: 'live', label: 'Live Pad', hint: 'Studio', run: () => switchTab('live') },
      { id: 'lab', label: 'Test Lab', hint: 'Studio', run: () => switchTab('lab') },
      { id: 'tuning', label: 'Stick Tuning', hint: 'Studio', run: () => switchTab('tuning') },
      { id: 'remap', label: 'Button Remap', hint: 'Studio', run: () => switchTab('remap') },
      { id: 'macros', label: 'Macro Recorder', hint: 'Studio', run: () => switchTab('macros') },
      { id: 'dualsense', label: 'DualSense Effects', hint: 'Studio', run: () => switchTab('dualsense') },
      { id: 'feel', label: TAB_META.feel.name, hint: 'Studio', run: () => switchTab('feel') },
      { id: 'feelrandom', label: `Randomize the ${TAB_META.feel.name}`, hint: 'FEEL', run: () => $('#feelRandom').click() },
      { id: 'overlay', label: 'Toggle stream overlay', hint: 'Action', run: () => toggleOverlay() },
      { id: 'demo', label: state.demo ? 'Exit demo pad' : 'Launch demo pad', hint: 'Action', run: () => toggleDemo() },
      { id: 'connect', label: 'Connect a controller over HID', hint: 'Action', run: () => $('#hidConnect').click() },
      { id: 'drift', label: 'Run a stick drift scan', hint: 'Lab', run: () => { switchTab('lab'); startDrift(); } },
      { id: 'diag', label: 'Run a full diagnostic', hint: 'Lab', run: () => { switchTab('lab'); runDiagnostics(); } },
      { id: 'cal', label: 'Start the calibration wizard', hint: 'Lab', run: () => { switchTab('lab'); startCalibration(); } },
      { id: 'triglab', label: 'Open the Trigger Lab', hint: 'DualSense', run: () => { switchTab('dualsense'); $('#trigLabCanvas').scrollIntoView({ block: 'center' }); } },
      { id: 'profile', label: 'New stick profile', hint: 'Profiles', run: () => $('#profileNew').click() },
      { id: 'export', label: 'Export the active profile', hint: 'Profiles', run: () => $('#profileExport').click() },
      { id: 'light', label: 'Stop the lightbar animation', hint: 'Lighting', run: () => $('#lbStop').click() },
      { id: 'resetlab', label: 'Reset every lab test', hint: 'Lab', run: () => $('#resetLab').click() }
    ];
  }

  function renderPalette(query) {
    const q = String(query || '').trim().toLowerCase();
    palette.items = paletteCommands().filter((c) => !q || `${c.label} ${c.hint}`.toLowerCase().includes(q));
    if (palette.index >= palette.items.length) palette.index = Math.max(0, palette.items.length - 1);

    $('#paletteList').innerHTML = palette.items.length
      ? palette.items
          .map(
            (c, i) => `<button class="palette-item ${i === palette.index ? 'active' : ''}" data-cmd="${c.id}">
              <span>${escapeHtml(c.label)}</span>
              <small>${escapeHtml(c.hint)}</small>
            </button>`
          )
          .join('')
      : '<p class="palette-empty">No matches.</p>';
  }

  function openPalette() {
    palette.open = true;
    palette.index = 0;
    $('#palette').classList.add('open');
    $('#paletteInput').value = '';
    renderPalette('');
    setTimeout(() => $('#paletteInput').focus(), 30);
  }

  function closePalette() {
    palette.open = false;
    $('#palette').classList.remove('open');
  }

  function runPalette(index) {
    const cmd = palette.items[index];
    if (!cmd) return;
    closePalette();
    setTimeout(() => cmd.run(), 40);
  }

  function movePalette(delta) {
    if (!palette.items.length) return;
    palette.index = (palette.index + delta + palette.items.length) % palette.items.length;
    renderPalette($('#paletteInput').value);
    const active = $('#paletteList .palette-item.active');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
  }

  function wirePalette() {
    $('#cmdBtn').addEventListener('click', openPalette);

    $('#palette').addEventListener('click', (e) => {
      if (e.target === $('#palette')) closePalette();
    });

    $('#paletteInput').addEventListener('input', (e) => {
      palette.index = 0;
      renderPalette(e.target.value);
    });

    $('#paletteInput').addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        movePalette(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        movePalette(-1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        runPalette(palette.index);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closePalette();
      }
      e.stopPropagation();
    });

    $('#paletteList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cmd]');
      if (!btn) return;
      runPalette(palette.items.findIndex((c) => c.id === btn.dataset.cmd));
    });
  }

  /* ============================================================ */
  /* Wiring                                                       */
  /* ============================================================ */

  function switchTab(tab) {
    const previousTab = state.tab;
    state.tab = tab;
    $$('.nav-item[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.panel').forEach((p) => p.classList.toggle('active', p.dataset.panel === tab));

    const meta = TAB_META[tab] || TAB_META.live;
    const crumbIdx = $('#crumbIdx');
    const crumbName = $('#crumbName');
    if (crumbIdx) crumbIdx.textContent = meta.idx;
    if (crumbName) crumbName.textContent = meta.name;
    syncStatusbar();

    if (tab === 'lab') {
      drawRate();
      drawDrift();
      drawMonitor();
      updateFrameHud();
      renderDiagnostics();
    }
    if (tab === 'tuning') drawTuning(true);
    if (tab === 'macros') drawTimeline(true);
    if (tab === 'feel') drawFeel(true);
    if (tab === 'dualsense') {
      drawTriggerPreview();
      drawTriggerLab();
    }

    // A reactive FEEL lightbar owns the pad only while FEEL is open. When you
    // leave the tab without another light loop running, put the saved solid
    // colour back instead of leaving the last stick hue stuck on the pad.
    if (previousTab === 'feel' && tab !== 'feel' && feelOn() && feel.lightReactive) {
      if (!state.lbTimer && HP.hid.info().connected && $('#lbMode')) {
        const savedMode = $('#lbMode').value;
        if (savedMode === 'solid') {
          HP.hid.setLight(hexToRgb(state.light.color), state.light.brightness).catch(() => {});
        } else if (savedMode === 'off') {
          // Reactive light must not leave the pad glowing when the saved mode
          // is Off; turning it off is the correct restore, not a skipped write.
          HP.hid.setLight([0, 0, 0], 0).catch(() => {});
        } else {
          void applyLightbar();
        }
      }
    }
  }

  function syncStatusbar() {
    const st = $('#sbState');
    if (!st) return;
    const pad = state.pad;
    const live = !!pad;
    const benchLive = state.tab === 'feel' && !!state.feelBench.running;
    const hid = HP.hid.info();

    document.body.classList.toggle('is-live', live);
    document.body.classList.toggle('bench-live', !live && benchLive);
    st.textContent = state.demo ? 'DEMO LINK' : live ? 'LINK ACTIVE' : benchLive ? 'BENCH LIVE' : 'STANDBY';
    const hint = $('#sbHint');
    if (hint) {
      hint.textContent = live
        ? state.demo
          ? 'Synthetic pad driving the surface'
          : 'Live telemetry streaming from controller'
        : benchLive
          ? state.feelBench.source === 'pad'
            ? 'Live controller driving the FEEL bench'
            : 'Signal bench is driving the FEEL lab'
          : 'Connect a controller to begin';
    }

    const padEl = $('#sbPad');
    if (padEl) {
      padEl.textContent = live ? HP.typeLabel(state.type, pad).toUpperCase() : 'NONE';
      padEl.classList.toggle('on', live);
    }

    const hidEl = $('#sbHid');
    if (hidEl) {
      hidEl.textContent = hid.connected ? 'ONLINE' : 'OFF';
      hidEl.classList.toggle('on', !!hid.connected);
    }

    const fps = $('#sbFps');
    if (fps) fps.textContent = String(Math.round(state.rate.fps || 0));
  }

  function syncRange(input) {
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const value = Number(input.value || 0);
    const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
    input.style.setProperty('--range-pct', `${Math.max(0, Math.min(100, pct))}%`);
  }

  function syncRanges() {
    $$('input[type="range"]').forEach(syncRange);
  }

  function wireRanges() {
    document.addEventListener(
      'input',
      (e) => {
        if (e.target && e.target.type === 'range') syncRange(e.target);
      },
      true
    );
    syncRanges();
    setTimeout(syncRanges, 400);
  }

  function wireSpotlight() {
    let queued = 0;
    let last = null;
    document.addEventListener(
      'pointermove',
      (e) => {
        last = e;
        if (queued) return;
        queued = requestAnimationFrame(() => {
          queued = 0;
          const card = last && last.target && last.target.closest ? last.target.closest('.card') : null;
          if (!card) return;
          const rect = card.getBoundingClientRect();
          card.style.setProperty('--cxp', `${Math.round(last.clientX - rect.left)}px`);
          card.style.setProperty('--cyp', `${Math.round(last.clientY - rect.top)}px`);
        });
      },
      { passive: true }
    );
  }

  function wireChrome() {
    $('#minBtn').addEventListener('click', () => bridge.minimize());
    $('#maxBtn').addEventListener('click', () => bridge.toggleMaximize());
    $('#closeBtn').addEventListener('click', () => bridge.close());

    $$('.nav-item[data-tab]').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

    $$('#themeSwitch .sw').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.theme = btn.dataset.theme;
        document.documentElement.dataset.theme = state.theme;
        $$('#themeSwitch .sw').forEach((b) => b.classList.toggle('active', b === btn));
        try {
          localStorage.setItem(KEY.theme, state.theme);
        } catch (_) {
          /* ignore */
        }
        drawActivity();
        drawDrift();
        drawRate();
        drawTuning(true);
        drawTriggerPreview();
        pushOverlayConfig();
      });
    });

    $('#overlayBtn').addEventListener('click', toggleOverlay);
    $('#overlayToggle').addEventListener('click', toggleOverlay);

    $('#overlaySize').addEventListener('change', (e) => {
      state.overlayScale = Number(e.target.value) || 1;
      saveOverlayPrefs();
      pushOverlayConfig();
    });

    $('#overlayPos').addEventListener('change', (e) => {
      state.overlayPos = e.target.value;
      saveOverlayPrefs();
      pushOverlayConfig();
    });

    $('#overlayOpacity').addEventListener('input', (e) => {
      state.overlayOpacity = Number(e.target.value);
      $('#overlayOpacityVal').textContent = `${Math.round(state.overlayOpacity * 100)}%`;
      pushOverlayConfig();
    });

    $('#overlayOpacity').addEventListener('change', saveOverlayPrefs);

    bridge.onOverlayState((open) => setOverlayUI(!!open));

    bridge.appInfo().then((info) => {
      if (info && info.electron) $('#footElectron').textContent = `Electron ${info.electron}`;
      if (info && info.version) {
        state.appVersion = info.version;
        const ver = $('#sbVer');
        if (ver) ver.textContent = `v${info.version}`;
        const foot = $('#footVersion');
        if (foot) foot.textContent = `v${info.version}`;
      }
    });
  }

  function wireLive() {
    $$('#viewMode button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.viewMode = btn.dataset.mode;
        $$('#viewMode button').forEach((b) => b.classList.toggle('active', b === btn));
        $('#tunedBadge').textContent = state.viewMode === 'tuned' ? 'tuned output' : 'raw input';
        updateLiveUI();
      });
    });

    $('#demoBtn').addEventListener('click', () => toggleDemo());

    $('#padHost').addEventListener('click', (e) => {
      if (e.target.closest('[data-demo]')) toggleDemo(true);
    });

    $('#padHost').addEventListener('pointerdown', (e) => {
      const nav = e.target.closest('[data-nav]');
      if (nav) {
        switchTab(nav.dataset.nav);
        toast(`${nav.dataset.tip || 'Settings'} opened.`);
        return;
      }

      const stick = e.target.closest('[data-stick]');
      if (stick && !state.demo) {
        switchTab('tuning');
        toast(`${stick.dataset.stick === 'left' ? 'Left' : 'Right'} stick tuning opened.`);
        return;
      }

      const el = e.target.closest('[data-b]');
      if (!el) return;
      const idx = Number(el.dataset.b);

      if (!state.demo) {
        const target = idx === 4 || idx === 5 || idx === 6 || idx === 7 || idx === 17 ? 'dualsense' : 'lab';
        switchTab(target);
        toast(
          `${HP.tipFor(state.type, idx)} — ${target === 'dualsense' ? 'DualSense effects' : 'Test Lab'} opened.`
        );
        return;
      }

      demo.held.add(idx);
      e.preventDefault();
    });

    window.addEventListener('pointerup', () => demo.held.clear());
    window.addEventListener('blur', () => demo.held.clear());

    $('#resetStats').addEventListener('click', () => {
      state.stats = { presses: 0, travel: 0, times: [], peak: 0, sessionStart: performance.now() };
      state.activity = [];
      updateSessionStats(performance.now());
      drawActivity();
    });
  }

  function wirePadPreviewEvents() {
    $('#playerLeds').addEventListener('click', () => syncPadPreview());
    $('#micLed').addEventListener('change', () => syncPadPreview());
    $('#lightbarColor').addEventListener('input', () => syncPadPreview());
    $$('#lbPresets button').forEach((btn) => btn.addEventListener('click', () => syncPadPreview()));
  }

  function toggleDemo(force) {
    const next = force == null ? !state.demo : !!force;
    if (next === state.demo) return;
    state.demo = next;
    state.padKey = '';
    $('#demoBtn').textContent = state.demo ? 'Exit demo pad' : 'Try demo pad';
    $('#demoHint').textContent = state.demo
      ? 'WASD / arrows · Space=A · E=B · Q=X · R=Y · 1-4 shoulders'
      : 'Click buttons on the pad to test it';
    if (!state.demo) {
      demo.held.clear();
      demo.keys.clear();
    } else {
      state.type = 'xbox';
      state.labels = HP.buttonList(state.type);
      rebuildPad();
      buildButtonList();
      buildTestGrid();
      buildRemapTable();
      buildVirtualOut();
      buildGhost();
      toast('Demo pad live — use the keyboard or click the pad.');
    }
    updateDevicePanel();
    pushOverlayConfig();
  }

  function wireLab() {
    $('#resetLab').addEventListener('click', () => {
      state.lab.tested.clear();
      state.lab.triggerMax = [0, 0];
      state.drift = { active: false, till: 0, points: [], done: false, max: 0, avg: 0, leftMax: 0, rightMax: 0 };
      $('#driftBtn').textContent = 'Start 6s scan';
      $('#driftBtn').disabled = false;
      $('#driftVerdict').className = 'verdict idle';
      $('#driftVerdict').textContent = 'idle';
      $('#driftMax').textContent = '—';
      $('#driftAvg').textContent = '—';
      $('#trigLBar').style.width = '0%';
      $('#trigRBar').style.width = '0%';
      $('#trigLVal').textContent = '0%';
      $('#trigRVal').textContent = '0%';
      updateTestUI();
      updateHealth();
      drawDrift();
      drawRate();
      state.scope.samples = [];
      drawMonitor();
      renderDiagnostics();
    });

    $('#driftBtn').addEventListener('click', () => startDrift());

    $$('#monitorWindow button').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('#monitorWindow button').forEach((b) => b.classList.toggle('active', b === btn));
        state.scope.window = Number(btn.dataset.window) || 6;
        const cutoff = performance.now() - state.scope.window * 1000 - 1200;
        state.scope.samples = state.scope.samples.filter((s) => s.t >= cutoff);
        drawMonitor();
      });
    });

    $('#monitorFreeze').addEventListener('click', () => {
      state.scope.frozen = !state.scope.frozen;
      drawMonitor();
    });

    $('#calStart').addEventListener('click', startCalibration);
    $('#calApply').addEventListener('click', applyCalibration);
    $('#diagRun').addEventListener('click', runDiagnostics);
    $('#diagCopy').addEventListener('click', async () => {
      const ok = await copyText(diagnosticReport());
      toast(ok ? 'Diagnostic report copied.' : 'Could not access the clipboard.', ok ? null : 'err');
    });

    $('#rumbleStrong').addEventListener('input', (e) => {
      $('#rumbleStrongVal').textContent = `${Math.round(e.target.value * 100)}%`;
    });
    $('#rumbleWeak').addEventListener('input', (e) => {
      $('#rumbleWeakVal').textContent = `${Math.round(e.target.value * 100)}%`;
    });
    $('#rumbleDur').addEventListener('input', (e) => {
      $('#rumbleDurVal').textContent = `${e.target.value}ms`;
    });

    $('#rumbleTest').addEventListener('click', () => playRumble(false));
    $('#rumblePattern').addEventListener('click', () => playRumble('stutter'));
    $('#rumbleHeart').addEventListener('click', () => playRumble('heartbeat'));
    $('#rumbleRamp').addEventListener('click', () => playRumble('ramp'));
    $('#rumbleTriple').addEventListener('click', () => playRumble('triple'));
  }

  function updateRumbleStatus() {
    const pad = state.pad;
    const actuator = pad && pad.vibrationActuator;
    $('#rumbleStatus').textContent = actuator
      ? 'actuator ready'
      : HP.hid.info().connected
      ? 'via HID'
      : 'actuator unknown';
  }

  const RUMBLE_PRESETS = {
    stutter: [
      { strong: 1, weak: 0.2, d: 120 },
      { strong: 0.2, weak: 1, d: 90 },
      { strong: 1, weak: 0.6, d: 160 },
      { strong: 0.3, weak: 0.3, d: 90 }
    ],
    heartbeat: [
      { strong: 0.95, weak: 0.12, d: 90 },
      { strong: 0.3, weak: 0.08, d: 70 },
      { strong: 0.85, weak: 0.12, d: 110 }
    ],
    ramp: [0.15, 0.3, 0.45, 0.6, 0.75, 0.9].map((v, i) => ({
      strong: v,
      weak: v * 0.55,
      d: 140 + i * 18
    })),
    triple: [
      { strong: 1, weak: 0.35, d: 90 },
      { strong: 0.75, weak: 0.3, d: 90 },
      { strong: 0.5, weak: 0.2, d: 110 }
    ]
  };

  async function playRumble(pattern) {
    if (!state.pad) {
      toast('Connect a controller first.', 'err');
      return;
    }
    const strong = Number($('#rumbleStrong').value);
    const weak = Number($('#rumbleWeak').value);
    const duration = Number($('#rumbleDur').value);

    const preset = typeof pattern === 'string' ? RUMBLE_PRESETS[pattern] : null;
    if (preset) {
      const actuator = state.pad.vibrationActuator;
      if (actuator && actuator.playEffect) {
        let delay = 0;
        for (const burst of preset) {
          setTimeout(() => {
            actuator
              .playEffect('dual-rumble', {
                startDelay: 0,
                duration: burst.d,
                strongMagnitude: burst.strong,
                weakMagnitude: burst.weak
              })
              .catch(() => {});
          }, delay);
          delay += burst.d + 70;
        }
        $('#rumbleStatus').textContent = `${pattern} sent`;
        return;
      }
      if (HP.hid.info().connected) {
        let delay = 0;
        for (const burst of preset) {
          setTimeout(() => {
            HP.hid.rumble(burst.strong, burst.weak, burst.d).catch(() => {});
          }, delay);
          delay += burst.d + 70;
        }
        $('#rumbleStatus').textContent = `${pattern} sent via HID`;
        return;
      }
      toast('This pad does not expose rumble to the browser.', 'err');
      return;
    }

    const actuator = state.pad.vibrationActuator;
    if (actuator && actuator.playEffect) {
      try {
        await actuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration,
          strongMagnitude: strong,
          weakMagnitude: weak
        });
        $('#rumbleStatus').textContent = 'pulse sent';
        return;
      } catch (err) {
        /* fall through to HID */
      }
    }

    if (HP.hid.info().connected) {
      try {
        await HP.hid.rumble(strong, weak, duration);
        $('#rumbleStatus').textContent = 'pulse sent via HID';
        return;
      } catch (err) {
        toast(err.message, 'err');
        return;
      }
    }

    toast('This pad does not expose rumble to the browser.', 'err');
  }

  function wireTuning() {
    $('#tuningEnabled').addEventListener('change', (e) => {
      tuning.enabled = e.target.checked;
      saveProfiles();
      pushOverlayConfig();
      drawTuning(true);
    });

    $$('.preset-row [data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });

    $$('[data-aimzone]').forEach((btn) => {
      btn.addEventListener('click', () => applyAimPreset(btn.dataset.aimzone));
    });

    $('#profileSelect').addEventListener('change', (e) => {
      profiles.activeId = e.target.value;
      bindProfile();
      syncTuneUI();
      buildRemapTable();
      drawTuning(true);
      saveProfiles();
      pushOverlayConfig();
    });

    $('#profileNew').addEventListener('click', async () => {
      const name = await openModal({ title: 'New profile', label: 'PROFILE', value: `Profile ${profiles.list.length + 1}` });
      if (!name) return;
      const p = makeProfile(name);
      profiles.list.push(p);
      profiles.activeId = p.id;
      bindProfile();
      syncProfileUI();
      drawTuning(true);
      saveProfiles();
      toast(`Profile "${name}" created.`);
    });

    $('#profileRename').addEventListener('click', async () => {
      const p = activeProfile();
      const name = await openModal({ title: 'Rename profile', label: 'PROFILE', value: p.name });
      if (!name) return;
      p.name = name;
      syncProfileUI();
      saveProfiles();
    });

    $('#profileDup').addEventListener('click', () => {
      const p = activeProfile();
      const copy = normalizeProfile({
        id: 'p' + Date.now().toString(36),
        name: p.name + ' copy',
        tuning: JSON.parse(JSON.stringify(p.tuning)),
        remap: JSON.parse(JSON.stringify(p.remap)),
        feel: JSON.parse(JSON.stringify(p.feel || HP.defaultFeel()))
      });
      profiles.list.push(copy);
      profiles.activeId = copy.id;
      bindProfile();
      syncProfileUI();
      drawTuning(true);
      saveProfiles();
      toast('Profile duplicated.');
    });

    $('#profileDel').addEventListener('click', () => {
      if (profiles.list.length <= 1) {
        toast('Keep at least one profile.', 'err');
        return;
      }
      const idx = profiles.list.findIndex((p) => p.id === profiles.activeId);
      const [removed] = profiles.list.splice(idx, 1);
      profiles.activeId = profiles.list[Math.max(0, idx - 1)].id;
      bindProfile();
      syncProfileUI();
      drawTuning(true);
      saveProfiles();
      toast(`Deleted "${removed.name}".`, null, {
        label: 'Undo',
        run: () => {
          profiles.list.splice(Math.min(idx, profiles.list.length), 0, removed);
          profiles.activeId = removed.id;
          bindProfile();
          syncProfileUI();
          drawTuning(true);
          saveProfiles();
          pushOverlayConfig();
          toast(`Restored "${removed.name}".`);
        }
      });
    });

    $('#profileExport').addEventListener('click', () => {
      const p = activeProfile();
      const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hyperpad-${p.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast('Profile exported.');
    });

    $('#profileImportBtn').addEventListener('click', () => $('#profileImport').click());

    $('#profileImport').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const incoming = Array.isArray(parsed) ? parsed : [parsed];
          const added = [];
          incoming.forEach((p) => {
            if (!p || !p.tuning) return;
            const normalized = normalizeProfile(JSON.parse(JSON.stringify(p)));
            normalized.id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
            profiles.list.push(normalized);
            added.push(normalized);
          });
          if (!added.length) throw new Error('No valid profiles in that file.');
          profiles.activeId = added[0].id;
          bindProfile();
          syncProfileUI();
          drawTuning(true);
          saveProfiles();
          toast(`${added.length} profile${added.length === 1 ? '' : 's'} imported.`);
        } catch (err) {
          toast('Invalid profile file.', 'err');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }

  function syncProfileUI() {
    const options = profiles.list
      .map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`)
      .join('');
    $('#profileSelect').innerHTML = options;
    $('#profileSelect').value = profiles.activeId;
    const feelProfile = $('#feelProfile');
    if (feelProfile) {
      feelProfile.innerHTML = options;
      feelProfile.value = profiles.activeId;
    }
    syncTuneUI();
    buildRemapTable();
  }

  function wireRemap() {
    $('#remapEnable').addEventListener('change', (e) => {
      remap.enabled = e.target.checked;
      saveProfiles();
      pushOverlayConfig();
      if (remap.enabled) toast('Remapping enabled — shaped output only, see the note.');
    });

    $('#remapSwap').addEventListener('change', (e) => {
      remap.swapSticks = e.target.checked;
      saveProfiles();
      pushOverlayConfig();
    });

    $('#remapInvY').addEventListener('change', (e) => {
      remap.invertY = e.target.checked;
      saveProfiles();
      pushOverlayConfig();
    });

    $('#remapListen').addEventListener('click', () => {
      setCapture({ row: null });
      toast('Listening — press a button on your pad.');
    });

    $('#remapClear').addEventListener('click', () => {
      remap.map = {};
      buildRemapTable();
      saveProfiles();
      pushOverlayConfig();
      toast('Remap table cleared.');
    });

    $('#remapTable').addEventListener('change', (e) => {
      const sel = e.target.closest('[data-target]');
      if (!sel) return;
      setMapping(Number(sel.dataset.target), Number(sel.value));
    });

    $('#remapTable').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-listen]');
      if (!btn) return;
      setCapture({ row: Number(btn.dataset.listen) });
    });

    $$('#remapPresets button').forEach((btn) => {
      btn.addEventListener('click', () => applyRemapPreset(btn.dataset.remap));
    });
  }

  function wireMacros() {
    $('#macroRec').addEventListener('click', () => {
      if (state.macro.recording) stopMacro(false);
      else recordMacro();
    });

    $('#macroStop').addEventListener('click', () => {
      stopMacro(false);
      stopPlayback();
    });

    $('#macroPlay').addEventListener('click', () => playMacro());

    $('#macroSpeed').addEventListener('change', (e) => {
      state.macro.speed = Number(e.target.value) || 1;
    });

    $('#macroSave').addEventListener('click', async () => {
      if (!state.macro.clip) return;
      const defaultName = `Clip ${macros.length + 1}`;
      const name = await openModal({ title: 'Save clip', label: 'MACRO', value: defaultName });
      if (!name) return;
      const clip = state.macro.clip;
      macros.unshift({
        id: clip.id,
        name,
        duration: clip.duration,
        frames: clip.frames,
        created: Date.now()
      });
      saveMacros();
      renderMacros();
      toast(`Clip "${name}" saved.`);
    });

    $('#macroLoop').addEventListener('change', (e) => {
      state.macro.loop = e.target.checked;
    });

    $('#macroZoomIn').addEventListener('click', () => setMacroZoom(state.macro.zoom * 1.6));
    $('#macroZoomOut').addEventListener('click', () => setMacroZoom(state.macro.zoom / 1.6));
    $('#macroZoomFit').addEventListener('click', () => {
      state.macro.pan = 0;
      setMacroZoom(1);
    });
    $('#macroTimeline').addEventListener('click', seekMacroFromEvent);

    $('#macroExport').addEventListener('click', exportMacros);
    $('#macroImport').addEventListener('click', () => $('#macroFile').click());
    $('#macroFile').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      await importMacros(file);
    });

    $('#macroList').addEventListener('click', async (e) => {
      const renameBtn = e.target.closest('[data-renameclip]');
      if (renameBtn) {
        const clip = macros.find((m) => m.id === renameBtn.dataset.renameclip);
        if (!clip) return;
        const name = await openModal({ title: 'Rename clip', label: 'MACRO', value: clip.name });
        if (!name) return;
        clip.name = name.slice(0, 60);
        saveMacros();
        renderMacros();
        return;
      }

      const dupBtn = e.target.closest('[data-dupclip]');
      if (dupBtn) {
        const clip = macros.find((m) => m.id === dupBtn.dataset.dupclip);
        if (!clip) return;
        const copy = {
          ...clip,
          id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
          name: `${clip.name} copy`.slice(0, 60),
          created: Date.now(),
          frames: clip.frames.map((f) => ({ t: f.t, b: f.b.slice(), a: f.a.slice() })),
          segments: undefined
        };
        prepareClip(copy);
        macros.unshift(copy);
        saveMacros();
        renderMacros();
        toast(`Duplicated "${clip.name}".`);
        return;
      }

      const playBtn = e.target.closest('[data-playclip]');
      if (playBtn) {
        const clip = macros.find((m) => m.id === playBtn.dataset.playclip);
        if (clip) {
          prepareClip(clip);
          playMacro(clip);
        }
        return;
      }

      const delBtn = e.target.closest('[data-delclip]');
      if (delBtn) {
        const idx = macros.findIndex((m) => m.id === delBtn.dataset.delclip);
        if (idx < 0) return;
        const [removed] = macros.splice(idx, 1);
        saveMacros();
        renderMacros();
        toast(`Deleted "${removed.name}".`, null, {
          label: 'Undo',
          run: () => {
            macros.splice(Math.min(idx, macros.length), 0, removed);
            saveMacros();
            renderMacros();
            toast(`Restored "${removed.name}".`);
          }
        });
      }
    });
  }

  function wireHid() {
    HP.hid.onChange((info) => {
      updateHidUI(info);
      updateRumbleStatus();
    });

    updateHidUI(HP.hid.info());

    $('#hidConnect').addEventListener('click', async () => {
      try {
        await HP.hid.connect();
        updateHidUI(HP.hid.info());
        toast('Controller linked — lighting and trigger effects armed.');
        await applyLightbar();
      } catch (err) {
        const msg = err && err.name === 'NotFoundError' ? 'No controller selected.' : err.message || 'Could not open HID.';
        toast(msg, 'err');
      }
    });

    $('#hidDisconnect').addEventListener('click', async () => {
      stopLightLoop();
      await HP.hid.disconnect();
      updateHidUI(HP.hid.info());
      toast('HID link closed.');
    });

    $('#lightbarColor').addEventListener('input', updateLightPreview);
    $('#lbMode').addEventListener('change', syncLightHint);

    $$('#lbPresets button').forEach((btn) => {
      btn.addEventListener('click', async () => {
        $$('#lbPresets button').forEach((b) => b.classList.toggle('active', b === btn));
        $('#lightbarColor').value = btn.dataset.color;
        updateLightPreview();
        if (HP.hid.info().connected) await applyLightbar();
      });
    });

    $('#lbBrightness').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      $('#lbBrightnessVal').textContent = v === 0 ? 'OFF' : v === 1 ? 'LOW' : v === 2 ? 'MED' : 'HIGH';
    });

    $('#lbApply').addEventListener('click', applyLightbar);

    $('#lbStop').addEventListener('click', async () => {
      stopLightLoop();
      if (HP.hid.info().connected) {
        try {
          await HP.hid.setLight(hexToRgb($('#lightbarColor').value), 0);
        } catch (_) {
          /* ignore */
        }
      }
      $('#lbStatus').textContent = 'stopped';
    });

    $$('#playerLeds button').forEach((btn) => {
      btn.addEventListener('click', async () => {
        $$('#playerLeds button').forEach((b) => b.classList.toggle('active', b === btn));
        if (!HP.hid.info().connected) return toast('Connect a pad first.', 'err');
        try {
          await HP.hid.setPlayerLeds(Number(btn.dataset.leds));
        } catch (err) {
          toast(err.message, 'err');
        }
      });
    });

    $('#micLed').addEventListener('change', async (e) => {
      if (!HP.hid.info().connected) {
        e.target.checked = false;
        return toast('Connect a pad first.', 'err');
      }
      try {
        await HP.hid.setMicLed(e.target.checked);
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    $$('#triggerSide button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.hidSide = btn.dataset.trigger;
        syncTriggerUI();
      });
    });

    const bindTriggerInput = (id, key, valueId, suffix) => {
      $(id).addEventListener('input', (e) => {
        const v = Number(e.target.value);
        state.hid[state.hidSide][key] = v;
        $(valueId).textContent = suffix ? `${v}${suffix}` : String(v);
        drawTriggerPreview();
      });
    };

    bindTriggerInput('#trigStart', 'start', '#trigStartVal', '');
    bindTriggerInput('#trigEnd', 'end', '#trigEndVal', '');
    bindTriggerInput('#trigStrength', 'strength', '#trigStrengthVal', '');
    bindTriggerInput('#trigFreq', 'freq', '#trigFreqVal', ' Hz');

    $('#trigMode').addEventListener('change', (e) => {
      state.hid[state.hidSide].mode = e.target.value;
      syncTriggerUI();
    });

    $('#trigApply').addEventListener('click', async () => {
      if (!HP.hid.info().connected) return toast('Connect a pad first.', 'err');
      const p = state.hid[state.hidSide];
      if (p.mode !== 'off' && HP.hid.info().family === 'ds4') {
        return toast('Adaptive triggers require a DualSense.', 'err');
      }
      try {
        await HP.hid.setTrigger(state.hidSide, p.mode, p.mode === 'custom' ? { zones: state.triggerLab.zones } : p);
        toast(`${state.hidSide === 'right' ? 'R2' : 'L2'} effect sent — squeeze it to feel it.`);
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    $('#trigReset').addEventListener('click', async () => {
      if (!HP.hid.info().connected) return toast('Connect a pad first.', 'err');
      try {
        state.hid.left.mode = 'off';
        state.hid.right.mode = 'off';
        await HP.hid.setTrigger('left', 'off');
        await HP.hid.setTrigger('right', 'off');
        syncTriggerUI();
        toast('Both triggers released.');
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    $$('#trigPresets button').forEach((btn) => {
      btn.addEventListener('click', () => setTriggerZones(btn.dataset.trigpreset));
    });

    const trigCanvas = $('#trigLabCanvas');
    const stopPaint = (e) => {
      state.triggerLab.dragging = false;
      if (e && trigCanvas.hasPointerCapture && trigCanvas.hasPointerCapture(e.pointerId)) {
        trigCanvas.releasePointerCapture(e.pointerId);
      }
    };
    trigCanvas.addEventListener('pointerdown', (e) => {
      state.triggerLab.dragging = true;
      if (trigCanvas.setPointerCapture) trigCanvas.setPointerCapture(e.pointerId);
      paintTriggerZone(e);
    });
    trigCanvas.addEventListener('pointermove', (e) => {
      if (state.triggerLab.dragging) paintTriggerZone(e);
    });
    trigCanvas.addEventListener('pointerup', stopPaint);
    trigCanvas.addEventListener('pointercancel', stopPaint);
    trigCanvas.addEventListener('pointerleave', () => {
      if (!trigCanvas.hasPointerCapture || !state.triggerLab.dragging) state.triggerLab.dragging = false;
    });

    $('#trigLabL').addEventListener('click', () => sendTriggerLab('left'));
    $('#trigLabR').addEventListener('click', () => sendTriggerLab('right'));
    $('#trigLabOff').addEventListener('click', async () => {
      if (!HP.hid.info().connected) return toast('Connect a pad first.', 'err');
      try {
        state.hid.left.mode = 'off';
        state.hid.right.mode = 'off';
        await HP.hid.setTrigger('left', 'off');
        await HP.hid.setTrigger('right', 'off');
        syncTriggerUI();
        $('#trigLabResult').textContent = 'both triggers released';
        toast('Both triggers released.');
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    syncTriggerUI();
    drawTriggerLab();
  }

  function wireModal() {
    $('#modalCancel').addEventListener('click', () => closeModal(null));
    $('#modalOk').addEventListener('click', () => {
      const v = $('#modalInput').value.trim();
      closeModal(v || null);
    });
    $('#modalInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const v = $('#modalInput').value.trim();
        closeModal(v || null);
      }
      if (e.key === 'Escape') closeModal(null);
    });
    $('#modal').addEventListener('click', (e) => {
      if (e.target === $('#modal')) closeModal(null);
    });
  }

  function wireKeyboard() {
    document.addEventListener('keydown', (e) => {
      const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA');

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (palette.open) closePalette();
        else openPalette();
        return;
      }

      if (palette.open) {
        if (e.key === 'Escape') closePalette();
        return;
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        toggleOverlay();
        return;
      }

      if (e.key === 'Escape') {
        if ($('#modal').classList.contains('open')) return closeModal(null);
        if (state.capture) setCapture(null);
        return;
      }

      if (!state.demo || typing || $('#modal').classList.contains('open')) return;

      if (['Space', 'Backspace', 'Enter'].includes(e.code) || e.code.startsWith('Arrow') || DEMO_KEYS[e.code] ||
          ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace'].includes(e.code)) e.preventDefault();
        demo.keys.add(e.code);
      }
    });

    document.addEventListener('keyup', (e) => {
      demo.keys.delete(e.code);
    });

    window.addEventListener('blur', () => demo.keys.clear());
  }

  /* ============================================================ */
  /* Main loop                                                    */
  /* ============================================================ */

  let lastFrame = performance.now();

  function tick(now) {
    const dt = Math.min(120, now - lastFrame);
    state.lastFeelDt = dt;
    lastFrame = now;
    state.frames++;
    state.rate.fps += (1000 / Math.max(1, dt) - state.rate.fps) * 0.06;
    state.frameTimes.push(dt);
    if (state.frameTimes.length > 220) state.frameTimes.shift();

    if (state.demo) {
      updateDemoPad();
      setPad(demoPad());
    } else {
      const pads = readPads();
      setPad(pickPad(pads));
    }

    const pad = state.pad;
    state.raw = pad ? readRaw(pad) : HP.emptyView();
    state.view = buildView(state.raw);
    sampleScope(now);

    const shown = state.viewMode === 'tuned' ? state.view : state.raw;
    HP.updatePad($('#padHost'), shown);
    feelFeedback(now);
    if (state.tab === 'feel') tickFeelBench(now, dt);

    // Button edges, stats and lab collection
    for (let i = 0; i < 18; i++) {
      const pressed = !!(state.raw.buttons[i] && state.raw.buttons[i].pressed);
      if (pressed && !state.prevPressed[i] && pad) {
        state.stats.presses++;
        state.stats.times.push(now);
        if (i < 17) state.lab.tested.add(i);
        if (i < 17) updateTestUI();
        if (state.drift.active === false) updateHealth();
        handleCapture(i);
        feelPress(i);
      }
      state.prevPressed[i] = pressed;
    }

    if (pad) {
      const left = state.raw.sticks.left;
      const right = state.raw.sticks.right;
      state.stats.travel += (Math.hypot(left.x, left.y) + Math.hypot(right.x, right.y)) * (dt / 16.7);
      sampleRate(now);
      if (state.tab === 'lab') updateTriggerLab();
      if (state.drift.active) sampleDrift(now);
      if (state.cal.active) sampleCalibration(now);
    }

    // periodic UI refresh
    if (now - state.lastChrome > 380) {
      state.lastChrome = now;
      syncStatusbar();
    }

    if (now - state.lastUi > 45) {
      state.lastUi = now;
      updateLiveUI();
      updateVirtualOut();
      if (state.tab === 'tuning') drawTuning(false);
      if (state.tab === 'macros') drawTimeline(false);
      if (state.tab === 'feel') drawFeel(false);
      if (state.tab === 'dualsense') drawTriggerPreview();
    }

    if (now - state.lastSample > 160) {
      state.lastSample = now;
      let pressure = 0;
      for (let i = 0; i < 17; i++) if (state.raw.buttons[i] && state.raw.buttons[i].pressed) pressure += 1;
      pressure += Math.hypot(state.raw.axes[0], state.raw.axes[1]) * 2.4;
      pressure += Math.hypot(state.raw.axes[2], state.raw.axes[3]) * 2.4;
      state.activity.push(pressure);
      if (state.activity.length > 64) state.activity.shift();
      if (state.tab === 'live') drawActivity();
      updateSessionStats(now);
      if (state.tab === 'lab') {
        drawRate();
        drawMonitor();
        updateFrameHud();
        if (now - state.diag.at > 900) {
          state.diag.at = now;
          renderDiagnostics();
        }
        if (state.cal.active) updateCalUI();
      }
      if (state.drift.active) drawDrift();
    }

    sampleMacro(now);

    if (state.macro.recording && now - state.macro.drawT > 180) {
      state.macro.drawT = now;
      if (state.tab === 'macros') drawTimeline(true);
    }
    if (state.macro.playing) {
      if (state.tab === 'macros') drawTimeline(false);
    }

    const status = $('#macroStatus');
    if (status) {
      if (state.macro.recording) status.textContent = `REC · ${((now - state.macro.start) / 1000).toFixed(1)}s`;
      else if (state.macro.playing && state.macro.clip) status.textContent = `PLAY · ${state.macro.playT.toFixed(2)} / ${state.macro.clip.duration.toFixed(2)}s`;
      else if (state.macro.clip) status.textContent = `clip ready · ${state.macro.clip.duration.toFixed(2)}s`;
    }

    requestAnimationFrame(tick);
  }

  /* ============================================================ */
  /* Boot                                                         */
  /* ============================================================ */

  /* ============================================================ */
  /* FEEL LAB                                                     */
  /* ============================================================ */

  function feelValueText(field, value) {
    if (field.type === 'toggle') return value ? 'ON' : 'OFF';
    if (field.type === 'select') return String(value).toUpperCase();
    const v = Number(value);
    if (field.unit === '%') return `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;
    if (field.unit === '×') return `${v.toFixed(2)}×`;
    if (field.unit === 'Hz') return `${Math.round(v)} Hz`;
    if (field.unit === 's') return `${v.toFixed(2)} s`;
    if (field.unit === ' pts') return `${Math.round(v)} pts`;
    return v.toFixed(field.step < 0.01 ? 3 : 2);
  }

  const FEEL_BY_KEY = new Map(HP.FEEL_FIELDS.map((f) => [f.key, f]));
  function feelField(key) {
    return FEEL_BY_KEY.get(key);
  }

  function feelOn() {
    return !!(feel.enabled && !state.feelBypass);
  }

  function syncFeelLabels() {
    const nav = $('#feelNavLabel');
    if (nav) nav.textContent = FEEL_LAB_NAME;
    const lead = $('#feelTitleLead');
    const accent = $('#feelTitleAccent');
    if (lead && accent) {
      const parts = FEEL_LAB_NAME.split(' ');
      lead.textContent = parts.shift() || FEEL_LAB_NAME;
      accent.textContent = parts.join(' ');
      accent.hidden = !accent.textContent;
    }
    const footnote = $('#feelFootnoteName');
    if (footnote) footnote.textContent = FEEL_LAB_NAME;
  }

  function buildFeelUI() {
    const grid = $('#feelGrid');
    if (!grid) return;

    const preset = $('#feelPreset');
    preset.innerHTML = HP.feelPresetList()
      .map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`)
      .join('') + '<option value="custom">Custom</option>';

    const groups = $('#feelGroups');
    groups.innerHTML = HP.FEEL_GROUPS.map((g) => {
      const count = HP.FEEL_FIELDS.filter((f) => f.group === g.id).length;
      return `<button class="feel-group" data-feelgroup="${g.id}" aria-pressed="false" title="${escapeHtml(g.hint)}">${g.name}<small>${count}</small></button>`;
    }).join('');

    const map = $('#feelMap');
    map.innerHTML = HP.FEEL_FIELDS.map(
      (f) => `<i role="button" tabindex="-1" data-key="${f.key}" data-group="${f.group}" aria-label="${escapeHtml(f.n + '. ' + f.label)}" title="${escapeHtml(f.n + '. ' + f.label + ' — ' + f.desc)}"></i>`
    ).join('');

    grid.innerHTML = HP.FEEL_FIELDS.map((f) => {
      let control = '';
      const label = escapeHtml(f.label);
      if (f.type === 'toggle') {
        control = `<label class="switch feel-switch" title="${label}"><input type="checkbox" aria-label="${label}" data-fkey="${f.key}" ${feel[f.key] ? 'checked' : ''} /><i></i></label>`;
      } else if (f.type === 'select') {
        control = `<select class="mini-select feel-select" aria-label="${label}" data-fkey="${f.key}">${f.options
          .map((o) => `<option value="${o}" ${feel[f.key] === o ? 'selected' : ''}>${o}</option>`)
          .join('')}</select>`;
      } else {
        control = `<input type="range" aria-label="${label}" data-fkey="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}" value="${feel[f.key]}" />`;
      }
      const groupHint = (HP.FEEL_GROUPS.find((g) => g.id === f.group) || {}).hint || '';
      return `<div class="feel-row" data-key="${f.key}" data-group="${f.group}" title="${escapeHtml(f.label)} — ${escapeHtml(f.desc || groupHint)}" ${f.group === state.feelGroup ? '' : 'hidden'}>
        <div class="feel-row-top">
          <span class="feel-num">${String(f.n).padStart(2, '0')}</span>
          <span class="feel-label">${escapeHtml(f.label)}</span>
          <b class="feel-value" data-fval="${f.key}">${feelValueText(f, feel[f.key])}</b>
        </div>
        <div class="feel-control">${control}</div>
      </div>`;
    }).join('');

    syncFeelUI();
  }

  function feelGroupName(id) {
    const g = HP.FEEL_GROUPS.find((item) => item.id === id);
    return g ? g.name.toUpperCase() : String(id || '').toUpperCase();
  }

  function feelMatches(f, query) {
    if (!query) return true;
    return `${f.n} ${f.label} ${f.key} ${f.desc} ${f.group} ${(f.targets || []).join(' ')}`
      .toLowerCase()
      .includes(query);
  }

  function renderFeelInspector() {
    const f = feelField(state.feelInspect) || HP.FEEL_FIELDS[0];
    if (!f) return;
    const num = $('#feelInspectNum');
    const label = $('#feelInspectLabel');
    const group = $('#feelInspectGroup');
    const desc = $('#feelInspectDesc');
    const tags = $('#feelInspectTags');
    const value = $('#feelInspectValue');
    if (num) num.textContent = String(f.n).padStart(2, '0');
    if (label) label.textContent = f.label;
    if (group) group.textContent = feelGroupName(f.group);
    if (desc) desc.textContent = f.desc || '';
    if (value) value.textContent = feelValueText(f, feel[f.key]);
    if (tags) {
      const list = (f.targets || ['LIVE']).slice();
      if (f.requires) list.push(f.requires);
      tags.innerHTML = list
        .map((tag, i) => `<i class="${i === 0 ? 'hot' : ''}">${escapeHtml(tag)}</i>`)
        .join('');
    }
    const reset = $('#feelInspectReset');
    if (reset) reset.title = `Restore ${f.label} to ${feelValueText(f, f.def)}`;
  }

  function selectFeelField(key, scroll) {
    const f = feelField(key);
    if (!f) return;
    state.feelInspect = key;
    if (!state.feelSearch) state.feelGroup = f.group;
    syncFeelUI();
    if (scroll) {
      const row = $(`#feelGrid .feel-row[data-key="${f.key}"]`);
      if (row) {
        row.classList.add('flash');
        row.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setTimeout(() => row.classList.remove('flash'), 900);
      }
    }
  }

  function syncFeelUI() {
    const grid = $('#feelGrid');
    if (!grid) return;
    const active = HP.feelActive(feel);
    const query = (state.feelSearch || '').trim().toLowerCase();

    if ($('#feelEnabled')) $('#feelEnabled').checked = !!feel.enabled;
    if ($('#feelBypass')) $('#feelBypass').checked = !!state.feelBypass;
    if ($('#feelPreset')) $('#feelPreset').value = feel.preset || 'custom';
    if ($('#feelProfile')) $('#feelProfile').value = profiles.activeId;
    if ($('#feelScore')) $('#feelScore').textContent = String(active);
    if ($('#feelMeter')) $('#feelMeter').style.width = `${active}%`;

    const preset = HP.FEEL_PRESETS[feel.preset];
    if ($('#feelHint')) {
      $('#feelHint').textContent = preset
        ? `${preset.name} · ${preset.hint}`
        : `Custom · ${active} of 100 points shaped.`;
    }

    $$('#feelGroups .feel-group').forEach((btn) => {
      const active = !query && btn.dataset.feelgroup === state.feelGroup;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const groupName = $('#feelGroupName');
    if (groupName) groupName.textContent = feelGroupName(state.feelGroup);

    $$('#feelGrid .feel-row').forEach((row) => {
      const f = feelField(row.dataset.key);
      if (!f) return;
      const matches = feelMatches(f, query);
      row.hidden = query ? !matches : f.group !== state.feelGroup;
      if (row.hidden) return;
      const values = row.querySelectorAll('[data-fkey]');
      values.forEach((input) => {
        if (f.type === 'toggle') input.checked = !!feel[f.key];
        else input.value = feel[f.key];
        if (f.type === 'range') input.setAttribute('aria-valuetext', feelValueText(f, feel[f.key]));
      });
      const val = row.querySelector('[data-fval]');
      if (val) val.textContent = feelValueText(f, feel[f.key]);
      const tuned =
        f.type === 'range'
          ? Math.abs(Number(feel[f.key]) - f.def) > 0.0001
          : feel[f.key] !== f.def;
      row.classList.toggle('tuned', tuned);
      row.classList.toggle('selected', f.key === state.feelInspect);
    });

    $$('#feelMap i').forEach((dot) => {
      const f = feelField(dot.dataset.key);
      if (!f) return;
      const tuned =
        f.type === 'range'
          ? Math.abs(Number(feel[f.key]) - f.def) > 0.0001
          : feel[f.key] !== f.def;
      const matches = feelMatches(f, query);
      dot.classList.toggle('on', tuned);
      dot.classList.toggle('sel', !query && f.group === state.feelGroup);
      dot.classList.toggle('dim', !!query && !matches);
      // Roving tabindex: the map is one tab stop, not one hundred. Arrow keys
      // and the row controls still reach every point.
      dot.tabIndex = f.key === state.feelInspect ? 0 : -1;
    });

    const matches = query ? HP.FEEL_FIELDS.filter((f) => feelMatches(f, query)).length : HP.FEEL_FIELDS.filter((f) => f.group === state.feelGroup).length;
    if ($('#feelSearchCount')) $('#feelSearchCount').textContent = String(matches);
    if ($('#feelSearchClear')) $('#feelSearchClear').hidden = !query;
    if ($('#feelMapNote')) {
      $('#feelMapNote').textContent = query
        ? `${matches} of 100 points match “${state.feelSearch.trim()}”. Clear the search to return to groups.`
        : 'One dot per parameter. Click a dot to inspect it; filled dots are tuned.';
    }
    renderFeelInspector();
    if (ui.bench) syncFeelBenchControls();
  }

  function commitFeel(force) {
    if (activeProfile()) activeProfile().feel = JSON.parse(JSON.stringify(feel));
    feelNorm = Object.assign(HP.normalizeFeel(feel), { __normalized: true });
    feelState = {};
    if (force || feel.autoProfile) saveProfiles();
    pushOverlayConfig();
    syncFeelUI();
    drawFeel(true);
    if (!feelOn()) clearFeelChrome();
  }

  function applyFeelPreset(id) {
    if (!HP.FEEL_PRESETS[id]) return;
    feel = HP.feelPreset(id);
    feel.enabled = true;
    commitFeel(true);
    resetFeelBench(false);
    const p = HP.FEEL_PRESETS[id];
    toast(`${TAB_META.feel.name} preset: ${p.name}`);
  }

  function randomizeFeel() {
    for (const f of HP.FEEL_FIELDS) {
      if (f.key === 'master') continue;
      feel[f.key] = randomFeelValue(f);
    }
    feel.master = 0.85 + Math.random() * 0.45;
    feel.preset = 'custom';
    feel.enabled = true;
    commitFeel(true);
    resetFeelBench(false);
    toast('100 points randomized. A/B bypass to compare.');
  }

  function drawFeel() {
    const c = $('#feelCurve');
    if (!c) return;
    const rect = c.getBoundingClientRect();
    if (rect.width < 20) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(rect.width * dpr)) {
      c.width = Math.round(rect.width * dpr);
      c.height = Math.round(150 * dpr);
    }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = rect.width;
    const h = 150;
    ctx.clearRect(0, 0, w, h);
    const pad = 18;
    const plotW = w - pad * 2;
    const plotH = h - pad * 2;

    ctx.strokeStyle = 'rgba(148,163,184,0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const x = pad + (plotW * i) / 4;
      const y = pad + (plotH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(x, pad);
      ctx.lineTo(x, h - pad);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(w - pad, y);
      ctx.stroke();
    }

    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = 'rgba(148,163,184,0.28)';
    ctx.beginPath();
    ctx.moveTo(pad, h - pad);
    ctx.lineTo(w - pad, pad);
    ctx.stroke();
    ctx.setLineDash([]);

    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#22d3ee';
    const accent2 = getComputedStyle(document.documentElement).getPropertyValue('--accent-2').trim() || '#a78bfa';
    const curveFeel = feelNorm || (feelNorm = Object.assign(HP.normalizeFeel(feel), { __normalized: true }));
    const bypassed = !feelOn();
    const pts = [];
    for (let i = 0; i <= 100; i++) {
      const n = i / 100;
      const y = bypassed ? n : HP.feelCurveFrom(curveFeel, n);
      pts.push([pad + n * plotW, h - pad - y * plotH]);
    }

    const grad = ctx.createLinearGradient(0, pad, 0, h - pad);
    grad.addColorStop(0, accent + '55');
    grad.addColorStop(1, accent + '00');
    ctx.beginPath();
    ctx.moveTo(pad, h - pad);
    pts.forEach((p) => ctx.lineTo(p[0], p[1]));
    ctx.lineTo(w - pad, h - pad);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // The bench is the lab's source of truth. It stays visible with or without
    // a physical pad, while the main Live Pad keeps showing the real device.
    const visual = state.feelBench.out || state.view;
    const left = visual.sticks.left;
    const right = visual.sticks.right;
    const liveSource = $('#feelLiveSource');
    if (liveSource) {
      liveSource.textContent = state.feelBench.out ? (state.feelBench.source === 'pad' ? 'LIVE' : 'BENCH') : 'PAD';
    }
    const dot = (stick, color, label) => {
      const raw = clamp(Number(stick.rawMag) || 0, 0, 1);
      const out = clamp(Number(stick.mag) || 0, 0, 1);
      const x = pad + raw * plotW;
      const y = h - pad - out * plotH;
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = 'rgba(8,12,22,0.75)';
      ctx.font = '700 9px ui-monospace, monospace';
      ctx.fillText(label, x + 7, y - 6);
    };
    dot(left, accent2, 'L');
    dot(right, '#f472b6', 'R');

    if ($('#feelLiveTxt')) {
      const l = Math.hypot(left.x, left.y);
      const r = Math.hypot(right.x, right.y);
      $('#feelLiveTxt').textContent = `L ${l.toFixed(2)} · R ${r.toFixed(2)}`;
    }
    const place = (el, stick) => {
      if (!el) return;
      el.style.transform = `translate(${clamp(stick.x, -1, 1) * 18}px, ${clamp(stick.y, -1, 1) * 18}px)`;
    };
    place($('#feelDotL'), left);
    place($('#feelDotR'), right);
  }

  /* ---------------------------------------------------------- signal bench */

  function feelBenchRaw() {
    const b = state.feelBench;
    const stick = (v) => {
      const x = clamp(Number(v && v.x) || 0, -1, 1);
      const y = clamp(Number(v && v.y) || 0, -1, 1);
      return { x, y, mag: Math.min(1, Math.hypot(x, y)) };
    };
    return {
      sticks: { left: stick(b.left), right: stick(b.right) },
      buttons: b.buttons.map((pressed, i) => {
        const value = i === 6 ? b.triggers[0] : i === 7 ? b.triggers[1] : pressed ? 1 : 0;
        return { pressed: i === 6 || i === 7 ? value > 0.02 : !!pressed, value };
      })
    };
  }

  function generateFeelBench(t, pattern) {
    const b = state.feelBench;
    let l = { x: 0, y: 0 };
    let r = { x: 0, y: 0 };
    let tl = 0;
    let tr = 0;

    if (pattern === 'flick') {
      // A hard, fast flick followed by a hold and a clean return. This makes
      // flick boost, slew, overshoot and release behaviour visible in seconds.
      const p = t % 1.2;
      if (p < 0.12) {
        const k = p / 0.12;
        l = { x: -0.86 + 1.72 * k * k, y: 0.14 };
      } else if (p < 0.38) {
        l = { x: 0.86, y: 0.14 };
      } else if (p < 0.5) {
        const k = (p - 0.38) / 0.12;
        l = { x: 0.86 * (1 - k * 2), y: 0.14 - 0.28 * k };
      } else {
        l = { x: -0.86, y: -0.14 };
      }
      const a = t * 0.82 + 1.7;
      r = { x: Math.cos(a) * 0.56, y: Math.sin(a) * 0.56 };
      tl = p < 0.38 ? 0.78 : 0.06;
      tr = 0.5 - 0.5 * Math.cos(t * 1.15 + 0.9);
    } else if (pattern === 'micro') {
      // Tiny corrections around centre exercise deadzones, precision bands,
      // micro gain, tremor filters and snap without ever slamming the rim.
      const a = t * 1.42;
      const drift = Math.sin(t * 0.37) * 0.028;
      l = { x: Math.cos(a) * 0.072 + drift, y: Math.sin(a) * 0.054 };
      const c = t * 1.08 + 2.4;
      r = { x: Math.cos(c) * 0.038, y: Math.sin(c) * 0.032 };
      tl = 0.02 + 0.035 * (0.5 + 0.5 * Math.sin(t * 0.8));
      tr = 0.015;
    } else {
      // Orbit: smooth full-travel motion and ramped triggers. The default view
      // shows curves, smoothing and stick trail immediately on opening the lab.
      const a = t * 1.15;
      l = { x: Math.cos(a) * 0.7, y: Math.sin(a) * 0.7 };
      const c = t * 0.63 + 1.9;
      r = { x: Math.cos(c) * 0.56, y: Math.sin(c) * 0.56 };
      tl = 0.5 - 0.5 * Math.cos(t * 2.2);
      tr = 0.5 - 0.5 * Math.cos(t * 1.4 + 1.2);
    }

    const pulse = (rate, offset, duty) => {
      const phase = ((t * rate + offset) % 1 + 1) % 1;
      return phase < duty;
    };
    b.buttons.fill(false);
    b.buttons[0] = pulse(0.75, 0.1, 0.4);
    b.buttons[1] = pulse(0.52, 0.35, 0.32);
    b.buttons[4] = pulse(0.34, 0.62, 0.28);
    // Hold a d-pad direction long enough that assist and key-repeat become
    // visible in the scope instead of flashing for a single frame.
    b.buttons[12] = pulse(0.62, 0.16, 0.62);
    b.buttons[14] = pulse(0.47, 0.73, 0.48);
    b.left = l;
    b.right = r;
    b.triggers = [tl, tr];
  }

  function cacheFeelBench() {
    const q = (sel) => document.querySelector(sel);
    const stage = (side) => q(`#feelBench [data-bench-stick="${side}"]`);
    const raw = (side) => q(`#feelBench [data-bench-raw="${side}"]`);
    const out = (side) => q(`#feelBench [data-bench-out="${side}"]`);
    const trail = (side) => q(`#feelBench [data-bench-trail="${side}"]`);
    const trigs = {};
    for (const idx of [6, 7]) {
      const root = q(`#feelBench [data-bench-trigger="${idx}"]`);
      if (!root) continue;
      trigs[idx] = {
        root,
        track: root.querySelector('.fb-trig-track'),
        raw: root.querySelector('.fb-trig-raw'),
        out: root.querySelector('.fb-trig-out'),
        val: root.querySelector('[data-bench-trigval]')
      };
    }
    const buttons = new Map();
    $$('#feelBench [data-bench-btn]').forEach((el) => buttons.set(Number(el.dataset.benchBtn), el));
    ui.bench = {
      root: q('#feelBench'),
      dot: q('#feelBenchDot'),
      mode: q('#feelBenchMode'),
      hint: q('#feelBenchHint'),
      run: q('#feelBenchRun'),
      zero: q('#feelBenchZero'),
      tune: q('#feelBenchTune'),
      patternBtns: $$('#feelBenchPatterns [data-feelpattern]'),
      stage: { left: stage('left'), right: stage('right') },
      raw: { left: raw('left'), right: raw('right') },
      out: { left: out('left'), right: out('right') },
      trail: { left: trail('left'), right: trail('right') },
      mag: {
        left: q('#feelBench [data-bench-mag="left"]'),
        right: q('#feelBench [data-bench-mag="right"]')
      },
      trigs,
      trigTxt: q('#feelBenchTrigTxt'),
      buttons,
      light: q('#feelBenchLight'),
      lightVal: q('#feelBenchLightVal'),
      haptic: q('#feelBenchHaptic'),
      hapticVal: q('#feelBenchHapticVal'),
      buzz: q('#feelBenchBuzz'),
      buzzVal: q('#feelBenchBuzzVal'),
      live: q('#feelBenchLive'),
      scope: q('#feelScope'),
      metricRaw: q('#feelMetricRaw'),
      metricOut: q('#feelMetricOut'),
      metricGain: q('#feelMetricGain'),
      metricSlew: q('#feelMetricSlew')
    };
    return ui.bench;
  }

  function syncFeelBenchControls() {
    const b = state.feelBench;
    const uiB = ui.bench;
    if (!uiB) return;
    const on = feelOn();
    uiB.root.classList.toggle('bypassed', !on);
    uiB.root.classList.toggle('paused', !b.running);
    const livePad = !!state.pad && !state.demo;
    const live = b.source === 'pad' && livePad;
    uiB.run.textContent = b.running ? 'Pause' : 'Run';
    uiB.mode.textContent = !on ? 'BYPASS' : live ? 'PAD LIVE' : !b.running || b.source === 'manual' ? 'MANUAL' : `AUTO ${b.pattern.toUpperCase()}`;
    uiB.patternBtns.forEach((btn) => {
      const active = btn.dataset.feelpattern === b.pattern && b.running && b.source === 'auto';
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    if (uiB.live) {
      uiB.live.disabled = !livePad;
      uiB.live.classList.toggle('active', live);
      uiB.live.setAttribute('aria-pressed', String(live));
      uiB.live.title = livePad
        ? 'Use the connected controller as the bench input'
        : 'Connect a controller to use the live bench input';
    }
  }

  function resetFeelBench(zero) {
    const b = state.feelBench;
    if (zero) b.source = 'manual';
    b.fs = {};
    b.t = 0;
    b.out = null;
    b.trailL.length = 0;
    b.trailR.length = 0;
    b.history.length = 0;
    b.slew = 0;
    b.prevOut = 0;
    b.lastDraw = 0;
    b.lastDom = 0;
    if (zero) {
      b.running = false;
      b.left = { x: 0, y: 0 };
      b.right = { x: 0, y: 0 };
      b.triggers = [0, 0];
      b.buttons = Array.from({ length: 18 }, () => false);
    }
    if (ui.bench) {
      if (ui.bench.trail.left) ui.bench.trail.left.setAttribute('points', '');
      if (ui.bench.trail.right) ui.bench.trail.right.setAttribute('points', '');
      syncFeelBenchControls();
    }
    if (zero) syncStatusbar();
  }

  function liveFeelBenchInput() {
    // Only a real controller counts as a live source; the synthetic demo pad
    // would just look like a second auto pattern.
    if (!state.pad || state.demo) return null;
    const raw = state.raw;
    if (!raw || !raw.sticks || !raw.buttons) return null;
    return raw;
  }

  function syncFeelBenchFromLive(raw) {
    const b = state.feelBench;
    b.left = { x: clamp(Number(raw.sticks.left.x) || 0, -1, 1), y: clamp(Number(raw.sticks.left.y) || 0, -1, 1) };
    b.right = { x: clamp(Number(raw.sticks.right.x) || 0, -1, 1), y: clamp(Number(raw.sticks.right.y) || 0, -1, 1) };
    b.triggers = [
      clamp(Number(raw.buttons[6] && raw.buttons[6].value) || 0, 0, 1),
      clamp(Number(raw.buttons[7] && raw.buttons[7].value) || 0, 0, 1)
    ];
    for (let i = 0; i < 18; i++) b.buttons[i] = !!(raw.buttons[i] && raw.buttons[i].pressed);
  }

  function takeOverFeelBench() {
    const b = state.feelBench;
    if (b.source === 'manual') return;
    b.source = 'manual';
    b.running = false;
    // Clear every synthetic channel on the first manual touch. Otherwise a
    // trigger or face button held by the old pattern stays frozen on forever.
    b.left = { x: 0, y: 0 };
    b.right = { x: 0, y: 0 };
    b.triggers = [0, 0];
    b.buttons = Array.from({ length: 18 }, () => false);
    b.fs = {};
    b.history.length = 0;
    b.trailL.length = 0;
    b.trailR.length = 0;
    b.slew = 0;
    b.prevOut = 0;
    syncFeelBenchControls();
    syncStatusbar();
  }

  function tickFeelBench(now, dtMs) {
    const b = state.feelBench;
    if (!ui.bench) cacheFeelBench();
    if (!ui.bench) return;
    const dt = clamp(Number(dtMs) || 16.7, 1, 50);
    const live = b.source === 'pad' ? liveFeelBenchInput() : null;
    if (live) {
      syncFeelBenchFromLive(live);
      b.t += dt / 1000;
    } else {
      // A pad that was unplugged mid-test falls back to the auto bench instead
      // of freezing on its last frame.
      if (b.source === 'pad') {
        b.source = 'auto';
        b.running = true;
        syncFeelBenchControls();
        syncStatusbar();
      }
      if (b.running) {
        b.t += dt / 1000;
        generateFeelBench(b.t, b.pattern);
      }
    }

    const raw = feelBenchRaw();
    let shaped;
    if (feelOn()) {
      shaped = HP.applyFeel(raw, feelNorm, b.fs, dt);
    } else {
      shaped = {
        buttons: raw.buttons.map((btn) => ({ pressed: btn.pressed, value: btn.value })),
        sticks: {
          left: Object.assign({}, raw.sticks.left),
          right: Object.assign({}, raw.sticks.right)
        },
        axes: [raw.sticks.left.x, raw.sticks.left.y, raw.sticks.right.x, raw.sticks.right.y],
        meta: HP.feelMetaDefaults()
      };
    }
    b.out = shaped;
    const meta = shaped.meta || HP.feelMetaDefaults();
    const trailLimit = Math.max(2, Math.round(meta.trail || 14));
    const pushTrail = (arr, v) => {
      const last = arr[arr.length - 1];
      if (!last || Math.hypot(v.x - last[0], v.y - last[1]) > 0.006) arr.push([v.x, v.y]);
      while (arr.length > trailLimit) arr.shift();
    };
    pushTrail(b.trailL, shaped.sticks.left);
    pushTrail(b.trailR, shaped.sticks.right);

    const rawMag = Math.max(Math.hypot(raw.sticks.left.x, raw.sticks.left.y), Math.hypot(raw.sticks.right.x, raw.sticks.right.y));
    const outMag = Math.max(Math.hypot(shaped.sticks.left.x, shaped.sticks.left.y), Math.hypot(shaped.sticks.right.x, shaped.sticks.right.y));
    b.slew = Math.abs(outMag - (b.prevOut || 0));
    b.prevOut = outMag;
    b.history.push([
      Math.min(1, Math.hypot(raw.sticks.left.x, raw.sticks.left.y)),
      Math.min(1, Math.hypot(shaped.sticks.left.x, shaped.sticks.left.y)),
      Math.min(1, Math.hypot(raw.sticks.right.x, raw.sticks.right.y)),
      Math.min(1, Math.hypot(shaped.sticks.right.x, shaped.sticks.right.y))
    ]);
    while (b.history.length > 240) b.history.shift();

    drawFeelBench(now, rawMag, outMag, meta);
    if (now - (b.lastDraw || 0) > 32) {
      b.lastDraw = now;
      drawFeelScope();
    }
  }

  function drawFeelBench(now, rawMag, outMag, meta) {
    const b = state.feelBench;
    const uiB = ui.bench;
    const out = b.out;
    if (!uiB || !out) return;
    const put = (el, v) => {
      if (!el) return;
      const stage = el.parentElement;
      const radius = Math.max(24, (stage && stage.clientWidth ? stage.clientWidth : 140) * 0.34);
      el.style.setProperty('--fbx', `${clamp(v.x, -1, 1) * radius}px`);
      el.style.setProperty('--fby', `${clamp(v.y, -1, 1) * radius}px`);
    };
    for (const side of ['left', 'right']) {
      put(uiB.raw[side], b[side]);
      put(uiB.out[side], out.sticks[side]);
      const stage = uiB.stage[side];
      if (stage) stage.classList.toggle('is-active', Math.hypot(out.sticks[side].x, out.sticks[side].y) > 0.07);
      const poly = uiB.trail[side];
      if (poly) {
        const pts = (side === 'left' ? b.trailL : b.trailR)
          .map(([x, y]) => `${(100 + x * 72).toFixed(1)},${(100 + y * 72).toFixed(1)}`)
          .join(' ');
        poly.setAttribute('points', pts);
        poly.style.opacity = String(meta.ghostOpacity || 0.5);
      }
      if (uiB.mag[side]) uiB.mag[side].textContent = Math.hypot(out.sticks[side].x, out.sticks[side].y).toFixed(2);
    }

    for (const idx of [6, 7]) {
      const refs = uiB.trigs[idx];
      if (!refs) continue;
      const rawV = clamp(b.triggers[idx - 6], 0, 1);
      const outV = clamp((out.buttons[idx] && out.buttons[idx].value) || 0, 0, 1);
      if (refs.raw) refs.raw.style.width = `${(rawV * 100).toFixed(1)}%`;
      if (refs.out) refs.out.style.width = `${(outV * 100).toFixed(1)}%`;
      if (refs.val) refs.val.textContent = `${Math.round(outV * 100)}%`;
      if (refs.track) refs.track.setAttribute('aria-valuenow', String(Math.round(rawV * 100)));
    }
    if (uiB.trigTxt) {
      const l = clamp((out.buttons[6] && out.buttons[6].value) || 0, 0, 1);
      const r = clamp((out.buttons[7] && out.buttons[7].value) || 0, 0, 1);
      uiB.trigTxt.textContent = `L ${Math.round(l * 100)} · R ${Math.round(r * 100)}`;
    }

    for (const [idx, el] of uiB.buttons) {
      const rawOn = !!b.buttons[idx];
      const shapedOn = !!(out.buttons[idx] && out.buttons[idx].pressed);
      el.classList.toggle('raw', rawOn);
      el.classList.toggle('on', shapedOn);
      el.setAttribute('aria-pressed', String(shapedOn));
    }

    if (now - (b.lastDom || 0) > 90) {
      b.lastDom = now;
      if (uiB.metricRaw) uiB.metricRaw.textContent = rawMag.toFixed(2);
      if (uiB.metricOut) uiB.metricOut.textContent = outMag.toFixed(2);
      if (uiB.metricGain) {
        const gain = rawMag > 0.02 ? (outMag / rawMag - 1) * 100 : 0;
        uiB.metricGain.textContent = `${gain >= 0 ? '+' : ''}${Math.round(gain)}%`;
      }
      if (uiB.metricSlew) uiB.metricSlew.textContent = b.slew.toFixed(2);
    }

    if (uiB.root) {
      uiB.root.style.setProperty('--feel-glow', String(meta.pressGlow));
      uiB.root.style.setProperty('--feel-buzz-gain', String(meta.trigBuzz));
    }

    if (uiB.light) {
      if (meta.lightReactive) {
        const l = out.sticks.left;
        const energy = Math.min(1, Math.hypot(l.x, l.y) * 0.7 + Math.hypot(out.sticks.right.x, out.sticks.right.y) * 0.7);
        const hue = (Math.atan2(l.y, l.x) / (Math.PI * 2) + 1 + energy * 0.25) % 1;
        const pulse = 1 - meta.lightPulse * 0.45 + Math.sin(now / 210) * meta.lightPulse * 0.45;
        const bright = clamp(meta.lightGain * pulse * (0.45 + energy * 0.55), 0, 3);
        uiB.light.style.background = `hsl(${Math.round(hue * 360)} 90% 56%)`;
        uiB.light.style.boxShadow = `0 0 ${(5 + bright * 5).toFixed(0)}px hsla(${Math.round(hue * 360)}, 90%, 56%, ${(0.25 + bright * 0.2).toFixed(2)})`;
        if (uiB.lightVal) uiB.lightVal.textContent = `${Math.round((bright / 3) * 100)}%`;
      } else {
        uiB.light.style.background = 'var(--faint)';
        uiB.light.style.boxShadow = 'none';
        if (uiB.lightVal) uiB.lightVal.textContent = 'OFF';
      }
    }
    if (uiB.haptic) {
      const flash = !!meta.hapticPress && now - (b.hapticFlash || 0) < 170;
      uiB.haptic.style.width = `${Math.round((meta.rumbleGain || 0) * 100)}%`;
      uiB.haptic.style.background = flash ? 'var(--accent)' : '';
      const cell = uiB.haptic.parentElement;
      if (cell) cell.title = `Gain ${Math.round((meta.rumbleGain || 0) * 100)}% · motor mix ${Math.round((meta.rumbleFreq || 0) * 100)}%`;
    }
    if (uiB.hapticVal) uiB.hapticVal.textContent = meta.hapticPress && now - (b.hapticFlash || 0) < 170 ? 'FIRE' : `${Math.round((meta.rumbleGain || 0) * 100)}%`;
    if (uiB.buzz) {
      const active = !!meta.trigHaptic && (meta.trigL + meta.trigR > 0.02);
      uiB.buzz.classList.toggle('on', active);
      uiB.buzz.style.animationDuration = `${(1 / Math.max(1, meta.trigBuzzFreq || 30)).toFixed(3)}s`;
      if (uiB.buzzVal) uiB.buzzVal.textContent = meta.trigHaptic ? `${Math.round((meta.trigBuzz || 0) * 100)}%` : 'OFF';
    }
  }

  function drawFeelScope() {
    const c = ui.bench && ui.bench.scope;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    if (rect.width < 20) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(rect.width * dpr)) {
      c.width = Math.round(rect.width * dpr);
      c.height = Math.round(112 * dpr);
    }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = rect.width;
    const h = 112;
    const pad = 10;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const y = pad + ((h - pad * 2) * i) / 3;
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(w - pad, y);
      ctx.stroke();
    }
    const history = state.feelBench.history;
    if (history.length < 2) return;
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#22d3ee';
    const accent2 = getComputedStyle(document.documentElement).getPropertyValue('--accent-2').trim() || '#a78bfa';
    const plotW = w - pad * 2;
    const plotH = h - pad * 2;
    const drawSeries = (idx, color, width, dash) => {
      ctx.beginPath();
      ctx.setLineDash(dash ? [3, 4] : []);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      history.forEach((row, i) => {
        const x = pad + (i / Math.max(1, history.length - 1)) * plotW;
        const y = h - pad - clamp(row[idx], 0, 1) * plotH;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.stroke();
    };
    drawSeries(0, 'rgba(255,255,255,0.26)', 1, true);
    drawSeries(2, 'rgba(167,139,250,0.22)', 1, true);
    drawSeries(1, accent, 1.8, false);
    drawSeries(3, accent2, 1.4, false);
    ctx.setLineDash([]);
  }

  function clearFeelChrome() {
    const host = $('#padHost');
    if (host) {
      host.classList.remove('feel-active', 'feel-buzz');
      host.style.removeProperty('--feel-glow');
      host.style.removeProperty('--feel-ghost');
      host.style.removeProperty('--feel-buzz-speed');
      host.style.removeProperty('--feel-buzz-gain');
    }
    $$('#macroGhost .gchip').forEach((el) => el.style.removeProperty('opacity'));
  }

  let feelLastHaptic = 0;
  let feelLastBuzzPulse = 0;
  function feelPress(i) {
    if (!feelOn() || !feel.hapticPress || !HP.hid.info().connected) return;
    const now = performance.now();
    if (now - feelLastHaptic < 90) return;
    feelLastHaptic = now;
    const mix = clamp(feel.rumbleFreq, 0, 1);
    const gain = clamp(feel.rumbleGain, 0, 1);
    const strong = gain * (1 - mix * 0.75);
    const weak = gain * (0.25 + mix * 0.75);
    HP.hid.rumble(strong, weak, 45).catch(() => {});
  }

  function feelFeedback(now) {
    if (!feelOn()) return;
    const meta = state.view.meta || HP.feelMetaDefaults();
    const connected = HP.hid.info().connected;
    const buzzActive = !!meta.trigHaptic && (Number(meta.trigL) || 0) + (Number(meta.trigR) || 0) > 0.02;

    // Hardware trigger buzz runs on its own clock at the configured frequency.
    // Gating it behind the 110 ms UI refresh capped every setting at ~9 Hz.
    if (buzzActive && connected) {
      const freq = clamp(Number(meta.trigBuzzFreq) || 30, 5, 80);
      const period = 1000 / freq;
      if (now - feelLastBuzzPulse >= period) {
        feelLastBuzzPulse = now;
        const gain = clamp(feel.rumbleGain, 0, 1) * clamp(meta.trigBuzz, 0, 1);
        const mix = clamp(feel.rumbleFreq, 0, 1);
        const active = Math.max(clamp(meta.trigL, 0, 1), clamp(meta.trigR, 0, 1));
        const strength = clamp(gain * (0.28 + active * 0.72), 0, 1);
        const pulseMs = Math.max(8, Math.round(period * 0.72));
        HP.hid.rumble(strength * (1 - mix * 0.65), strength * (0.3 + mix * 0.7), pulseMs).catch(() => {});
      }
    }

    if (now - (state.feelFbAt || 0) < 110) return;
    state.feelFbAt = now;
    const host = $('#padHost');
    if (host) {
      host.classList.add('feel-active');
      host.classList.toggle('feel-buzz', buzzActive);
      host.style.setProperty('--feel-glow', String(meta.pressGlow));
      host.style.setProperty('--feel-ghost', String(meta.ghostOpacity));
      host.style.setProperty('--feel-buzz-speed', `${(1 / Math.max(1, meta.trigBuzzFreq)).toFixed(3)}s`);
      host.style.setProperty('--feel-buzz-gain', String(meta.trigBuzz));
    }
    $$('#macroGhost .gchip').forEach((el) => {
      el.style.opacity = el.classList.contains('on') ? '1' : String(meta.ghostOpacity);
    });

    if (!connected || !meta.lightReactive || state.lbTimer || state.tab !== 'feel') return;
    const l = state.view.sticks.left;
    const r = state.view.sticks.right;
    const energy = Math.min(1, Math.hypot(l.x, l.y) * 0.7 + Math.hypot(r.x, r.y) * 0.7);
    const hue = (Math.atan2(l.y, l.x) / (Math.PI * 2) + 1 + energy * 0.25) % 1;
    const rgb = hslToRgb(hue, 0.9, 0.52);
    const pulse = 1 - meta.lightPulse * 0.45 + Math.sin(now / 210) * meta.lightPulse * 0.45;
    const brightness = clamp(meta.lightGain * pulse * (0.45 + energy * 0.55), 0, 3);
    HP.hid.setLight(rgb, Math.round(brightness)).catch(() => {});
  }

  function randomFeelValue(f) {
    if (f.type === 'toggle') return Math.random() < 0.5;
    if (f.type === 'select') return f.options[Math.floor(Math.random() * f.options.length)];
    const raw = f.min + Math.random() * (f.max - f.min);
    return Math.round(raw / f.step) * f.step;
  }

  function wireFeel() {
    const grid = $('#feelGrid');
    if (!grid) return;
    cacheFeelBench();
    syncFeelBenchControls();

    const onInput = (e) => {
      const input = e.target.closest('[data-fkey]');
      if (!input) return;
      const f = feelField(input.dataset.fkey);
      if (!f) return;
      let value;
      if (f.type === 'toggle') value = !!input.checked;
      else if (f.type === 'select') value = input.value;
      else value = Number(input.value);
      feel[f.key] = value;
      feel.preset = 'custom';
      feel.enabled = true;
      if (f.key === 'lightReactive' && value && state.lbTimer) {
        toast('Reactive light is waiting: stop the active DualSense light mode first.', 'err');
      }
      state.feelInspect = f.key;
      const row = input.closest('.feel-row');
      if (row) {
        const val = row.querySelector('[data-fval]');
        if (val) val.textContent = feelValueText(f, value);
      }
      commitFeel();
    };
    grid.addEventListener('input', (e) => {
      if (e.target.matches('input[type="range"]')) onInput(e);
    });
    grid.addEventListener('change', (e) => {
      if (!e.target.matches('input[type="range"]')) onInput(e);
    });
    grid.addEventListener('click', (e) => {
      if (e.target.closest('[data-fkey]')) return;
      const row = e.target.closest('.feel-row');
      if (row) selectFeelField(row.dataset.key, false);
    });
    grid.addEventListener('focusin', (e) => {
      const input = e.target.closest('[data-fkey]');
      if (!input) return;
      const f = feelField(input.dataset.fkey);
      if (f) selectFeelField(f.key, false);
    });

    $('#feelGroups').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-feelgroup]');
      if (!btn) return;
      state.feelGroup = btn.dataset.feelgroup;
      state.feelSearch = '';
      const search = $('#feelSearch');
      if (search) search.value = '';
      const first = HP.FEEL_FIELDS.find((f) => f.group === state.feelGroup);
      if (first) state.feelInspect = first.key;
      syncFeelUI();
      drawFeel(true);
    });

    $('#feelMap').addEventListener('keydown', (e) => {
      const dot = e.target.closest('[data-key]');
      if (!dot) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        dot.click();
        return;
      }
      const jump = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' ? -10 : e.key === 'ArrowDown' ? 10 : 0;
      if (!jump) return;
      e.preventDefault();
      const keys = HP.FEEL_FIELDS.map((f) => f.key);
      const idx = keys.indexOf(dot.dataset.key);
      if (idx < 0) return;
      const nextKey = keys[clamp(idx + jump, 0, keys.length - 1)];
      selectFeelField(nextKey, false);
      const nextDot = document.querySelector(`#feelMap i[data-key="${nextKey}"]`);
      if (nextDot) nextDot.focus();
    });

    $('#feelMap').addEventListener('click', (e) => {
      const dot = e.target.closest('[data-key]');
      if (!dot) return;
      const f = feelField(dot.dataset.key);
      if (!f) return;
      selectFeelField(f.key, true);
    });

    const search = $('#feelSearch');
    if (search) {
      search.addEventListener('input', (e) => {
        state.feelSearch = e.target.value;
        const query = state.feelSearch.trim().toLowerCase();
        const current = feelField(state.feelInspect);
        if (query && (!current || !feelMatches(current, query))) {
          const first = HP.FEEL_FIELDS.find((f) => feelMatches(f, query));
          if (first) state.feelInspect = first.key;
        }
        syncFeelUI();
      });
      const clearSearch = (focus) => {
        search.value = '';
        state.feelSearch = '';
        const current = feelField(state.feelInspect);
        if (current) state.feelGroup = current.group;
        syncFeelUI();
        if (focus) search.focus();
      };
      search.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        clearSearch(false);
        search.blur();
      });
      if ($('#feelSearchClear')) {
        $('#feelSearchClear').addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          clearSearch(true);
        });
      }
    }

    $('#feelPreset').addEventListener('change', (e) => {
      if (e.target.value === 'custom') {
        feel.preset = 'custom';
        commitFeel(true);
        return;
      }
      applyFeelPreset(e.target.value);
    });

    $('#feelProfile').addEventListener('change', (e) => {
      const select = $('#profileSelect');
      if (!select) return;
      select.value = e.target.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });

    $('#feelEnabled').addEventListener('change', (e) => {
      feel.enabled = e.target.checked;
      commitFeel(true);
      resetFeelBench(false);
    });

    $('#feelBypass').addEventListener('change', (e) => {
      state.feelBypass = e.target.checked;
      feelState = {};
      resetFeelBench(false);
      pushOverlayConfig();
      drawFeel(true);
      if (state.feelBypass) clearFeelChrome();
      else feelFeedback(performance.now());
      toast(state.feelBypass ? 'A/B bypass: every FEEL effect is off.' : `${TAB_META.feel.name} back in circuit.`);
    });

    $('#feelRandom').addEventListener('click', randomizeFeel);
    $('#feelReset').addEventListener('click', () => {
      feel = HP.defaultFeel();
      feel.preset = 'balanced';
      feel.enabled = true;
      commitFeel(true);
      resetFeelBench(false);
      toast(`${TAB_META.feel.name} reset to the Balanced baseline.`);
    });
    $('#feelSave').addEventListener('click', () => {
      if (activeProfile()) activeProfile().feel = JSON.parse(JSON.stringify(feel));
      saveProfiles();
      toast(`${TAB_META.feel.name} saved to “${activeProfile().name}”.`);
    });

    $('#feelGroupReset').addEventListener('click', () => {
      const fields = HP.FEEL_FIELDS.filter((f) => f.group === state.feelGroup);
      for (const f of fields) feel[f.key] = f.def;
      feel.preset = 'custom';
      commitFeel(true);
      resetFeelBench(false);
      toast(`${feelGroupName(state.feelGroup)} restored to defaults.`);
    });
    $('#feelGroupDice').addEventListener('click', () => {
      const fields = HP.FEEL_FIELDS.filter((f) => f.group === state.feelGroup);
      for (const f of fields) feel[f.key] = randomFeelValue(f);
      feel.preset = 'custom';
      feel.enabled = true;
      commitFeel(true);
      resetFeelBench(false);
      toast(`${feelGroupName(state.feelGroup)} randomised — A/B to compare.`);
    });
    $('#feelInspectReset').addEventListener('click', () => {
      const f = feelField(state.feelInspect);
      if (!f) return;
      feel[f.key] = f.def;
      feel.preset = 'custom';
      commitFeel();
      resetFeelBench(false);
      toast(`${f.label} restored to ${feelValueText(f, f.def)}.`);
    });

    /* ---- signal bench input ------------------------------------------ */
    const b = state.feelBench;
    const uiB = ui.bench;
    const capturePointer = (el, e) => {
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* synthetic or cancelled pointer */ }
    };
    const releasePointer = (el, e) => {
      try { if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); } catch (_) { /* cancelled */ }
    };
    if (uiB.run) {
      uiB.run.addEventListener('click', () => {
        if (b.running) {
          b.running = false;
          if (b.source === 'pad') b.source = 'manual';
        } else {
          b.source = 'auto';
          b.running = true;
        }
        syncFeelBenchControls();
        syncStatusbar();
      });
    }
    if (uiB.live) {
      uiB.live.addEventListener('click', () => {
        if (!state.pad || state.demo) {
          toast('Connect a controller to use the live bench input.', 'err');
          syncFeelBenchControls();
          return;
        }
        b.source = 'pad';
        b.running = true;
        resetFeelBench(false);
        toast('Signal bench is following the connected pad.');
      });
    }
    if (uiB.zero) {
      uiB.zero.addEventListener('click', () => resetFeelBench(true));
    }
    if (uiB.tune) {
      uiB.tune.addEventListener('click', () => {
        const content = $('#content');
        const toolbar = document.querySelector('.feel-toolbar');
        if (!content || !toolbar) return;
        content.scrollTop += toolbar.getBoundingClientRect().top - content.getBoundingClientRect().top - 12;
        const group = document.querySelector('#feelGroups .feel-group');
        if (group) group.focus({ preventScroll: true });
      });
    }
    uiB.patternBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        b.pattern = btn.dataset.feelpattern;
        b.source = 'auto';
        b.running = true;
        resetFeelBench(false);
        syncFeelBenchControls();
        syncStatusbar();
      });
    });

    const setStick = (side, x, y) => {
      takeOverFeelBench();
      const mag = Math.hypot(x, y);
      if (mag > 1) {
        x /= mag;
        y /= mag;
      }
      b[side] = { x, y };
      b.running = false;
      syncFeelBenchControls();
    };
    const pointTo = (stage, e) => {
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return { x: 0, y: 0 };
      return {
        x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
        y: ((e.clientY - rect.top) / rect.height) * 2 - 1
      };
    };
    ['left', 'right'].forEach((side) => {
      const stage = uiB.stage[side];
      if (!stage) return;
      const move = (e) => {
        const p = pointTo(stage, e);
        setStick(side, p.x, p.y);
      };
      stage.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        capturePointer(stage, e);
        move(e);
      });
      stage.addEventListener('pointermove', (e) => {
        if (stage.hasPointerCapture(e.pointerId)) move(e);
      });
      const release = (e) => releasePointer(stage, e);
      stage.addEventListener('pointerup', release);
      stage.addEventListener('pointercancel', release);
      stage.addEventListener('keydown', (e) => {
        const step = e.shiftKey ? 0.02 : 0.08;
        let x = b[side].x;
        let y = b[side].y;
        if (e.key === 'ArrowLeft') x -= step;
        else if (e.key === 'ArrowRight') x += step;
        else if (e.key === 'ArrowUp') y -= step;
        else if (e.key === 'ArrowDown') y += step;
        else return;
        e.preventDefault();
        setStick(side, x, y);
      });
    });

    for (const idx of [6, 7]) {
      const refs = uiB.trigs[idx];
      if (!refs || !refs.track) continue;
      const setFromEvent = (e) => {
        takeOverFeelBench();
        const rect = refs.track.getBoundingClientRect();
        const value = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
        b.triggers[idx - 6] = value;
        b.running = false;
        syncFeelBenchControls();
      };
      refs.track.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        capturePointer(refs.track, e);
        setFromEvent(e);
      });
      refs.track.addEventListener('pointermove', (e) => {
        if (refs.track.hasPointerCapture(e.pointerId)) setFromEvent(e);
      });
      const release = (e) => releasePointer(refs.track, e);
      refs.track.addEventListener('pointerup', release);
      refs.track.addEventListener('pointercancel', release);
      refs.track.addEventListener('keydown', (e) => {
        const step = e.shiftKey ? 0.01 : 0.05;
        let value = b.triggers[idx - 6];
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') value -= step;
        else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') value += step;
        else return;
        e.preventDefault();
        takeOverFeelBench();
        b.triggers[idx - 6] = clamp(value, 0, 1);
        b.running = false;
        syncFeelBenchControls();
      });
    }

    for (const [idx, el] of uiB.buttons) {
      const press = (on) => {
        if (on) takeOverFeelBench();
        b.buttons[idx] = on;
        if (on) {
          b.running = false;
          b.hapticFlash = performance.now();
        }
        syncFeelBenchControls();
      };
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        capturePointer(el, e);
        press(true);
      });
      const release = () => press(false);
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('keydown', (e) => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        press(true);
      });
      el.addEventListener('keyup', (e) => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        press(false);
      });
    }

    syncFeelUI();
  }

  function boot() {
    const bootStep = (pct, label) => {
      try {
        bridge.bootStep({ pct, label });
      } catch (_) {
        /* splash is optional */
      }
    };

    bootStep(8, 'Starting HyperPad');
    syncFeelLabels();
    loadStore();
    bootStep(24, 'Restoring profiles');
    loadMacros();
    loadOverlayPrefs();
    loadLightPrefs();
    bootStep(40, 'Loading macros & effects');

    const savedTheme = localStorage.getItem(KEY.theme);
    if (savedTheme) {
      state.theme = savedTheme;
      document.documentElement.dataset.theme = savedTheme;
    }
    $$('#themeSwitch .sw').forEach((b) => b.classList.toggle('active', b.dataset.theme === state.theme));

    wireChrome();
    wireSpotlight();
    wireRanges();
    wireLive();
    wirePadHover();
    wireLab();
    wireTuning();
    buildFeelUI();
    wireFeel();
    wireRemap();
    wireMacros();
    wireHid();
    wireModal();
    wireKeyboard();
    wirePalette();
    wirePadPreviewEvents();
    bootStep(58, 'Wiring interface');

    buildAxisGrid();
    buildTuningUI();
    syncRanges();
    syncProfileUI();
    buildButtonList();
    buildTestGrid();
    buildCalUI();
    buildRemapTable();
    buildVirtualOut();
    buildGhost();
    renderMacros();
    rebuildPad();
    bootStep(78, 'Building input surface');
    updateTestUI();
    updateHealth();
    bootStep(90, 'Scanning controllers');
    updateHidUI(HP.hid.info());
    if (HP.hid.info().connected) void applyLightbar();
    bootStep(96, 'Arming HID link');
    syncPadPreview();
    setOverlayUI(false);
    drawActivity();
    drawDrift();
    drawRate();
    drawMonitor();
    renderDiagnostics();
    drawTuning(true);
    drawTriggerLab();
    updateLiveUI();
    syncStatusbar();

    setTimeout(() => {
      bootStep(100, 'Ready');
      try {
        bridge.bootDone();
      } catch (_) {
        /* splash is optional */
      }
    }, 80);

    window.addEventListener('gamepadconnected', (e) => {
      toast(`${HP.typeLabel(HP.detect(e.gamepad), e.gamepad)} connected.`);
      setPad(e.gamepad);
    });

    window.addEventListener('gamepaddisconnected', () => {
      if (!state.demo) {
        state.padKey = '';
        state.pad = null;
        syncEmptyState();
        updateDevicePanel();
      }
    });

    window.addEventListener('resize', () => {
      drawActivity();
      drawDrift();
      drawRate();
      drawMonitor();
      drawTimeline(true);
      drawTuning(true);
      drawTriggerPreview();
      drawTriggerLab();
    });

    window.addEventListener('beforeunload', () => {
      try {
        localStorage.setItem(KEY.profiles, JSON.stringify(profiles));
        localStorage.setItem(KEY.macros, JSON.stringify(macros));
      } catch (_) {
        /* ignore */
      }
    });

    window.__hpProbe = () => ({
      pad: state.pad ? state.pad.id : null,
      demo: state.demo,
      type: state.type,
      tab: state.tab,
      theme: state.theme,
      svg: !!$('.pad-svg'),
      svgButtons: $$('.pad-svg [data-b]').length,
      buttonChips: $$('.bchip').length,
      testCells: $$('.test-cell').length,
      tuneCards: $$('.tune-card').length,
      remapRows: $$('.remap-row').length,
      macroGhost: $$('.gchip').length,
      macroTools: $$('#macroList [data-renameclip]').length,
      lightModes: $$('#lbMode option').length,
      overlayPos: !!$('#overlayPos'),
      palette: !!$('#palette'),
      paletteItems: palette.items.length,
      previewLeds: $$('#padHost [data-led]').length,
      previewTrail: $$('#padHost .stick-trail').length,
      padTip: !!$('#padHost [data-padtip]'),
      frameCanvas: !!$('#frameCanvas'),
      precisionZones: $$('.zone-block').length,
      aimPresets: $$('[data-aimzone]').length,
      diagRows: $$('#diagList .diag-item').length,
      diagScore: state.diag.score,
      calSteps: $$('#calSteps .cal-step').length,
      monitorCanvas: !!$('#monitorCanvas'),
      monitorSamples: state.scope.samples.length,
      triggerLab: !!$('#trigLabCanvas'),
      triggerZones: state.triggerLab.zones.filter(Boolean).length,
      macroZoom: state.macro.zoom,
      macroDuration: state.macro.clip ? Number(state.macro.clip.duration.toFixed(3)) : 0,
      macroFrames: state.macro.clip ? state.macro.clip.frames.length : 0,
      macroSeek: Number((state.macro.seek || 0).toFixed(3)),
      lbTicks: state.lbTicks,
      feelFields: HP.FEEL_FIELDS.length,
      feelTuned: HP.feelActive(feel),
      feelPreset: feel.preset,
      feelRows: $$('.feel-row').length,
      feelMapDots: $$('#feelMap i').length,
      feelCurve: !!$('#feelCurve'),
      feelEnabled: feel.enabled,
      feelBypass: state.feelBypass,
      feelInnerDead: feel.innerDead,
      feelBenchReady: !!$('#feelBench'),
      feelBenchRunning: state.feelBench.running,
      feelBenchPattern: state.feelBench.pattern,
      feelBenchRaw: state.feelBench.out ? Number(Math.max(Math.hypot(state.feelBench.left.x, state.feelBench.left.y), Math.hypot(state.feelBench.right.x, state.feelBench.right.y)).toFixed(3)) : 0,
      feelBenchOut: state.feelBench.out ? Number(Math.max(Math.hypot(state.feelBench.out.sticks.left.x, state.feelBench.out.sticks.left.y), Math.hypot(state.feelBench.out.sticks.right.x, state.feelBench.out.sticks.right.y)).toFixed(3)) : 0,
      feelBenchHistory: state.feelBench.history.length,
      feelBenchScope: !!$('#feelScope'),
      feelBenchInspector: $('#feelInspectLabel') ? $('#feelInspectLabel').textContent : null,
      feelBenchMode: $('#feelBenchMode') ? $('#feelBenchMode').textContent : null,
      feelSearchMatches: $('#feelSearchCount') ? Number($('#feelSearchCount').textContent) : 0,
      feelRowsVisible: $$('#feelGrid .feel-row').filter((el) => !el.hidden).length,
      feelProfile: $('#feelProfile') ? $('#feelProfile').value : null,
      feelProfileOptions: $('#feelProfile') ? $('#feelProfile').options.length : 0,
      hidWrites: HP.hid.writes || 0,
      bootSteps: typeof bridge.bootStep === 'function',
      profiles: profiles.list.length,
      hid: HP.hid.supported,
      frames: state.frames,
      sbState: $('#sbState') ? $('#sbState').textContent : null,
      sbPad: $('#sbPad') ? $('#sbPad').textContent : null,
      demoSb: state.demo,
      padKey: state.padKey,
      lastChrome: Math.round(state.lastChrome)
    });

    window.__hpLightTest = (on, mode) => {
      if (on) startLightLoop(mode || 'rainbow');
      else stopLightLoop();
      return state.lbTicks;
    };

    requestAnimationFrame(tick);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
