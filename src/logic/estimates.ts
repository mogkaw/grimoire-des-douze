// Durées et combats solo : tout ce que l'appli estime, à partir des fichiers de src/content/.

import { COMBATS_SOLO } from '../content/combats-solo';
import {
  COMBAT_SELON_NIVEAU,
  CORRECTION_MAX,
  CORRECTION_MIN,
  MINUTES_COLLECTE_MAX,
  MINUTES_COMBAT_SOLO,
  MINUTES_DONJON,
  MINUTES_OBJECTIF,
  MINUTES_OBJECTIF_INCONNU,
  MINUTES_PAR_OBJET_DE_QUETE,
  MINUTES_QUETE,
} from '../content/durees';
import { leaves } from './criteria';
import type { ObjectiveDef } from './types';
import type { World } from './world';

/** Mesures du chronomètre : par famille d'activité (« quete ») ou par contenu précis (« donjon:12 »). */
export interface Timing {
  n: number;
  /** Rapport moyen durée réelle / durée estimée. */
  f: number;
}
export type Timings = Record<string, Timing>;

const clamp = (x: number) => Math.min(CORRECTION_MAX, Math.max(CORRECTION_MIN, x));

export function correction(timings: Timings, kind: string, key: string): number {
  const t = timings[`${kind}:${key}`] ?? timings[kind];
  return t ? clamp(t.f) : 1;
}

/** Ajoute une mesure. Les premières comptent plus, puis la moyenne se stabilise. */
export function addTiming(timings: Timings, kind: string, key: string, estimated: number, real: number): Timings {
  if (estimated <= 0 || real <= 0) return timings;
  const ratio = clamp(real / estimated);
  const next = { ...timings };
  for (const k of [kind, `${kind}:${key}`]) {
    const t = next[k] ?? { n: 0, f: 1 };
    const n = Math.min(t.n + 1, 10);
    next[k] = { n, f: t.n === 0 ? (1 + ratio) / 2 : t.f + (ratio - t.f) / n };
  }
  return next;
}

export function dungeonMinutes(world: World, id: number): number {
  const lvl = world.dungeons.get(id)?.lvl ?? 200;
  return MINUTES_DONJON.find(([max]) => lvl <= max)![1];
}

const COMBAT = new Set([6, 7, 12, 13, 14, 16]);
const QUEST_ITEM = 3;

/** Durée d'un objectif : selon son type, le niveau de la quête et le nombre d'objets de quête à ramasser. */
export function objectiveMinutes(world: World, o: ObjectiveDef, level = 100): number {
  const base = MINUTES_OBJECTIF[o.t] ?? MINUTES_OBJECTIF_INCONNU;
  if (COMBAT.has(o.t)) return base * COMBAT_SELON_NIVEAU.find(([max]) => level <= max)![1];
  const n = o.t === 2 || o.t === 3 ? (o.p[2] ?? 1) : 1;
  if (n > 1 && world.data.items[o.p[1]]?.c === QUEST_ITEM) return base + Math.min(n * MINUTES_PAR_OBJET_DE_QUETE, MINUTES_COLLECTE_MAX);
  return base;
}

/** Somme des objectifs d'une quête, hors donjon. Une durée connue pour la quête entière est répartie entre ses étapes. */
export function objectivesMinutes(world: World, quest: number, objectives: ObjectiveDef[]): number {
  const fixed = MINUTES_QUETE[quest];
  if (fixed) return (fixed * objectives.length) / Math.max(1, world.objectivesOf(quest).length);
  const level = questLevel(world, quest);
  return objectives.reduce((n, o) => (o.d === undefined ? n + objectiveMinutes(world, o, level) : n), 0);
}

export const questLevel = (world: World, quest: number): number => Math.max(1, ...(world.quests.get(quest)?.steps.map((s) => s.lvl) ?? []));

export type SoloTable = Record<number, [number, string]>;

/** Combats à faire seul dans une quête : par personnage, et pour toute l'équipe. */
export function soloFights(quest: number, characters: number, table: SoloTable = COMBATS_SOLO) {
  const [n, source] = table[quest] ?? [0, ''];
  return { each: n, total: n * characters, source, known: quest in table };
}

/** La quête se refait un par un : quête de classe, ou lieu différent selon la classe. */
export function oneByOne(world: World, quest: number): boolean {
  const c = world.questCrit.get(quest);
  return !!c && leaves(c).some((l) => l.code === 'PG');
}

/**
 * Durée d'une quête (ou d'une partie), hors donjon : un passage de donjon est compté à part, une seule fois.
 * Ce qui se refait un par un est multiplié par le nombre de personnages.
 */
export function questMinutes(world: World, quest: number, characters: number, objectives?: ObjectiveDef[], table: SoloTable = COMBATS_SOLO): number {
  const obj = objectives ?? world.objectivesOf(quest);
  const base = Math.max(2, objectivesMinutes(world, quest, obj));
  const solo = soloFights(quest, characters, table).total * MINUTES_COMBAT_SOLO;
  return base * (oneByOne(world, quest) ? characters : 1) + solo;
}
