const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('node:fs');
const http = require('node:http');
const path = require('path');

const isDev = process.env.NODE_ENV === 'development';
const staticRoot = path.join(__dirname, 'out');
const updateCheckInterval = 4 * 60 * 60 * 1000;
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function startStaticServer() {
  const server = http.createServer((request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    let requestPath;
    try {
      requestPath = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      response.writeHead(400).end('Invalid request path');
      return;
    }

    let filePath = path.resolve(staticRoot, `.${requestPath}`);
    const relativePath = path.relative(staticRoot, filePath);
    if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
      response.writeHead(403).end('Forbidden');
      return;
    }

    if (filePath === staticRoot) {
      filePath = path.join(staticRoot, 'index.html');
    }

    fs.stat(filePath, (error, stats) => {
      if (error || !stats.isFile()) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
        return;
      }

      response.writeHead(200, {
        'Content-Type': contentTypes[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      });

      if (request.method === 'HEAD') {
        response.end();
        return;
      }

      fs.createReadStream(filePath).pipe(response);
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve(server);
    });
  });
}

function createWindow(appUrl) {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 900,
    minHeight: 600,
    title: 'Mudae Sorter',
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // Strip referrers for Mudae image hosts so hotlinked character images load without cross-origin blocking
  mainWindow.webContents.session.webRequest.onBeforeSendHeaders(
    { urls: ['https://mudae.net/*', 'https://*.imgchest.com/*'] },
    (details, callback) => {
      delete details.requestHeaders['Referer'];
      delete details.requestHeaders['referer'];
      callback({ requestHeaders: details.requestHeaders });
    }
  );

  mainWindow.loadURL(appUrl);

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(appUrl)) return;

    event.preventDefault();
    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
    }
  });

  // Open external links in default desktop browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  return mainWindow;
}

let staticServer;
let mainWindow;

function isSavedCollections(value) {
  return Array.isArray(value) && value.every((collection) => (
    collection
    && typeof collection.id === 'string'
    && typeof collection.name === 'string'
    && typeof collection.rawInput === 'string'
    && Array.isArray(collection.entries)
    && collection.entries.every((entry) => (
      entry
      && typeof entry.id === 'string'
      && typeof entry.name === 'string'
      && (entry.imageUrl === undefined || typeof entry.imageUrl === 'string')
      && (entry.kakera === undefined || typeof entry.kakera === 'string')
      && (entry.claimRank === undefined || typeof entry.claimRank === 'string')
    ))
  ));
}

function registerCollectionsStore(appUrl) {
  const getStorePath = () => path.join(app.getPath('userData'), 'saved-collections.json');
  const assertTrustedSender = (event) => {
    if (event.sender !== mainWindow?.webContents || !event.senderFrame?.url.startsWith(appUrl)) {
      throw new Error('Saved collections are only available to the app window.');
    }
  };

  ipcMain.handle('collections:load', async (event) => {
    assertTrustedSender(event);
    let contents;
    try {
      contents = await fs.promises.readFile(getStorePath(), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }

    const collections = JSON.parse(contents);
    if (!isSavedCollections(collections)) {
      throw new Error('Saved collection data is invalid.');
    }
    return collections;
  });

  ipcMain.handle('collections:save', async (event, collections) => {
    assertTrustedSender(event);
    if (!isSavedCollections(collections)) {
      throw new Error('Cannot save invalid collection data.');
    }
    const storePath = getStorePath();
    const temporaryPath = `${storePath}.${process.pid}.tmp`;
    await fs.promises.writeFile(temporaryPath, JSON.stringify(collections), 'utf8');
    await fs.promises.rename(temporaryPath, storePath);
  });
}

function showUpdateDialog(options) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    return dialog.showMessageBox(mainWindow, options);
  }

  return dialog.showMessageBox(options);
}

function setupAutoUpdates() {
  if (isDev || !app.isPackaged) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;

  autoUpdater.on('update-available', async (updateInfo) => {
    try {
      const { response } = await showUpdateDialog({
        type: 'info',
        title: 'Update available',
        message: `Mudae Sorter ${updateInfo.version} is available.`,
        detail: 'Download the update now? It will be installed after you restart the app.',
        buttons: ['Download update', 'Later'],
        defaultId: 0,
        cancelId: 1,
      });

      if (response === 0) {
        await autoUpdater.downloadUpdate();
      }
    } catch (error) {
      console.error('Failed to start downloading the update:', error);
    }
  });

  autoUpdater.on('download-progress', (progress) => {
    mainWindow?.setProgressBar(progress.percent / 100);
  });

  autoUpdater.on('update-downloaded', async (updateInfo) => {
    mainWindow?.setProgressBar(-1);

    try {
      const { response } = await showUpdateDialog({
        type: 'info',
        title: 'Update downloaded',
        message: `Mudae Sorter ${updateInfo.version} is ready to install.`,
        detail: 'Restart the app to finish installing the update.',
        buttons: ['Restart now', 'Later'],
        defaultId: 0,
        cancelId: 1,
      });

      if (response === 0) {
        autoUpdater.quitAndInstall(false, true);
      }
    } catch (error) {
      console.error('Failed to prompt for update installation:', error);
    }
  });

  autoUpdater.on('error', (error) => {
    mainWindow?.setProgressBar(-1);
    console.error('Automatic update failed:', error);
  });

  const checkForUpdates = () => {
    autoUpdater.checkForUpdates().catch((error) => {
      console.error('Failed to check for updates:', error);
    });
  };

  setTimeout(checkForUpdates, 5000);
  setInterval(checkForUpdates, updateCheckInterval).unref();
}

app.whenReady().then(async () => {
  let appUrl = 'http://localhost:3000';
  if (!isDev) {
    try {
      staticServer = await startStaticServer();
      const { port } = staticServer.address();
      appUrl = `http://127.0.0.1:${port}/`;
    } catch (error) {
      console.error('Failed to start the desktop app server:', error);
      dialog.showErrorBox('Mudae Sorter failed to start', 'The app could not load its bundled web files.');
      app.quit();
      return;
    }
  }

  mainWindow = createWindow(appUrl);
  registerCollectionsStore(appUrl);
  setupAutoUpdates();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow(appUrl);
    }
  });
});

app.on('before-quit', () => {
  staticServer?.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
