/* ============================================================
   HyperPad — HID effects writer (DualSense / DualSense Edge / DS4)
   ============================================================ */

(function () {
  'use strict';

  const HP = (window.HP = window.HP || {});
  const SONY_VENDOR = 0x054c;

  const PRODUCTS = {
    0x0ce6: { family: 'dualsense', name: 'DualSense (PS5)' },
    0x0df2: { family: 'dualsense', name: 'DualSense Edge' },
    0x05c4: { family: 'ds4', name: 'DualShock 4' },
    0x09cc: { family: 'ds4', name: 'DualShock 4 v2' },
    0x0ba0: { family: 'ds4', name: 'DualShock 4 (USB)' }
  };

  const state = {
    rgb: [34, 211, 238],
    brightness: 2,
    lightOn: false,
    playerLeds: 31,
    playerOn: false,
    mic: false,
    micOn: false,
    rumble: { strong: 0, weak: 0 },
    triggers: { left: null, right: null }
  };

  const listeners = new Set();

  // One report at a time. The lightbar animation writes on a timer and can
  // overlap with trigger/LED changes; concurrent sendReport calls fail on
  // Windows and used to stop the animation.
  let writeChain = Promise.resolve();

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function notify() {
    for (const fn of listeners) {
      try {
        fn(HP.hid.info());
      } catch (_) {
        /* ignore listener errors */
      }
    }
  }

  /* ------------------------------------------------------------ */
  /* Report builders                                               */
  /* ------------------------------------------------------------ */

  function encodeZones(mode, forceByZone, freq) {
    const block = new Uint8Array(11);
    let active = 0;
    let forces = 0;

    for (let z = 0; z < 10; z++) {
      const strength = clamp(Math.round(forceByZone[z] || 0), 0, 8);
      if (strength > 0) {
        active |= 1 << z;
        forces += ((strength - 1) & 7) * Math.pow(2, 3 * z);
      }
    }

    block[0] = mode;
    block[1] = active & 0xff;
    block[2] = (active >> 8) & 0xff;
    block[3] = forces & 0xff;
    block[4] = Math.floor(forces / 256) & 0xff;
    block[5] = Math.floor(forces / 65536) & 0xff;
    block[6] = Math.floor(forces / 16777216) & 0xff;
    if (mode === 0x26) block[9] = clamp(Math.round(freq || 40), 1, 255);

    return block;
  }

  /**
   * Build an 11-byte adaptive trigger block.
   * kind: off | feedback | weapon | vibration | slope | custom
   */
  function buildTrigger(kind, opts) {
    const o = Object.assign({ start: 3, end: 7, strength: 5, freq: 40 }, opts || {});
    const block = new Uint8Array(11);

    if (!kind || kind === 'off') {
      block[0] = 0x05; // release the actuator entirely
      return block;
    }

    if (kind === 'weapon') {
      const start = clamp(Math.round(o.start), 2, 7);
      const end = clamp(Math.round(o.end), start + 1, 8);
      const mask = (1 << start) | (1 << end);
      block[0] = 0x25;
      block[1] = mask & 0xff;
      block[2] = (mask >> 8) & 0xff;
      block[3] = (clamp(Math.round(o.strength), 1, 8) - 1) & 7;
      return block;
    }

    const start = clamp(Math.round(o.start), 0, 9);
    const end = clamp(Math.round(o.end), start, 9);
    const strength = clamp(Math.round(o.strength), 1, 8);
    const zones = new Array(10).fill(0);

    if (kind === 'custom') {
      const src = Array.isArray(o.zones) ? o.zones : [];
      for (let z = 0; z < 10; z++) zones[z] = clamp(Math.round(Number(src[z]) || 0), 0, 8);
      return encodeZones(0x21, zones, o.freq);
    }

    if (kind === 'feedback') {
      for (let z = start; z < 10; z++) zones[z] = strength;
      return encodeZones(0x21, zones, o.freq);
    }

    if (kind === 'vibration') {
      for (let z = start; z < 10; z++) zones[z] = strength;
      return encodeZones(0x26, zones, o.freq);
    }

    if (kind === 'slope') {
      const span = Math.max(1, end - start);
      for (let z = start; z < 10; z++) {
        const t = z <= end ? (z - start) / span : 1;
        zones[z] = Math.max(1, Math.round(1 + (strength - 1) * t));
      }
      return encodeZones(0x21, zones, o.freq);
    }

    block[0] = 0x05;
    return block;
  }

  function buildDualSenseReport() {
    const data = new Uint8Array(47);

    let flags0 = 0x03; // compatible vibration + haptics select
    let flags1 = 0;

    data[2] = clamp(Math.round(state.rumble.weak * 255), 0, 255); // small / right
    data[3] = clamp(Math.round(state.rumble.strong * 255), 0, 255); // big / left

    if (state.triggers.right) {
      flags0 |= 0x04;
      data.set(state.triggers.right, 10);
    }
    if (state.triggers.left) {
      flags0 |= 0x08;
      data.set(state.triggers.left, 21);
    }

    if (state.micOn) {
      flags1 |= 0x01 | 0x02;
      data[8] = state.mic ? 0x01 : 0x00;
      data[9] = state.mic ? 0x00 : 0x10;
    }

    if (state.lightOn) {
      flags1 |= 0x04;
      data[42] = clamp(state.brightness, 0, 3);
      data[43] = state.playerLeds & 0x1f;
      data[44] = state.rgb[0];
      data[45] = state.rgb[1];
      data[46] = state.rgb[2];
    }

    if (state.playerOn && !state.lightOn) {
      flags1 |= 0x10;
      data[43] = state.playerLeds & 0x1f;
    }

    data[0] = flags0;
    data[1] = flags1;
    return data;
  }

  function buildDS4Report() {
    const data = new Uint8Array(31);
    data[0] = 0xff; // rumble + lightbar flags
    data[3] = clamp(Math.round(state.rumble.strong * 255), 0, 255);
    data[4] = clamp(Math.round(state.rumble.weak * 255), 0, 255);
    data[5] = state.rgb[0];
    data[6] = state.rgb[1];
    data[7] = state.rgb[2];
    return data;
  }

  /* ------------------------------------------------------------ */
  /* HID transport                                                 */
  /* ------------------------------------------------------------ */

  const hid = (HP.hid = {
    device: null,
    family: null,
    name: '',
    vendorId: SONY_VENDOR,
    productId: 0,
    writes: 0,

    get supported() {
      return !!(navigator.hid && navigator.hid.requestDevice);
    },

    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    info() {
      return {
        connected: !!(this.device && this.device.opened),
        name: this.name,
        family: this.family,
        vendorId: this.vendorId,
        productId: this.productId
      };
    },

    async connect() {
      if (!this.supported) {
        throw new Error('WebHID is not available in this build.');
      }

      const devices = await navigator.hid.requestDevice({
        filters: [
          { vendorId: SONY_VENDOR },
          // A few third-party DualSense-compatible pads expose the same reports.
          { vendorId: 0x0f0d, productId: 0x00c1 }
        ]
      });

      if (!devices || !devices.length) {
        throw new Error('No controller was selected.');
      }

      const device =
        devices.find((d) => d.collections.some((c) => c.outputReports && c.outputReports.length)) || devices[0];

      if (!device.opened) {
        await device.open();
      }

      this.device = device;
      this.productId = device.productId;
      this.vendorId = device.vendorId;

      const known = PRODUCTS[device.productId];
      this.family = known ? known.family : 'dualsense';
      this.name = known ? known.name : device.productName || 'Sony controller';

      device.addEventListener('disconnect', () => {
        this.device = null;
        this.family = null;
        this.name = '';
        notify();
      });

      state.lightOn = false;
      state.playerOn = false;
      state.micOn = false;
      state.triggers.left = null;
      state.triggers.right = null;
      state.rumble = { strong: 0, weak: 0 };

      notify();
      return this.info();
    },

    async disconnect() {
      if (this.device) {
        try {
          state.triggers.left = null;
          state.triggers.right = null;
          await this.write();
        } catch (_) {
          /* best effort */
        }
        try {
          await this.device.close();
        } catch (_) {
          /* ignore */
        }
      }
      this.device = null;
      this.family = null;
      this.name = '';
      notify();
    },

    async write() {
      // Build the report when the queued turn arrives so it always carries
      // the newest colour/trigger state rather than a stale snapshot.
      const send = async () => {
        const device = this.device;
        if (!device || !device.opened) {
          throw new Error('No HID controller connected.');
        }
        if (this.family === 'ds4') {
          return this._send(0x05, buildDS4Report());
        }
        return this._send(0x02, buildDualSenseReport());
      };

      const queued = writeChain.then(send, send);
      writeChain = queued.catch(() => {});
      return queued;
    },

    async _send(reportId, report) {
      const device = this.device;
      try {
        await device.sendReport(reportId, report);
        this.writes++;
      } catch (err) {
        // Some transports require the full 64-byte report payload.
        const padded = new Uint8Array(63);
        padded.set(report.subarray(0, 63));
        await device.sendReport(reportId, padded);
        this.writes++;
      }
    },

    async setLight(rgb, brightness) {
      if (Array.isArray(rgb)) state.rgb = rgb.map((v) => clamp(Math.round(v), 0, 255));
      if (brightness != null) state.brightness = clamp(Math.round(brightness), 0, 3);
      state.lightOn = true;
      await this.write();
    },

    async setPlayerLeds(mask) {
      state.playerLeds = clamp(Math.round(mask), 0, 31);
      state.playerOn = true;
      await this.write();
    },

    async setMicLed(on) {
      state.mic = !!on;
      state.micOn = true;
      await this.write();
    },

    async setTrigger(side, kind, opts) {
      if (this.family !== 'dualsense') {
        throw new Error('Adaptive triggers need a DualSense.');
      }
      const block = buildTrigger(kind, opts);
      state.triggers[side] = block;
      await this.write();
    },

    async rumble(strong, weak, duration) {
      state.rumble = {
        strong: clamp(strong == null ? 0.8 : strong, 0, 1),
        weak: clamp(weak == null ? 0.5 : weak, 0, 1)
      };
      await this.write();

      if (duration) {
        clearTimeout(this._rumbleTimer);
        this._rumbleTimer = setTimeout(() => {
          state.rumble = { strong: 0, weak: 0 };
          this.write().catch(() => {});
        }, duration);
      }
    },

    async stopRumble() {
      clearTimeout(this._rumbleTimer);
      state.rumble = { strong: 0, weak: 0 };
      await this.write();
    },

    async resetEffects() {
      state.triggers.left = null;
      state.triggers.right = null;
      state.rumble = { strong: 0, weak: 0 };
      await this.write();
    },

    buildTrigger
  });

  // Keep refs alive for debugging from devtools.
  hid._state = state;
})();
