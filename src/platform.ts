// Pont entre l'interface et l'appli de bureau (Electron).
// Dans la préversion web, des solutions de repli sont utilisées.

import type { GameData } from './engine/types';

export interface UpdateProgress {
  step: string;
  ratio: number;
}

export interface DesktopBridge {
  appVersion: () => Promise<string>;
  loadData: () => Promise<string | null>;
  updateData: (onProgress: (p: UpdateProgress) => void) => Promise<{ ok: boolean; version?: string; error?: string }>;
  latestGameVersion: () => Promise<string | null>;
  saveTextFile: (defaultName: string, content: string) => Promise<boolean>;
  openExternal: (url: string) => Promise<void>;
  checkAppUpdate: () => Promise<string | null>;
}

declare global {
  interface Window {
    grimoire?: DesktopBridge;
  }
}

export const isDesktop = () => typeof window !== 'undefined' && !!window.grimoire;

export const APP_VERSION = '0.1.0';

export async function loadGameData(): Promise<GameData> {
  if (window.grimoire) {
    const raw = await window.grimoire.loadData();
    if (raw) return JSON.parse(raw) as GameData;
  }
  // Préversion web : les données sont incluses dans la page
  const mod = await import('../data/game-data.json');
  return (mod.default ?? mod) as unknown as GameData;
}

/** Enregistre un fichier (appli de bureau) ou, dans la préversion web, copie le texte. */
export async function saveTextFile(name: string, content: string): Promise<'saved' | 'copied' | 'failed'> {
  if (window.grimoire) return (await window.grimoire.saveTextFile(name, content)) ? 'saved' : 'failed';
  try {
    await navigator.clipboard.writeText(content);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export async function openExternal(url: string) {
  if (window.grimoire) return window.grimoire.openExternal(url);
  window.open(url, '_blank', 'noopener');
}
