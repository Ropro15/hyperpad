/* Verify every FEEL ENGINE field actually changes the engine output. */
global.window = {};
let clock = 0;
global.performance = { now: () => (clock += 16.7) };
require('../src/js/feel.js');
const HP = global.window.HP;

function buttons(overrides) {
  const out = Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }));
  for (const [i, v] of Object.entries(overrides || {})) {
    out[i] = typeof v === 'object' ? v : { pressed: !!v, value: v ? 1 : 0 };
  }
  return out;
}

function scenario(feel, kind) {
  const fs = {};
  const frames = [];
  for (let i = 0; i < 40; i++) {
    let view;
    if (kind === 'micro') {
      const n = ((i % 20) / 20) * 0.24;
      view = {
        sticks: { left: { x: n, y: 0 }, right: { x: 0, y: -n } },
        buttons: buttons({ 4: i % 4 < 2, 5: i % 6 < 2, 6: { pressed: i > 8, value: Math.min(1, i / 40) } })
      };
    } else if (kind === 'dual') {
      const n = i < 8 ? 0 : i < 22 ? 0.64 : i < 30 ? 0.49 : 0.64;
      view = {
        sticks: { left: { x: 0.2, y: 0.1 }, right: { x: -0.2, y: 0.3 } },
        buttons: buttons({ 6: { pressed: n > 0, value: n }, 7: { pressed: n > 0, value: n * 0.8 } })
      };
    } else if (kind === 'dualRelease') {
      const n = i < 8 ? 0 : i < 20 ? 0.64 : i < 23 ? 0.49 : 0.64;
      view = {
        sticks: { left: { x: 0.2, y: 0.1 }, right: { x: -0.2, y: 0.3 } },
        buttons: buttons({ 6: { pressed: n > 0, value: n }, 7: { pressed: n > 0, value: n * 0.8 } })
      };
    } else {
      const t = i / 40;
      view = {
        sticks: {
          left: { x: Math.sin(t * 6) * 0.8, y: Math.cos(t * 4) * 0.6 },
          right: { x: Math.cos(t * 5) * 0.5, y: Math.sin(t * 3) * 0.7 }
        },
        buttons: buttons({
          0: i % 8 < 4,
          4: i % 10 < 5,
          5: i % 12 < 6,
          6: { pressed: i > 18, value: Math.min(1, i / 20) },
          7: { pressed: i > 22, value: Math.min(1, i / 30) },
          12: i > 8,
          13: i > 16,
          14: i > 24,
          15: i > 30
        })
      };
    }
    frames.push(HP.applyFeel(view, feel, fs, 16.7));
  }
  return JSON.stringify(frames);
}

function run(feel) {
  clock = 0;
  return ['normal', 'micro', 'dual', 'dualRelease'].map((kind) => scenario(feel, kind)).join('|');
}

const base = HP.defaultFeel();
const baseOut = run(base);
const dead = [];
const appOnly = new Set(['trigHaptic', 'rumbleGain', 'rumbleFreq', 'hapticPress', 'autoProfile']);
for (const f of HP.FEEL_FIELDS) {
  if (appOnly.has(f.key)) continue;
  let candidates;
  if (f.type === 'toggle') candidates = [!base[f.key]];
  else if (f.type === 'select') candidates = f.options.filter((o) => o !== base[f.key]);
  else candidates = [f.min, f.max, f.min + (f.max - f.min) * 0.33, f.min + (f.max - f.min) * 0.67];
  const deps = {};
  if (f.key === 'hairPoint') {
    deps.hairL = true;
    deps.hairR = true;
  }
  if (f.key === 'dualHold' || f.key === 'trigRelease') {
    deps.dualPoint = 0.6;
    deps.dualHold = f.key === 'trigRelease' ? 0.3 : 0.08;
    deps.trigRelease = 0.1;
    deps.trigCurve = 1;
    deps.trigDead = 0;
    deps.trigCross = 0;
  }
  if (f.key === 'turboRate') {
    deps.turboGain = 1;
    deps.turboRate = 8;
  }
  if (f.key === 'turboDuty') deps.turboGain = 0.7;
  if (f.key === 'repeatRate') deps.repeatDelay = 0.05;
  const fieldBase = Object.assign({}, base, deps);
  const fieldBaseOut = run(fieldBase);
  const changed = candidates.some((value) => {
    const alt = Object.assign({}, fieldBase, { [f.key]: value });
    return run(alt) !== fieldBaseOut;
  });
  if (!changed) dead.push(`${f.n} ${f.key}`);
}
console.log('fields', HP.FEEL_FIELDS.length, 'engine-dead', dead.length, 'app-side', appOnly.size);
const appSrc = require('fs').readFileSync(require('path').join(__dirname, '../src/js/app.js'), 'utf8');
const missing = [...appOnly].filter((key) => !appSrc.includes('.' + key));
console.log('app-side fields missing from app.js', missing.length, missing.join(' '));
if (dead.length) console.log(dead.join('\n'));

let bumps = 0;
for (const id of Object.keys(HP.FEEL_PRESETS)) {
  const preset = HP.feelPreset(id);
  let prev = -1;
  for (let i = 0; i <= 1000; i++) {
    const out = HP.feelCurve(preset, i / 1000);
    if (out < prev - 1e-7) bumps++;
    prev = out;
  }
}
console.log('presets', Object.keys(HP.FEEL_PRESETS).length, 'monotonic bumps', bumps);
if (dead.length || missing.length || bumps) process.exitCode = 1;
