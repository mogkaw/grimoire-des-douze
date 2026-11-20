// Formule de dégâts. Basée sur la formule communautaire de Dofus 2/3 :
//   base × (100 + caractéristique + puissance) / 100 + dommages fixes
//   × bonus % (sorts, mêlée/distance, finaux)
//   − résistance fixe, × (100 − résistance %) / 100, × dommages subis.
// Chaque étape est arrondie à l'inférieur. À valider en jeu : voir JOURNAL.md.

import type { Element } from './types';

/** Identifiants de caractéristiques du jeu utilisés par le moteur. */
export const CH = {
  ap: 1,
  strength: 10,
  vitality: 11,
  chance: 13,
  agility: 14,
  intelligence: 15,
  damage: 16,
  crit: 18,
  range: 19,
  mp: 23,
  power: 25,
  resEarth: 33,
  resFire: 34,
  resWater: 35,
  resAir: 36,
  resNeutral: 37,
  fixEarth: 54,
  fixFire: 55,
  fixWater: 56,
  fixAir: 57,
  fixNeutral: 58,
  pushDamage: 84,
  pushRes: 85,
  critDamage: 86,
  critRes: 87,
  dmgEarth: 88,
  dmgFire: 89,
  dmgWater: 90,
  dmgAir: 91,
  dmgNeutral: 92,
  spellPower: 98,
  resAll: 101,
  incomingMult: 104,
  finalDamage: 107,
  rangedPct: 120,
  rangedTakenPct: 121,
  spellPct: 123,
  meleeTakenPct: 124,
  meleePct: 125,
  spellTakenPct: 141,
  allDamagePct: 150,
} as const;

export const ELEMENT_STAT: Record<Element, number> = {
  neutre: CH.strength,
  terre: CH.strength,
  feu: CH.intelligence,
  eau: CH.chance,
  air: CH.agility,
};

export const ELEMENT_DAMAGE: Record<Element, number> = {
  neutre: CH.dmgNeutral,
  terre: CH.dmgEarth,
  feu: CH.dmgFire,
  eau: CH.dmgWater,
  air: CH.dmgAir,
};

export const ELEMENT_RES: Record<Element, number> = {
  neutre: CH.resNeutral,
  terre: CH.resEarth,
  feu: CH.resFire,
  eau: CH.resWater,
  air: CH.resAir,
};

export const ELEMENT_FIX: Record<Element, number> = {
  neutre: CH.fixNeutral,
  terre: CH.fixEarth,
  feu: CH.fixFire,
  eau: CH.fixWater,
  air: CH.fixAir,
};

/** Caractéristiques effectives du lanceur au moment du sort (base + bonus actifs). */
export interface AttackerView {
  level: number;
  stat: (char: number) => number;
}

/** Caractéristiques effectives de la cible au moment du sort. */
export interface DefenderView {
  stat: (char: number) => number;
  /** Multiplicateurs de dégâts subis (effet « Dommages subis x% »), produit. */
  takenMultiplier: number;
}

export interface HitContext {
  element: Element;
  baseRoll: number;
  critical: boolean;
  melee: boolean;
  /** Dégâts de sort (true) ou d'arme (false). */
  spell: boolean;
  /** % de dégâts restants après diminution de zone (100 = plein). */
  zoneFactor: number;
  /** Bonus de dégâts de base appliqués par d'autres sorts (+X dégâts de base). */
  baseBonus: number;
}

/** Plafond des résistances en % : 50 % pour les joueurs ; les monstres peuvent dépasser. */
export const PLAYER_RES_CAP = 50;

export function computeHit(att: AttackerView, def: DefenderView, ctx: HitContext): number {
  const base = Math.max(0, ctx.baseRoll + ctx.baseBonus);
  const statValue = att.stat(ELEMENT_STAT[ctx.element]);
  const power = att.stat(CH.power) + (ctx.spell ? att.stat(CH.spellPower) : 0);
  const factor = Math.max(0, 100 + statValue + power) / 100;
  let dmg = Math.floor(base * factor);

  dmg += att.stat(CH.damage) + att.stat(ELEMENT_DAMAGE[ctx.element]);
  if (ctx.critical) dmg += att.stat(CH.critDamage) - def.stat(CH.critRes);
  dmg = Math.max(0, dmg);

  // Bonus en pourcentage (multiplicatifs entre eux)
  if (ctx.spell) dmg = Math.floor((dmg * (100 + att.stat(CH.spellPct))) / 100);
  dmg = Math.floor((dmg * (100 + att.stat(ctx.melee ? CH.meleePct : CH.rangedPct))) / 100);
  dmg = Math.floor((dmg * (100 + att.stat(CH.finalDamage))) / 100);

  // Diminution de zone
  dmg = Math.floor((dmg * ctx.zoneFactor) / 100);

  // Résistances de la cible
  dmg = Math.max(0, dmg - def.stat(ELEMENT_FIX[ctx.element]));
  const resPct = def.stat(ELEMENT_RES[ctx.element]) + def.stat(CH.resAll);
  dmg = Math.floor((dmg * (100 - Math.min(100, resPct))) / 100);
  const takenPct = (ctx.melee ? def.stat(CH.meleeTakenPct) : def.stat(CH.rangedTakenPct)) + (ctx.spell ? def.stat(CH.spellTakenPct) : 0);
  dmg = Math.floor((dmg * (100 + takenPct)) / 100);
  dmg = Math.floor(dmg * def.takenMultiplier);
  return Math.max(0, dmg);
}

/**
 * Dommages de poussée quand la cible est bloquée par un obstacle ou un combattant.
 * Formule communautaire : (niveau / 2 + 32 + dommages de poussée − résistances poussée) × cases restantes / 4.
 */
export function pushDamage(level: number, pushBonus: number, pushRes: number, remainingCells: number): number {
  if (remainingCells <= 0) return 0;
  return Math.max(0, Math.floor(((level / 2 + 32 + pushBonus - pushRes) * remainingCells) / 4));
}
