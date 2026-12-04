/* ============================================================
   HyperPad — boot splash
   ============================================================ */

(function () {
  'use strict';

  const boot = document.getElementById('boot');
  const bar = document.getElementById('bar');
  const pctEl = document.getElementById('pct');
  const stepEl = document.getElementById('step');
  const substepEl = document.getElementById('substep');
  const versionEl = document.getElementById('version');
  const logEl = document.getElementById('log');
  const ticksEl = document.getElementById('ticks');
  const fx = document.getElementById('fx');

  const bridge = window.hpBoot || {
    onStep() {},
    onFade() {},
    ready() {},
    skip() {},
    info: async () => ({})
  };

  const SUBSTEPS = {
    'Starting HyperPad': 'initialising renderer',
    'Restoring profiles': 'reading safe storage',
    'Loading macros & effects': 'hydrating timeline engine',
    'Wiring interface': 'binding interface events',
    'Building input surface': 'drawing controller surface',
    'Scanning controllers': 'polling gamepad api',
    'Arming HID link': 'opening output report queue',
    Ready: 'handing over to studio'
  };

  const TICKS = 44;

  let target = 4;
  let shown = 0;
  let sentReady = false;
  let skipped = false;
  let raf = 0;
  const steps = [];

  if (ticksEl) {
    ticksEl.innerHTML = Array.from({ length: TICKS }, () => '<i></i>').join('');
  }

  function finish() {
    if (sentReady) return;
    sentReady = true;
    if (boot) boot.classList.add('ready');
    bridge.ready();
  }

  function setProgress(pct, label) {
    target = Math.max(target, Math.min(100, Number(pct) || 0));
    if (label) {
      const text = String(label);
      if (stepEl) stepEl.textContent = text;
      if (substepEl) substepEl.textContent = SUBSTEPS[text] || 'working';
      if (!steps.length || steps[steps.length - 1] !== text) {
        steps.push(text);
        if (logEl) {
          logEl.innerHTML = steps
            .slice(-3)
            .map((s) => `<span>${s}</span>`)
            .join('');
        }
      }
    }
    const count = Math.round((target / 100) * TICKS);
    if (ticksEl) {
      Array.from(ticksEl.children).forEach((tick, i) => tick.classList.toggle('on', i < count));
    }
    if (target >= 100) finish();
  }

  function paint() {
    shown += (target - shown) * 0.18;
    if (target - shown < 0.35) shown = target;
    if (pctEl) pctEl.textContent = String(Math.round(shown));
    if (bar) bar.style.width = `${shown}%`;
    raf = requestAnimationFrame(paint);
  }

  bridge.onStep((step) => {
    if (!step) return;
    setProgress(typeof step.pct === 'number' ? step.pct : target, step.label);
  });

  bridge.onFade(() => {
    if (boot) boot.classList.add('fade-out');
    cancelAnimationFrame(raf);
  });

  function skip() {
    if (skipped) return;
    skipped = true;
    bridge.skip();
  }

  window.addEventListener('keydown', skip);
  window.addEventListener('pointerdown', skip);

  // If the studio never reports a step (slow disk, first run), finish the bar
  // anyway so the splash can hand over instead of waiting on a timer.
  setTimeout(() => {
    if (!sentReady) setProgress(100, 'Ready');
  }, 1400);

  bridge
    .info()
    .then((info) => {
      if (info && info.version && versionEl) versionEl.textContent = `v${info.version}`;
    })
    .catch(() => {});

  /* ---------------------------------------------- particle field */
  if (fx && fx.getContext) {
    const ctx = fx.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 620;
    const H = 392;
    fx.width = W * dpr;
    fx.height = H * dpr;
    ctx.scale(dpr, dpr);

    const motes = Array.from({ length: 46 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.4 + 0.35,
      vy: -(Math.random() * 0.24 + 0.05),
      vx: (Math.random() - 0.5) * 0.12,
      a: Math.random() * 0.5 + 0.15,
      hue: Math.random() < 0.55 ? '34,227,255' : Math.random() < 0.6 ? '168,85,247' : '255,79,216'
    }));

    let t = 0;
    function field() {
      if (!document.hidden) {
        t += 0.016;
        ctx.clearRect(0, 0, W, H);
        for (const m of motes) {
          m.x += m.vx;
          m.y += m.vy;
          if (m.y < -6) {
            m.y = H + 6;
            m.x = Math.random() * W;
          }
          if (m.x < -6) m.x = W + 6;
          if (m.x > W + 6) m.x = -6;
          const twinkle = m.a * (0.65 + Math.sin(t * 1.6 + m.x * 0.03) * 0.35);
          ctx.beginPath();
          ctx.fillStyle = `rgba(${m.hue},${twinkle.toFixed(3)})`;
          ctx.shadowColor = `rgba(${m.hue},0.9)`;
          ctx.shadowBlur = 6;
          ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.shadowBlur = 0;
      }
      requestAnimationFrame(field);
    }
    field();
  }

  setProgress(4, 'Starting HyperPad');
  requestAnimationFrame(paint);
})();
