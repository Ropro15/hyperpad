/* ============================================================
   HyperPad — stream input overlay
   ============================================================ */

(function () {
  'use strict';

  const HP = window.HP;
  const bridge = window.hyperpad || { onOverlayConfig() {} };

  const cfg = {
    tuning: HP.defaultTuning(),
    remap: { enabled: false, map: {}, swapSticks: false, invertY: false },
    feel: null,
    theme: 'neon',
    scale: 1,
    position: 'br',
    opacity: 1,
    labels: HP.buttonList('xbox'),
    type: 'xbox'
  };

  const palette = { accent: '#22d3ee', accent2: '#a855f7' };
  function refreshPalette() {
    const rootStyle = getComputedStyle(document.documentElement);
    palette.accent = rootStyle.getPropertyValue('--accent').trim() || '#22d3ee';
    palette.accent2 = rootStyle.getPropertyValue('--accent-2').trim() || '#a855f7';
  }

  const el = {
    ov: document.getElementById('ov'),
    name: document.getElementById('ovName'),
    dot: document.getElementById('ovDot'),
    live: document.getElementById('ovLive'),
    state: document.getElementById('ovState'),
    lMag: document.getElementById('ovLMag'),
    rMag: document.getElementById('ovRMag'),
    buttons: document.getElementById('ovButtons'),
    ls: document.getElementById('ovLS'),
    rs: document.getElementById('ovRS'),
    l2: document.getElementById('ovL2'),
    r2: document.getElementById('ovR2'),
    l2v: document.getElementById('ovL2v'),
    r2v: document.getElementById('ovR2v'),
    meta: document.getElementById('ovMeta')
  };

  function shortLabel(label) {
    return String(label)
      .replace('D-', '')
      .replace('SHARE', 'SH')
      .replace('OPTIONS', 'OPT')
      .replace('TOUCH', 'TP')
      .replace('GUIDE', 'GU');
  }

  function buildButtons() {
    el.buttons.innerHTML = cfg.labels
      .map((b) => `<div class="obtn" data-ovb="${b.index}">${shortLabel(b.label)}</div>`)
      .join('');
  }

  function applyConfig(next) {
    if (!next) return;
    Object.assign(cfg, next);
    document.documentElement.dataset.theme = cfg.theme || 'neon';
    document.documentElement.style.setProperty('--scale', String(cfg.scale || 1));
    el.ov.style.transform = `scale(${cfg.scale || 1})`;
    el.ov.style.setProperty('--ov-opacity', String(cfg.opacity == null ? 1 : cfg.opacity));
    el.ov.classList.toggle('compact', (cfg.scale || 1) <= 0.8);
    refreshPalette();
    if (Array.isArray(cfg.labels)) buildButtons();
  }

  bridge.onOverlayConfig(applyConfig);

  function readPads() {
    if (!navigator.getGamepads) return [];
    try {
      return Array.from(navigator.getGamepads()).filter((p) => p && p.connected);
    } catch (_) {
      return [];
    }
  }

  function remapPressed(pressed) {
    if (!cfg.remap || !cfg.remap.enabled) return pressed;
    const out = pressed.slice();
    const sources = Object.keys(cfg.remap.map || {}).map(Number);
    sources.forEach((i) => {
      if (i < out.length) out[i] = false;
    });
    for (const src in cfg.remap.map) {
      const target = Number(cfg.remap.map[src]);
      if (pressed[Number(src)] && target >= 0 && target < out.length) out[target] = true;
    }
    return out;
  }

  function drawStick(canvas, stick) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const size = 92;
    if (canvas.width !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const accent = palette.accent;
    const accent2 = palette.accent2;
    const cx = size / 2;
    const cy = size / 2;
    const R = 36;
    const px = cx + stick.x * R;
    const py = cy + stick.y * R;
    const pull = Math.min(1, Math.hypot(stick.x, stick.y));

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R + 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(176,216,255,0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.setLineDash([2, 5]);
    ctx.arc(cx, cy, R + 1, -Math.PI / 2, Math.PI * 1.5);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.28 + pull * 0.34;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.55, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    ctx.stroke();

    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (R - 5), cy + Math.sin(a) * (R - 5));
      ctx.lineTo(cx + Math.cos(a) * (R + 1), cy + Math.sin(a) * (R + 1));
      ctx.strokeStyle = 'rgba(190,228,255,0.18)';
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(cx - R, cy);
    ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R);
    ctx.lineTo(cx, cy + R);
    ctx.strokeStyle = 'rgba(190,228,255,0.045)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const trail = ctx.createLinearGradient(cx, cy, px, py);
    trail.addColorStop(0, 'rgba(255,255,255,0.03)');
    trail.addColorStop(0.55, accent);
    trail.addColorStop(1, accent2);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(px, py);
    ctx.strokeStyle = trail;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.globalAlpha = 1;

    if (pull > 0.06) {
      const angle = Math.atan2(stick.y, stick.x);
      ctx.beginPath();
      ctx.arc(cx, cy, R + 4.5, angle - 0.28, angle + 0.28);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.beginPath();
    ctx.arc(px, py, 10.5, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.12 + pull * 0.1;
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.beginPath();
    ctx.arc(px, py, 6.4, 0, Math.PI * 2);
    ctx.fillStyle = '#071018';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 11;
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.arc(px, py, 2.1, 0, Math.PI * 2);
    ctx.fillStyle = accent2;
    ctx.shadowColor = accent2;
    ctx.shadowBlur = 7;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  let last = 0;
  const feelState = {};

  function frame(now) {
    requestAnimationFrame(frame);
    if (now - last < 33) return;
    last = now;

    const pads = readPads();
    const pad = pads.find((p) => p.mapping === 'standard') || pads[0];

    if (!pad) {
      el.ov.classList.add('off');
      el.name.textContent = 'NO CONTROLLER';
      el.dot.classList.remove('on');
      el.live.classList.remove('on');
      el.state.textContent = 'STANDBY';
      el.meta.textContent = 'waiting';
      el.lMag.textContent = '0.00';
      el.rMag.textContent = '0.00';
      el.buttons.querySelectorAll('.obtn').forEach((b) => b.classList.remove('on'));
      el.l2.style.width = '0%';
      el.r2.style.width = '0%';
      el.l2v.textContent = '0%';
      el.r2v.textContent = '0%';
      drawStick(el.ls, { x: 0, y: 0 });
      drawStick(el.rs, { x: 0, y: 0 });
      return;
    }

    el.ov.classList.remove('off');
    el.dot.classList.add('on');
    el.live.classList.add('on');
    el.state.textContent = 'LIVE';
    el.name.textContent = pad.id.split('(')[0].trim() || 'Controller';
    el.meta.textContent = pad.mapping === 'standard' ? 'ready' : 'raw map';

    const tuned = cfg.tuning || HP.defaultTuning();
    const enabled = tuned.enabled !== false;
    let left = HP.shapeStick(pad.axes[0] || 0, pad.axes[1] || 0, enabled ? tuned.left : null);
    let right = HP.shapeStick(pad.axes[2] || 0, pad.axes[3] || 0, enabled ? tuned.right : null);

    if (cfg.remap && cfg.remap.enabled && cfg.remap.swapSticks) {
      const tmp = left;
      left = right;
      right = tmp;
    }
    if (cfg.remap && cfg.remap.enabled && cfg.remap.invertY) {
      left = { x: left.x, y: -left.y };
      right = { x: right.x, y: -right.y };
    }

    const pressed = [];
    for (let i = 0; i < 18; i++) pressed.push(!!(pad.buttons[i] && pad.buttons[i].pressed));
    let mapped = remapPressed(pressed);
    let l2 = pad.buttons[6] ? pad.buttons[6].value : 0;
    let r2 = pad.buttons[7] ? pad.buttons[7].value : 0;

    if (cfg.feel && cfg.feel.enabled) {
      const shaped = HP.applyFeel(
        {
          sticks: { left, right },
          buttons: mapped.map((on, i) => ({
            pressed: on,
            value: pad.buttons[i] ? pad.buttons[i].value || 0 : 0
          }))
        },
        cfg.feel,
        feelState,
        33
      );
      left = shaped.sticks.left;
      right = shaped.sticks.right;
      mapped = shaped.buttons.map((b) => b.pressed);
      l2 = shaped.buttons[6] ? shaped.buttons[6].value : 0;
      r2 = shaped.buttons[7] ? shaped.buttons[7].value : 0;
    }

    drawStick(el.ls, left);
    drawStick(el.rs, right);
    el.lMag.textContent = Math.min(1, Math.hypot(left.x, left.y)).toFixed(2);
    el.rMag.textContent = Math.min(1, Math.hypot(right.x, right.y)).toFixed(2);

    el.buttons.querySelectorAll('.obtn').forEach((b) => {
      b.classList.toggle('on', !!mapped[Number(b.dataset.ovb)]);
    });
    el.l2.style.width = `${Math.round(l2 * 100)}%`;
    el.r2.style.width = `${Math.round(r2 * 100)}%`;
    el.l2v.textContent = `${Math.round(l2 * 100)}%`;
    el.r2v.textContent = `${Math.round(r2 * 100)}%`;
  }

  refreshPalette();
  buildButtons();
  requestAnimationFrame(frame);
})();
