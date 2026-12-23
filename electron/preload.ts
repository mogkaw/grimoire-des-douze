// Pont sécurisé entre l'interface et le processus principal.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('grimoire', {
  appVersion: () => ipcRenderer.invoke('app:version'),
  loadSave: () => ipcRenderer.invoke('save:load'),
  writeSave: (text: string) => ipcRenderer.invoke('save:write', text),
  writeSaveNow: (text: string) => ipcRenderer.sendSync('save:now', text),
  listCopies: () => ipcRenderer.invoke('save:copies'),
  restoreCopy: (name: string) => ipcRenderer.invoke('save:restore', name),
  openSaveFolder: () => ipcRenderer.invoke('save:folder'),
  loadData: () => ipcRenderer.invoke('data:load'),
  latestData: () => ipcRenderer.invoke('data:latest'),
  updateData: async (current: { gameVersion: string; generatedAt: string }, onProgress: (p: { step: string; ratio: number }) => void) => {
    const listener = (_: unknown, p: { step: string; ratio: number }) => onProgress(p);
    ipcRenderer.on('data:progress', listener);
    try {
      return await ipcRenderer.invoke('data:update', current);
    } finally {
      ipcRenderer.removeListener('data:progress', listener);
    }
  },
  copyText: (text: string) => ipcRenderer.invoke('clipboard:write', text),
  saveTextFile: (name: string, content: string) => ipcRenderer.invoke('file:save', name, content),
  openExternal: (url: string) => ipcRenderer.invoke('shell:open', url),
  checkAppUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
});
