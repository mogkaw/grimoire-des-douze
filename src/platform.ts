// Pont entre l'interface et l'appli de bureau (Electron).
// Dans la préversion web, des solutions de repli sont utilisées.

import { version } from '../package.json';
import type { GameData } from './engine/types';

export interface UpdateProgress {
  step: string;
  ratio: number;
}
export interface LoadedSave {
  text: string | null;
  restoredFrom?: string;
  problem?: 'perdue' | 'trop-recente';
}
export interface CopyInfo {
  name: string;
  date: string;
  characters: number;
}

export interface DesktopBridge {
  appVersion: () => Promise<string>;
  loadSave: () => Promise<LoadedSave>;
  writeSave: (text: string) => Promise<boolean>;
  writeSaveNow: (text: string) => boolean;
  listCopies: () => Promise<CopyInfo[]>;
  restoreCopy: (name: string) => Promise<string | null>;
  openSaveFolder: () => Promise<void>;
  loadData: () => Promise<string | null>;
  latestData: () => Promise<{ ok: true; version: string; generatedAt: string } | { ok: false; error: string }>;
  updateData: (
    current: { gameVersion: string; generatedAt: string },
    onProgress: (p: UpdateProgress) => void,
  ) => Promise<{ ok: true; version: string; changed: boolean } | { ok: false; error: string }>;
  copyText: (text: string) => Promise<void>;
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

export const APP_VERSION: string = version;

export async function loadGameData(): Promise<GameData> {
  if (window.grimoire) {
    const raw = await window.grimoire.loadData();
    if (!raw) throw new Error("Les données du jeu sont introuvables. Réinstalle l'appli : tes personnages et ta progression seront conservés.");
    return JSON.parse(raw) as GameData;
  }
  // Appli installée : les données viennent toujours d'Electron, inutile de les embarquer deux fois
  if (import.meta.env.MODE === 'production') throw new Error("Cette page s'ouvre depuis l'appli de bureau.");
  // Préversion web : les données sont incluses dans la page
  const mod = await import('../data/game-data.json');
  return (mod.default ?? mod) as unknown as GameData;
}

/** Copie un texte. Pour « /travel », c'est le joueur qui le colle dans le jeu. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (window.grimoire) await window.grimoire.copyText(text);
    else await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Enregistre un fichier (appli de bureau) ou, dans la préversion web, copie le texte. */
export async function saveTextFile(name: string, content: string): Promise<'saved' | 'copied' | 'failed'> {
  if (window.grimoire) return (await window.grimoire.saveTextFile(name, content)) ? 'saved' : 'failed';
  return (await copyText(content)) ? 'copied' : 'failed';
}

export async function openExternal(url: string) {
  if (window.grimoire) return window.grimoire.openExternal(url);
  window.open(url, '_blank', 'noopener');
}
