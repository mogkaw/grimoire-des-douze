import { describe, expect, it } from 'vitest';
import data from '../data/game-data.json';
import { CH, computeHit, pushDamage } from '../src/engine/damage';
import { hasLineOfSight, makeBoard, setKind, zoneCells } from '../src/engine/grid';
import { optimizeCharacter } from '../src/engine/optimizer';
import { canCast, castSpell, characterToFighter, maskMatches, monsterToFighter, startTurn, type CombatState } from '../src/engine/sim';
import { classCoverage } from '../src/engine/coverage';
import { cleanText } from '../src/pipeline/normalize';
import { emptyStats, type Character, type GameData } from '../src/engine/types';

const D = data as unknown as GameData;
const stats = (o: Record<number, number>) => (c: number) => o[c] ?? 0;

function iop(extra: Partial<Character['stats']> = {}): Character {
  const cls = D.classes.find((c) => c.name === 'Iop')!;
  return { id: 'p1', name: 'Iop', classId: cls.id, stats: { ...emptyStats(200), strength: 500, chance: 500, ...extra }, variants: cls.pairs.map(() => false) };
}

function scene(casterCell = { x: 5, y: 5 }, targetCell = { x: 6, y: 5 }, extra: Partial<Character['stats']> = {}): CombatState {
  const br = D.monsters.find((m) => m.name === 'Bouftou Royal')!;
  const m = monsterToFighter(br, br.grades[0], targetCell, 'm1');
  m.maxLp = 1e9;
  return startTurn({ board: makeBoard(), fighters: [characterToFighter(D, iop(extra), casterCell), m] }, 'p1', D).state;
}

const spellByName = (name: string, breed = 8) => {
  const s = Object.values(D.spells).find((x) => x.name === name && x.breed === breed)!;
  return { id: s.id, lv: s.levels[s.levels.length - 1] };
};

describe('formule de dégâts', () => {
  it('applique caractéristique, puissance, dommages et résistances', () => {
    const att = { level: 200, stat: stats({ [CH.strength]: 100, [CH.power]: 50, [CH.damage]: 10 }) };
    const def = { stat: stats({ [CH.resEarth]: 20 }), takenMultiplier: 1 };
    const base = { element: 'terre' as const, baseRoll: 20, critical: false, melee: false, spell: true, zoneFactor: 100, baseBonus: 0 };
    // 20 × 2,5 = 50 ; +10 = 60 ; −20 % = 48
    expect(computeHit(att, def, base)).toBe(48);
    // critique : +30 dommages critiques
    const attC = { level: 200, stat: stats({ [CH.strength]: 100, [CH.power]: 50, [CH.damage]: 10, [CH.critDamage]: 30 }) };
    expect(computeHit(attC, def, { ...base, critical: true })).toBe(72);
    // diminution de zone de 20 %
    expect(computeHit(att, def, { ...base, zoneFactor: 80 })).toBe(38);
    // résistance fixe
    expect(computeHit(att, { stat: stats({ [CH.fixEarth]: 10 }), takenMultiplier: 1 }, base)).toBe(50);
  });
  it('dommages de poussée', () => {
    expect(pushDamage(200, 0, 0, 2)).toBe(66);
    expect(pushDamage(200, 0, 0, 0)).toBe(0);
  });
});

describe('grille', () => {
  it('zones', () => {
    const b = makeBoard(15, 15);
    const c = { x: 7, y: 7 };
    expect(zoneCells(b, c, { x: 0, y: 7 }, 'P', 0, 0)).toHaveLength(1);
    expect(zoneCells(b, c, { x: 0, y: 7 }, 'C', 1, 0)).toHaveLength(5);
    expect(zoneCells(b, c, { x: 0, y: 7 }, 'C', 2, 0)).toHaveLength(13);
    expect(zoneCells(b, c, { x: 0, y: 7 }, 'X', 2, 0)).toHaveLength(9);
    expect(zoneCells(b, c, { x: 0, y: 7 }, 'Q', 1, 1)).toHaveLength(4);
    expect(zoneCells(b, c, { x: 0, y: 7 }, 'L', 3, 0)).toHaveLength(4);
  });
  it('ligne de vue bloquée par un mur ou un combattant', () => {
    let b = makeBoard(15, 15);
    expect(hasLineOfSight(b, { x: 2, y: 2 }, { x: 8, y: 2 }, new Set())).toBe(true);
    b = setKind(b, { x: 5, y: 2 }, 'wall');
    expect(hasLineOfSight(b, { x: 2, y: 2 }, { x: 8, y: 2 }, new Set())).toBe(false);
    expect(hasLineOfSight(makeBoard(), { x: 2, y: 2 }, { x: 8, y: 2 }, new Set(['4,2']))).toBe(false);
    expect(hasLineOfSight(b, { x: 4, y: 2 }, { x: 5, y: 3 }, new Set())).toBe(true);
  });
});

