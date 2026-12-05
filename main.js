'use strict';

const { app, BrowserWindow, ipcMain, session, Menu, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const SMOKE = process.argv.includes('--smoke');
const BOOT_DEBUG = process.argv.includes('--boot-debug');
const BOOT_T0 = Date.now();

function bootLog(message) {
  if (BOOT_DEBUG) console.log(`[boot +${((Date.now() - BOOT_T0) / 1000).toFixed(2)}s] ${message}`);
}

let mainWindow = null;
let overlayWindow = null;
let overlayConfig = null;

let splashWindow = null;
let splashShownAt = 0;
let splashReady = false;
let mainReady = false;
let bootDone = false;
let lastBootStep = null;
let revealTimer = null;
let bootFailsafe = null;

app.setAppUserModelId('com.hyperpad.studio');

/* ------------------------------------------------------------------ */
/* WebHID wiring                                                       */
/* ------------------------------------------------------------------ */

function configureHID() {
  const ses = session.defaultSession;

  // HyperPad only ever asks for HID access, and only to light up a pad.
  ses.setPermissionCheckHandler((_wc, permission) => permission === 'hid');
  ses.setDevicePermissionHandler((details) => details.deviceType === 'hid');

  ses.on('select-hid-device', (event, details, callback) => {
    event.preventDefault();
    const list = details.deviceList || [];
    const sony = list.find((d) => d.vendorId === 0x054c);
    callback(sony ? sony.deviceId : (list[0] ? list[0].deviceId : ''));
  });
}

/* ------------------------------------------------------------------ */
/* Windows                                                             */
/* ------------------------------------------------------------------ */

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1180,
    minHeight: 740,
    frame: false,
    show: false,
    backgroundColor: '#05060c',
    title: 'HyperPad',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });

  win.loadFile(path.join(__dirname, 'src', 'index.html'));

  win.once('ready-to-show', () => {
    mainReady = true;
    bootLog('main ready-to-show');
    if (SMOKE) {
      win.maximize();
      win.show();
      win.focus();
      win.moveTop();
      win.setAlwaysOnTop(true, 'screen-saver');
      return;
    }
    if (bootDone && splashReady) maybeReveal(180);
  });

  win.on('maximize', () => win.webContents.send('window:maximized', true));
  win.on('unmaximize', () => win.webContents.send('window:maximized', false));
  win.on('minimize', () => win.webContents.send('window:minimized', true));
  win.on('restore', () => win.webContents.send('window:minimized', false));
  win.on('show', () => win.webContents.send('window:minimized', false));

  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level >= 2) {
      console.error(`[renderer] ${message} (${sourceId}:${line})`);
    }
  });

  win.on('closed', () => {
    mainWindow = null;
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
    if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.close();
  });

  return win;
}

