// Processus principal de l'appli de bureau (Electron).
//
// L'appli ne communique JAMAIS avec le client Dofus : elle ne lit que ses propres fichiers.
// Test simple : tout doit marcher pareil sur un PC où Dofus n'est pas installé.
// Deux accès à Internet seulement, sur les releases GitHub du projet : la base de données et la mise à jour de l'appli.

import { app, BrowserWindow, clipboard, dialog, ipcMain, net, shell } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { autoUpdater } from 'electron-updater';
import { BASE_URL } from '../src/pipeline/base';
import { BaseBox } from './base-update';
import { SaveBox, writeAtomic } from './saves';

// Essais seulement : un autre dossier, pour ne jamais toucher aux vraies sauvegardes
if (!app.isPackaged && process.env.GRIMOIRE_PROFIL) app.setPath('userData', process.env.GRIMOIRE_PROFIL);

let win: BrowserWindow | null = null;
let saves: SaveBox;
let base: BaseBox;

const user = (...p: string[]) => join(app.getPath('userData'), ...p);
const inApp = (...p: string[]) => join(app.getAppPath(), ...p);

interface Bounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
}
function savedBounds(): Bounds {
  try {
    const b = JSON.parse(readFileSync(user('fenetre.json'), 'utf8')) as Bounds;
    if (b.width >= 320 && b.height >= 400) return b;
  } catch {
    /* premier lancement */
  }
  return { width: 1280, height: 860 };
}

function createWindow() {
  win = new BrowserWindow({
    ...savedBounds(),
    // Assez étroit pour tenir à côté du jeu ou sur un second écran
    minWidth: 360,
    minHeight: 480,
    backgroundColor: '#0f1220',
    title: 'Le Grimoire des Douze',
    icon: inApp('build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  void win.loadFile(inApp('dist', 'index.html'));
  // Les liens externes s'ouvrent dans le navigateur, jamais dans l'appli
  win.webContents.setWindowOpenHandler(({ url }) => {
    openLink(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_w, _p, answer) => answer(false));
  win.on('close', () => {
    if (!win || win.isMinimized() || win.isMaximized()) return;
    try {
      writeAtomic(user('fenetre.json'), JSON.stringify(win.getBounds()));
    } catch {
      /* sans importance */
    }
  });
  win.on('closed', () => {
    win = null;
  });
}

function openLink(url: string) {
  if (/^https:\/\//.test(url)) void shell.openExternal(url);
}

// ─── Sauvegardes ─────────────────────────────────────────────────────────────

ipcMain.handle('save:load', () => saves.load());
ipcMain.handle('save:write', (_e, text: string) => saves.save(text));
// À la fermeture : l'interface attend que ce soit écrit
ipcMain.on('save:now', (e, text: string) => {
  try {
    e.returnValue = saves.save(text);
  } catch {
    e.returnValue = false;
  }
});
ipcMain.handle('save:copies', () => saves.list());
ipcMain.handle('save:restore', (_e, name: string) => saves.restore(name));
ipcMain.handle('save:folder', () => shell.openPath(saves.dir));

// ─── Données du jeu ──────────────────────────────────────────────────────────

ipcMain.handle('data:load', () => base.load());
ipcMain.handle('data:latest', async () => {
  try {
    const m = await base.manifest();
    return { ok: true, version: m.gameVersion, generatedAt: m.generatedAt };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
});
ipcMain.handle('data:update', (event, current: { gameVersion: string; generatedAt: string }) => base.update(current, (p) => event.sender.send('data:progress', p)));

// ─── Divers ──────────────────────────────────────────────────────────────────

ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('clipboard:write', (_e, text: string) => clipboard.writeText(String(text)));
ipcMain.handle('shell:open', (_e, url: string) => openLink(url));
ipcMain.handle('file:save', async (_e, defaultName: string, content: string) => {
  if (!win) return false;
  const r = await dialog.showSaveDialog(win, { defaultPath: defaultName });
  if (r.canceled || !r.filePath) return false;
  writeFileSync(r.filePath, content, 'utf8');
  return true;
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

// Une seule fenêtre à la fois : deux applis ouvertes écriraient dans la même sauvegarde
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  void app.whenReady().then(() => {
    saves = new SaveBox(user('sauvegardes'));
    // Pour les essais seulement : une base servie par ce PC à la place de celle de GitHub
    const essai = app.isPackaged ? undefined : process.env.GRIMOIRE_BASE_ESSAI;
    // net.fetch et non fetch : il lit les certificats de Windows. Sans cela, un antivirus qui inspecte les connexions (Avast…) bloque tout.
    base = new BaseBox(user('base'), inApp('data', 'game-data.json'), (u, i) => net.fetch(essai ? u.replace(BASE_URL, essai) : u, i));
    createWindow();
    // Mise à jour automatique de l'appli depuis les releases du projet (jamais la release de données)
    if (app.isPackaged) autoUpdater.checkForUpdatesAndNotify().catch(() => undefined);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
