// Combos entre classes : sorts de soutien repérés dans les données du jeu,
// et gains de dégâts calculés pour une équipe donnée contre un monstre donné.

import { CH } from './damage';
import { optimizeCharacter, supportValue } from './optimizer';
import { castSpell, levelFor, type CombatState } from './sim';
import type { GameData } from './types';

export interface SupportSpell {
  classId: number;
  className: string;
  spellId: number;
  spellName: string;
  variant: boolean;
  /** Bonus donnés aux alliés et malus posés aux ennemis, en clair. */
  allyEffects: string[];
  enemyEffects: string[];
  duration: number;
}

const ALLY_CHARS = new Map<number, string>([
  [CH.power, 'Puissance'],
  [CH.spellPower, 'Puissance sorts'],
  [CH.damage, 'Dommages'],
  [CH.finalDamage, '% dommages finaux'],
  [CH.ap, 'PA'],
  [CH.mp, 'PM'],
  [CH.crit, '% critique'],
  [CH.critDamage, 'dommages critiques'],
  [CH.range, 'portée'],
  [CH.strength, 'Force'],
  [CH.intelligence, 'Intelligence'],
  [CH.chance, 'Chance'],
  [CH.agility, 'Agilité'],
  [CH.spellPct, '% dommages aux sorts'],
  [CH.meleePct, '% dommages mêlée'],
  [CH.rangedPct, '% dommages distance'],
  [CH.pushDamage, 'dommages de poussée'],
]);

const ENEMY_CHARS = new Map<number, string>([
  [CH.resEarth, '% résistance Terre'],
  [CH.resFire, '% résistance Feu'],
  [CH.resWater, '% résistance Eau'],
  [CH.resAir, '% résistance Air'],
  [CH.resNeutral, '% résistance Neutre'],
  [CH.resAll, '% résistances'],
  [CH.pushRes, 'résistance poussée'],
  [CH.critRes, 'résistance critiques'],
]);

/** Repère, dans les données, les sorts qui renforcent les alliés ou affaiblissent les ennemis. */
export function scanSupportSpells(data: GameData, classIds: number[], level = 200): SupportSpell[] {
  const out: SupportSpell[] = [];
  for (const cls of data.classes) {
    if (!classIds.includes(cls.id)) continue;
    cls.pairs.forEach((pair) => {
      pair.forEach((spellId, vi) => {
        const sp = data.spells[spellId];
        const lv = sp && levelFor(sp, level);
        if (!lv) return;
        const ally: string[] = [];
        const enemy: string[] = [];
        let duration = 0;
        for (const e of lv.fx) {
          const meta = data.effects[e.a];
          const toks = e.mask.split(',');
          const hitsAllies = toks.some((t) => t === 'a' || t === 'g' || t === 'h' || t === 'l') || e.mask === '';
          const hitsEnemies = toks.some((t) => t === 'A' || t === 'M' || t === 'H' || t === 'L') || e.mask === '';
          const val = e.max > e.min ? `${e.min} à ${e.max}` : `${e.min}`;
          if (e.a === 1163 && hitsEnemies && e.min > 100) {
            enemy.push(`dommages subis ×${e.min} %`);
            duration = Math.max(duration, e.dur);
            continue;
          }
          if (!meta || !meta.char) continue;
          if (meta.op === '+' && hitsAllies && ALLY_CHARS.has(meta.char) && !(toks.length === 1 && (toks[0] === 'C' || toks[0] === 'c'))) {
            ally.push(`+${val} ${ALLY_CHARS.get(meta.char)}`);
            duration = Math.max(duration, e.dur);
          }
          if (meta.op === '-' && hitsEnemies && ENEMY_CHARS.has(meta.char)) {
            enemy.push(`−${val} ${ENEMY_CHARS.get(meta.char)}`);
            duration = Math.max(duration, e.dur);
          }
        }
        if (ally.length || enemy.length)
          out.push({
            classId: cls.id,
            className: cls.name,
            spellId,
            spellName: sp.name,
            variant: vi === 1,
            allyEffects: [...new Set(ally)],
            enemyEffects: [...new Set(enemy)],
            duration,
          });
      });
    });
  }
  return out;
}

export interface Synergy {
  supporterId: string;
  supporterName: string;
  beneficiaryId: string;
  beneficiaryName: string;
  spellId: number;
  spellName: string;
  base: number;
  boosted: number;
  gain: number;
  gainPct: number;
  apCost: number;
}

/**
 * Pour chaque soutien de l'équipe, mesure le gain de dégâts sur un tour de chaque allié
 * quand le soutien lance son sort juste avant. Le placement n'est pas vérifié
 * (on suppose que le sort peut être lancé).
 */
export async function computeSynergies(
  data: GameData,
  state: CombatState,
  teamIds: string[],
  targetId: string,
  onProgress?: (r: number) => void,
): Promise<Synergy[]> {
  const fighters = state.fighters.filter((f) => teamIds.includes(f.id));
  const target = state.fighters.find((f) => f.id === targetId);
  if (!target) return [];
  const opts = { turns: 1, beamWidth: 24, maxResults: 1, allowMove: true };
  const baseline = new Map<string, number>();
  let done = 0;
  for (const f of fighters) {
    const [p] = await optimizeCharacter(data, state, f.id, { ...opts, primaryTargetId: targetId });
    baseline.set(f.id, p?.damage ?? 0);
    onProgress?.(++done / (fighters.length * 3));
  }
  const out: Synergy[] = [];
  for (const sup of fighters) {
    if (!sup.spells) continue;
    const cands: { spellId: number; value: number; after: CombatState; ap: number }[] = [];
    for (const [sid, lv] of Object.entries(sup.spells)) {
      const cells = [sup.cell, target.cell, ...fighters.filter((x) => x.id !== sup.id).map((x) => x.cell)];
      let best: { value: number; after: CombatState } | undefined;
      for (const c of cells) {
        const { state: after } = castSpell(data, state, sup.id, Number(sid), lv, c);
        const v = supportValue(state, after, sup.id);
        if (v > 0 && (!best || v > best.value)) best = { value: v, after };
      }
      if (best) cands.push({ spellId: Number(sid), ...best, ap: lv.ap });
    }
    cands.sort((a, b) => b.value - a.value);
    for (const c of cands.slice(0, 3)) {
      for (const ben of fighters) {
        if (ben.id === sup.id) continue;
        const [p] = await optimizeCharacter(data, c.after, ben.id, { ...opts, primaryTargetId: targetId });
        const base = baseline.get(ben.id) ?? 0;
        const boosted = p?.damage ?? 0;
        if (boosted > base * 1.01)
          out.push({
            supporterId: sup.id,
            supporterName: sup.name,
            beneficiaryId: ben.id,
            beneficiaryName: ben.name,
            spellId: c.spellId,
            spellName: data.spells[c.spellId]?.name ?? '',
            base,
            boosted,
            gain: boosted - base,
            gainPct: base > 0 ? ((boosted - base) / base) * 100 : 0,
            apCost: c.ap,
          });
      }
    }
    onProgress?.(Math.min(0.99, ++done / (fighters.length * 3)));
  }
  onProgress?.(1);
  return out.sort((a, b) => b.gain - a.gain);
}