describe('données', () => {
  it('20 classes au moins, Bellaphone comprise, avec leurs paires de variantes', () => {
    expect(D.classes.length).toBeGreaterThanOrEqual(20);
    expect(D.classes.find((c) => c.name === 'Bellaphone')).toBeTruthy();
    for (const c of D.classes) expect(c.pairs.length).toBeGreaterThanOrEqual(20);
    expect(D.classes.find((c) => c.name === 'Forgelance')).toBeTruthy();
  });
  it('textes nettoyés', () => {
    expect(cleanText('Enlève {{spell,13703,1::Carbonisation <sprite name="feu">}} inactive')).toBe('Enlève Carbonisation inactive');
    expect(Object.values(D.states).filter((s) => /\{\{|<sprite/.test(s.name))).toHaveLength(0);
  });
});

describe('simulation des sorts', () => {
  it('respecte portée, ligne et ligne de vue', () => {
    const s = scene({ x: 5, y: 5 }, { x: 9, y: 6 });
    const epee = spellByName('Épée de Iop'); // lancer en ligne uniquement
    expect(canCast(s, 'p1', epee.id, epee.lv, { x: 9, y: 6 }).ok).toBe(false);
    expect(canCast(s, 'p1', epee.id, epee.lv, { x: 9, y: 5 }).ok).toBe(true);
    const conc = spellByName('Concentration'); // corps à corps
    expect(canCast(s, 'p1', conc.id, conc.lv, { x: 9, y: 6 }).ok).toBe(false);
  });
  it('les masques ciblent le bon camp', () => {
    const s = scene();
    const [me, mob] = s.fighters;
    expect(maskMatches('C', me, me)).toBe(true);
    expect(maskMatches('C', me, mob)).toBe(false);
    expect(maskMatches('g', me, me)).toBe(false);
    expect(maskMatches('A', me, mob)).toBe(true);
  });
  it('Fureur gagne des dégâts de base au tour suivant (modificateur de sort)', () => {
    const f = spellByName('Fureur');
    let s = scene();
    const t1 = castSpell(D, s, 'p1', f.id, f.lv, { x: 6, y: 5 });
    s = startTurn(t1.state, 'p1', D).state;
    const t2 = castSpell(D, s, 'p1', f.id, f.lv, { x: 6, y: 5 });
    expect(t1.report.expected).toBeGreaterThan(0);
    expect(t2.report.expected).toBeGreaterThan(t1.report.expected);
  });
  it("Épée du Destin : relance de 2 tours et bonus différé", () => {
    const e = spellByName('Épée du Destin');
    let s = scene();
    const t1 = castSpell(D, s, 'p1', e.id, e.lv, { x: 6, y: 5 });
    s = startTurn(t1.state, 'p1', D).state;
    expect(canCast(s, 'p1', e.id, e.lv, { x: 6, y: 5 }).ok).toBe(false);
    s = startTurn(s, 'p1', D).state;
    expect(canCast(s, 'p1', e.id, e.lv, { x: 6, y: 5 }).ok).toBe(true);
    const t3 = castSpell(D, s, 'p1', e.id, e.lv, { x: 6, y: 5 });
    expect(t3.report.expected).toBeGreaterThan(t1.report.expected);
  });
});

describe('optimiseur', () => {
  it('trouve 3 rotations qui respectent les PA', async () => {
    const s = scene({ x: 5, y: 5 }, { x: 8, y: 5 }, { power: 100, critChance: 20 });
    const plans = await optimizeCharacter(D, s, 'p1', { turns: 1, beamWidth: 40 });
    expect(plans.length).toBe(3);
    for (const p of plans) {
      expect(p.apUsed).toBeLessThanOrEqual(12);
      expect(p.damage).toBeGreaterThan(0);
      expect(p.crit).toBeGreaterThanOrEqual(p.normal);
    }
    expect(plans[0].damage).toBeGreaterThanOrEqual(plans[1].damage);
  }, 60000);
});

describe('couverture de simulation', () => {
  it('au moins la moitié des effets simulés pour chaque classe', () => {
    for (const c of D.classes) expect(classCoverage(D, c.id).ratio).toBeGreaterThanOrEqual(0.5);
  });
});
