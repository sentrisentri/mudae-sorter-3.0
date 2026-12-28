// Electron preload script
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mudaeStore', {
  loadCollections: () => ipcRenderer.invoke('collections:load'),
  saveCollections: (collections) => ipcRenderer.invoke('collections:save', collections),
});

window.addEventListener('DOMContentLoaded', () => {
  console.log('Mudae Sorter Desktop initialized');
});
