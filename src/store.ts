// État de l'appli : chargé au démarrage, puis enregistré dans un fichier à chaque changement.
// Le fichier et ses copies de secours sont gérés par electron/saves.ts ; le format par src/logic/saves.ts.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Character, Team } from './engine/types';
import { makeBoard } from './engine/grid';
import { mergeImport, parseSave, V1_KEY, writeSave } from './logic/saves';
import { defaultStore, type AppStore, type SceneAlly, type SceneEnemy } from './logic/state';
import { APP_VERSION } from './platform';

export { defaultStore } from './logic/state';
export type { AppStore, Scene, SceneAlly, SceneEnemy, Settings } from './logic/state';

/** Préversion web seulement : pas de fichier, le navigateur garde la sauvegarde. */
const WEB_KEY = 'grimoire-des-douze:v2';
const UNDO_MAX = 30;

export interface Loaded {
  store: AppStore;
  notice?: string;
  /** Sauvegarde écrite par une appli plus récente : rien n'est enregistré. */
  readOnly?: boolean;
}

const fr = (iso: string) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });

/** Reprend la sauvegarde de la v0.1.0 (localStorage), sans jamais la modifier. */
function fromV1(): Loaded {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(V1_KEY);
  } catch {
    /* stockage indisponible */
  }
  if (!raw) return { store: defaultStore() };
  const p = parseSave(raw);
  if (!p.ok) return { store: defaultStore(), notice: "La sauvegarde de l'ancienne version est illisible. Elle n'a pas été effacée : signale-le dans Réglages › Retours." };
  const n = p.store.characters.length;
  return { store: p.store, notice: n ? `${n > 1 ? `Tes ${n} personnages ont été repris` : 'Ton personnage a été repris'} de l'ancienne version.` : undefined };
}

export async function loadStore(): Promise<Loaded> {
  if (!window.grimoire) {
    const p = parseSave(localStorage.getItem(WEB_KEY));
    return p.ok ? { store: p.store } : fromV1();
  }
  const r = await window.grimoire.loadSave();
  if (r.problem === 'trop-recente')
    return { store: defaultStore(), readOnly: true, notice: "Ta sauvegarde vient d'une version plus récente de l'appli. Rien n'est effacé : installe la dernière version pour la retrouver. En attendant, rien ne sera enregistré." };
  const p = parseSave(r.text);
  if (p.ok) return { store: p.store, notice: r.restoredFrom ? `Ta sauvegarde était abîmée. L'appli a repris la copie du ${fr(r.restoredFrom)}.` : undefined };
  const old = fromV1();
  if (r.problem === 'perdue') return { ...old, notice: "Ta sauvegarde est illisible et aucune copie n'a pu la remplacer. Le fichier abîmé a été gardé (Réglages › Sauvegarde)." };
  return old;
}

interface UndoStep {
  label: string;
  store: AppStore;
}

export interface StoreApi {
  store: AppStore;
  /** `undo` : nom de l'action, si elle doit pouvoir être annulée. */
  update: (fn: (s: AppStore) => AppStore, undo?: string) => void;
  undoLabel?: string;
  undo: () => void;
}

