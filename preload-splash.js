'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hpBoot', {
  onStep: (cb) => {
    const handler = (_event, step) => cb(step);
    ipcRenderer.on('boot:step', handler);
    return () => ipcRenderer.removeListener('boot:step', handler);
  },
  onFade: (cb) => ipcRenderer.on('boot:fadeout', () => cb()),
  ready: () => ipcRenderer.send('splash:ready'),
  skip: () => ipcRenderer.send('splash:skip'),
  info: () => ipcRenderer.invoke('app:info')
});
