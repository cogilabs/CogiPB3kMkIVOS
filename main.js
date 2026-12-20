const { app, BrowserWindow, ipcMain } = require('electron');
const { execFile } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('node:url');

const indexPath = path.join(__dirname, 'index.html');
const indexUrl = pathToFileURL(indexPath).href;
const musicDir = path.join(__dirname, 'musics');
const radioStationUrl = process.env.PIPBOY_RADIO_URL;
const powerOffAvailable = isRaspberryPi();
let mainWin;
let powerOffRequested = false;

function isRaspberryPi() {
  if (process.platform !== 'linux') return false;
  try {
    return fs.readFileSync('/proc/device-tree/model', 'utf8').startsWith('Raspberry Pi');
  } catch {
    return false;
  }
}

function isPipBoyWindow(event) {
  return event.sender === mainWin?.webContents &&
    event.senderFrame === mainWin.webContents.mainFrame && event.senderFrame.url === indexUrl;
}

function createWindows() {
  const win = new BrowserWindow({
    width: 800,
    height: 480,
    frame: true,
    useContentSize: true,
    show: false,
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: true,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });
  mainWin = win;

  win.loadFile(indexPath).catch(error => {
    console.error('Failed to load the Pip-Boy window:', error);
    if (!win.isDestroyed()) win.show();
  });
}

ipcMain.on('interface-ready', (event) => {
  if (event.sender !== mainWin?.webContents) return;
  if (process.platform !== 'win32') mainWin.setFullScreen(true);
  mainWin.show();
});

ipcMain.handle('read-file', async (_event, filePath) => {
  return new Promise((resolve, reject) => {
    fs.readFile(filePath, 'utf8', (err, data) => {
      if (err) {
        if (err.code === 'ENOENT') resolve(null);
        else reject(err);
      } else resolve(data);
    });
  });
});

ipcMain.handle('get-songs', async () => {
  return new Promise((resolve, reject) => {
    fs.readdir(musicDir, (err, files) => {
      if (err) reject(err);
      else {
        const songs = files
          .filter(file => path.extname(file) === '.mp3')
          .map(file => path.join('musics', file));
        resolve(songs);
      }
    });
  });
});

ipcMain.handle('get-radio-tracks', async event => {
  if (!radioStationUrl || !isPipBoyWindow(event)) return null;
  const { readTracks } = await import('./radio/library.mjs');
  const tracks = [];
  for await (const { file, id } of readTracks(musicDir)) {
    tracks.push({ id, url: pathToFileURL(file).href });
  }
  return tracks;
});

ipcMain.handle('get-radio-station', async event => {
  if (!radioStationUrl || !isPipBoyWindow(event)) return null;
  const url = new URL(radioStationUrl);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid radio URL');
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(2500) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
});

ipcMain.handle('can-power-off', event => powerOffAvailable && isPipBoyWindow(event));

ipcMain.handle('power-off', async event => {
  if (!powerOffAvailable || !isPipBoyWindow(event)) throw new Error('Shutdown is unavailable');
  if (powerOffRequested) throw new Error('Shutdown already requested');
  powerOffRequested = true;

  // Give the 300 ms CRT animation time to paint without depending on the renderer.
  await delay(350);

  await new Promise((resolve, reject) => {
    execFile('/usr/bin/sudo', ['-n', '--', '/usr/bin/systemctl', 'poweroff'], { timeout: 10000 }, error => {
      if (error) reject(error);
      else resolve();
    });
  }).catch(error => {
    powerOffRequested = false;
    throw error;
  });
});

app.whenReady().then(createWindows);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindows();
});
