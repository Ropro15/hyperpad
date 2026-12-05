/* ============================================================
   HyperPad — FEEL ENGINE
   One hundred shaping parameters for the live controller surface.
   Every field is applied to sticks, triggers, buttons or feedback.
   ============================================================ */

(function () {
  'use strict';

  const HP = (window.HP = window.HP || {});
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (f, key, fallback) => {
    const v = Number(f && f[key]);
    return Number.isFinite(v) ? v : fallback;
  };
  const bool = (f, key, fallback) => (typeof (f && f[key]) === 'boolean' ? f[key] : fallback);
  const hypot = Math.hypot;

  const GROUPS = [
    { id: 'response', name: 'Response', hint: 'Deadzones, curves and raw travel' },
    { id: 'dynamics', name: 'Dynamics', hint: 'Smoothing, momentum and slew' },
    { id: 'aim', name: 'Aim', hint: 'Micro-aim, flick and target tracking' },
    { id: 'triggers', name: 'Triggers', hint: 'Travel, bite, dual-stage and buzz' },
    { id: 'feedback', name: 'Feedback', hint: 'Buttons, rumble, light and ghost' }
  ];

  let n = 0;
  const F = (group, key, label, def, min, max, step, opts) => {
    n += 1;
    return Object.assign(
      { n, group, key, label, def, min, max, step, type: 'range', unit: '' },
      opts || {}
    );
  };
  const T = (group, key, label, def) =>
    Object.assign(F(group, key, label, def, 0, 1, 1), { type: 'toggle' });
  const S = (group, key, label, def, options) =>
    Object.assign(F(group, key, label, def, 0, 1, 1), { type: 'select', options });

  const FIELDS = [
    /* ---------------------------------------------------------- response */
    F('response', 'innerDead', 'Inner deadzone', 0.045, 0, 0.3, 0.005, { unit: '%' }),
    F('response', 'outerDead', 'Outer deadzone', 0.94, 0.65, 1, 0.005, { unit: '%' }),
    S('response', 'deadShape', 'Deadzone shape', 'radial', ['radial', 'axial', 'hybrid']),
    F('response', 'antiDead', 'Anti-deadzone', 0.02, 0, 0.2, 0.005, { unit: '%' }),
    F('response', 'softDead', 'Soft edge', 0.3, 0, 1, 0.01),
    S('response', 'curveMode', 'Curve mode', 's', ['power', 's', 'dynamic']),
    F('response', 'expo', 'Curve exponent', 1.3, 0.4, 2.6, 0.01, { unit: '×' }),
    F('response', 'drive', 'Output drive', 1.05, 0.6, 1.4, 0.01, { unit: '×' }),
    F('response', 'sCurve', 'S-curve blend', 0.4, 0, 1, 0.01),
    F('response', 'precision', 'Precision zone', 0.2, 0, 0.8, 0.01, { unit: '%' }),
    F('response', 'precisionDamp', 'Precision damping', 0.35, 0, 0.9, 0.01),
    F('response', 'microGain', 'Micro gain', 0.85, 0.2, 1.6, 0.01, { unit: '×' }),
    F('response', 'outCap', 'Output cap', 1, 0.4, 1, 0.01),
    F('response', 'diagGain', 'Diagonal gain', 0.15, 0, 0.6, 0.01),
    F('response', 'axisX', 'X axis scale', 1, 0.6, 1.4, 0.01, { unit: '×' }),
    F('response', 'axisY', 'Y axis scale', 1, 0.6, 1.4, 0.01, { unit: '×' }),
    F('response', 'circleLock', 'Circle lock', 0.1, 0, 0.8, 0.01),
    T('response', 'deadbandSnap', 'Deadband snap', true),
    T('response', 'rawPass', 'Raw response', false),
    F('response', 'master', 'Stick master', 1, 0, 1.5, 0.01, { unit: '%' }),

    /* ---------------------------------------------------------- dynamics */
    F('dynamics', 'smooth', 'Smoothing', 0.12, 0, 0.9, 0.01),
    F('dynamics', 'predict', 'Prediction', 0.04, 0, 0.3, 0.005),
    F('dynamics', 'accel', 'Acceleration limit', 0.08, 0, 0.8, 0.01),
    F('dynamics', 'friction', 'Friction', 0.04, 0, 0.5, 0.01),
    F('dynamics', 'returnDamp', 'Return damping', 0.15, 0, 0.9, 0.01),
    F('dynamics', 'rampIn', 'Ramp in', 0.04, 0, 0.4, 0.005),
    F('dynamics', 'rampOut', 'Ramp out', 0.06, 0, 0.4, 0.005),
    F('dynamics', 'maxDelta', 'Max frame delta', 0.45, 0.05, 1, 0.01),
    F('dynamics', 'slewX', 'Slew X', 0.7, 0.05, 1, 0.01),
    F('dynamics', 'slewY', 'Slew Y', 0.7, 0.05, 1, 0.01),
    F('dynamics', 'spring', 'Spring', 0.08, 0, 0.5, 0.005),
    F('dynamics', 'inertia', 'Inertia', 0.1, 0, 0.6, 0.01),
    F('dynamics', 'overshoot', 'Overshoot', 0, 0, 0.4, 0.005),
    F('dynamics', 'settle', 'Settle snap', 0.2, 0, 1, 0.01),
    F('dynamics', 'jitterGate', 'Jitter gate', 0.01, 0, 0.1, 0.001),
    F('dynamics', 'noiseFloor', 'Noise floor', 0.01, 0, 0.1, 0.001),
    F('dynamics', 'holdTime', 'Hold time', 0.02, 0, 0.2, 0.005),
    F('dynamics', 'releaseTime', 'Release time', 0.05, 0, 0.3, 0.005),
    F('dynamics', 'microDelay', 'Micro delay', 0, 0, 0.15, 0.005),
    F('dynamics', 'rateLimit', 'Rate limit', 1, 0.2, 1, 0.01),

    /* --------------------------------------------------------------- aim */
    F('aim', 'aimZone', 'Aim zone', 0.22, 0, 0.8, 0.01, { unit: '%' }),
    F('aim', 'aimDamp', 'Aim damping', 0.35, 0, 0.9, 0.01),
    F('aim', 'flickBoost', 'Flick boost', 0.12, 0, 0.6, 0.01),
    F('aim', 'flickThreshold', 'Flick threshold', 0.55, 0.1, 0.95, 0.01),
    F('aim', 'trackDamp', 'Tracking damping', 0.1, 0, 0.6, 0.01),
    F('aim', 'tremor', 'Tremor filter', 0.04, 0, 0.2, 0.005),
    F('aim', 'snapX', 'Axis snap X', 0.06, 0, 0.5, 0.005),
    F('aim', 'snapY', 'Axis snap Y', 0.06, 0, 0.5, 0.005),
    F('aim', 'diagLock', 'Diagonal lock', 0.05, 0, 0.5, 0.005),
    F('aim', 'cardinal', 'Cardinal pull', 0.08, 0, 0.5, 0.005),
    F('aim', 'sticky', 'Sticky centre', 0.05, 0, 0.4, 0.005),
    F('aim', 'deadStop', 'Dead stop', 0.05, 0, 0.4, 0.005),
    F('aim', 'microWindow', 'Micro window', 0.18, 0, 0.5, 0.01),
    F('aim', 'microCurve', 'Micro curve', 1.4, 0.6, 3, 0.01, { unit: '×' }),
    F('aim', 'flickWindow', 'Flick window', 0.12, 0, 0.4, 0.005),
    F('aim', 'flickDecay', 'Flick decay', 0.3, 0.01, 0.9, 0.01),
    F('aim', 'aimBias', 'Aim bias', 0, -0.2, 0.2, 0.005),
    F('aim', 'targetSize', 'Target size', 0.2, 0, 0.6, 0.01),
    F('aim', 'follow', 'Target follow', 0.2, 0, 0.8, 0.01),
    F('aim', 'stability', 'Stability', 0.2, 0, 0.8, 0.01),

    /* ---------------------------------------------------------- triggers */
    F('triggers', 'trigDead', 'Trigger deadzone', 0.03, 0, 0.25, 0.005, { unit: '%' }),
    F('triggers', 'trigCurve', 'Trigger curve', 1.1, 0.4, 2.4, 0.01, { unit: '×' }),
    F('triggers', 'trigDrive', 'Trigger drive', 1, 0.6, 1.4, 0.01, { unit: '×' }),
    F('triggers', 'trigCap', 'Trigger cap', 1, 0.4, 1, 0.01),
    F('triggers', 'trigSmooth', 'Trigger smoothing', 0.1, 0, 0.8, 0.01),
    T('triggers', 'hairL', 'Hair trigger L2', false),
    T('triggers', 'hairR', 'Hair trigger R2', false),
    F('triggers', 'hairPoint', 'Hair point', 0.2, 0.02, 0.5, 0.005),
    F('triggers', 'dualPoint', 'Dual-stage point', 0.6, 0.2, 0.9, 0.01),
    F('triggers', 'dualHold', 'Dual-stage hold', 0.08, 0, 0.3, 0.005),
    F('triggers', 'trigRelease', 'Trigger release', 0.1, 0, 0.4, 0.005, { unit: 's' }),
    F('triggers', 'trigZone', 'Trigger zone', 0.5, 0, 1, 0.01),
    F('triggers', 'trigBite', 'Trigger bite', 0.2, 0, 0.6, 0.01),
    F('triggers', 'trigWall', 'Trigger wall', 0.3, 0, 0.8, 0.01),
    F('triggers', 'trigTravel', 'Trigger travel', 1, 0.3, 1, 0.01, { unit: '%' }),
    F('triggers', 'trigCross', 'Trigger crossfade', 0.2, 0, 0.8, 0.01),
    F('triggers', 'trigBuzz', 'Trigger buzz strength', 0.4, 0, 1, 0.01),
    F('triggers', 'trigBuzzFreq', 'Trigger buzz rate', 30, 5, 80, 1, { unit: 'Hz' }),
    T('triggers', 'trigHaptic', 'Trigger buzz haptics', true),
    F('triggers', 'trigAsym', 'Left / right asymmetry', 0, -0.4, 0.4, 0.01),

    /* ---------------------------------------------------------- feedback */
    F('feedback', 'turboGain', 'Turbo blend', 0, 0, 1, 0.01),
    F('feedback', 'turboRate', 'Turbo rate', 8, 2, 20, 0.5, { unit: 'Hz' }),
    F('feedback', 'turboDuty', 'Turbo duty', 0.5, 0.1, 0.9, 0.01),
    T('feedback', 'holdToggle', 'Hold to toggle', false),
    F('feedback', 'repeatDelay', 'Repeat delay', 0.3, 0.05, 0.8, 0.01, { unit: 's' }),
    F('feedback', 'repeatRate', 'Repeat rate', 12, 2, 20, 0.5, { unit: 'Hz' }),
    F('feedback', 'dpadAssist', 'D-pad assist', 0.2, 0, 0.8, 0.01),
    T('feedback', 'invertFace', 'Invert face buttons', false),
    T('feedback', 'bumperSwap', 'Swap bumpers', false),
    T('feedback', 'triggerMirror', 'Mirror trigger values', false),
    F('feedback', 'rumbleGain', 'Rumble gain', 0.8, 0, 1, 0.01),
    F('feedback', 'rumbleFreq', 'Rumble motor mix', 0.5, 0, 1, 0.01, { unit: '%' }),
    T('feedback', 'lightReactive', 'Reactive light (tab)', false),
    F('feedback', 'lightGain', 'Light brightness', 2, 0, 3, 0.05),
    F('feedback', 'lightPulse', 'Light pulse', 0.5, 0, 1, 0.01),
    T('feedback', 'hapticPress', 'Haptic on press', false),
    F('feedback', 'trail', 'Stick trail', 14, 2, 18, 1, { unit: ' pts' }),
    F('feedback', 'ghostOpacity', 'Ghost / trail opacity', 0.5, 0.05, 1, 0.01),
    F('feedback', 'pressGlow', 'Press glow', 0.6, 0, 1, 0.01),
    T('feedback', 'autoProfile', 'Auto-save profile', true)
  ];

  if (FIELDS.length !== 100) {
    throw new Error('FEEL ENGINE field count is ' + FIELDS.length);
  }

  /* Plain-language help for the inspector, plus every surface a point drives.
     Keeping this beside the engine means the lab can explain itself without
     duplicating field names in the UI. */
  const FIELD_HELP = {
    innerDead: 'Ignore stick travel inside this radius before shaping begins.',
    outerDead: 'Reach full output before the physical rim of travel.',
    deadShape: 'Radial keeps a circle; axial treats X and Y separately; hybrid blends both.',
    antiDead: 'Raise the response floor after the deadzone so tiny live inputs carry.',
    softDead: 'Ease the first part of travel instead of jumping off the line.',
    curveMode: 'Choose the curve family: pure power, S-blend or dynamic blend.',
    expo: 'Curve strength. Above 1 calms the centre; below 1 lifts it.',
    drive: 'Output multiplier applied before the final caps.',
    sCurve: 'Blend between linear, power and smoothstep response.',
    precision: 'Width of the extra-damped precision zone near centre.',
    precisionDamp: 'How strongly the precision zone holds back output.',
    microGain: 'Boost or cut only the smallest movements inside the micro window.',
    outCap: 'Hard ceiling on stick output; lower it for slower games.',
    diagGain: 'Extra output on diagonals to square up corners.',
    axisX: 'Scale horizontal stick travel independently.',
    axisY: 'Scale vertical stick travel independently.',
    circleLock: 'Pull near-full deflection toward a perfect circular edge.',
    deadbandSnap: 'ON cuts hard at the deadzone rim; OFF adds hysteresis so the rim cannot chatter.',
    rawPass: 'Skip the deadzone, curve and response multipliers. Dynamics and master still apply.',
    master: 'Final output level for both sticks.',
    smooth: 'Low-pass smoothing that steadies jitter at the cost of immediacy.',
    predict: 'Lean the output into measured stick velocity.',
    accel: 'Cap how fast the internal velocity can build.',
    friction: 'Damp internal velocity while the stick is moving.',
    returnDamp: 'How aggressively the output settles when you let go.',
    rampIn: 'Limit the initial attack when moving away from centre.',
    rampOut: 'Limit how quickly the output falls on release.',
    maxDelta: 'Maximum change in output per frame.',
    slewX: 'Per-frame movement cap on the horizontal axis.',
    slewY: 'Per-frame movement cap on the vertical axis.',
    spring: 'Spring pull toward the raw target.',
    inertia: 'Carry measured velocity through the filter for extra weight.',
    overshoot: 'Let the output pass the target for a looser, bouncier feel.',
    settle: 'Snap the final few percent to the target.',
    jitterGate: 'Ignore sub-pixel frame-to-frame movement.',
    noiseFloor: 'Force tiny output magnitudes to true zero.',
    holdTime: 'Hold the previous position briefly before a new move starts.',
    releaseTime: 'Wait at reduced output before fully returning to centre.',
    microDelay: 'Delay only tiny corrections, never large moves.',
    rateLimit: 'Cap output to a symmetric range for slower games.',
    aimZone: 'Second precision band layered on top of the response.',
    aimDamp: 'Strength of the aim-zone damping.',
    flickBoost: 'Add output while a fast flick is detected.',
    flickThreshold: 'Stick speed needed to trigger a flick.',
    trackDamp: 'Damp slow tracking motion to reduce shimmer.',
    tremor: 'Freeze magnitudes that only change by tiny amounts.',
    snapX: 'Pull near-horizontal lines onto the X axis.',
    snapY: 'Pull near-vertical lines onto the Y axis.',
    diagLock: 'Magnetize angles close to 45 degree diagonals.',
    cardinal: 'Pull angles toward the nearest cardinal direction.',
    sticky: 'Keep output at zero until the stick clearly leaves centre.',
    deadStop: 'Stop the output hard once it lands close to centre.',
    microWindow: 'Width of the micro-adjustment band.',
    microCurve: 'Curve applied inside the micro window.',
    flickWindow: 'How long a detected flick keeps boosting.',
    flickDecay: 'How quickly the flick boost fades.',
    aimBias: 'Nudge the output angle left or right for aim correction.',
    targetSize: 'Slow the approach when the target is near centre.',
    follow: 'How tightly the filter follows the raw target.',
    stability: 'Extra smoothing weight for steady tracking.',
    trigDead: 'Ignore trigger travel before the digital press begins.',
    trigCurve: 'Trigger response curve exponent.',
    trigDrive: 'Trigger output multiplier before the cap.',
    trigCap: 'Maximum trigger value the shape can output.',
    trigSmooth: 'Smooth the trigger press over time.',
    hairL: 'Enable a hair-trigger wall on L2.',
    hairR: 'Enable a hair-trigger wall on R2.',
    hairPoint: 'Where the hair-trigger wall bites.',
    dualPoint: 'Point where the second trigger stage engages.',
    dualHold: 'How long the trigger must stay past the stage point.',
    trigRelease: 'Extra time the trigger takes to fall back.',
    trigZone: 'Scale the force ramp around the bite point.',
    trigBite: 'Soften the first part of trigger force.',
    trigWall: 'Blend toward a firm wall after the bite.',
    trigTravel: 'Limit total physical travel represented.',
    trigCross: 'Bleed the other trigger into this one.',
    trigBuzz: 'Strength of the trigger buzz preview and haptic pulse.',
    trigBuzzFreq: 'Trigger buzz pulses per second.',
    trigHaptic: 'Run the trigger buzz while a shaped trigger is held.',
    trigAsym: 'Offset left and right trigger response.',
    turboGain: 'Blend a continuous hold into auto-fire; 100% uses the full pulse.',
    turboRate: 'Face-button pulses per second.',
    turboDuty: 'Portion of each turbo cycle the button is down.',
    holdToggle: 'Tap a face button to latch it until tapped again.',
    repeatDelay: 'D-pad hold time before repeat begins.',
    repeatRate: 'D-pad repeat speed.',
    dpadAssist: 'Add a small left-stick nudge from the D-pad.',
    invertFace: 'Swap A/B and X/Y.',
    bumperSwap: 'Swap LB/RB.',
    triggerMirror: 'Swap L2 and R2 values.',
    rumbleGain: 'Motor strength for press and trigger haptics.',
    rumbleFreq: 'Balance between the heavy and light motors.',
    lightReactive: 'Drive the lightbar from stick energy while FEEL is open. Stop any animated light mode first.',
    lightGain: 'Lightbar brightness ceiling.',
    lightPulse: 'Amount of energy pulse in the lightbar.',
    hapticPress: 'Rumble when a button edge reaches the shaped output.',
    trail: 'Number of points in the Live Pad stick trail.',
    ghostOpacity: 'Opacity of the stick ghost trail and the macro ghost.',
    pressGlow: 'Glow intensity on pressed buttons.',
    autoProfile: 'Persist every tweak to the active profile automatically.'
  };

  const GROUP_TARGETS = {
    response: ['STICKS', 'LIVE', 'OVERLAY'],
    dynamics: ['STICKS', 'LIVE', 'OVERLAY'],
    aim: ['STICKS', 'AIM'],
    triggers: ['TRIGGERS', 'LIVE', 'OVERLAY'],
    feedback: ['BUTTONS', 'LIVE', 'OVERLAY']
  };
  const SPECIAL_TARGETS = {
    trigHaptic: ['TRIGGERS', 'HAPTICS'],
    rumbleGain: ['DUALSENSE', 'HAPTICS'],
    rumbleFreq: ['DUALSENSE', 'HAPTICS'],
    hapticPress: ['DUALSENSE', 'HAPTICS'],
    lightReactive: ['DUALSENSE', 'LIGHTBAR'],
    lightGain: ['DUALSENSE', 'LIGHTBAR'],
    lightPulse: ['DUALSENSE', 'LIGHTBAR'],
    trail: ['LIVE PAD', 'BENCH'],
    ghostOpacity: ['LIVE PAD', 'BENCH'],
    pressGlow: ['LIVE PAD', 'BENCH'],
    autoProfile: ['PROFILE']
  };
  const FIELD_REQUIRES = {
    hairPoint: 'Hair trigger L2/R2 ON',
    turboRate: 'Turbo blend > 0',
    turboDuty: 'Turbo blend > 0',
    repeatDelay: 'D-pad held',
    repeatRate: 'D-pad held',
    trigHaptic: 'DualSense HID for rumble',
    rumbleGain: 'DualSense HID',
    rumbleFreq: 'DualSense HID',
    hapticPress: 'DualSense HID',
    lightReactive: 'DualSense HID · FEEL tab · light loop stopped',
    lightGain: 'DualSense HID · reactive light on',
    lightPulse: 'DualSense HID · reactive light on'
  };

  for (const f of FIELDS) {
    f.desc = FIELD_HELP[f.key] || '';
    f.targets = SPECIAL_TARGETS[f.key] || GROUP_TARGETS[f.group] || ['LIVE'];
    f.requires = FIELD_REQUIRES[f.key] || '';
  }
  if (Object.keys(FIELD_HELP).length !== FIELDS.length || FIELDS.some((f) => !f.desc)) {
    throw new Error('FEEL ENGINE help count is ' + Object.keys(FIELD_HELP).length + ' for ' + FIELDS.length + ' fields');
  }

  HP.FEEL_GROUPS = GROUPS;
  HP.FEEL_FIELDS = FIELDS;
  HP.FEEL_HELP = FIELD_HELP;

  HP.defaultFeel = function () {
    const out = { enabled: true, preset: 'balanced' };
    for (const f of FIELDS) out[f.key] = f.def;
    return out;
  };

  HP.normalizeFeel = function (raw) {
    const out = HP.defaultFeel();
    if (!raw || typeof raw !== 'object') return out;
    for (const f of FIELDS) {
      const v = raw[f.key];
      if (f.type === 'toggle') out[f.key] = typeof v === 'boolean' ? v : !!v;
      else if (f.type === 'select') out[f.key] = f.options.includes(v) ? v : f.def;
      else if (Number.isFinite(Number(v))) out[f.key] = clamp(Number(v), f.min, f.max);
    }
    out.enabled = raw.enabled !== false;
    out.preset = typeof raw.preset === 'string' ? raw.preset : 'custom';
    return out;
  };

  /* ---------------------------------------------------------- presets */

  const PRESETS = {
    balanced: { name: 'Balanced', hint: 'The all-round baseline.', values: {} },
    competitive: {
      name: 'Competitive FPS',
      hint: 'Fast recentre, tight centre, light smoothing.',
      values: {
        innerDead: 0.035, outerDead: 0.97, deadShape: 'radial', antiDead: 0.015, softDead: 0.2,
        curveMode: 's', expo: 1.45, drive: 1.12, sCurve: 0.55, precision: 0.26, precisionDamp: 0.4,
        microGain: 0.82, diagGain: 0.1, smooth: 0.06, predict: 0.05, accel: 0.16, friction: 0.02,
        returnDamp: 0.32, rampIn: 0.02, rampOut: 0.03, maxDelta: 0.7, slewX: 0.9, slewY: 0.9,
        aimZone: 0.26, aimDamp: 0.42, flickBoost: 0.16, flickThreshold: 0.5, trackDamp: 0.06,
        tremor: 0.03, snapX: 0.04, snapY: 0.04, diagLock: 0.02, cardinal: 0.04,
        microWindow: 0.2, microCurve: 1.55, flickWindow: 0.14, flickDecay: 0.24,
        trigDead: 0.025, trigCurve: 1.2, trigBite: 0.24, hairR: true, hairPoint: 0.18,
        turboGain: 0, holdToggle: false, trail: 16
      }
    },
    tracking: {
      name: 'Tracking',
      hint: 'Steady beam for long-range tracking.',
      values: {
        innerDead: 0.03, outerDead: 0.96, curveMode: 's', expo: 1.25, drive: 1.02, sCurve: 0.62,
        precision: 0.3, precisionDamp: 0.48, microGain: 0.9, smooth: 0.16, predict: 0.02,
        friction: 0.06, returnDamp: 0.2, rampIn: 0.06, rampOut: 0.08, maxDelta: 0.4,
        aimZone: 0.3, aimDamp: 0.5, flickBoost: 0.06, trackDamp: 0.18, tremor: 0.05,
        snapX: 0.05, snapY: 0.05, diagLock: 0.03, microWindow: 0.22, microCurve: 1.3,
        stability: 0.35, follow: 0.16, targetSize: 0.25, trail: 12
      }
    },
    flick: {
      name: 'Flick',
      hint: 'Explosive flicks with a hard settle.',
      values: {
        innerDead: 0.04, outerDead: 0.98, expo: 1.1, drive: 1.18, sCurve: 0.3,
        precision: 0.18, precisionDamp: 0.3, microGain: 1.05, smooth: 0.04, predict: 0.1,
        accel: 0.28, friction: 0.03, returnDamp: 0.4, rampIn: 0.01, rampOut: 0.02,
        maxDelta: 0.85, slewX: 1, slewY: 1, flickBoost: 0.34, flickThreshold: 0.42,
        flickWindow: 0.2, flickDecay: 0.42, aimZone: 0.16, aimDamp: 0.26, tremor: 0.02,
        snapX: 0.03, snapY: 0.03, diagLock: 0.02, stability: 0.1, follow: 0.1, trail: 18
      }
    },
    racing: {
      name: 'Racing',
      hint: 'Long throttle travel and a stable wheel.',
      values: {
        innerDead: 0.06, outerDead: 0.94, deadShape: 'axial', antiDead: 0.01,
        curveMode: 'power', expo: 1.15, drive: 1, sCurve: 0.2, precision: 0.12,
        precisionDamp: 0.22, microGain: 0.72, axisX: 1.08, axisY: 0.94,
        smooth: 0.2, predict: 0.01, accel: 0.06, friction: 0.08, returnDamp: 0.1,
        rampIn: 0.12, rampOut: 0.1, maxDelta: 0.35, slewX: 0.55, slewY: 0.55,
        spring: 0.04, inertia: 0.18, overshoot: 0.02, settle: 0.3,
        trigDead: 0.01, trigCurve: 0.8, trigDrive: 1.05, trigZone: 0.36, trigBite: 0.12,
        trigWall: 0.18, trigTravel: 1, trigCross: 0.1, trigSmooth: 0.2,
        dualPoint: 0.75, dualHold: 0.04, trail: 8, pressGlow: 0.4
      }
    },
    fighting: {
      name: 'Fighting',
      hint: 'Instant cardinals, zero hover.',
      values: {
        innerDead: 0.02, outerDead: 0.99, deadShape: 'axial', antiDead: 0, softDead: 0.05,
        deadbandSnap: true, curveMode: 'power', expo: 0.9, drive: 1.2, sCurve: 0,
        precision: 0, microGain: 0.7, smooth: 0, predict: 0, accel: 0.5, friction: 0.01,
        returnDamp: 0.5, rampIn: 0, rampOut: 0, maxDelta: 1, slewX: 1, slewY: 1,
        spring: 0, inertia: 0, overshoot: 0, settle: 0.8, jitterGate: 0.02,
        aimZone: 0, aimDamp: 0, tremor: 0.01, snapX: 0.14, snapY: 0.14, diagLock: 0,
        cardinal: 0.22, sticky: 0, deadStop: 0.12, trail: 6,
        turboGain: 0, holdToggle: false
      }
    },
    platformer: {
      name: 'Platformer',
      hint: 'Round, forgiving corners for jumps.',
      values: {
        innerDead: 0.08, outerDead: 0.92, deadShape: 'radial', antiDead: 0.03, softDead: 0.55,
        curveMode: 'dynamic', expo: 1.35, drive: 1, sCurve: 0.25, precision: 0.1,
        precisionDamp: 0.2, microGain: 0.8, circleLock: 0.3, axisX: 1, axisY: 1,
        smooth: 0.14, predict: 0.02, accel: 0.08, friction: 0.05, returnDamp: 0.16,
        rampIn: 0.03, rampOut: 0.05, maxDelta: 0.4, spring: 0.04, inertia: 0.06,
        settle: 0.15, jitterGate: 0.015, noiseFloor: 0.015,
        aimZone: 0.08, aimDamp: 0.16, snapX: 0.05, snapY: 0.05, diagLock: 0.02,
        trail: 12, pressGlow: 0.7
      }
    },
    souls: {
      name: 'Souls',
      hint: 'Deliberate, weighty movement.',
      values: {
        innerDead: 0.07, outerDead: 0.95, deadShape: 'radial', antiDead: 0.02, softDead: 0.4,
        curveMode: 'power', expo: 1.5, drive: 0.95, sCurve: 0.2, precision: 0.16,
        precisionDamp: 0.3, microGain: 0.75, smooth: 0.18, predict: 0.01, accel: 0.05,
        friction: 0.08, returnDamp: 0.12, rampIn: 0.08, rampOut: 0.1, maxDelta: 0.32,
        slewX: 0.5, slewY: 0.5, spring: 0.03, inertia: 0.15, overshoot: 0, settle: 0.25,
        aimZone: 0.1, aimDamp: 0.2, tremor: 0.05, snapX: 0.06, snapY: 0.06,
        diagLock: 0.02, stability: 0.3, trail: 10
      }
    },
    flight: {
      name: 'Flight',
      hint: 'Smooth, low-rate control for vehicles.',
      values: {
        innerDead: 0.1, outerDead: 0.9, deadShape: 'radial', antiDead: 0.04, softDead: 0.7,
        curveMode: 's', expo: 1.6, drive: 0.9, sCurve: 0.5, precision: 0.24,
        precisionDamp: 0.4, microGain: 0.9, smooth: 0.32, predict: 0, accel: 0.03,
        friction: 0.1, returnDamp: 0.18, rampIn: 0.14, rampOut: 0.16, maxDelta: 0.22,
        slewX: 0.35, slewY: 0.35, spring: 0.02, inertia: 0.28, overshoot: 0.02,
        settle: 0.35, rateLimit: 0.6, aimZone: 0.14, aimDamp: 0.3, tremor: 0.06,
        snapX: 0.08, snapY: 0.08, diagLock: 0.04, stability: 0.4, trail: 8
      }
    },
    twinstick: {
      name: 'Twin-stick',
      hint: 'Symmetric speed for both sticks.',
      values: {
        innerDead: 0.05, outerDead: 0.96, deadShape: 'radial', antiDead: 0.02, softDead: 0.3,
        curveMode: 'power', expo: 1.2, drive: 1.08, sCurve: 0.25, precision: 0.14,
        precisionDamp: 0.25, microGain: 0.85, axisX: 1, axisY: 1, circleLock: 0.2,
        smooth: 0.08, predict: 0.03, accel: 0.12, friction: 0.04, returnDamp: 0.22,
        rampIn: 0.03, rampOut: 0.04, maxDelta: 0.55, slewX: 0.8, slewY: 0.8,
        aimZone: 0.18, aimDamp: 0.28, flickBoost: 0.16, flickThreshold: 0.5,
        tremor: 0.03, snapX: 0.05, snapY: 0.05, diagLock: 0.02, trail: 14
      }
    },
    stealth: {
      name: 'Stealth',
      hint: 'Slow, quiet micro-corrections.',
      values: {
        innerDead: 0.06, outerDead: 0.92, deadShape: 'radial', antiDead: 0.01, softDead: 0.5,
        curveMode: 's', expo: 1.7, drive: 0.92, sCurve: 0.58, precision: 0.34,
        precisionDamp: 0.55, microGain: 0.95, smooth: 0.24, predict: 0, accel: 0.04,
        friction: 0.09, returnDamp: 0.2, rampIn: 0.1, rampOut: 0.12, maxDelta: 0.28,
        slewX: 0.45, slewY: 0.45, aimZone: 0.32, aimDamp: 0.5, tremor: 0.06,
        snapX: 0.07, snapY: 0.07, microWindow: 0.24, microCurve: 1.3, stability: 0.42,
        trail: 8
      }
    },
    precision: {
      name: 'Precision',
      hint: 'Maximum micro-control, minimum overshoot.',
      values: {
        innerDead: 0.03, outerDead: 0.97, deadShape: 'radial', antiDead: 0.01, softDead: 0.25,
        curveMode: 's', expo: 1.55, drive: 1, sCurve: 0.7, precision: 0.36,
        precisionDamp: 0.58, microGain: 0.78, circleLock: 0.25, smooth: 0.1,
        predict: 0.01, accel: 0.1, friction: 0.06, returnDamp: 0.28, rampIn: 0.04,
        rampOut: 0.05, maxDelta: 0.38, slewX: 0.65, slewY: 0.65, settle: 0.4,
        aimZone: 0.34, aimDamp: 0.52, flickBoost: 0.04, trackDamp: 0.16,
        tremor: 0.05, snapX: 0.05, snapY: 0.05, microWindow: 0.26, microCurve: 1.5,
        stability: 0.38, trail: 10
      }
    },
    arcade: {
      name: 'Arcade',
      hint: 'Loud, fast and exaggerated.',
      values: {
        innerDead: 0.02, outerDead: 0.99, deadShape: 'radial', antiDead: 0.02, softDead: 0.1,
        curveMode: 'dynamic', expo: 0.85, drive: 1.25, sCurve: 0, precision: 0.08,
        precisionDamp: 0.14, microGain: 1.1, outCap: 1, diagGain: 0.3, circleLock: 0,
        smooth: 0.02, predict: 0.08, accel: 0.4, friction: 0.01, returnDamp: 0.35,
        rampIn: 0, rampOut: 0.01, maxDelta: 1, slewX: 1, slewY: 1, spring: 0,
        inertia: 0.02, overshoot: 0.05, settle: 0.1, aimZone: 0, aimDamp: 0,
        flickBoost: 0.4, flickThreshold: 0.35, snapX: 0.02, snapY: 0.02,
        turboGain: 0.6, turboRate: 12, turboDuty: 0.45, trail: 18, pressGlow: 1,
        hapticPress: true, lightReactive: true, lightPulse: 0.8
      }
    }
  };

  HP.FEEL_PRESETS = PRESETS;

  HP.feelPreset = function (id) {
    const out = HP.defaultFeel();
    const p = PRESETS[id];
    if (p && p.values) Object.assign(out, p.values);
    out.preset = id;
    return out;
  };

  HP.feelPresetList = function () {
    return Object.keys(PRESETS).map((id) => ({ id, name: PRESETS[id].name, hint: PRESETS[id].hint }));
  };

  HP.feelActive = function (feel) {
    const f = feel || {};
    let count = 0;
    for (const field of FIELDS) {
      const v = f[field.key];
      if (field.type === 'range') {
        if (Number.isFinite(Number(v)) && Math.abs(Number(v) - field.def) > 0.0001) count++;
      } else if (v !== field.def) count++;
    }
    return count;
  };

  /* ------------------------------------------------------ response math */

  function snapVector(x, y, f) {
    let cx = x;
    let cy = y;
    const mag = hypot(cx, cy);
    if (mag < 0.0001) return { x: 0, y: 0 };

    const sx = num(f, 'snapX', 0.06);
    const sy = num(f, 'snapY', 0.06);
    if (sx > 0 && Math.abs(cy) < sx * Math.abs(cx) * 0.35) cy *= 1 - Math.min(0.9, sx);
    if (sy > 0 && Math.abs(cx) < sy * Math.abs(cy) * 0.35) cx *= 1 - Math.min(0.9, sy);

    const card = num(f, 'cardinal', 0.08);
    if (card > 0) {
      const angle = Math.atan2(cy, cx);
      const nearest = Math.round(angle / (Math.PI / 2)) * (Math.PI / 2);
      const diff = Math.atan2(Math.sin(angle - nearest), Math.cos(angle - nearest));
      const blend = Math.min(0.7, card) * (1 - Math.min(1, Math.abs(diff) / (Math.PI / 4)));
      const snapped = nearest + diff * (1 - blend);
      const m2 = hypot(cx, cy);
      cx = Math.cos(snapped) * m2;
      cy = Math.sin(snapped) * m2;
    }

    const diag = num(f, 'diagLock', 0.05);
    if (diag > 0) {
      const a = Math.atan2(cy, cx);
      const d = Math.PI / 4;
      const nearest = Math.round(a / d) * d;
      const diff = Math.atan2(Math.sin(a - nearest), Math.cos(a - nearest));
      // Only lock close to a perfect diagonal; cardinal and diagonal presets coexist.
      if (Math.abs(diff) < 0.22) {
        const snapped = nearest + diff * (1 - Math.min(0.6, diag));
        const m2 = hypot(cx, cy);
        cx = Math.cos(snapped) * m2;
        cy = Math.sin(snapped) * m2;
      }
    }

    const circle = num(f, 'circleLock', 0.1);
    if (circle > 0) {
      const m = hypot(cx, cy);
      if (m > 0.82 && m < 1) {
        // Pull the last ring toward a perfect circular edge (helps square gates).
        const k = (1 / m - 1) * circle;
        cx += cx * k;
        cy += cy * k;
      }
    }
    return { x: cx, y: cy };
  }

  function response(x, y, f, st, dt) {
    if (bool(f, 'rawPass', false)) return { x, y };

    const axisX = num(f, 'axisX', 1);
    const axisY = num(f, 'axisY', 1);
    let sx = x * axisX;
    let sy = y * axisY;

    const dz = clamp(num(f, 'innerDead', 0.045), 0, 0.6);
    const deadShape = f.deadShape || 'radial';
    let nx = sx;
    let ny = sy;
    const rawMag = hypot(sx, sy);

    // A hard snap cuts at the rim. Turning it off keeps a small release band:
    // the stick has to fall below 80% of the deadzone before the centre re-arms.
    const snap = bool(f, 'deadbandSnap', true);
    const exitDz = dz * 0.8;
    if (rawMag > dz) st.dzOut = true;
    else if (rawMag < exitDz) st.dzOut = false;
    if (snap ? rawMag <= dz : rawMag < exitDz) {
      st.lastMag = 0;
      return { x: 0, y: 0 };
    }
    const activeDz = !snap && st.dzOut ? exitDz : dz;

    if (deadShape === 'axial') {
      nx = Math.sign(sx) * Math.max(0, Math.abs(sx) - activeDz) / Math.max(0.001, 1 - activeDz);
      ny = Math.sign(sy) * Math.max(0, Math.abs(sy) - activeDz) / Math.max(0.001, 1 - activeDz);
    } else {
      const norm = rawMag <= activeDz ? 0 : (rawMag - activeDz) / Math.max(0.001, 1 - activeDz);
      nx = rawMag > 0 ? (sx / rawMag) * norm : 0;
      ny = rawMag > 0 ? (sy / rawMag) * norm : 0;
      if (deadShape === 'hybrid') {
        const ax = Math.sign(sx) * Math.max(0, Math.abs(sx) - activeDz) / Math.max(0.001, 1 - activeDz);
        const ay = Math.sign(sy) * Math.max(0, Math.abs(sy) - activeDz) / Math.max(0.001, 1 - activeDz);
        nx = nx * 0.55 + ax * 0.45;
        ny = ny * 0.55 + ay * 0.45;
      }
    }

    const soft = clamp(num(f, 'softDead', 0.3), 0, 1);
    let mag = hypot(nx, ny);
    if (soft > 0 && mag > 0 && mag < 0.18) {
      const t = mag / 0.18;
      const eased = t * t * (3 - 2 * t);
      // Keep the eased value in magnitude space: blending in a normalized
      // 0..1 value here would make small deflections jump above larger ones.
      const target = eased * 0.18;
      const scale = (mag * (1 - soft) + target * soft) / mag;
      nx *= scale;
      ny *= scale;
      mag = hypot(nx, ny);
    }

    const anti = clamp(num(f, 'antiDead', 0.02), 0, 0.3);
    if (anti > 0 && mag > 0) {
      mag = anti + mag * (1 - anti);
      const scale = mag / Math.max(0.0001, hypot(nx, ny));
      nx *= scale;
      ny *= scale;
    }

    const odz = clamp(num(f, 'outerDead', 0.94), 0.5, 1);
    if (mag > 0) {
      // Outer deadzone: full physical deflection is reached before the rim.
      mag = Math.min(1, mag / odz);
      const scale = mag / Math.max(0.0001, hypot(nx, ny));
      nx *= scale;
      ny *= scale;
    }

    const sticky = clamp(num(f, 'sticky', 0.05), 0, 0.5);
    if (sticky > 0) {
      const m = hypot(nx, ny);
      if (m < sticky * 1.5 && st.sticky !== false) {
        nx = 0;
        ny = 0;
        st.sticky = true;
      } else if (m > sticky * 2.5) {
        st.sticky = false;
      }
    }

    const deadStop = clamp(num(f, 'deadStop', 0.05), 0, 0.5);
    if (deadStop > 0 && st.init) {
      const m = hypot(nx, ny);
      const prior = Number(st.lastMag) || 0;
      if (m < deadStop && Math.abs(m - prior) < deadStop) {
        nx = 0;
        ny = 0;
      }
    }

    const mode = f.curveMode || 's';
    const expo = clamp(num(f, 'expo', 1.3), 0.3, 3);
    const drive = clamp(num(f, 'drive', 1.05), 0.4, 1.6);
    if (mode === 'power') {
      mag = Math.pow(mag, expo);
    } else if (mode === 's') {
      const s = clamp(num(f, 'sCurve', 0.4), 0, 1);
      mag = mag * (1 - s) + Math.pow(mag, expo) * s;
    } else {
      const s = clamp(num(f, 'sCurve', 0.4), 0, 1);
      mag = Math.pow(mag, expo) * (1 - s) + (mag * mag * (3 - 2 * mag)) * s;
    }
    mag *= drive;

    const pz = clamp(num(f, 'precision', 0.2), 0, 0.9);
    const pd = clamp(num(f, 'precisionDamp', 0.35), 0, 0.95);
    if (pz > 0 && mag < pz) {
      const k = mag / pz;
      mag *= 1 - pd * (1 - k);
    }

    const az = clamp(num(f, 'aimZone', 0.22), 0, 0.8);
    const ad = clamp(num(f, 'aimDamp', 0.35), 0, 0.95);
    if (az > 0 && mag < az) {
      const k = mag / az;
      mag *= 1 - ad * (1 - k) * 0.6;
    }

    const mw = clamp(num(f, 'microWindow', 0.18), 0, 0.6);
    const mc = clamp(num(f, 'microCurve', 1.4), 0.5, 3);
    const mg = clamp(num(f, 'microGain', 0.85), 0.1, 1.8);
    if (mw > 0 && mag < mw) {
      const k = mag / mw;
      const micro = Math.pow(k, mc) * mw;
      // Gain fades to 1 at both ends of the window so the curve stays continuous.
      const boost = 1 + (mg - 1) * Math.sin(Math.PI * k) * 0.5;
      mag = (mag * (1 - k) + micro * k) * boost;
    }

    // Flick detection uses the last frame magnitude and decays over the flick window.
    const threshold = clamp(num(f, 'flickThreshold', 0.55), 0.05, 1);
    const window = clamp(num(f, 'flickWindow', 0.12), 0.01, 0.5);
    const decay = clamp(num(f, 'flickDecay', 0.3), 0.01, 0.99);
    if (st.init && dt > 0) {
      const speed = Math.abs(mag - st.lastMag) / dt;
      if (speed > threshold * 6) st.flick = Math.min(1, st.flick + 0.55);
      st.flick = (st.flick || 0) * Math.pow(decay, dt / Math.max(0.001, window));
    } else {
      st.flick = 0;
    }
    const flick = clamp(num(f, 'flickBoost', 0.12), 0, 0.8) * (st.flick || 0);
    if (flick > 0) mag = Math.min(1.2, mag + flick * (0.4 + mag));

    const track = clamp(num(f, 'trackDamp', 0.1), 0, 0.8);
    if (track > 0 && st.init) {
      const speed = Math.abs(mag - st.lastMag) / Math.max(0.001, dt);
      if (speed < 0.4) mag *= 1 - track * 0.12;
    }

    const tremor = clamp(num(f, 'tremor', 0.04), 0, 0.4);
    if (tremor > 0 && st.init && Math.abs(mag - st.lastMag) < tremor * dt * 8) mag = st.lastMag;

    const cap = clamp(num(f, 'outCap', 1), 0.1, 1);
    mag = clamp(mag * cap, 0, 1);

    const angle = Math.atan2(ny, nx);
    const diagGain = clamp(num(f, 'diagGain', 0.15), 0, 0.7);
    const diagScale = 1 + diagGain * Math.abs(Math.sin(2 * angle)) * 0.25;
    mag *= diagScale;

    const aimBias = clamp(num(f, 'aimBias', 0), -0.3, 0.3);
    if (aimBias !== 0) nx += aimBias * 0.12;

    const dirMag = hypot(nx, ny);
    if (dirMag > 0.0001) {
      nx = (nx / dirMag) * mag;
      ny = (ny / dirMag) * mag;
    } else {
      nx = 0;
      ny = 0;
    }

    const snapped = snapVector(nx, ny, f);
    st.lastMag = mag;
    return snapped;
  }

  function dynamics(target, f, st, dt) {
    if (!st.init) {
      st.x = target.x;
      st.y = target.y;
      st.vx = 0;
      st.vy = 0;
      st.init = true;
      st.hold = 0;
      st.release = 0;
      st.delay = 0;
      st.delayX = target.x;
      st.delayY = target.y;
      st.flick = 0;
      st.lastMag = hypot(target.x, target.y);
      st.prevX = target.x;
      st.prevY = target.y;
      return { x: target.x, y: target.y };
    }

    const smooth = clamp(num(f, 'smooth', 0.12), 0, 0.95);
    const stability = clamp(num(f, 'stability', 0.2), 0, 0.8);
    const follow = clamp(num(f, 'follow', 0.2), 0, 0.8);
    const predict = clamp(num(f, 'predict', 0.04), 0, 0.4);
    const spring = clamp(num(f, 'spring', 0.08), 0, 0.6);
    const friction = clamp(num(f, 'friction', 0.04), 0, 0.6);
    const inertia = clamp(num(f, 'inertia', 0.1), 0, 0.8);
    const accel = clamp(num(f, 'accel', 0.08), 0, 1);
    const returnDamp = clamp(num(f, 'returnDamp', 0.15), 0, 1);
    const rampIn = clamp(num(f, 'rampIn', 0.04), 0, 0.5);
    const rampOut = clamp(num(f, 'rampOut', 0.06), 0, 0.5);
    const maxDelta = clamp(num(f, 'maxDelta', 0.45), 0.02, 1);
    const slewX = clamp(num(f, 'slewX', 0.7), 0.02, 1);
    const slewY = clamp(num(f, 'slewY', 0.7), 0.02, 1);
    const overshoot = clamp(num(f, 'overshoot', 0), 0, 0.5);
    const settle = clamp(num(f, 'settle', 0.2), 0, 1);
    const jitterGate = clamp(num(f, 'jitterGate', 0.01), 0, 0.15);
    const noiseFloor = clamp(num(f, 'noiseFloor', 0.01), 0, 0.15);
    const holdTime = clamp(num(f, 'holdTime', 0.02), 0, 0.3);
    const releaseTime = clamp(num(f, 'releaseTime', 0.05), 0, 0.4);
    const microDelay = clamp(num(f, 'microDelay', 0), 0, 0.25);
    const rateLimit = clamp(num(f, 'rateLimit', 1), 0.1, 1);

    const targetMag = hypot(target.x, target.y);
    const smallMove = hypot(target.x - st.delayX, target.y - st.delayY) < 0.06;
    st.delay = smallMove ? st.delay + dt : 0;
    if (microDelay > 0 && st.delay < microDelay) {
      // Micro delay: hold the previous target for tiny corrections only.
      st.delayX = st.x;
      st.delayY = st.y;
    } else {
      st.delayX = target.x;
      st.delayY = target.y;
    }

    const tx = st.delayX;
    const ty = st.delayY;
    let k = 1 - Math.exp(-dt / Math.max(0.006, smooth * 0.15 + stability * 0.1 + (1 - follow) * 0.04 + 0.008));
    const targetSize = clamp(num(f, 'targetSize', 0.2), 0, 0.6);
    if (targetSize > 0 && targetMag < targetSize) {
      k *= 1 - (1 - targetMag / targetSize) * 0.45;
    }
    let nx = st.x + (tx - st.x) * k;
    let ny = st.y + (ty - st.y) * k;

    // Measured velocity makes prediction and inertia act on real stick motion.
    const measuredVx = (nx - st.x) / dt;
    const measuredVy = (ny - st.y) / dt;
    st.vx += (measuredVx - st.vx) * 0.55;
    st.vy += (measuredVy - st.vy) * 0.55;

    st.vx += (tx - nx) * spring * 60 * dt;
    st.vy += (ty - ny) * spring * 60 * dt;
    nx += st.vx * (inertia * dt * 60 + predict * dt * 60);
    ny += st.vy * (inertia * dt * 60 + predict * dt * 60);

    const damp = Math.exp(-friction * dt * 8);
    st.vx *= damp;
    st.vy *= damp;

    if (targetMag < 0.08) {
      const rd = Math.exp(-returnDamp * dt * 10);
      nx *= rd;
      ny *= rd;
      st.vx *= rd;
      st.vy *= rd;
    }

    const rising = targetMag > hypot(st.x, st.y);
    const ramp = rising ? rampIn : rampOut;
    if (ramp > 0) {
      // Ramp is a soft rate limit: high ramp values slow the approach, not stop it.
      const k2 = clamp(1 - ramp * 8 * dt, 0.05, 1);
      nx = st.x + (nx - st.x) * k2;
      ny = st.y + (ny - st.y) * k2;
    }

    const maxStep = maxDelta * dt * 60;
    const dx = nx - st.x;
    const dy = ny - st.y;
    const stepMag = hypot(dx, dy);
    if (stepMag > maxStep) {
      nx = st.x + (dx / stepMag) * maxStep;
      ny = st.y + (dy / stepMag) * maxStep;
    }
    nx = st.x + clamp(nx - st.x, -slewX * dt * 4, slewX * dt * 4);
    ny = st.y + clamp(ny - st.y, -slewY * dt * 4, slewY * dt * 4);

    if (overshoot > 0) {
      nx += (nx - st.prevX) * overshoot;
      ny += (ny - st.prevY) * overshoot;
    }

    if (settle > 0 && hypot(tx - nx, ty - ny) < 0.012) {
      nx += (tx - nx) * settle;
      ny += (ty - ny) * settle;
    }

    if (jitterGate > 0 && Math.abs(nx - st.x) < jitterGate * dt * 10) nx = st.x;
    if (jitterGate > 0 && Math.abs(ny - st.y) < jitterGate * dt * 10) ny = st.y;

    if (noiseFloor > 0 && hypot(nx, ny) < noiseFloor) {
      nx = 0;
      ny = 0;
    }

    if (targetMag < 0.02) {
      st.hold = 0;
      st.release += dt;
      if (st.release < releaseTime) {
        nx *= 0.5;
        ny *= 0.5;
      }
    } else {
      st.hold += dt;
      st.release = 0;
      if (st.hold < holdTime) {
        nx = st.x;
        ny = st.y;
      }
    }

    const cap = rateLimit;
    nx = clamp(nx, -cap, cap);
    ny = clamp(ny, -cap, cap);
    st.prevX = st.x;
    st.prevY = st.y;
    st.x = nx;
    st.y = ny;

    // Acceleration limiting works on the velocity vector.
    const vmax = Math.max(0.01, accel * 12);
    const vm = hypot(st.vx, st.vy);
    if (vm > vmax) {
      st.vx = (st.vx / vm) * vmax;
      st.vy = (st.vy / vm) * vmax;
    }

    return { x: nx, y: ny };
  }

  function shapeStick(v, f, side, fs, dt) {
    const st = (fs.sticks[side] = fs.sticks[side] || {});
    const base = response(v.x, v.y, f, st, dt);
    const out = dynamics(base, f, st, dt);
    const master = clamp(num(f, 'master', 1), 0, 1.5);
    return {
      x: clamp(out.x * master, -1, 1),
      y: clamp(out.y * master, -1, 1),
      mag: Math.min(1, hypot(out.x * master, out.y * master)),
      rawMag: hypot(v.x, v.y)
    };
  }

  function triggerCurve(v, f, side, st, dt) {
    const dead = clamp(num(f, 'trigDead', 0.03), 0, 0.5);
    const curve = clamp(num(f, 'trigCurve', 1.1), 0.2, 3);
    const drive = clamp(num(f, 'trigDrive', 1), 0.3, 1.6);
    const cap = clamp(num(f, 'trigCap', 1), 0.1, 1);
    const smooth = clamp(num(f, 'trigSmooth', 0.1), 0, 0.9);
    const hair = side === 'left' ? bool(f, 'hairL', false) : bool(f, 'hairR', false);
    const hairPoint = clamp(num(f, 'hairPoint', 0.2), 0.01, 0.6);
    const dualPoint = clamp(num(f, 'dualPoint', 0.6), 0.1, 0.95);
    const dualHold = clamp(num(f, 'dualHold', 0.08), 0, 0.4);
    const release = clamp(num(f, 'trigRelease', 0.1), 0, 0.4);
    const zone = clamp(num(f, 'trigZone', 0.5), 0, 1);
    const bite = clamp(num(f, 'trigBite', 0.2), 0, 0.8);
    const wall = clamp(num(f, 'trigWall', 0.3), 0, 0.9);
    const travel = clamp(num(f, 'trigTravel', 1), 0.2, 1);
    const asym = clamp(num(f, 'trigAsym', 0), -0.5, 0.5);
    let n = clamp((v - dead) / Math.max(0.001, 1 - dead), 0, 1);
    n = Math.pow(n, curve) * drive;
    if (hair) n = n < hairPoint ? 0 : Math.min(1, (n - hairPoint) / (1 - hairPoint));
    if (n > 0.001) {
      // Zone / bite / wall shape the force ramp before the cap.
      const force = Math.max(0, Math.min(1, (n - bite) / Math.max(0.001, 1 - bite)));
      n = n * (1 - wall) + force * wall;
      n *= 0.55 + zone * 0.9;
    }
    st.dualT = Number(st.dualT) || 0;
    if (n > dualPoint) {
      st.dual = st.dual ? 1 : st.dualT > dualHold || n > dualPoint + 0.02 ? 1 : 0;
      st.dualT = st.dualT + dt;
      if (st.dual) n = Math.max(n, dualPoint + 0.1);
    } else {
      st.dualT = Math.max(0, (st.dualT || 0) - dt);
      const releaseFloor = Math.max(0, dualPoint - release);
      if (st.dual && n > releaseFloor) {
        // Wider release keeps a small plateau before the second stage lets go.
        n = Math.max(n, releaseFloor + 0.04);
      } else if (n < releaseFloor) {
        st.dual = 0;
      }
    }
    if (st.last == null) st.last = n;
    const tau = n < st.last ? release : smooth;
    const sk = 1 - Math.exp(-dt / Math.max(0.004, tau * 0.12 + 0.004));
    n = st.last + (n - st.last) * sk;
    st.last = n;
    n *= travel;
    if (side === 'right') n *= 1 + asym;
    else n *= 1 - asym;
    n = Math.min(cap, n);

    return clamp(n, 0, 1);
  }

  function shapeButtons(buttons, f, fs, dt) {
    const out = buttons.map((b) => ({ pressed: !!b.pressed, value: Number(b.value) || 0 }));
    const swap = (a, b) => {
      const t = out[a];
      out[a] = out[b];
      out[b] = t;
    };
    if (bool(f, 'invertFace', false)) {
      swap(0, 1);
      swap(2, 3);
    }
    if (bool(f, 'bumperSwap', false)) swap(4, 5);
    if (bool(f, 'triggerMirror', false)) {
      const l = out[6];
      out[6] = out[7];
      out[7] = l;
    }

    const turboGain = clamp(num(f, 'turboGain', 0), 0, 1);
    const turboRate = clamp(num(f, 'turboRate', 8), 1, 30);
    const turboDuty = clamp(num(f, 'turboDuty', 0.5), 0.05, 0.95);
    const holdToggle = bool(f, 'holdToggle', false);
    const repeatDelay = clamp(num(f, 'repeatDelay', 0.3), 0, 1);
    const repeatRate = clamp(num(f, 'repeatRate', 12), 1, 30);

    fs.buttons = fs.buttons || {};
    const now = fs.now || performance.now();
    const t = now / 1000;

    const face = [0, 1, 2, 3];
    const dpad = [12, 13, 14, 15];
    for (let i = 0; i < out.length; i++) {
      const b = out[i];
      const key = String(i);
      const bs = (fs.buttons[key] = fs.buttons[key] || { toggle: false, prev: false, next: 0 });
      const was = bs.prev;
      const edge = b.pressed && !was;
      bs.prev = b.pressed;

      if (holdToggle && face.includes(i) && edge) bs.toggle = !bs.toggle;
      if (holdToggle && face.includes(i)) {
        // A latched press has to carry a full analog value too; otherwise the
        // Live Pad lights the button while every value reader still sees 0.
        b.pressed = bs.toggle;
        b.value = bs.toggle ? 1 : 0;
      }

      if (turboGain > 0 && face.includes(i) && b.pressed) {
        const phase = (t * turboRate) % 1;
        // A partial blend stretches the on-window toward a continuous hold;
        // 100% leaves the selected duty cycle untouched.
        const blendDuty = 1 - turboGain * (1 - turboDuty);
        const pulse = phase < blendDuty;
        b.pressed = pulse;
        b.value = pulse ? 1 : 0;
      }

      if (b.pressed && dpad.includes(i)) {
        if (!was) {
          bs.next = now + repeatDelay * 1000;
        } else if (now >= bs.next) {
          const phase = ((now / 1000) * repeatRate) % 1;
          // D-pad repeat has its own duty window; turbo duty belongs to face
          // buttons and must not silently stretch or clip direction repeats.
          if (phase < 0.7) {
            b.value = Math.max(b.value, 0.8);
          } else {
            b.pressed = false;
            b.value = 0;
          }
        }
      }
    }

    // Trigger crossfade needs both values; shape them together so the bleed is
    // symmetric and uses the current frame instead of last frame's value.
    fs.triggers = fs.triggers || {};
    const t6 = triggerCurve(out[6].value, f, 'left', (fs.triggers.left = fs.triggers.left || {}), dt);
    const t7 = triggerCurve(out[7].value, f, 'right', (fs.triggers.right = fs.triggers.right || {}), dt);
    const cross = clamp(num(f, 'trigCross', 0.2), 0, 0.9);
    const cross6 = cross > 0 ? t6 * (1 - cross) + t7 * cross : t6;
    const cross7 = cross > 0 ? t7 * (1 - cross) + t6 * cross : t7;
    out[6].value = cross6;
    out[7].value = cross7;
    out[6].pressed = cross6 > 0.25;
    out[7].pressed = cross7 > 0.25;

    // D-pad assist adds a small diagonal to the left stick when a direction is held.
    const assist = clamp(num(f, 'dpadAssist', 0.2), 0, 1);
    if (assist > 0) {
      const ax = (out[15].pressed ? 1 : 0) - (out[14].pressed ? 1 : 0);
      const ay = (out[13].pressed ? 1 : 0) - (out[12].pressed ? 1 : 0);
      fs.dpad = { x: ax * assist * 0.12, y: ay * assist * 0.12 };
    } else {
      fs.dpad = { x: 0, y: 0 };
    }

    return out;
  }

  function metaFor(f, buttons) {
    const list = buttons || [];
    return {
      trail: Math.round(clamp(num(f, 'trail', 14), 2, 18)),
      ghostOpacity: clamp(num(f, 'ghostOpacity', 0.5), 0.05, 1),
      pressGlow: clamp(num(f, 'pressGlow', 0.6), 0, 1),
      lightReactive: bool(f, 'lightReactive', false),
      lightGain: clamp(num(f, 'lightGain', 2), 0, 3),
      lightPulse: clamp(num(f, 'lightPulse', 0.5), 0, 1),
      trigBuzz: clamp(num(f, 'trigBuzz', 0.4), 0, 1),
      trigBuzzFreq: clamp(num(f, 'trigBuzzFreq', 30), 1, 120),
      trigHaptic: bool(f, 'trigHaptic', true),
      trigL: clamp(Number(list[6] && list[6].value) || 0, 0, 1),
      trigR: clamp(Number(list[7] && list[7].value) || 0, 0, 1),
      hapticPress: bool(f, 'hapticPress', false),
      rumbleGain: clamp(num(f, 'rumbleGain', 0.8), 0, 1),
      rumbleFreq: clamp(num(f, 'rumbleFreq', 0.5), 0, 1)
    };
  }

  HP.applyFeel = function (view, feel, fs, dtMs) {
    // The app and overlay pass a pre-normalized object each frame; avoid copying
    // all 100 fields at 60 Hz when the marker is present.
    const f = feel && feel.__normalized ? feel : HP.normalizeFeel(feel);
    const state = fs || {};
    const now = performance.now();
    const dt = clamp((Number(dtMs) || now - (state.last || now) || 16.7) / 1000, 0.001, 0.05);
    state.last = now;
    state.now = now;
    state.sticks = state.sticks || {};
    state.buttons = state.buttons || {};
    state.triggers = state.triggers || {};

    const left = shapeStick(view.sticks.left, f, 'left', state, dt);
    const right = shapeStick(view.sticks.right, f, 'right', state, dt);
    const buttons = shapeButtons(view.buttons, f, state, dt);

    if (state.dpad && (state.dpad.x || state.dpad.y)) {
      left.x = clamp(left.x + state.dpad.x, -1, 1);
      left.y = clamp(left.y + state.dpad.y, -1, 1);
      left.mag = Math.min(1, hypot(left.x, left.y));
    }

    const meta = metaFor(f, buttons);
    return {
      buttons,
      sticks: {
        left: Object.assign({}, left, { mag: Math.min(1, hypot(left.x, left.y)) }),
        right: Object.assign({}, right, { mag: Math.min(1, hypot(right.x, right.y)) })
      },
      axes: [left.x, left.y, right.x, right.y],
      meta
    };
  };

  /* Stateless response curve for the feel graph and previews. */
  HP.feelCurveFrom = function (f, n, side) {
    const x = side === 'y' ? 0 : n;
    const y = side === 'y' ? n : 0;
    const st = { init: false, lastMag: 0, flick: 0 };
    const base = response(x, y, f, st, 1 / 60);
    return Math.min(1, hypot(base.x, base.y) * clamp(num(f, 'master', 1), 0, 1.5));
  };

  HP.feelCurve = function (feel, n, side) {
    return HP.feelCurveFrom(HP.normalizeFeel(feel), n, side);
  };

  HP.feelMetaDefaults = function () {
    return metaFor(HP.defaultFeel());
  };
})();
