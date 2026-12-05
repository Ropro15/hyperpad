'use strict';

/**
 * FEEL field contract audit.
 *
 * Loads the real FEEL engine in a VM, drives a spread of input scenarios and
 * proves that every engine field changes the shaped output or feedback meta.
 * `autoProfile` is intentionally app-level (persistence, not signal), so it is
 * listed separately instead of being marked dead.
 *
 * Run with: npm run test:feel
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'src', 'js', 'feel.js'), 'utf8');
let clock = 0;
const sandbox = {
  window: {},
  performance: { now: () => clock },
  console,
  Math,
  Number,
  Object,
  Array,
  String,
  Boolean,
  JSON
};
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const HP = sandbox.window.HP;
const FIELDS = HP.FEEL_FIELDS;
const FRAMES = 120;
const APP_ONLY = new Set(['autoProfile']);

const baseFeel = (extra) => Object.assign(HP.feelPreset('balanced'), extra || {});

function buildScenarios() {
  const scenarios = [];

  // Full travel, a sudden flick and overlapping trigger sweeps.
  scenarios.push({
    name: 'full',
    input(t) {
      const left = { x: 0, y: 0 };
      const right = { x: 0, y: 0 };
      const p = t % 190;
      if (p < 30) left.x = 0.24;
      else if (p < 55) { left.x = 0.55; left.y = 0.48; }
      else if (p < 95) {
        const a = ((p - 55) / 40) * Math.PI * 2;
        left.x = Math.cos(a) * 0.8;
        left.y = Math.sin(a) * 0.8;
      } else if (p < 110) { left.x = -0.92; left.y = 0.1; }
      else if (p < 135) { left.x = 0; left.y = 0; }
      else if (p < 160) { right.x = -0.32; right.y = 0.78; }

      const buttons = Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }));
      if (t > 20 && t < 90) buttons[0] = { pressed: true, value: 1 };
      if (t > 50 && t < 110) buttons[4] = { pressed: true, value: 1 };
      if (t > 40 && t < 110) buttons[6] = { pressed: true, value: Math.min(1, (t - 40) / 70) };
      if (t > 80 && t < 150) buttons[7] = { pressed: true, value: Math.min(1, (t - 80) / 70) };
      return { sticks: { left, right }, buttons };
    }
  });

  // Tiny corrections and very low trigger travel.
  scenarios.push({
    name: 'micro',
    input(t) {
      const a = t * 0.22;
      const buttons = Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }));
      buttons[6] = { pressed: true, value: 0.03 + 0.07 * (0.5 + 0.5 * Math.sin(t * 0.3)) };
      buttons[7] = { pressed: true, value: 0.05 + 0.05 * (0.5 + 0.5 * Math.cos(t * 0.21)) };
      return {
        sticks: {
          left: { x: Math.cos(a) * 0.065, y: Math.sin(a) * 0.048 },
          right: { x: Math.cos(a + 2) * 0.04, y: Math.sin(a + 2) * 0.03 }
        },
        buttons
      };
    }
  });

  // Deep trigger press/release and simultaneous triggers for crossfade/mirror.
  scenarios.push({
    name: 'trigger',
    input(t) {
      const p = t % 160;
      let l2 = 0;
      let r2 = 0;
      if (p < 70) l2 = p / 70;
      else if (p < 100) l2 = 1 - (p - 70) / 30;
      if (p > 30) r2 = Math.min(1, (p - 30) / 100);
      const buttons = Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }));
      buttons[6] = { pressed: l2 > 0.02, value: l2 };
      buttons[7] = { pressed: r2 > 0.02, value: r2 };
      buttons[3] = { pressed: p > 20 && p < 45, value: 1 };
      buttons[5] = { pressed: p > 100 && p < 120, value: 1 };
      return { sticks: { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } }, buttons };
    }
  });

  // Holds, taps, D-pad repeat and bumpers.
  scenarios.push({
    name: 'buttons',
    input(t) {
      const buttons = Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }));
      const phase = t % 80;
      if (phase < 20) buttons[0] = { pressed: true, value: 1 };
      if (phase > 30 && phase < 50) buttons[1] = { pressed: true, value: 1 };
      if (phase > 55 && phase < 65) buttons[12] = { pressed: true, value: 1 };
      if (phase > 58 && phase < 68) buttons[15] = { pressed: true, value: 1 };
      if (phase > 25 && phase < 45) buttons[4] = { pressed: true, value: 1 };
      return { sticks: { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } }, buttons };
    }
  });

  // Rim leave/return, specifically for deadband hysteresis.
  scenarios.push({
    name: 'rim',
    input(t) {
      let m = 0;
      if (t < 30) m = 0.02;
      else if (t < 60) m = 0.08 + ((t - 30) / 30) * 0.5;
      else if (t < 120) m = Math.max(0.035, 0.58 - ((t - 60) / 60) * 0.55);
      else m = 0.035;
      const buttons = Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }));
      if (t > 70 && t < 90) buttons[6] = { pressed: true, value: 0.08 };
      return { sticks: { left: { x: m, y: 0 }, right: { x: 0, y: 0 } }, buttons };
    }
  });

  return scenarios;
}

const SCENARIOS = buildScenarios();

function run(feel) {
  let hash = 2166136261 >>> 0;
  const mix = (n) => {
    hash ^= (Number.isFinite(Number(n)) ? Number(n) : 0) * 1000 | 0;
    hash = Math.imul(hash, 16777619) >>> 0;
  };
  for (const scenario of SCENARIOS) {
    clock = 0;
    const state = {};
    for (let t = 0; t < FRAMES; t++) {
      clock = (t * 1000) / 60;
      const out = HP.applyFeel(scenario.input(t), feel, state, 1000 / 60);
      mix(out.sticks.left.x);
      mix(out.sticks.left.y);
      mix(out.sticks.right.x);
      mix(out.sticks.right.y);
      for (const button of out.buttons) {
        mix(button.pressed ? 1 : 0);
        mix(button.value);
      }
      for (const key of Object.keys(out.meta)) mix(out.meta[key]);
    }
  }
  return hash;
}

// Fields whose dependency gate is off in a plain balanced preset.
const CONDITIONAL = {
  hairPoint: { hairR: true },
  turboDuty: { turboGain: 0.7 },
  repeatRate: { repeatDelay: 0.05 }
};

function variantsFor(field, base) {
  if (field.key === 'turboRate') {
    const feel = Object.assign({}, base, { turboGain: 0.7 });
    return [
      ['min', Object.assign({}, feel, { turboRate: field.min })],
      ['max', Object.assign({}, feel, { turboRate: field.max })]
    ];
  }
  if (field.key === 'trigHaptic') {
    return [
      ['on', Object.assign({}, base, { trigHaptic: true, trigBuzz: 0.8 })],
      ['off', Object.assign({}, base, { trigHaptic: false, trigBuzz: 0.8 })]
    ];
  }
  if (field.type === 'range') {
    return [
      ['min', Object.assign({}, base, { [field.key]: field.min })],
      ['max', Object.assign({}, base, { [field.key]: field.max })]
    ];
  }
  if (field.type === 'toggle') {
    return [['toggle', Object.assign({}, base, { [field.key]: !field.def })]];
  }
  return field.options
    .filter((option) => option !== field.def)
    .map((option) => [option, Object.assign({}, base, { [field.key]: option })]);
}

const dead = [];
const errors = [];
for (const field of FIELDS) {
  if (APP_ONLY.has(field.key)) continue;
  try {
    const base = baseFeel();
    let variants = variantsFor(field, base);
    let baseline = run(base);
    let changed = variants.some(([, feel]) => run(feel) !== baseline);
    if (!changed && CONDITIONAL[field.key]) {
      const conditional = baseFeel(CONDITIONAL[field.key]);
      variants = variantsFor(field, conditional);
      baseline = run(conditional);
      changed = variants.some(([, feel]) => run(feel) !== baseline);
    }
    if (!changed) dead.push(field.key);
  } catch (err) {
    errors.push({ key: field.key, error: String((err && err.stack) || err) });
  }
}

// Focused semantic assertions that a "output changed" hash cannot catch.
const assertions = [];
function check(name, ok) {
  assertions.push({ name, ok: !!ok });
  if (!ok) process.exitCode = 1;
}

function emptyButtons() {
  return Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }));
}
let probeOut = null;
{
  clock = 0;
  const fs = {};
  const feel = baseFeel({ holdToggle: true });
  for (const pressed of [true, false]) {
    clock += 16.7;
    const buttons = emptyButtons();
    buttons[0] = { pressed, value: pressed ? 1 : 0 };
    probeOut = HP.applyFeel({ sticks: { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } }, buttons }, feel, fs, 16.7);
  }
  check('holdToggle latches an analog value of 1, not just pressed', probeOut.buttons[0].pressed === true && probeOut.buttons[0].value === 1);
}

function dpadDutyHash(duty) {
  clock = 0;
  const fs = {};
  const feel = baseFeel({ turboGain: 0, turboDuty: duty, repeatDelay: 0.05, repeatRate: 20 });
  let hash = 2166136261 >>> 0;
  for (let t = 0; t < 120; t++) {
    clock = t * 16.7;
    const buttons = emptyButtons();
    buttons[12] = { pressed: true, value: 1 };
    const out = HP.applyFeel({ sticks: { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } }, buttons }, feel, fs, 16.7);
    hash = Math.imul(hash ^ (out.buttons[12].pressed ? 1 : 0), 16777619) >>> 0;
    hash = Math.imul(hash ^ Math.round(out.buttons[12].value * 1000), 16777619) >>> 0;
  }
  return hash;
}
check('turboDuty does not alter D-pad repeat duty', dpadDutyHash(0.1) === dpadDutyHash(0.9));

const result = {
  fields: FIELDS.length,
  tested: FIELDS.length - APP_ONLY.size,
  appOnly: Array.from(APP_ONLY),
  dead,
  errors,
  assertions
};
console.log(JSON.stringify(result, null, 2));
if (dead.length || errors.length) process.exitCode = 1;
