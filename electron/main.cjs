const { app, BrowserWindow, Menu, Tray, dialog, shell, ipcMain, protocol, net } = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

protocol.registerSchemesAsPrivileged([{ scheme: 'scanlite', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
app.setName('ScanLite');
let window, tray, quitting = false, background = true;
let updateCheck;
const allowedPaths = new Set();
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;
autoUpdater.requestHeaders = { 'Cache-Control': 'no-cache' };
autoUpdater.on('error', error => console.warn('[updater]', error.message));

function show() {
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}
function handle(command, callback) {
  ipcMain.handle('scanlite:' + command, (event, ...args) => {
    const url = new URL(event.senderFrame.url);
    if (event.sender !== window.webContents || url.protocol !== 'scanlite:' || url.hostname !== 'app') {
      throw new Error('Invalid desktop request');
    }
    return callback(...args);
  });
}
async function folder(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw new Error('یک پوشه انتخاب کنید.');
  const resolved = await fs.realpath(value);
  if (!(await fs.stat(resolved)).isDirectory()) throw new Error('مسیر باید پوشه باشد.');
  return resolved;
}
async function check() {
  if (!app.isPackaged) return null;
  if (!updateCheck) {
    updateCheck = autoUpdater.checkForUpdates().finally(() => { updateCheck = undefined; });
  }
  let timer;
  const result = await Promise.race([
    updateCheck,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('بررسی آپدیت طول کشید. دوباره تلاش کنید.')), 8000); }),
  ]).finally(() => clearTimeout(timer));
  return result?.isUpdateAvailable ? result.updateInfo.version : null;
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.on('before-quit', () => { quitting = true; });
  app.whenReady().then(async () => {
    const root = path.join(__dirname, '..', 'dist');
    protocol.handle('scanlite', request => {
      const url = new URL(request.url);
      if (url.hostname !== 'app') return new Response('Not found', { status: 404 });
      const filename = path.resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
      if (!filename.startsWith(root + path.sep)) return new Response('Not found', { status: 404 });
      return net.fetch(pathToFileURL(filename).href);
    });
    Menu.setApplicationMenu(null);
    window = new BrowserWindow({
      width: 1320, height: 820, minWidth: 900, minHeight: 560, show: false,
      title: 'ScanLite', backgroundColor: '#191919', icon: path.join(__dirname, '../src-tauri/icons/icon.ico'),
      autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
    });
    window.maximize();
    window.webContents.on('context-menu', event => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', event => event.preventDefault());
    window.webContents.on('before-input-event', (event, input) => {
      if (input.key === 'F5' || ((input.control || input.meta) && ['r', '+', '-', '0'].includes(input.key.toLowerCase()))) event.preventDefault();
    });
    window.on('close', event => { if (background && !quitting) { event.preventDefault(); window.hide(); } });
    handle('app_ready', () => { if (!process.argv.includes('--hidden')) show(); });
    handle('get_version', () => app.getVersion());
    handle('get_default_dir', () => path.join(app.getPath('documents'), 'Scans'));
    handle('choose_dir', async ({ current } = {}) => {
      const result = await dialog.showOpenDialog(window, { title: 'انتخاب پوشهٔ خروجی', defaultPath: current || app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
      if (result.canceled) return null;
      const selected = await folder(result.filePaths[0]);
      allowedPaths.add(selected);
      return selected;
    });
    handle('validate_image_folder', ({ folder: value }) => folder(value));
    handle('set_background_mode', ({ enabled }) => { background = Boolean(enabled); });
    handle('get_autostart', () => app.getLoginItemSettings().openAtLogin);
    handle('set_autostart', ({ enabled }) => {
      app.setLoginItemSettings({ openAtLogin: Boolean(enabled), args: ['--hidden'] });
      return app.getLoginItemSettings().openAtLogin;
    });
    handle('quit_app', () => app.quit());
    handle('save_export', async (bytes, options) => {
      if (!(bytes instanceof Uint8Array)) throw new Error('Export data missing');
      const headers = options?.headers ?? {};
      const name = path.basename(decodeURIComponent(headers['x-filename'] || 'Scan.pdf')).replace(/[<>:"/\\|?*]/g, '_');
      const requested = decodeURIComponent(headers['x-dir'] || '') || path.join(app.getPath('documents'), 'Scans');
      if (!/\.(pdf|jpg|jpeg)$/i.test(name)) throw new Error('Unsupported export');
      await fs.mkdir(requested, { recursive: true });
      const dir = await folder(requested);
      for (let suffix = 0; ; suffix++) {
        const ext = path.extname(name);
        const filename = path.join(dir, suffix ? name.slice(0, -ext.length) + ' (' + (suffix + 1) + ')' + ext : name);
        let file;
        try {
          file = await fs.open(filename, 'wx');
        } catch (error) { if (error.code === 'EEXIST') continue; throw error; }
        try { await file.writeFile(bytes); } catch (error) { await file.close(); await fs.unlink(filename).catch(() => {}); throw error; }
        await file.close();
        allowedPaths.add(filename);
        return filename;
      }
    });
    handle('open_path', async ({ path: value }) => { if (allowedPaths.has(value)) { const error = await shell.openPath(value); if (error) throw new Error(error); } });
    handle('show_in_folder', ({ path: value }) => { if (allowedPaths.has(value)) shell.showItemInFolder(value); });
    handle('check_update', check);
    handle('install_update', async () => {
      if (!(await check())) return false;
      await autoUpdater.downloadUpdate();
      quitting = true;
      setImmediate(() => autoUpdater.quitAndInstall(false, true));
      return true;
    });
    tray = new Tray(path.join(__dirname, '../src-tauri/icons/icon.ico'));
    tray.setToolTip('ScanLite');
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'باز کردن ScanLite', click: show }, { label: 'خروج کامل', click: () => app.quit() }]));
    tray.on('click', show);
    await window.loadURL('scanlite://app/');
  }).catch(error => { console.error(error); app.quit(); });
}
