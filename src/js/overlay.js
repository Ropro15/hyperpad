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

  const el = {
    ov: document.getElementById('ov'),
    name: document.getElementById('ovName'),
    dot: document.getElementById('ovDot'),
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
    el.ov.style.opacity = String(cfg.opacity == null ? 1 : cfg.opacity);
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

    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#22d3ee';
    const cx = size / 2;
    const cy = size / 2;
    const R = size / 2 - 9;

    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + stick.x * R, cy + stick.y * R);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx + stick.x * R, cy + stick.y * R, 6, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.arc(cx + stick.x * R, cy + stick.y * R, 2, 0, Math.PI * 2);
    ctx.fillStyle = '#06070c';
    ctx.fill();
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
      el.meta.textContent = 'waiting';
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

    el.buttons.querySelectorAll('.obtn').forEach((b) => {
      b.classList.toggle('on', !!mapped[Number(b.dataset.ovb)]);
    });
    el.l2.style.width = `${Math.round(l2 * 100)}%`;
    el.r2.style.width = `${Math.round(r2 * 100)}%`;
    el.l2v.textContent = `${Math.round(l2 * 100)}%`;
    el.r2v.textContent = `${Math.round(r2 * 100)}%`;
  }

  buildButtons();
  requestAnimationFrame(frame);
})();
