// Processus principal de l'appli de bureau (Electron).
// L'appli ne communique jamais avec le client Dofus : elle lit seulement ses propres fichiers
// et télécharge les données publiques du jeu sur GitHub quand l'utilisateur le demande.

import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { autoUpdater } from 'electron-updater';
import { fetchAndNormalize, latestRelease } from '../src/pipeline/fetch';

let win: BrowserWindow | null = null;

const bundledDataPath = () => join(app.getAppPath(), 'data', 'game-data.json');
const userDataPath = () => join(app.getPath('userData'), 'game-data.json');

function generatedAt(path: string): number {
  try {
    const head = readFileSync(path, 'utf8').slice(0, 400);
    const m = /"generatedAt":"([^"]+)"/.exec(head);
    return m ? Date.parse(m[1]) : 0;
  } catch {
    return 0;
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0f1220',
    title: 'Le Grimoire des Douze',
    icon: join(app.getAppPath(), 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(join(app.getAppPath(), 'dist', 'index.html'));
  // Les liens externes s'ouvrent dans le navigateur, jamais dans l'appli
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
}

ipcMain.handle('app:version', () => app.getVersion());

ipcMain.handle('data:load', () => {
  const user = userDataPath();
  const bundled = bundledDataPath();
  const pick = existsSync(user) && generatedAt(user) >= generatedAt(bundled) ? user : bundled;
  return existsSync(pick) ? readFileSync(pick, 'utf8') : null;
});

ipcMain.handle('data:latest', async () => {
  try {
    return (await latestRelease()).version;
  } catch {
    return null;
  }
});

ipcMain.handle('data:update', async (event) => {
  try {
    const data = await fetchAndNormalize((step, ratio) => event.sender.send('data:progress', { step, ratio }));
    mkdirSync(app.getPath('userData'), { recursive: true });
    writeFileSync(userDataPath(), JSON.stringify(data));
    return { ok: true, version: data.gameVersion };
  } catch (e) {
    return { ok: false, error: String((e as Error).message ?? e) };
  }
});

ipcMain.handle('file:save', async (_e, defaultName: string, content: string) => {
  if (!win) return false;
  const r = await dialog.showSaveDialog(win, { defaultPath: defaultName });
  if (r.canceled || !r.filePath) return false;
  writeFileSync(r.filePath, content, 'utf8');
  return true;
});

ipcMain.handle('shell:open', async (_e, url: string) => {
  if (/^https:\/\//.test(url)) await shell.openExternal(url);
});

ipcMain.handle('app:checkUpdate', async () => {
  if (!app.isPackaged) return null;
  try {
    const r = await autoUpdater.checkForUpdates();
    return r?.updateInfo?.version ?? null;
  } catch {
    return null;
  }
});

app.whenReady().then(() => {
  createWindow();
  if (app.isPackaged) {
    // Mise à jour automatique de l'appli depuis les releases GitHub du projet
    autoUpdater.checkForUpdatesAndNotify().catch(() => undefined);
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
