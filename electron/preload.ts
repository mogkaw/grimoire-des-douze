// Pont sécurisé entre l'interface et le processus principal.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('grimoire', {
  appVersion: () => ipcRenderer.invoke('app:version'),
  loadData: () => ipcRenderer.invoke('data:load'),
  latestGameVersion: () => ipcRenderer.invoke('data:latest'),
  updateData: async (onProgress: (p: { step: string; ratio: number }) => void) => {
    const listener = (_: unknown, p: { step: string; ratio: number }) => onProgress(p);
    ipcRenderer.on('data:progress', listener);
    try {
      return await ipcRenderer.invoke('data:update');
    } finally {
      ipcRenderer.removeListener('data:progress', listener);
    }
  },
  saveTextFile: (name: string, content: string) => ipcRenderer.invoke('file:save', name, content),
  openExternal: (url: string) => ipcRenderer.invoke('shell:open', url),
  checkAppUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
});
