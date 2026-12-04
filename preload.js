'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hyperpad', {
  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
  close: () => ipcRenderer.invoke('window:close'),
  appInfo: () => ipcRenderer.invoke('app:info'),

  bootStep: (step) => ipcRenderer.send('boot:step', step),
  bootDone: () => ipcRenderer.send('boot:done'),

  setLightTicker: (on) => ipcRenderer.invoke('light:setTicker', on),
  onMinimized: (cb) => {
    const handler = (_event, minimized) => cb(minimized);
    ipcRenderer.on('window:minimized', handler);
    return () => ipcRenderer.removeListener('window:minimized', handler);
  },
  onLightTick: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('light:tick', handler);
    return () => ipcRenderer.removeListener('light:tick', handler);
  },

  toggleOverlay: () => ipcRenderer.invoke('overlay:toggle'),
  setOverlayConfig: (config) => ipcRenderer.invoke('overlay:setConfig', config),
  resizeOverlay: (scale) => ipcRenderer.invoke('overlay:resize', scale),
  onOverlayState: (cb) => {
    const handler = (_event, open) => cb(open);
    ipcRenderer.on('overlay:state', handler);
    return () => ipcRenderer.removeListener('overlay:state', handler);
  },
  onOverlayConfig: (cb) => {
    const handler = (_event, config) => cb(config);
    ipcRenderer.on('overlay:config', handler);
    return () => ipcRenderer.removeListener('overlay:config', handler);
  },
  onMaximized: (cb) => {
    const handler = (_event, maximized) => cb(maximized);
    ipcRenderer.on('window:maximized', handler);
    return () => ipcRenderer.removeListener('window:maximized', handler);
  }
});
