// Mimik – Brücke zwischen Fenstern und Hauptprozess
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mimik', {
  einstellungen: () => ipcRenderer.invoke('einstellungen'),
  befehl: (b) => ipcRenderer.send('befehl', b),
  menue: () => ipcRenderer.send('menue'),
  regler: () => ipcRenderer.send('regler'),
  aufMaus: (f) => ipcRenderer.on('maus', (_, m) => f(m)),
  aufBefehl: (f) => ipcRenderer.on('befehl', (_, b) => f(b)),
  aufKopf: (f) => ipcRenderer.on('kopf', (_, p) => f(p)),
});
