import { characterToFighter, monsterToFighter, type CombatState } from '../engine/sim';
import type { GameData } from '../engine/types';
import type { AppStore } from '../store';

export const ELEMENT_LABELS = [
  { key: 'neutre', short: 'Neu' },
  { key: 'terre', short: 'Ter' },
  { key: 'feu', short: 'Feu' },
  { key: 'eau', short: 'Eau' },
  { key: 'air', short: 'Air' },
] as const;

export const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');

export function initials(name: string) {
  const parts = name
    .replace(/\([^)]*\)/g, '')
    .split(/[\s-]+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/** Construit l'état de combat à partir de la scène préparée. */
export function buildCombatState(data: GameData, store: AppStore): CombatState {
  const fighters = [
    ...store.scene.allies
      .map((a) => {
        const c = store.characters.find((x) => x.id === a.charId);
        return c ? characterToFighter(data, c, a.cell, c.id) : null;
      })
      .filter((f): f is NonNullable<typeof f> => !!f),
    ...store.scene.enemies
      .map((e) => {
        const m = data.monsters.find((x) => x.id === e.monsterId);
        const g = m?.grades[Math.min(e.grade, m.grades.length) - 1];
        return m && g ? monsterToFighter(m, g, e.cell, e.uid) : null;
      })
      .filter((f): f is NonNullable<typeof f> => !!f),
  ];
  return { board: store.scene.board, fighters };
}
