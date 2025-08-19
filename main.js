const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { SerialPort } = require('serialport');

let mainWindow;
let currentPort = null;
let currentPortDataHandler = null;
let currentPortErrorHandler = null;
let currentPortCloseHandler = null;
let lineBuffer = '';

function attachPortListeners() {
  if (!currentPort) return;

  lineBuffer = '';
  currentPortDataHandler = (chunk) => {
    try {
      lineBuffer += chunk.toString('utf8');
      let idx;
      while ((idx = lineBuffer.indexOf('\n')) >= 0) {
        let line = lineBuffer.slice(0, idx);
        lineBuffer = lineBuffer.slice(idx + 1);
        if (line.endsWith('\r')) line = line.slice(0, -1);
        if (line.trim().length > 0) {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('serial:data', line);
          }
        }
      }
    } catch (e) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('serial:error', e.message);
      }
    }
  };
  currentPortErrorHandler = (err) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('serial:error', err.message || String(err));
    }
  };
  currentPortCloseHandler = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('serial:closed');
    }
  };

  currentPort.on('data', currentPortDataHandler);
  currentPort.on('error', currentPortErrorHandler);
  currentPort.on('close', currentPortCloseHandler);
}

function detachPortListeners() {
  if (!currentPort) return;
  if (currentPortDataHandler) currentPort.off('data', currentPortDataHandler);
  if (currentPortErrorHandler) currentPort.off('error', currentPortErrorHandler);
  if (currentPortCloseHandler) currentPort.off('close', currentPortCloseHandler);
  currentPortDataHandler = null;
  currentPortErrorHandler = null;
  currentPortCloseHandler = null;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 700,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadFile('index.html');

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', async () => {
  if (currentPort && currentPort.isOpen) {
    try {
      detachPortListeners();
      await new Promise((resolve, reject) => currentPort.close(err => (err ? reject(err) : resolve())));
    } catch (e) {
      // ignore
    }
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

ipcMain.handle('serial:list', async () => {
  try {
    const ports = await SerialPort.list();
    return ports.map(p => ({
      path: p.path,
      manufacturer: p.manufacturer || '',
      serialNumber: p.serialNumber || '',
      friendlyName: p.friendlyName || p.path
    }));
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle('serial:open', async (_evt, { path: portPath, baudRate }) => {
  try {
    if (currentPort && currentPort.isOpen) {
      detachPortListeners();
      await new Promise((resolve, reject) => currentPort.close(err => (err ? reject(err) : resolve())));
      currentPort = null;
    }

    currentPort = new SerialPort({ path: portPath, baudRate: baudRate || 9600, autoOpen: false });

    await new Promise((resolve, reject) => {
      currentPort.open(err => (err ? reject(err) : resolve()));
    });

    attachPortListeners();

    return { ok: true };
  } catch (err) {
    currentPort = null;
    return { error: err.message };
  }
});

ipcMain.handle('serial:close', async () => {
  try {
    if (currentPort && currentPort.isOpen) {
      detachPortListeners();
      await new Promise((resolve, reject) => currentPort.close(err => (err ? reject(err) : resolve())));
    }
    currentPort = null;
    return { ok: true };
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle('serial:write', async (_evt, data) => {
  try {
    if (!currentPort || !currentPort.isOpen) {
      throw new Error('Port açık değil');
    }

    const buffer = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
    await new Promise((resolve, reject) => currentPort.write(buffer, err => (err ? reject(err) : resolve())));
    await new Promise((resolve, reject) => currentPort.drain(err => (err ? reject(err) : resolve())));

    return { ok: true };
  } catch (err) {
    return { error: err.message };
  }
}); 