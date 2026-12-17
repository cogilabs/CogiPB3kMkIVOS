const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

let mainWin;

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

  win.loadFile('index.html').catch(error => {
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
  const musicDir = path.join(__dirname, 'musics');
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

app.whenReady().then(createWindows);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindows();
});
