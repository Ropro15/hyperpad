// Captures splash.html at the exact window size used by main.js (820x560).
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 820,
    height: 560,
    frame: false,
    transparent: true,
    resizable: false,
    show: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  await win.loadFile(path.join(__dirname, '..', 'src', 'splash.html'));
  await new Promise((resolve) => setTimeout(resolve, 1600));
  const image = await win.webContents.capturePage();
  const out = path.join(__dirname, '..', 'smoke', 'splash-window.png');
  fs.writeFileSync(out, image.toPNG());
  console.log('wrote', out, image.getSize());
  app.quit();
});