export function useStore(loaded: Loaded): StoreApi {
  const [store, setStore] = useState<AppStore>(loaded.store);
  const [steps, setSteps] = useState<UndoStep[]>([]);
  const cur = useRef(store);
  const dirty = useRef(false);

  const write = useCallback(
    (now: boolean) => {
      if (loaded.readOnly || !dirty.current) return;
      dirty.current = false;
      const text = writeSave(cur.current, APP_VERSION, new Date());
      if (!window.grimoire) {
        try {
          localStorage.setItem(WEB_KEY, text);
        } catch {
          /* stockage indisponible : on continue en mémoire */
        }
      } else if (now) window.grimoire.writeSaveNow(text);
      else void window.grimoire.writeSave(text);
    },
    [loaded.readOnly],
  );

  // Première ouverture après la v0.1.0 : la reprise est enregistrée tout de suite
  useEffect(() => {
    if (loaded.store.characters.length) dirty.current = true;
    write(false);
  }, [loaded, write]);

  useEffect(() => {
    const t = setTimeout(() => write(false), 400);
    return () => clearTimeout(t);
  }, [store, write]);

  useEffect(() => {
    const flush = () => write(true);
    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, [write]);

  const set = useCallback((next: AppStore) => {
    cur.current = next;
    dirty.current = true;
    setStore(next);
  }, []);

  const update = useCallback(
    (fn: (s: AppStore) => AppStore, undo?: string) => {
      const before = cur.current;
      const next = fn(before);
      if (next === before) return;
      if (undo) setSteps((l) => [...l.slice(1 - UNDO_MAX), { label: undo, store: before }]);
      set(next);
    },
    [set],
  );

  const undo = useCallback(() => {
    const last = steps[steps.length - 1];
    if (!last) return;
    setSteps(steps.slice(0, -1));
    // Seule la progression revient en arrière : une fiche corrigée entre-temps ne bouge pas
    const { progress, session, goals, openContent, timings, history } = last.store;
    set({ ...cur.current, progress, session, goals, openContent, timings, history });
  }, [steps, set]);

  return { store, update, undo, undoLabel: steps[steps.length - 1]?.label };
}

export const uid = () => Math.random().toString(36).slice(2, 10);

/** Export complet : personnages, équipes, progression, objectifs, réglages, bilans. */
export const exportStore = (s: AppStore): string => writeSave(s, APP_VERSION, new Date());
export const importStore = mergeImport;

/** Exemple prêt à l'emploi pour découvrir l'appli (valeurs fictives). */
export function exampleStore(
  base: AppStore,
  classes: { id: number; name: string; pairs: unknown[] }[],
  monsters: { id: number; name: string; grades: unknown[] }[],
): AppStore {
  const mk = (className: string, name: string, level: number, s: Partial<Character['stats']>): Character | null => {
    const c = classes.find((x) => x.name === className);
    if (!c) return null;
    return {
      id: uid(),
      name,
      classId: c.id,
      variants: new Array(c.pairs.length).fill(false),
      stats: {
        level,
        lifePoints: 3200,
        ap: 11,
        mp: 5,
        range: 2,
        vitality: 1500,
        strength: 0,
        intelligence: 0,
        chance: 0,
        agility: 0,
        power: 80,
        spellPower: 0,
        damage: 30,
        elemDamage: { neutre: 0, terre: 0, feu: 0, eau: 0, air: 0 },
        critChance: 25,
        critDamage: 20,
        pushDamage: 0,
        spellDamagePct: 0,
        meleeDamagePct: 0,
        rangedDamagePct: 0,
        finalDamagePct: 0,
        ...s,
      },
    };
  };
  const chars = [
    mk('Iop', 'Iop Eau (exemple)', 185, { chance: 900, strength: 100, elemDamage: { neutre: 0, terre: 0, feu: 0, eau: 40, air: 0 } }),
    mk('Huppermage', 'Huppermage (exemple)', 200, { intelligence: 700, chance: 700, agility: 600, strength: 600, ap: 12, mp: 6 }),
    mk('Eniripsa', 'Eniripsa (exemple)', 200, { intelligence: 900, ap: 12, mp: 6 }),
    mk('Sacrieur', 'Sacrieur (exemple)', 200, { agility: 950, ap: 12, mp: 6, lifePoints: 5200 }),
    mk('Forgelance', 'Forgelance (exemple)', 200, { strength: 950, ap: 12, mp: 6 }),
  ].filter((c): c is Character => !!c);
  const team: Team = { id: uid(), name: 'Team exemple', members: chars.slice(1).map((c) => c.id) };
  const boss = monsters.find((m) => m.name === 'Bouftou Royal');
  const bouftou = monsters.find((m) => m.name === 'Bouftou');
  const board = makeBoard(15, 15);
  const enemies: SceneEnemy[] = [];
  if (boss) enemies.push({ uid: uid(), monsterId: boss.id, grade: Math.min(5, boss.grades.length), cell: { x: 9, y: 7 } });
  if (bouftou) {
    enemies.push({ uid: uid(), monsterId: bouftou.id, grade: Math.min(5, bouftou.grades.length), cell: { x: 10, y: 5 } });
    enemies.push({ uid: uid(), monsterId: bouftou.id, grade: Math.min(5, bouftou.grades.length), cell: { x: 10, y: 9 } });
  }
  const allies: SceneAlly[] = [{ charId: chars[0].id, cell: { x: 5, y: 7 } }];
  return {
    ...base,
    characters: [...base.characters, ...chars],
    teams: [...base.teams, team],
    activeTeamId: team.id,
    scene: { board, allies, enemies },
  };
}