function createSplash() {
  splashWindow = new BrowserWindow({
    width: 820,
    height: 560,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    maximizable: false,
    minimizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    center: true,
    backgroundColor: '#00000000',
    title: 'HyperPad',
    webPreferences: {
      preload: path.join(__dirname, 'preload-splash.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  splashWindow.loadFile(path.join(__dirname, 'src', 'splash.html'));

  splashWindow.webContents.on('did-finish-load', () => {
    bootLog('splash did-finish-load');
    if (lastBootStep && splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.webContents.send('boot:step', lastBootStep);
    }
  });

  splashWindow.once('ready-to-show', () => {
    if (!splashWindow || splashWindow.isDestroyed()) return;
    splashShownAt = Date.now();
    bootLog('splash shown');
    splashWindow.show();
    splashWindow.focus();
  });

  splashWindow.on('closed', () => {
    splashWindow = null;
  });
}

function maybeReveal(delay) {
  if (!mainWindow || mainWindow.isDestroyed() || !mainReady) return;
  if (!SMOKE && (!bootDone || !splashReady)) return;

  const since = splashShownAt ? Date.now() - splashShownAt : 1200;
  const minimum = Math.max(0, 900 - since);
  const wait = Math.max(delay == null ? 320 : delay, minimum);
  bootLog(`maybeReveal ready=${mainReady} boot=${bootDone} splash=${splashReady} wait=${wait}`);

  clearTimeout(revealTimer);
  revealTimer = setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;

    const splash = splashWindow;
    if (splash && !splash.isDestroyed()) {
      try {
        splash.webContents.send('boot:fadeout');
      } catch (_) {
        /* splash already gone */
      }
      setTimeout(() => {
        if (splash && !splash.isDestroyed()) splash.close();
      }, 230);
    }
    splashWindow = null;
    clearTimeout(bootFailsafe);

    bootLog('revealing main window');
    mainWindow.show();
    mainWindow.focus();
  }, wait);
}

function overlayBounds(scale, position) {
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.round(600 * scale);
  const height = Math.round(196 * scale);
  const margin = 28;
  const pos = position || 'br';
  let x = area.x + area.width - width - margin;
  let y = area.y + area.height - height - margin;
  if (pos === 'bl' || pos === 'tl') x = area.x + margin;
  if (pos === 'tr' || pos === 'tl') y = area.y + margin;
  return { x, y, width, height };
}

function createOverlay() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.showInactive();
    return overlayWindow;
  }

  const scale = overlayConfig && overlayConfig.scale ? overlayConfig.scale : 1;
  const bounds = overlayBounds(scale, overlayConfig && overlayConfig.position);

  overlayWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    show: false,
    backgroundColor: '#00000000',
    title: 'HyperPad Input Overlay',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });

  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWindow.loadFile(path.join(__dirname, 'src', 'overlay.html'));

  overlayWindow.once('ready-to-show', () => {
    overlayWindow.showInactive();
    pushOverlayConfig();
  });

  overlayWindow.on('closed', () => {
    overlayWindow = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('overlay:state', false);
    }
  });

  return overlayWindow;
}

function pushOverlayConfig() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('overlay:config', overlayConfig);
  }
}

/* ------------------------------------------------------------------ */
/* IPC                                                                 */
/* ------------------------------------------------------------------ */

function registerIPC() {
  // Main-process ticker drives the lightbar animation. It always sends while
  // a loop is active because Chromium throttles rAF/timers in hidden or
  // occluded renderers, not just in minimised windows. The renderer ignores
  // ticks it does not need.
  let lightTicker = null;

  ipcMain.on('boot:step', (_event, step) => {
    bootLog(`step ${step && step.pct} ${step && step.label ? '- ' + step.label : ''}`);
    lastBootStep = step;
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.webContents.send('boot:step', step);
    }
  });

  ipcMain.on('splash:ready', () => {
    bootLog('splash ready');
    splashReady = true;
    maybeReveal(240);
  });

  ipcMain.on('boot:done', () => {
    bootLog('boot done');
    bootDone = true;
    maybeReveal(260);
  });

  ipcMain.on('splash:skip', () => {
    bootDone = true;
    splashReady = true;
    splashShownAt = Date.now() - 4000;
    maybeReveal(0);
  });

  ipcMain.handle('window:minimize', () => {
    if (mainWindow) mainWindow.minimize();
  });

  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return mainWindow.isMaximized();
  });

  ipcMain.handle('window:close', () => {
    if (mainWindow) mainWindow.close();
  });

  ipcMain.handle('light:setTicker', (_event, on) => {
    if (lightTicker) {
      clearInterval(lightTicker);
      lightTicker = null;
    }
    if (on && mainWindow && !mainWindow.isDestroyed()) {
      lightTicker = setInterval(() => {
        if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
        mainWindow.webContents.send('light:tick');
      }, 40);
    }
    return !!lightTicker;
  });

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform
  }));

  ipcMain.handle('overlay:setConfig', (_event, config) => {
    overlayConfig = config;
    pushOverlayConfig();
    if (overlayWindow && !overlayWindow.isDestroyed() && config && config.scale) {
      overlayWindow.setBounds(overlayBounds(config.scale, config.position));
    }
    return true;
  });

  ipcMain.handle('overlay:toggle', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.close();
      return false;
    }
    createOverlay();
    return true;
  });

  ipcMain.handle('overlay:resize', (_event, scale) => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.setBounds(overlayBounds(scale));
    }
    return true;
  });
}

