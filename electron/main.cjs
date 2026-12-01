const { app, BrowserWindow } = require('electron');
const path = require('path');
const { startApi } = require('./server.cjs');

let window;
let api;

async function boot() {
  api = await startApi();
  window = new BrowserWindow({
    title: 'CASINO',
    width: 1440,
    height: 960,
    minWidth: 1024,
    minHeight: 720,
    backgroundColor: '#132630',
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  if (!app.isPackaged && process.argv.includes('--dev')) {
    await window.loadURL(process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173');
  } else {
    await window.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.setName('CASINO');
app.whenReady().then(boot).catch(error => {
  console.error('Could not start CASINO:', error.message);
  app.quit();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => api?.close());
