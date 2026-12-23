// Format des sauvegardes : lecture, vérification, reprise d'une version plus ancienne.
// Module pur, utilisé par l'interface et par l'appli de bureau (electron/saves.ts).

import { emptyProgress, type CharProgress } from './progress';
import { defaultStore, type AppStore } from './state';

export const SAVE_FORMAT = 'grimoire-des-douze';
/** 1 : appli v0.1.0 (localStorage). 2 : fichier, avec progression, objectifs et sessions. */
export const SAVE_VERSION = 2;
/** Clé localStorage de la v0.1.0. L'appli la lit une fois et ne la modifie jamais. */
export const V1_KEY = 'grimoire-des-douze:v1';

export interface SaveFile {
  format: string;
  version: number;
  savedAt: string;
  app: string;
  store: AppStore;
}

export type ParsedSave = { ok: true; store: AppStore; version: number; savedAt?: string } | { ok: false; reason: 'vide' | 'abimee' | 'autre' | 'trop-recente' };

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const arr = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);

function cleanProgress(x: unknown): CharProgress {
  const e = emptyProgress();
  if (!isObj(x)) return e;
  const out = { ...e, ...x } as CharProgress;
  for (const k of ['done', 'ach', 'dofus', 'confirmed', 'skipped'] as const) if (!Array.isArray(out[k])) (out as unknown as Obj)[k] = [];
  for (const k of ['active', 'jobs', 'align', 'daily', 'aside'] as const) if (!isObj(out[k])) (out as unknown as Obj)[k] = {};
  return out;
}

/** Complète ce qui manque sans rien retirer : un champ inconnu est gardé tel quel. */
export function completeStore(x: unknown): AppStore {
  const d = defaultStore();
  if (!isObj(x)) return d;
  const s = { ...d, ...x } as AppStore;
  return {
    ...s,
    characters: arr<AppStore['characters'][number]>(x.characters).filter((c) => isObj(c) && typeof c.id === 'string' && isObj(c.stats)),
    teams: arr<AppStore['teams'][number]>(x.teams).filter((t) => isObj(t) && Array.isArray(t.members)),
    scene: isObj(x.scene) && isObj((x.scene as Obj).board) ? { ...d.scene, ...(x.scene as object) } : d.scene,
    settings: { ...d.settings, ...(isObj(x.settings) ? x.settings : {}) },
    progress: isObj(x.progress) ? Object.fromEntries(Object.entries(x.progress).map(([id, p]) => [id, cleanProgress(p)])) : {},
    goals: arr(x.goals),
    openContent: arr(x.openContent),
    timings: isObj(x.timings) ? (x.timings as AppStore['timings']) : {},
    choices: { ...d.choices, ...(isObj(x.choices) ? x.choices : {}) },
    session: isObj(x.session) && Array.isArray((x.session as Obj).list) ? (x.session as unknown as AppStore['session']) : undefined,
    history: arr(x.history),
  };
}

export function writeSave(store: AppStore, app: string, now: Date): string {
  const file: SaveFile = { format: SAVE_FORMAT, version: SAVE_VERSION, savedAt: now.toISOString(), app, store };
  return JSON.stringify(file);
}

/** Lit une sauvegarde v2, un export de la v0.1.0 ou son contenu brut. */
export function parseSave(text: string | null | undefined): ParsedSave {
  if (!text?.trim()) return { ok: false, reason: 'vide' };
  let x: unknown;
  try {
    x = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'abimee' };
  }
  if (!isObj(x)) return { ok: false, reason: 'abimee' };
  if (x.format === undefined && Array.isArray(x.characters)) return { ok: true, store: completeStore(x), version: 1 };
  if (x.format !== SAVE_FORMAT) return { ok: false, reason: 'autre' };
  const version = Number(x.version);
  if (version > SAVE_VERSION) return { ok: false, reason: 'trop-recente' };
  if (version === 1) return { ok: true, store: completeStore(x), version: 1 };
  if (!isObj(x.store) || !Array.isArray(x.store.characters)) return { ok: false, reason: 'abimee' };
  return { ok: true, store: completeStore(x.store), version, savedAt: typeof x.savedAt === 'string' ? x.savedAt : undefined };
}

/** Ajoute le contenu d'un fichier exporté à la sauvegarde actuelle, sans écraser un personnage existant. */
export function mergeImport(cur: AppStore, text: string): { store: AppStore; added: number } {
  const p = parseSave(text);
  if (!p.ok) throw new Error(p.reason === 'trop-recente' ? "Ce fichier vient d'une version plus récente de l'appli : mets l'appli à jour." : 'Ce fichier ne vient pas du Grimoire des Douze, ou il est abîmé.');
  const known = new Set(cur.characters.map((c) => c.id));
  const chars = p.store.characters.filter((c) => !known.has(c.id));
  const progress = { ...cur.progress };
  for (const c of p.store.characters) if (p.store.progress[c.id] && !progress[c.id]) progress[c.id] = p.store.progress[c.id];
  const goalKeys = new Set(cur.goals.map((g) => `${g.kind}:${g.id}`));
  return {
    added: chars.length,
    store: {
      ...cur,
      characters: [...cur.characters, ...chars],
      teams: [...cur.teams, ...p.store.teams.filter((t) => !cur.teams.some((x) => x.id === t.id))],
      progress,
      goals: [...cur.goals, ...p.store.goals.filter((g) => !goalKeys.has(`${g.kind}:${g.id}`))],
      openContent: [...new Set([...cur.openContent, ...p.store.openContent])],
      timings: { ...p.store.timings, ...cur.timings },
      history: cur.history.length ? cur.history : p.store.history,
      settings: { ...cur.settings, server: cur.settings.server ?? p.store.settings.server },
    },
  };
}
