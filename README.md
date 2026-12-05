# HyperPad

**A desktop controller studio for PS5, PS4, Xbox and anything the Gamepad API understands.**

Live input surface, DualSense lightbar and adaptive-trigger control over WebHID, stick tuning, a 100-point feel lab with a live signal bench, remapping, a test lab with drift/trigger diagnostics, a macro timeline and a click-through stream overlay. Local, portable, no drivers and no game injection.

**Site:** https://hyperpad-7m0bfi.freebuff.site — download, screenshots and the full feature tour.

## Download

Grab the latest portable Windows build from [the site](https://hyperpad-7m0bfi.freebuff.site) or [Releases](https://github.com/Ropro15/hyperpad/releases/latest):

- `HyperPad-1.6.0.exe` — Windows 10/11 x64, ~69 MB, no installer, no admin rights
- Unsigned build: SmartScreen may warn on first run — **More info → Run anyway**
- Full source archive is attached to every GitHub release alongside the exe

## What is inside

| Module | What it does |
| --- | --- |
| **Live Pad** | Full controller rendered at 60 fps with every axis, trigger and button; demo pad included |
| **Test Lab** | Button check, drift scan, trigger travel, input rate, frame pacing, health score, diagnostics and a calibration wizard |
| **Stick Tuning** | Five curves, deadzones, anti-snap and an aim precision zone, saved per profile |
| **FEEL LAB** | 100 response-shaping points across response, dynamics, aim, triggers and feedback, with a live signal bench (pad, auto patterns or manual input), raw-vs-shaped scope, search/inspector, 13 presets and A/B bypass |
| **Button Remap** | Rebuild the layout, swap sticks, invert Y, four quick presets |
| **Macros** | Record up to 20 s of buttons/sticks/triggers, zoom and seek the timeline, loop and replay a ghost |
| **DualSense Effects** | Lightbar modes, player LEDs, mic LED, adaptive trigger effects and a 10-zone trigger painter |
| **Stream Overlay** | Always-on-top, click-through input display with size, corner and opacity control |

## Run from source

Requires Node.js 18+ and a Windows machine with a controller for the full experience.

```bash
npm install
npm start
```

Build the portable executable with electron-builder:

```bash
npm run dist
```

The app is Electron 31 with context isolation on, no renderer Node access, and a locked-down CSP. No new runtime dependencies.

## Smoke test

```bash
npm run smoke
npm run test:feel
```

`smoke` launches the real app, drives every tab, captures screenshots into `smoke/`, attempts HID output when a controller is connected, and verifies that the lightbar animation keeps ticking while the window is minimised. It prints a `SMOKE_RESULT` JSON block with console errors, probe counts, HID steps and tick/write counters.

`test:feel` proves the 100-field FEEL contract: every engine field changes shaped output or feedback meta, plus semantic checks for latched analog values and D-pad repeat isolation.

## Notes

- Tuning and remapping shape HyperPad's own output, overlay and virtual pad. Titles keep reading the raw device unless you pair a separate virtual-gamepad driver.
- Profiles, macros, overlay and light settings are stored in Electron's local storage. No account, no telemetry.
- The lightbar loop is driven from the main process so hidden or occluded renderers cannot freeze it, and HID reports are serialised through one queue.
- HyperPad is not affiliated with Sony, Microsoft or Nintendo. DualSense is a trademark of Sony Interactive Entertainment.

## License

MIT — see [LICENSE](LICENSE).
