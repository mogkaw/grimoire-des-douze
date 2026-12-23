// Types partagés par le moteur, le pipeline de données et l'interface.

import type { WorldData } from '../logic/types';

export const ELEMENTS = ['neutre', 'terre', 'feu', 'eau', 'air'] as const;
export type Element = (typeof ELEMENTS)[number];

/** Identifiants d'élément utilisés dans les données du jeu (effectElement). */
export const ELEMENT_BY_ID: Record<number, Element> = { 0: 'neutre', 1: 'terre', 2: 'feu', 3: 'eau', 4: 'air' };

export interface ZoneDef {
  /** Code de forme du jeu : P point, C cercle, X croix, L ligne, T ligne perpendiculaire, G carré, etc. */
  shape: string;
  size: number;
  minSize: number;
  /** % de dégâts en moins par case d'éloignement du centre de la zone. */
  decreaseStep: number;
  /** Nombre maximal de paliers de diminution. */
  maxDecrease: number;
}

export interface EffectDef {
  /** actionId : identifiant de l'effet (96 = dommages Eau, 950 = état, etc.). */
  a: number;
  min: number;
  max: number;
  v: number;
  dur: number;
  delay: number;
  /** Masque de cibles (A ennemis, a alliés, C lanceur, E123 état...). */
  mask: string;
  /** Déclencheurs : I = immédiat, D = dommages subis, TB = début de tour... */
  trig: string;
  z: ZoneDef;
  el: number;
  rnd: number;
  grp: number;
}

export interface SpellFlags {
  line: boolean;
  diag: boolean;
  los: boolean;
  freeCell: boolean;
  takenCell: boolean;
  trapCell: boolean;
  boostRange: boolean;
}

export interface SpellLevelDef {
  grade: number;
  /** Niveau de personnage requis. */
  lvl: number;
  ap: number;
  minR: number;
  maxR: number;
  crit: number;
  perTurn: number;
  perTarget: number;
  interval: number;
  initCd: number;
  globalCd: number;
  maxStack: number;
  flags: SpellFlags;
  statesCrit: string;
  fx: EffectDef[];
  cfx: EffectDef[];
}

export interface SpellDef {
  id: number;
  name: string;
  breed: number;
  levels: SpellLevelDef[];
}

export interface ClassDef {
  id: number;
  name: string;
  /** Paires de variantes [sort de base, variante], dans l'ordre du jeu. */
  pairs: [number, number][];
}

export interface MonsterGrade {
  g: number;
  lvl: number;
  lp: number;
  ap: number;
  mp: number;
  /** Résistances en % : neutre, terre, feu, eau, air. */
  res: [number, number, number, number, number];
  /** Résistances fixes : neutre, terre, feu, eau, air. */
  fix: [number, number, number, number, number];
  pushRes: number;
  critRes: number;
}

export interface MonsterDef {
  id: number;
  name: string;
  race: number;
  boss: boolean;
  grades: MonsterGrade[];
}

export interface DungeonDef {
  id: number;
  name: string;
  lvl: number;
  bosses: number[];
}

export interface EffectMeta {
  id: number;
  text: string;
  /** Caractéristique touchée (0 = aucune). */
  char: number;
  op: string;
  pct: boolean;
  el: number;
  cat: number;
}

export interface StateDef {
  id: number;
  name: string;
  invul?: boolean;
  invulMelee?: boolean;
  invulRange?: boolean;
  noDamage?: boolean;
}

export interface GameData {
  gameVersion: string;
  generatedAt: string;
  source: string;
  classes: ClassDef[];
  spells: Record<number, SpellDef>;
  monsters: MonsterDef[];
  dungeons: DungeonDef[];
  effects: Record<number, EffectMeta>;
  states: Record<number, StateDef>;
  races: Record<number, string>;
  /** Quêtes, succès, lieux et métiers. Absent des bases créées avant la v0.2.0. */
  world?: WorldData;
}

/** Caractéristiques d'un personnage, saisies à la main (fiche du jeu). */
export interface CharacterStats {
  level: number;
  /** Points de vie maximum (utile pour les sorts basés sur les PV du lanceur). */
  lifePoints: number;
  ap: number;
  mp: number;
  range: number;
  vitality: number;
  strength: number;
  intelligence: number;
  chance: number;
  agility: number;
  power: number;
  spellPower: number;
  damage: number;
  elemDamage: Record<Element, number>;
  critChance: number;
  critDamage: number;
  pushDamage: number;
  spellDamagePct: number;
  meleeDamagePct: number;
  rangedDamagePct: number;
  finalDamagePct: number;
}

export interface Character {
  id: string;
  name: string;
  classId: number;
  stats: CharacterStats;
  /** Pour chaque paire (index), true = variante choisie. */
  variants: boolean[];
  notes?: string;
}

export interface Team {
  id: string;
  name: string;
  members: string[];
}

export function emptyStats(level = 200): CharacterStats {
  return {
    level,
    lifePoints: 3000,
    ap: 12,
    mp: 6,
    range: 0,
    vitality: 0,
    strength: 0,
    intelligence: 0,
    chance: 0,
    agility: 0,
    power: 0,
    spellPower: 0,
    damage: 0,
    elemDamage: { neutre: 0, terre: 0, feu: 0, eau: 0, air: 0 },
    critChance: 0,
    critDamage: 0,
    pushDamage: 0,
    spellDamagePct: 0,
    meleeDamagePct: 0,
    rangedDamagePct: 0,
    finalDamagePct: 0,
  };
}