/* ------------------------------------------------------------------ */
/* Smoke test (used during development to verify the UI renders)       */
/* ------------------------------------------------------------------ */

async function runSmoke(win) {
  const outDir = path.join(__dirname, 'smoke');
  fs.mkdirSync(outDir, { recursive: true });

  const errors = [];

  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level >= 2) errors.push(`${message} (${sourceId}:${line})`);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    errors.push('render-process-gone ' + JSON.stringify(details));
  });

  let storageSnapshot = null;

  try {
    await new Promise((resolve) => setTimeout(resolve, 2200));

    // Smoke drives real UI controls, so preserve every local store and put it
    // back before the app window is closed.
    storageSnapshot = await win.webContents.executeJavaScript(`JSON.stringify(localStorage)`);

    const tabs = ['live', 'lab', 'tuning', 'remap', 'macros', 'dualsense', 'feel'];
    for (const tab of tabs) {
      await win.webContents.executeJavaScript(
        `(() => { const b = document.querySelector('[data-tab="${tab}"]'); if (b) b.click(); return !!b; })()`
      );
      await new Promise((resolve) => setTimeout(resolve, 700));
      const image = await win.webContents.capturePage();
      fs.writeFileSync(path.join(outDir, `${tab}.png`), image.toPNG());
    }

    // New 1.3.0 cards live below the fold: capture them scrolled into view.
    await win.webContents.executeJavaScript(
      `(() => { const b = document.querySelector('[data-tab="lab"]'); if (b) b.click(); const c = document.getElementById('content'); if (c) c.scrollTop = c.scrollHeight; return true; })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 650));
    const labBottom = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, 'lab-bottom.png'), labBottom.toPNG());

    await win.webContents.executeJavaScript(
      `(() => { const b = document.querySelector('[data-tab="dualsense"]'); if (b) b.click(); const c = document.getElementById('content'); if (c) c.scrollTop = c.scrollHeight; return true; })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 650));
    const trigLabShot = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, 'triglab.png'), trigLabShot.toPNG());

    // Command palette overlay.
    await win.webContents.executeJavaScript(
      `(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); return true; })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 520));
    const paletteImage = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, 'palette.png'), paletteImage.toPNG());
    await win.webContents.executeJavaScript(
      `(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 260));

    // Capture the live surface with the real pad, then again with the demo pad.
    await win.webContents.executeJavaScript(
      `(() => { const b = document.querySelector('[data-tab="live"]'); if (b) b.click(); return true; })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 700));
    const realImage = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, 'live-real.png'), realImage.toPNG());

    await win.webContents.executeJavaScript(`(() => { const b = document.getElementById('demoBtn'); if (b) b.click(); return true; })()`);
    await new Promise((resolve) => setTimeout(resolve, 700));
    await win.webContents.executeJavaScript(
      `(() => { document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true })); return true; })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 500));
    const demoImage = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, 'live-demo.png'), demoImage.toPNG());
    await win.webContents.executeJavaScript(
      `(() => { document.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true })); return true; })()`
    );

    // Open the HID link and exercise each output report family.
    const hidProbe = await win.webContents.executeJavaScript(
      `(async () => {
        const steps = [];
        const run = async (name, fn) => {
          try { await fn(); steps.push({ step: name, ok: true }); }
          catch (err) { steps.push({ step: name, ok: false, error: String((err && err.message) || err) }); }
        };
        if (!window.HP || !HP.hid || !HP.hid.supported) return { supported: false, steps };
        let info = null;
        try {
          info = await HP.hid.connect();
        } catch (err) {
          return { supported: true, error: String((err && err.name ? err.name + ': ' : '') + (err && err.message ? err.message : err)), steps };
        }
        await run('lightbar', () => HP.hid.setLight([34, 211, 238], 2));
        await run('playerLeds', () => HP.hid.setPlayerLeds(31));
        await run('triggerFeedback', () => HP.hid.setTrigger('right', 'feedback', { start: 3, strength: 4 }));
        await run('triggerOff', () => HP.hid.setTrigger('right', 'off'));
        await run('disconnect', () => HP.hid.disconnect());
        return { supported: true, info, steps };
      })()`,
      true
    );

    // Verify the transparent input overlay renders.
    createOverlay();
    await new Promise((resolve) => setTimeout(resolve, 1400));
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      const overlayImage = await overlayWindow.webContents.capturePage();
      fs.writeFileSync(path.join(outDir, 'overlay.png'), overlayImage.toPNG());
      await overlayWindow.webContents.executeJavaScript(`(() => {
        const buttons = Array.from({ length: 18 }, (_, i) => ({
          pressed: [0, 4, 7, 9, 12, 15].includes(i),
          value: i === 7 ? 0.72 : i === 6 ? 0.28 : 0
        }));
        const fake = {
          id: 'HyperPad Virtual Controller (DEMO)',
          index: 0,
          connected: true,
          mapping: 'standard',
          axes: [0.64, -0.42, -0.25, 0.78],
          buttons,
          timestamp: performance.now()
        };
        navigator.getGamepads = () => [fake];
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 450));
      const overlayActive = await overlayWindow.webContents.capturePage();
      fs.writeFileSync(path.join(outDir, 'overlay-active.png'), overlayActive.toPNG());

      const scaleProbes = [];
      for (const [file, scale] of [['overlay-s.png', 0.8], ['overlay-l.png', 1.25]]) {
        overlayWindow.setBounds(overlayBounds(scale, 'br'));
        const scaleProbe = await overlayWindow.webContents.executeJavaScript(
          `(() => {
            const ov = document.getElementById('ov');
            ov.style.transform = 'scale(${scale})';
            ov.classList.toggle('compact', ${scale <= 0.8});
            const r = ov.getBoundingClientRect();
            return { inner: [innerWidth, innerHeight], dpr: devicePixelRatio, rect: [r.width, r.height], computed: getComputedStyle(ov).transform };
          })()`
        );
        await new Promise((resolve) => setTimeout(resolve, 250));
        const shot = await overlayWindow.webContents.capturePage();
        fs.writeFileSync(path.join(outDir, file), shot.toPNG());
        const size = shot.getSize();
        scaleProbes.push({ file, scale, inner: scaleProbe.inner, dpr: scaleProbe.dpr, rect: scaleProbe.rect, computed: scaleProbe.computed, image: [size.width, size.height] });
      }
      fs.writeFileSync(path.join(outDir, 'overlay-scale-probe.json'), JSON.stringify(scaleProbes, null, 2));
      overlayWindow.close();
    }

    // Macro timeline 2.0: record a short clip, zoom, then seek on the canvas.
    await win.webContents.executeJavaScript(
      `(() => {
        document.querySelector('[data-tab="macros"]').click();
        document.getElementById('macroRec').click();
        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
        return true;
      })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 750));
    await win.webContents.executeJavaScript(
      `(() => {
        document.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
        document.getElementById('macroStop').click();
        document.getElementById('macroZoomIn').click();
        document.getElementById('macroZoomIn').click();
        const c = document.getElementById('macroTimeline');
        const r = c.getBoundingClientRect();
        c.dispatchEvent(new MouseEvent('click', { clientX: r.left + r.width * 0.42, clientY: r.top + r.height / 2, bubbles: true }));
        return true;
      })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 450));
    const macroShot = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, 'macro-clip.png'), macroShot.toPNG());

    const probe = await win.webContents.executeJavaScript(
      `(window.__hpProbe ? window.__hpProbe() : { error: 'no probe' })`
    );

    // Minimised lightbar animation must keep ticking AND writing to HID.
    const lightBefore = await win.webContents.executeJavaScript(
      `(async () => {
        if (window.HP && HP.hid && HP.hid.supported) {
          try { await HP.hid.connect(); } catch (_) { /* optional */ }
        }
        window.__hpLightTest(true, 'rainbow');
        await new Promise((r) => setTimeout(r, 420));
        return { ticks: window.__hpProbe().lbTicks, writes: (window.HP && HP.hid.writes) || 0 };
      })()`,
      true
    );
    win.minimize();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const lightDuring = await win.webContents.executeJavaScript(
      `({ ticks: window.__hpProbe().lbTicks, writes: (window.HP && HP.hid.writes) || 0 })`
    );
    win.restore();
    win.show();
    await new Promise((resolve) => setTimeout(resolve, 400));
    const lightAfter = await win.webContents.executeJavaScript(
      `(async () => {
        window.__hpLightTest(false);
        const out = { ticks: window.__hpProbe().lbTicks, writes: (window.HP && HP.hid.writes) || 0 };
        try { await HP.hid.disconnect(); } catch (_) {}
        return out;
      })()`
    );
    const lightTest = { before: lightBefore, during: lightDuring, after: lightAfter };

    // Marketing gallery: neon theme, top of page, live demo pad.
    await win.webContents.executeJavaScript(
      `(() => {
        document.documentElement.dataset.theme = 'neon';
        document.querySelectorAll('#themeSwitch .sw').forEach((b) => b.classList.toggle('active', b.dataset.theme === 'neon'));
        const c = document.getElementById('content');
        if (c) c.scrollTop = 0;
        const live = document.querySelector('[data-tab="live"]');
        if (live) live.click();
        if (!window.__hpProbe().demo) {
          const demo = document.getElementById('demoBtn');
          if (demo) demo.click();
        }
        return true;
      })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 700));
    await win.webContents.executeJavaScript(
      `(() => {
        if (window.__hpProbe().demo) document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
        const c = document.getElementById('content');
        if (c) c.scrollTop = 0;
        return true;
      })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 650));
    const galleryLive = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, 'gallery-live.png'), galleryLive.toPNG());

    // Theme fidelity: the holo scene must follow the selected accent pair.
    await win.webContents.executeJavaScript(
      `(() => { document.documentElement.dataset.theme = 'ember'; return true; })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 380));
    const galleryLiveEmber = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, 'gallery-live-ember.png'), galleryLiveEmber.toPNG());
    await win.webContents.executeJavaScript(
      `(() => { document.documentElement.dataset.theme = 'neon'; return true; })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 120));

    const galleryProbe = await win.webContents.executeJavaScript(`window.__hpProbe()`);
    const faceHitProbe = await win.webContents.executeJavaScript(
      `(() => {
        const nodes = Array.from(document.querySelectorAll('#padHost .pbtn.face'));
        const faces = nodes.map((node) => {
          const plate = node.querySelector('.face-plate');
          const r = plate.getBoundingClientRect();
          return { id: node.dataset.b, x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        const hitFace = (x, y) => {
          const target = document.elementFromPoint(x, y);
          return !!(target && target.closest && target.closest('.pbtn.face'));
        };
        const centers = faces.map((f) => ({ id: f.id, hitFace: hitFace(f.x, f.y) }));
        const gaps = [];
        for (let i = 0; i < faces.length; i++) {
          for (let j = i + 1; j < faces.length; j++) {
            gaps.push({
              pair: faces[i].id + '-' + faces[j].id,
              hitFace: hitFace((faces[i].x + faces[j].x) / 2, (faces[i].y + faces[j].y) / 2)
            });
          }
        }
        return { centers, gaps, safe: centers.every((c) => c.hitFace) && gaps.every((g) => !g.hitFace) };
      })()`
    );
    fs.writeFileSync(path.join(outDir, 'face-hit-probe.json'), JSON.stringify(faceHitProbe, null, 2));
    await win.webContents.executeJavaScript(
      `(() => { document.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true })); return true; })()`
    );

    let feelProbe = null;
    let feelLabProbe = null;
    for (const [tab, file] of [
      ['dualsense', 'gallery-dualsense'],
      ['lab', 'gallery-lab'],
      ['macros', 'gallery-macros'],
      ['feel', 'gallery-feel']
    ]) {
      await win.webContents.executeJavaScript(
        `(() => {
          const b = document.querySelector('[data-tab="${tab}"]');
          if (b) b.click();
          const c = document.getElementById('content');
          if (c) c.scrollTop = 0;
          if ('${tab}' === 'dualsense') {
            const sw = document.querySelector('#lbPresets [data-color="#22d3ee"]');
            if (sw) sw.click();
          }
          if ('${tab}' === 'feel') {
            const sel = document.getElementById('feelPreset');
            if (sel) {
              sel.value = 'precision';
              sel.dispatchEvent(new Event('change', { bubbles: true }));
            }
            const slider = document.querySelector('#feelGrid input[data-fkey="innerDead"]');
            if (slider) {
              slider.value = '0.12';
              slider.dispatchEvent(new Event('input', { bubbles: true }));
            }
          }
          return true;
        })()`
      );
      await new Promise((resolve) => setTimeout(resolve, 800));
      const shot = await win.webContents.capturePage();
      fs.writeFileSync(path.join(outDir, `${file}.png`), shot.toPNG());
      if (tab === 'feel') feelProbe = await win.webContents.executeJavaScript(`window.__hpProbe()`);
    }

    // FEEL LAB 2.0: exercise the signal bench, cross-group search and inspector.
    await win.webContents.executeJavaScript(
      `(() => {
        window.__hpErrors = [];
        window.addEventListener('error', (e) => window.__hpErrors.push(String(e.message) + ' @ ' + String(e.filename) + ':' + String(e.lineno)));
        window.addEventListener('unhandledrejection', (e) => window.__hpErrors.push('rejection ' + String(e.reason)));
        const c = document.getElementById('content');
        const bench = document.getElementById('feelBench');
        if (c && bench) c.scrollTop += bench.getBoundingClientRect().top - c.getBoundingClientRect().top - 10;
        const flick = document.querySelector('#feelBenchPatterns [data-feelpattern="flick"]');
        if (flick) flick.click();
        return true;
      })()`
    );
    // A busy machine can starve the renderer for a moment. Poll for a few real
    // samples instead of assuming one wall-clock delay equals 60 rendered frames.
    let benchResult = null;
    for (let attempt = 0; attempt < 16; attempt++) {
      benchResult = await win.webContents.executeJavaScript(`({ probe: window.__hpProbe(), pageErrors: window.__hpErrors || [] })`);
      if (benchResult.probe.feelBenchHistory >= 3) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    const feelBenchProbe = benchResult.probe;
    for (const pageError of benchResult.pageErrors) errors.push('page ' + pageError);
    if (!feelBenchProbe.feelBenchHistory) errors.push('FEEL bench produced no samples');
    const feelBenchShot = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, 'feel-bench.png'), feelBenchShot.toPNG());

    const feelManualProbe = await win.webContents.executeJavaScript(
      `(async () => {
        const fire = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, {
          bubbles: true, cancelable: true, pointerId: 77, pointerType: 'mouse',
          clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1
        }));
        const stage = document.querySelector('#feelBench [data-bench-stick="left"]');
        const r = stage.getBoundingClientRect();
        fire(stage, 'pointerdown', r.left + r.width * 0.84, r.top + r.height * 0.48);
        const trig = document.querySelector('#feelBench [data-bench-trigger="6"] .fb-trig-track');
        const tr = trig.getBoundingClientRect();
        fire(trig, 'pointerdown', tr.left + tr.width * 0.72, tr.top + tr.height / 2);
        const face = document.querySelector('#feelBench [data-bench-btn="0"]');
        const br = face.getBoundingClientRect();
        fire(face, 'pointerdown', br.left + br.width / 2, br.top + br.height / 2);
        for (let i = 0; i < 16 && !face.classList.contains('raw'); i++) {
          await new Promise((resolve) => setTimeout(resolve, 120));
        }
        const probe = window.__hpProbe();
        const btnRaw = face.classList.contains('raw');
        fire(face, 'pointerup', br.left + br.width / 2, br.top + br.height / 2);
        const flick = document.querySelector('#feelBenchPatterns [data-feelpattern="flick"]');
        if (flick) flick.click();
        return { probe, btnRaw };
      })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 220));

    feelLabProbe = await win.webContents.executeJavaScript(
      `(() => {
        const search = document.getElementById('feelSearch');
        const visible = () => Array.from(document.querySelectorAll('#feelGrid .feel-row')).filter((el) => !el.hidden).length;
        search.value = 'trigger';
        search.dispatchEvent(new Event('input', { bubbles: true }));
        const searchState = {
          query: search.value,
          matches: document.getElementById('feelSearchCount').textContent,
          visible: visible(),
          note: document.getElementById('feelMapNote').textContent
        };
        search.value = '';
        search.dispatchEvent(new Event('input', { bubbles: true }));
        const triggers = document.querySelector('[data-feelgroup="triggers"]');
        if (triggers) triggers.click();
        const row = document.querySelector('#feelGrid .feel-row[data-key="trigHaptic"]');
        if (row) row.querySelector('.feel-label').click();
        const c = document.getElementById('content');
        const grid = document.getElementById('feelGrid');
        if (c && grid) c.scrollTop += grid.getBoundingClientRect().top - c.getBoundingClientRect().top - 88;
        return {
          search: searchState,
          group: document.getElementById('feelGroupName') ? document.getElementById('feelGroupName').textContent : null,
          inspector: document.getElementById('feelInspectLabel') ? document.getElementById('feelInspectLabel').textContent : null,
          desc: document.getElementById('feelInspectDesc') ? document.getElementById('feelInspectDesc').textContent : null,
          tags: document.getElementById('feelInspectTags') ? document.getElementById('feelInspectTags').textContent.trim() : null,
          selected: !!document.querySelector('#feelGrid .feel-row.selected'),
          visible: visible(),
          bench: window.__hpProbe()
        };
      })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 450));
    const feelRowsShot = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, 'feel-rows.png'), feelRowsShot.toPNG());

    await win.webContents.executeJavaScript(
      `(() => {
        const c = document.getElementById('content');
        const ins = document.getElementById('feelInspector');
        if (c && ins) c.scrollTop += ins.getBoundingClientRect().top - c.getBoundingClientRect().top - 88;
      })()`
    );
    await new Promise((resolve) => setTimeout(resolve, 360));
    const feelInspectorShot = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, 'feel-inspector.png'), feelInspectorShot.toPNG());

    await win.loadFile(path.join(__dirname, 'src', 'splash.html'));
    await new Promise((resolve) => setTimeout(resolve, 1600));
    let splashShot = null;
    for (let attempt = 0; attempt < 5 && !splashShot; attempt++) {
      try {
        win.show();
        splashShot = await win.webContents.capturePage();
      } catch (_) {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    if (splashShot) fs.writeFileSync(path.join(outDir, 'splash.png'), splashShot.toPNG());
    else errors.push('splash capture unavailable');

    console.log('SMOKE_RESULT ' + JSON.stringify({ errors, probe, galleryProbe, feelProbe, feelBenchProbe, feelManualProbe, feelLabProbe, hidProbe, lightTest }, null, 2));
  } catch (err) {
    console.error('SMOKE_ERROR ' + (err && err.stack ? err.stack : err));
    process.exitCode = 1;
  } finally {
    if (storageSnapshot && !win.isDestroyed()) {
      try {
        await win.webContents.executeJavaScript(
          `(() => {
            const saved = ${JSON.stringify(storageSnapshot)};
            localStorage.clear();
            for (const [key, value] of Object.entries(JSON.parse(saved))) localStorage.setItem(key, value);
            return true;
          })()`
        );
      } catch (_) {
        /* best effort if the renderer died */
      }
    }
    if (errors.length) process.exitCode = 1;
    app.quit();
  }
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  configureHID();
  registerIPC();

  bootLog('app ready');
  if (!SMOKE) createSplash();
  mainWindow = createMainWindow();

  if (BOOT_DEBUG) setTimeout(() => app.quit(), 12000);

  if (!SMOKE) {
    bootFailsafe = setTimeout(() => {
      bootDone = true;
      splashReady = true;
      splashShownAt = Date.now() - 4000;
      maybeReveal(0);
    }, 5000);
  }

  if (SMOKE) {
    mainWindow.webContents.once('did-finish-load', () => runSmoke(mainWindow));
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  app.quit();
});
