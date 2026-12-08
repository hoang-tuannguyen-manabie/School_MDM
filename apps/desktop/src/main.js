const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { autoUpdater } = require('electron-updater');

const API_PORT = Number(process.env.SCHOOL_MDM_PORT || 4000);
const LOCAL_SERVER_URL = `http://127.0.0.1:${API_PORT}`;
const HEALTH_URL = `${LOCAL_SERVER_URL}/api/v1/health`;

let mainWindow = null;
let apiProcess = null;
let isQuitting = false;
let currentUpdateState = { state: 'idle' };

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

function getResourceBaseDir() {
  return app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '../resources');
}

function getUserDataDir() {
  const dataDir = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  return dataDir;
}

function getAdbBinaryPath() {
  return path.join(getResourceBaseDir(), 'platform-tools', 'adb.exe');
}

function sendUpdateState(nextState) {
  currentUpdateState = nextState;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:update-status', nextState);
  }
}

function buildSplashDataUrl(message) {
  const html = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>School MDM Portal</title>
<style>
  body { margin:0; font-family: system-ui, -apple-system, Segoe UI, sans-serif; background:#0f172a; color:#f8fafc; height:100vh; display:flex; align-items:center; justify-content:center; }
  .card { text-align:center; padding:36px 40px; border-radius:20px; background:#1e293b; border:1px solid #334155; box-shadow:0 20px 50px rgba(0,0,0,0.4); max-width:440px; }
  .spinner { width:40px; height:40px; border:3px solid #334155; border-top-color:#6366f1; border-radius:50%; margin:0 auto 18px; animation:spin 0.9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  h1 { margin:0 0 8px; font-size:20px; font-weight:700; }
  p { margin:0; font-size:13px; color:#94a3b8; line-height:1.5; }
</style>
</head>
<body>
  <div class="card">
    <div class="spinner"></div>
    <h1>School MDM Portal</h1>
    <p>${message}</p>
  </div>
</body>
</html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function checkHealthOnce() {
  return new Promise((resolve) => {
    const req = http.get(HEALTH_URL, { timeout: 1500 }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForBackendReady(timeoutMs = 35000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await checkHealthOnce()) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

async function startEmbeddedBackendIfNeeded() {
  if (await checkHealthOnce()) {
    return;
  }

  const baseDir = getResourceBaseDir();
  const serverPath = path.join(baseDir, 'api', 'server.cjs');
  const webDistPath = path.join(baseDir, 'web');
  const adbPath = getAdbBinaryPath();
  const bundledEnvPath = path.join(baseDir, 'runtime.env');
  const userEnvPath = path.join(app.getPath('userData'), 'runtime.env');
  const dataDir = getUserDataDir();

  if (!fs.existsSync(serverPath)) {
    throw new Error(`Không tìm thấy máy chủ API đóng gói tại: ${serverPath}`);
  }

  apiProcess = spawn(process.execPath, [serverPath], {
    cwd: baseDir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      API_PORT: String(API_PORT),
      API_HOST: '0.0.0.0',
      SCHOOL_MDM_WEB_PORT: String(API_PORT),
      SCHOOL_MDM_WEB_DIST: webDistPath,
      SCHOOL_MDM_ADB_PATH: adbPath,
      SCHOOL_MDM_DATA_DIR: dataDir,
      SCHOOL_MDM_BUNDLED_ENV_PATH: bundledEnvPath,
      SCHOOL_MDM_USER_ENV_PATH: userEnvPath,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  apiProcess.stdout?.on('data', (chunk) => {
    process.stdout.write(`[api] ${chunk}`);
  });
  apiProcess.stderr?.on('data', (chunk) => {
    process.stderr.write(`[api-err] ${chunk}`);
  });
  apiProcess.on('exit', (code) => {
    apiProcess = null;
    if (!isQuitting && code && code !== 0) {
      console.error(`[desktop] Embedded API exited unexpectedly with code ${code}`);
    }
  });
}

function stopEmbeddedBackend(releaseAdbLock = false) {
  if (apiProcess && !apiProcess.killed) {
    try {
      apiProcess.kill();
    } catch {
      // Ignore process kill error
    }
    apiProcess = null;
  }
  if (releaseAdbLock) {
    const adbPath = getAdbBinaryPath();
    if (fs.existsSync(adbPath)) {
      try {
        execFileSync(adbPath, ['kill-server'], { timeout: 2500, windowsHide: true });
      } catch {
        // Ignore ADB kill-server error if daemon wasn't running
      }
    }
  }
}

function setupAutoUpdater() {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    sendUpdateState({ state: 'checking', message: 'Đang kiểm tra phiên bản mới trên máy chủ...' });
  });

  autoUpdater.on('update-available', (info) => {
    sendUpdateState({
      state: 'available',
      version: info.version,
      message: `Đã có phiên bản mới v${info.version}. Bạn có thể tải về và cập nhật ngay.`,
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    sendUpdateState({
      state: 'not-available',
      version: info.version,
      message: `Bạn đang sử dụng phiên bản mới nhất (v${app.getVersion()}).`,
    });
  });

  autoUpdater.on('download-progress', (progressObj) => {
    sendUpdateState({
      state: 'downloading',
      progress: progressObj.percent,
      message: `Đang tải bản cập nhật: ${Math.round(progressObj.percent)}%`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    sendUpdateState({
      state: 'downloaded',
      version: info.version,
      progress: 100,
      message: `Bản cập nhật v${info.version} đã tải xong. Khởi động lại ứng dụng để cài đặt.`,
    });
  });

  autoUpdater.on('error', (err) => {
    sendUpdateState({
      state: 'error',
      message: err?.message || 'Không thể kiểm tra cập nhật online.',
    });
  });
}

async function triggerLocalInstallerUpgrade() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Chọn file cài đặt phiên bản mới (.exe)',
    properties: ['openFile'],
    filters: [{ name: 'School MDM Installer (*.exe)', extensions: ['exe'] }],
  });

  if (result.canceled || !result.filePaths?.length) {
    return { ok: false, canceled: true };
  }

  const installerPath = result.filePaths[0];
  isQuitting = true;
  stopEmbeddedBackend(true);

  const child = spawn(installerPath, [], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();

  app.quit();
  return { ok: true };
}

function buildAppMenu() {
  const template = [
    {
      label: 'Hệ thống',
      submenu: [
        {
          label: 'Kiểm tra cập nhật online',
          click: () => {
            void checkOnlineUpdates(false);
          },
        },
        {
          label: 'Cài đặt từ file cập nhật (.exe)...',
          click: () => {
            void triggerLocalInstallerUpgrade();
          },
        },
        { type: 'separator' },
        {
          label: 'Mở thư mục cấu hình & dữ liệu',
          click: () => {
            void shell.openPath(getUserDataDir());
          },
        },
        { type: 'separator' },
        {
          label: 'Thoát',
          role: 'quit',
        },
      ],
    },
    {
      label: 'Hiển thị',
      submenu: [
        { label: 'Tải lại giao diện', role: 'reload' },
        { label: 'Thu nhỏ / Phóng to', role: 'togglefullscreen' },
        { label: 'Công cụ nhà phát triển', role: 'toggleDevTools' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function checkOnlineUpdates(silent = false) {
  if (!app.isPackaged) {
    if (!silent) {
      sendUpdateState({
        state: 'error',
        message: 'Đang chạy ở chế độ phát triển (dev). Hãy đóng gói .exe để kiểm tra cập nhật online, hoặc dùng file .exe để cài đặt.',
      });
    }
    return { ok: false, error: 'Dev mode does not use autoUpdater' };
  }
  try {
    await autoUpdater.checkForUpdates();
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!silent) {
      sendUpdateState({ state: 'error', message });
    }
    return { ok: false, error: message };
  }
}

function registerIpcHandlers() {
  ipcMain.handle('desktop:get-app-info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    isPackaged: app.isPackaged,
    dataDir: getUserDataDir(),
    updateState: currentUpdateState,
  }));

  ipcMain.handle('desktop:check-for-updates', () => checkOnlineUpdates(false));

  ipcMain.handle('desktop:download-update', async () => {
    try {
      await autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('desktop:install-update', () => {
    isQuitting = true;
    stopEmbeddedBackend(true);
    autoUpdater.quitAndInstall(false, true);
    return { ok: true };
  });

  ipcMain.handle('desktop:install-local-update', () => triggerLocalInstallerUpgrade());

  ipcMain.handle('desktop:open-data-folder', () => shell.openPath(getUserDataDir()));
}

async function createMainWindow() {
  const iconPath = path.join(__dirname, '../assets/icon.ico');
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1080,
    minHeight: 720,
    title: 'School MDM Portal',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  await mainWindow.loadURL(
    buildSplashDataUrl('Đang khởi động dịch vụ điều khiển ADB và kết nối Database chung...'),
  );

  try {
    await startEmbeddedBackendIfNeeded();
    const ready = await waitForBackendReady(35000);
    if (!ready) {
      throw new Error('Máy chủ nội bộ phản hồi quá thời gian chờ trên cổng 4000.');
    }
    await mainWindow.loadURL(LOCAL_SERVER_URL);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await mainWindow.loadURL(
      buildSplashDataUrl(`Không thể khởi động ứng dụng: ${msg}`),
    );
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  setTimeout(() => {
    void checkOnlineUpdates(true);
  }, 5000);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  buildAppMenu();
  setupAutoUpdater();
  registerIpcHandlers();
  await createMainWindow();
});

app.on('before-quit', () => {
  isQuitting = true;
  stopEmbeddedBackend(false);
});

app.on('window-all-closed', () => {
  app.quit();
});
