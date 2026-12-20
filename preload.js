const { contextBridge, ipcRenderer } = require('electron');
const path = require('path');
const os = require('os');

contextBridge.exposeInMainWorld('electron', {
  getSongs: () => ipcRenderer.invoke('get-songs'),
  getRadioTracks: () => ipcRenderer.invoke('get-radio-tracks'),
  getRadioStation: () => ipcRenderer.invoke('get-radio-station'),
  canPowerOff: () => ipcRenderer.invoke('can-power-off'),
  powerOff: () => ipcRenderer.invoke('power-off'),
  getUserHome: () => os.homedir(),
  getLocalProfilePath: () => path.join(os.homedir(), 'pipBoy', 'local.json'),
  readFile: (filePath) => ipcRenderer.invoke('read-file', filePath),
  getPlatform: () => process.platform,
  signalInterfaceReady: () => ipcRenderer.send('interface-ready'),
});
