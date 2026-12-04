/* ============================================================
   HyperPad — pad geometry, labels, shaping math
   ============================================================ */

(function () {
  'use strict';

  const HP = (window.HP = window.HP || {});

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  const PS_LABELS = {
    0: '✕', 1: '○', 2: '□', 3: '△',
    4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2',
    8: 'SHARE', 9: 'OPTIONS', 10: 'L3', 11: 'R3',
    12: 'D-UP', 13: 'D-DOWN', 14: 'D-LEFT', 15: 'D-RIGHT',
    16: 'PS', 17: 'TOUCH'
  };

  const XBOX_LABELS = {
    0: 'A', 1: 'B', 2: 'X', 3: 'Y',
    4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT',
    8: 'VIEW', 9: 'MENU', 10: 'L3', 11: 'R3',
    12: 'D-UP', 13: 'D-DOWN', 14: 'D-LEFT', 15: 'D-RIGHT',
    16: 'GUIDE', 17: 'SHARE'
  };

  const GENERIC_LABELS = {};
  for (let i = 0; i < 18; i++) GENERIC_LABELS[i] = `B${i}`;

  const FACE_COLORS = {
    playstation: { 0: '#60a5fa', 1: '#fb7185', 2: '#f472b6', 3: '#34d399' },
    xbox: { 0: '#34d399', 1: '#fb7185', 2: '#60a5fa', 3: '#fbbf24' },
    generic: { 0: '#34d399', 1: '#fb7185', 2: '#60a5fa', 3: '#fbbf24' }
  };

  const GEOMETRY = {
    playstation: {
      sticks: { left: { x: 312, y: 282 }, right: { x: 508, y: 282 } },
      dpad: { x: 255, y: 190 },
      face: { x: 565, y: 190 },
      guide: { x: 410, y: 205 },
      view: { x: 360, y: 200 },
      menu: { x: 460, y: 200 },
      brand: { x: 410, y: 248 },
      touchpad: true
    },
    xbox: {
      sticks: { left: { x: 285, y: 185 }, right: { x: 535, y: 295 } },
      dpad: { x: 285, y: 295 },
      face: { x: 535, y: 185 },
      guide: { x: 410, y: 145 },
      view: { x: 378, y: 208 },
      menu: { x: 442, y: 208 },
      brand: { x: 410, y: 270 },
      touchpad: false
    }
  };

  const BODY_PATH =
    'M 410 96 C 300 96 250 108 205 140 C 150 178 118 260 118 340 ' +
    'C 118 415 148 462 196 464 C 244 466 268 424 284 386 ' +
    'C 300 348 330 330 410 330 C 490 330 520 348 536 386 ' +
    'C 552 424 576 466 624 464 C 672 462 702 415 702 340 ' +
    'C 702 260 670 178 615 140 C 570 108 520 96 410 96 Z';

  HP.clamp = clamp;

  HP.detect = function (gamepad) {
    if (!gamepad) return 'xbox';
    const id = (gamepad.id || '').toLowerCase();
    if (id.includes('dualsense') || id.includes('0ce6') || id.includes('0df2') || id.includes('ps5')) return 'playstation';
    if (
      id.includes('dualshock') || id.includes('sony') || id.includes('054c') ||
      id.includes('ps4') || id.includes('playstation') || id.includes('wireless controller')
    ) {
      return 'playstation';
    }
    if (id.includes('xbox') || id.includes('xinput') || id.includes('045e') || id.includes('microsoft')) return 'xbox';
    return 'xbox';
  };

  HP.typeLabel = function (type, gamepad) {
    if (gamepad && gamepad.demo) return 'HyperPad Virtual (demo)';
    const id = (gamepad && gamepad.id ? gamepad.id : '').toLowerCase();
    if (type === 'playstation') {
      if (id.includes('dualsense') || id.includes('0ce6') || id.includes('0df2') || id.includes('ps5')) {
        return id.includes('edge') || id.includes('0df2') ? 'DualSense Edge' : 'DualSense (PS5)';
      }
      return 'DualShock (PS4)';
    }
    if (id.includes('xbox')) {
      if (id.includes('elite')) return 'Xbox Elite';
      if (id.includes('series')) return 'Xbox Series';
      if (id.includes('one')) return 'Xbox One';
      return 'Xbox Controller';
    }
    return 'Standard gamepad';
  };

  HP.labels = { playstation: PS_LABELS, xbox: XBOX_LABELS, generic: GENERIC_LABELS };

  HP.buttonList = function (type) {
    const set = HP.labels[type] || XBOX_LABELS;
    const out = [];
    for (let i = 0; i < 18; i++) out.push({ index: i, label: set[i] || `B${i}` });
    return out;
  };

  /* ------------------------------------------------------------ */
  /* SVG pad                                                       */
  /* ------------------------------------------------------------ */

  function faceMarkup(geo, labels, type) {
    const colors = FACE_COLORS[type] || FACE_COLORS.xbox;
    const order = [
      { i: 3, dx: 0, dy: -38 },
      { i: 1, dx: 38, dy: 0 },
      { i: 0, dx: 0, dy: 38 },
      { i: 2, dx: -38, dy: 0 }
    ];
    return order
      .map(
        (f) => `<g class="pbtn face" data-b="${f.i}" style="--btn:${colors[f.i]}"
          transform="translate(${geo.face.x + f.dx} ${geo.face.y + f.dy})">
          <circle class="face-halo" r="28"></circle>
          <circle class="face-plate" r="19"></circle>
          <circle class="face-inner" r="14.5"></circle>
          <text class="face-text">${labels[f.i]}</text>
        </g>`
      )
      .join('');
  }

  function dpadMarkup(geo) {
    const x = geo.dpad.x;
    const y = geo.dpad.y;
    const arms = [
      { i: 12, x: -15, y: -42, w: 30, h: 36, rx: 8 },
      { i: 13, x: -15, y: 6, w: 30, h: 36, rx: 8 },
      { i: 14, x: -42, y: -15, w: 36, h: 30, rx: 8 },
      { i: 15, x: 6, y: -15, w: 36, h: 30, rx: 8 }
    ];
    return `<g transform="translate(${x} ${y})">
      ${arms
        .map(
          (a) => `<rect class="dpad-arm pbtn" data-b="${a.i}" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" rx="${a.rx}"></rect>`
        )
        .join('')}
      <circle r="9" fill="#080a11" stroke="rgba(255,255,255,0.1)"></circle>
    </g>`;
  }

  function stickMarkup(label, pos, idx) {
    return `<g class="stick-group" data-stick="${label}" data-tip="${label === 'left' ? 'Left stick' : 'Right stick'}" transform="translate(${pos.x} ${pos.y})">
      <circle class="stick-aura" r="55"></circle>
      <circle class="stick-well" r="46"></circle>
      <path class="stick-ticks" d="M0 -43v5M0 43v-5M-43 0h5M43 0h-5"></path>
      <circle class="stick-notch" cx="0" cy="-39" r="2.4"></circle>
      <circle class="stick-ring outer" r="43"></circle>
      <circle class="stick-ring" r="37"></circle>
      <polyline class="stick-trail" points=""></polyline>
      <g class="stick-move">
        <circle class="stick-cap" r="29"></circle>
        <circle class="stick-cap-top" r="19"></circle>
        <circle class="stick-dot" r="3.2"></circle>
      </g>
      <circle class="stick-press" data-press="${idx}" r="46"></circle>
      <text class="label-text" y="63">${label === 'left' ? 'L3' : 'R3'}</text>
    </g>`;
  }

  function triggerMarkup(label, cx, idx, angle) {
    const x = cx - 46;
    const y = 74;
    return `<g class="trig pbtn" data-b="${idx}" transform="rotate(${angle} ${cx} 100)">
      <defs>
        <clipPath id="trigClip${idx}">
          <rect x="${x}" y="${y}" width="92" height="28" rx="14"></rect>
        </clipPath>
      </defs>
      <rect class="trig-bg" x="${x}" y="${y}" width="92" height="28" rx="14"></rect>
      <rect class="trig-fill" data-trig="${idx}" data-maxw="92" x="${x}" y="${y}" width="0" height="28" clip-path="url(#trigClip${idx})"></rect>
      <text class="trig-text" x="${cx}" y="${y + 14.5}">${label}</text>
    </g>`;
  }

  function bumperMarkup(label, cx, idx, angle) {
    return `<g class="pbtn bumper-group" data-b="${idx}" transform="rotate(${angle} ${cx} 124)">
      <rect class="bumper" x="${cx - 63}" y="108" width="126" height="32" rx="16"></rect>
      <text class="bumper-label" x="${cx}" y="127">${label}</text>
    </g>`;
  }

  HP.buildPad = function (host, type) {
    const geo = GEOMETRY[type] || GEOMETRY.xbox;
    const labels = HP.labels[type] || XBOX_LABELS;

    const small = geo.touchpad
      ? `
      <rect class="touchpad" x="336" y="112" width="148" height="58" rx="18"></rect>
      <line class="touchpad-line" x1="410" y1="116" x2="410" y2="166"></line>
      <g class="pbtn" data-nav="dualsense" data-tip="Lightbar">
        <ellipse class="pad-lightglow" cx="410" cy="178" rx="86" ry="16"></ellipse>
        <rect class="pad-lightstrip" x="348" y="174" width="124" height="6" rx="3"></rect>
      </g>
      <g class="pad-leds">
        <circle data-led="0" cx="386" cy="187" r="2.6"></circle>
        <circle data-led="1" cx="398" cy="187" r="2.6"></circle>
        <circle data-led="2" cx="410" cy="187" r="2.6"></circle>
        <circle data-led="3" cx="422" cy="187" r="2.6"></circle>
        <circle data-led="4" cx="434" cy="187" r="2.6"></circle>
      </g>
      <circle class="pad-mic" data-mic cx="374" cy="205" r="2.4"></circle>
      <g class="pbtn accent-btn" data-b="17">
        <rect class="touch-hit" x="336" y="112" width="148" height="58" rx="18"></rect>
      </g>
      <g class="pbtn" data-b="8" transform="translate(${geo.view.x} ${geo.view.y})">
        <circle class="face-plate" r="11"></circle>
        <path class="pad-glyph" d="M-4 -3h8M-4 0h8M-4 3h5"></path>
      </g>
      <g class="pbtn" data-b="9" transform="translate(${geo.menu.x} ${geo.menu.y})">
        <circle class="face-plate" r="11"></circle>
        <path class="pad-glyph" d="M-4 -3h8M-4 0h8M-4 3h8"></path>
      </g>
      <g class="pbtn" data-b="16" transform="translate(${geo.guide.x} ${geo.guide.y})">
        <circle class="face-plate" r="14"></circle>
        <text class="face-text" style="font-size:7px;letter-spacing:.08em">PS</text>
      </g>`
      : `
      <ellipse class="pad-lightglow" cx="410" cy="120" rx="74" ry="13"></ellipse>
      <rect class="pad-lightstrip pbtn" data-nav="dualsense" data-tip="Lightbar" x="358" y="116" width="104" height="5" rx="2.5"></rect>
      <g class="pbtn accent-btn" data-b="16" transform="translate(${geo.guide.x} ${geo.guide.y})">
        <circle class="face-plate" r="15"></circle>
        <path class="pad-glyph" d="M0 -7v8M-5 -4a7 7 0 1 0 10 0"></path>
      </g>
      <g class="pbtn" data-b="8" transform="translate(${geo.view.x} ${geo.view.y})">
        <circle class="face-plate" r="10"></circle>
        <path class="pad-glyph" d="M-3.5 -3h7M-3.5 0h7M-3.5 3h4"></path>
      </g>
      <g class="pbtn" data-b="9" transform="translate(${geo.menu.x} ${geo.menu.y})">
        <circle class="face-plate" r="10"></circle>
        <path class="pad-glyph" d="M-3.5 -3h7M-3.5 0h7M-3.5 3h7"></path>
      </g>`;

    const svg = `
<svg class="pad-svg" viewBox="0 0 820 530" role="img" aria-label="Controller">
  <defs>
    <linearGradient id="padBody" x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0" stop-color="#313c54"></stop>
      <stop offset="0.38" stop-color="#192030"></stop>
      <stop offset="1" stop-color="#090c14"></stop>
    </linearGradient>
    <radialGradient id="padSheen" cx="0.5" cy="0.02" r="0.78">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.16"></stop>
      <stop offset="0.55" stop-color="#ffffff" stop-opacity="0.03"></stop>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"></stop>
    </radialGradient>
    <radialGradient id="capGrad" cx="0.38" cy="0.28" r="0.85">
      <stop offset="0" stop-color="#38435b"></stop>
      <stop offset="1" stop-color="#090c13"></stop>
    </radialGradient>
    <linearGradient id="trigGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" class="stop-a"></stop>
      <stop offset="1" class="stop-b"></stop>
    </linearGradient>
    <linearGradient id="stripGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" class="stop-a"></stop>
      <stop offset="0.5" class="stop-b"></stop>
      <stop offset="1" class="stop-a"></stop>
    </linearGradient>
    <linearGradient id="padRim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" class="stop-a"></stop>
      <stop offset="0.48" class="stop-b"></stop>
      <stop offset="1" class="stop-c"></stop>
    </linearGradient>
    <linearGradient id="padIris" x1="0" y1="0" x2="0.75" y2="1">
      <stop offset="0" class="stop-a" stop-opacity="0.32"></stop>
      <stop offset="0.38" class="stop-b" stop-opacity="0.1"></stop>
      <stop offset="0.7" class="stop-a" stop-opacity="0.04"></stop>
      <stop offset="1" class="stop-c" stop-opacity="0.24"></stop>
    </linearGradient>
    <radialGradient id="holoAura" cx="0.5" cy="0.5" r="0.55">
      <stop offset="0" class="stop-a" stop-opacity="0.18"></stop>
      <stop offset="0.55" class="stop-b" stop-opacity="0.07"></stop>
      <stop offset="1" class="stop-a" stop-opacity="0"></stop>
    </radialGradient>
    <radialGradient id="holoFade" cx="0.5" cy="0.5" r="0.62">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.9"></stop>
      <stop offset="0.68" stop-color="#ffffff" stop-opacity="0.22"></stop>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"></stop>
    </radialGradient>
    <linearGradient id="holoScan" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" class="scan-stop" stop-opacity="0"></stop>
      <stop offset="0.5" class="scan-stop" stop-opacity="0.26"></stop>
      <stop offset="1" class="scan-stop" stop-opacity="0"></stop>
    </linearGradient>
    <pattern id="holoGrid" width="34" height="34" patternUnits="userSpaceOnUse">
      <path class="holo-grid-line" d="M34 0H0V34"></path>
    </pattern>
    <mask id="holoMask">
      <rect x="0" y="0" width="820" height="530" fill="url(#holoFade)"></rect>
    </mask>
  </defs>

  <g class="holo-field" mask="url(#holoMask)" aria-hidden="true">
    <rect class="holo-grid-fill" x="118" y="54" width="584" height="428" fill="url(#holoGrid)"></rect>
    <ellipse class="holo-aura" cx="410" cy="278" rx="340" ry="232" fill="url(#holoAura)"></ellipse>
    <ellipse class="holo-ring ring-a" cx="410" cy="278" rx="315" ry="207"></ellipse>
    <ellipse class="holo-ring ring-b" cx="410" cy="278" rx="272" ry="178"></ellipse>
    <ellipse class="holo-ring ring-c" cx="410" cy="278" rx="226" ry="146"></ellipse>
    <path class="holo-arc" d="M 148 300 A 280 190 0 0 1 694 232"></path>
    <path class="holo-arc arc-b" d="M 178 360 A 250 166 0 0 0 668 308"></path>
  </g>
  <ellipse class="holo-scan" cx="410" cy="120" rx="258" ry="30" fill="url(#holoScan)" aria-hidden="true"></ellipse>

  <g class="holo-particles" aria-hidden="true">
    <circle class="holo-particle p1" cx="174" cy="148" r="1.8"></circle>
    <circle class="holo-particle p2" cx="672" cy="126" r="2.2"></circle>
    <circle class="holo-particle p3" cx="132" cy="344" r="1.5"></circle>
    <circle class="holo-particle p4" cx="706" cy="356" r="1.6"></circle>
    <circle class="holo-particle p5" cx="248" cy="96" r="1.3"></circle>
    <circle class="holo-particle p6" cx="602" cy="454" r="1.9"></circle>
  </g>

  <g class="holo-corners" aria-hidden="true">
    <path d="M 156 106v-26h26"></path>
    <path d="M 638 80h26v26"></path>
    <path d="M 156 432v26h26"></path>
    <path d="M 638 458h26v-26"></path>
  </g>

  <g class="pad-body">
  <ellipse class="pad-halo outer" cx="410" cy="459" rx="292" ry="30"></ellipse>
  <ellipse class="pad-halo inner" cx="410" cy="459" rx="238" ry="20"></ellipse>
  <ellipse class="glow-under" cx="410" cy="462" rx="270" ry="24"></ellipse>

  <path class="pad-shell" d="${BODY_PATH}"></path>
  <path class="pad-iridescence" d="${BODY_PATH}" fill="url(#padIris)"></path>
  <path class="pad-sheen" d="${BODY_PATH}"></path>
  <path class="pad-edge" d="${BODY_PATH}"></path>
  <path class="pad-rim" d="${BODY_PATH}"></path>
  <path class="pad-rim-hot" d="${BODY_PATH}"></path>

  <rect class="pad-faceplate" x="192" y="122" width="436" height="190" rx="95"></rect>
  <path class="pad-faceplate-glow" d="M 218 250 C 246 144 330 126 410 126 C 490 126 574 144 602 250"></path>
  <path class="pad-seam" d="M 250 352 C 226 392 212 430 226 452"></path>
  <path class="pad-seam" d="M 570 352 C 594 392 608 430 594 452"></path>

  <g class="pad-details" aria-hidden="true">
    <path class="pad-vent" d="M 286 414h32M 286 421h22M 502 414h32M 512 421h22"></path>
    <path class="pad-grip-line" d="M 168 278c-16 30-20 62-12 88M 652 278c16 30 20 62 12 88"></path>
    <circle class="pad-screw" cx="246" cy="396" r="2"></circle>
    <circle class="pad-screw" cx="574" cy="396" r="2"></circle>
  </g>

  <g class="shoulders">
    <rect class="trig-neck" x="264" y="98" width="32" height="18" rx="8"></rect>
    <rect class="trig-neck" x="524" y="98" width="32" height="18" rx="8"></rect>
    ${triggerMarkup('L2', 280, 6, -6)}
    ${triggerMarkup('R2', 540, 7, 6)}
    ${bumperMarkup('L1', 280, 4, -5)}
    ${bumperMarkup('R1', 540, 5, 5)}
  </g>

  ${stickMarkup('left', geo.sticks.left, 10)}
  ${stickMarkup('right', geo.sticks.right, 11)}

  ${dpadMarkup(geo)}
  ${faceMarkup(geo, labels, type)}
  ${small}

  <text class="pad-brand" x="${geo.brand.x}" y="${geo.brand.y}">HYPERPAD</text>
  </g>
</svg>
<div class="pad-empty">
  <div class="ring"></div>
  <h3>Waiting for a controller</h3>
  <p>Plug in a PS5, PS4, Xbox or any standard pad over USB or Bluetooth. Press a button to wake it up.</p>
  <button class="btn subtle" data-demo>Launch demo pad</button>
</div>`;

    host.innerHTML = svg + '<div class="pad-tip" data-padtip></div>';
    host.classList.add('is-empty');

    const refs = { buttons: {}, trigFill: {}, sticks: {}, press: {} };

    host.querySelectorAll('[data-b]').forEach((el) => {
      refs.buttons[Number(el.dataset.b)] = el;
    });
    host.querySelectorAll('[data-trig]').forEach((el) => {
      refs.trigFill[Number(el.dataset.trig)] = el;
    });
    host.querySelectorAll('[data-stick]').forEach((el) => {
      refs.sticks[el.dataset.stick] = {
        root: el,
        move: el.querySelector('.stick-move'),
        cap: el.querySelector('.stick-cap'),
        line: el.querySelector('.stick-trail'),
        trail: []
      };
    });
    host.querySelectorAll('[data-press]').forEach((el) => {
      refs.press[Number(el.dataset.press)] = el;
    });

    host.__refs = refs;
    return refs;
  };

  HP.updatePad = function (host, view) {
    const refs = host.__refs;
    if (!refs) return;

    for (let i = 0; i < 18; i++) {
      const el = refs.buttons[i];
      if (!el) continue;
      const on = !!(view.buttons[i] && view.buttons[i].pressed);
      el.classList.toggle('pressed', on);
    }

    for (const side of ['left', 'right']) {
      const stick = refs.sticks[side];
      if (!stick) continue;
      const v = view.sticks[side];
      const dx = clamp(v.x, -1, 1) * 16;
      const dy = clamp(v.y, -1, 1) * 16;
      stick.move.setAttribute('transform', `translate(${dx.toFixed(2)} ${dy.toFixed(2)})`);
      stick.root.classList.toggle('active', Math.hypot(v.x, v.y) > 0.08);

      const trailLimit = Math.max(2, Math.min(18, (view.meta && view.meta.trail) || 18));
      while (stick.trail.length > trailLimit) stick.trail.shift();
      const last = stick.trail[stick.trail.length - 1];
      if (!last || Math.hypot(dx - last[0], dy - last[1]) > 0.45) {
        stick.trail.push([dx, dy]);
        while (stick.trail.length > trailLimit) stick.trail.shift();
        if (stick.line) {
          stick.line.setAttribute(
            'points',
            stick.trail.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
          );
        }
      }
    }

    for (const side of [6, 7]) {
      const fill = refs.trigFill[side];
      if (!fill) continue;
      const val = view.buttons[side] ? clamp(view.buttons[side].value, 0, 1) : 0;
      const maxw = Number(fill.dataset.maxw) || 92;
      fill.setAttribute('width', (val * maxw).toFixed(1));
      const group = refs.buttons[side];
      if (group) group.classList.toggle('pressed', val > 0.15);
    }

    [10, 11].forEach((idx) => {
      const ring = refs.press[idx];
      if (!ring) return;
      ring.classList.toggle('on', !!(view.buttons[idx] && view.buttons[idx].pressed));
    });
  };

  const TIPS = {
    playstation: [
      'Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2',
      'Create', 'Options', 'L3 click', 'R3 click',
      'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'PS button', 'Touchpad'
    ],
    xbox: [
      'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT',
      'View', 'Menu', 'L3 click', 'R3 click',
      'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Xbox button', 'Share'
    ]
  };

  HP.tipFor = function (type, index) {
    const set = TIPS[type] || TIPS.xbox;
    return set[index] || `Button ${index}`;
  };

  /** Paint the live pad preview: lightbar colour, player LEDs, mic LED. */
  HP.paintPad = function (host, opts) {
    if (!host) return;
    const o = opts || {};
    if (o.color) host.style.setProperty('--lb-color', o.color);
    if (typeof o.leds === 'number') {
      host.querySelectorAll('[data-led]').forEach((el) => {
        el.classList.toggle('on', !!((o.leds >> Number(el.dataset.led)) & 1));
      });
    }
    if (typeof o.mic === 'boolean') {
      const mic = host.querySelector('[data-mic]');
      if (mic) mic.classList.toggle('on', o.mic);
    }
  };

  /* ------------------------------------------------------------ */
  /* Shaping                                                       */
  /* ------------------------------------------------------------ */

  HP.PRESETS = {
    linear: { name: 'Linear', deadzone: 0.05, exponent: 1.0, sensitivity: 1.0 },
    classic: { name: 'Classic', deadzone: 0.08, exponent: 1.25, sensitivity: 1.05 },
    precision: { name: 'Precision', deadzone: 0.1, exponent: 2.1, sensitivity: 1.12 },
    fast: { name: 'Fast', deadzone: 0.04, exponent: 0.7, sensitivity: 1.0 },
    dynamic: { name: 'Dynamic', deadzone: 0.07, exponent: 1.6, sensitivity: 1.18 }
  };

  /* Damped centre zones for controller aim: tiny corrections stay tiny,
     while full deflection keeps its normal speed. */
  HP.AIM_PRESETS = {
    off: { name: 'Off', zone: 0, damping: 0 },
    flick: { name: 'Flick', zone: 0.14, damping: 0.22 },
    balanced: { name: 'Balanced', zone: 0.24, damping: 0.38 },
    micro: { name: 'Micro', zone: 0.34, damping: 0.55 }
  };

  HP.defaultStick = function () {
    return {
      deadzone: 0.08,
      exponent: 1.25,
      sensitivity: 1.05,
      invertX: false,
      invertY: false,
      precisionZone: 0,
      precisionDamping: 0.45
    };
  };

  HP.defaultTuning = function () {
    return { enabled: true, preset: 'classic', left: HP.defaultStick(), right: HP.defaultStick() };
  };

  /** Map a normalised (post-deadzone) stick input to output magnitude. */
  HP.shapeMag = function (norm, cfg) {
    const n = clamp(norm, 0, 1);
    if (!cfg) return n;
    let out = clamp(Math.pow(n, cfg.exponent) * cfg.sensitivity, 0, 1);
    const zone = clamp(Number(cfg.precisionZone) || 0, 0, 0.9);
    const damp = clamp(Number(cfg.precisionDamping) || 0, 0, 0.9);
    if (zone > 0.001 && damp > 0.001 && out < zone) {
      out = clamp(out * (1 - damp * (1 - out / zone)), 0, 1);
    }
    return out;
  };

  HP.shapeStick = function (x, y, cfg) {
    if (!cfg) return { x: x, y: y, mag: Math.hypot(x, y), rawMag: Math.hypot(x, y) };
    const sx = cfg.invertX ? -x : x;
    const sy = cfg.invertY ? -y : y;

    const rawMag = Math.hypot(sx, sy);
    const dz = clamp(cfg.deadzone, 0, 0.7);
    if (rawMag <= dz) return { x: 0, y: 0, mag: 0, rawMag };

    const norm = clamp((rawMag - dz) / (1 - dz), 0, 1);
    const shaped = HP.shapeMag(norm, cfg);
    const scale = shaped / rawMag;

    return { x: clamp(sx * scale, -1, 1), y: clamp(sy * scale, -1, 1), mag: shaped, rawMag };
  };

  HP.emptyView = function () {
    return {
      buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })),
      sticks: { left: { x: 0, y: 0, mag: 0 }, right: { x: 0, y: 0, mag: 0 } },
      axes: [0, 0, 0, 0]
    };
  };

  HP.fmt = function (n, digits) {
    const d = digits == null ? 2 : digits;
    const v = Number(n) || 0;
    return (v >= 0 ? '+' : '') + v.toFixed(d);
  };
})();
