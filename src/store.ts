// État de l'appli enregistré sur l'ordinateur (localStorage).

import { useCallback, useEffect, useState } from 'react';
import type { Cell, Board } from './engine/grid';
import { makeBoard } from './engine/grid';
import type { Character, Team } from './engine/types';

export interface SceneAlly {
  charId: string;
  cell: Cell;
}

export interface SceneEnemy {
  uid: string;
  monsterId: number;
  grade: number;
  cell: Cell;
}

export interface Scene {
  board: Board;
  allies: SceneAlly[];
  enemies: SceneEnemy[];
  dungeonId?: number;
}

export interface Settings {
  feedbackUrl: string;
  beamWidth: number;
}

export interface AppStore {
  characters: Character[];
  teams: Team[];
  activeTeamId?: string;
  scene: Scene;
  settings: Settings;
}

const KEY = 'grimoire-des-douze:v1';

export const defaultStore = (): AppStore => ({
  characters: [],
  teams: [],
  scene: { board: makeBoard(15, 15), allies: [], enemies: [] },
  settings: { feedbackUrl: '', beamWidth: 80 },
});

function read(): AppStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultStore();
    const parsed = JSON.parse(raw) as Partial<AppStore>;
    const d = defaultStore();
    return { ...d, ...parsed, settings: { ...d.settings, ...(parsed.settings ?? {}) }, scene: { ...d.scene, ...(parsed.scene ?? {}) } };
  } catch {
    return defaultStore();
  }
}

export function useStore() {
  const [store, setStore] = useState<AppStore>(read);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(store));
    } catch {
      /* stockage indisponible : on continue en mémoire */
    }
  }, [store]);
  const update = useCallback((fn: (s: AppStore) => AppStore) => setStore((s) => fn(s)), []);
  return [store, update] as const;
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export function exportStore(s: AppStore): string {
  return JSON.stringify({ format: 'grimoire-des-douze', version: 1, characters: s.characters, teams: s.teams }, null, 2);
}

export function importStore(s: AppStore, text: string): AppStore {
  const parsed = JSON.parse(text);
  if (parsed.format !== 'grimoire-des-douze') throw new Error("Ce fichier ne vient pas du Grimoire des Douze");
  const chars: Character[] = parsed.characters ?? [];
  const teams: Team[] = parsed.teams ?? [];
  const known = new Set(s.characters.map((c) => c.id));
  return {
    ...s,
    characters: [...s.characters, ...chars.filter((c) => !known.has(c.id))],
    teams: [...s.teams, ...teams.filter((t) => !s.teams.some((x) => x.id === t.id))],
  };
}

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
