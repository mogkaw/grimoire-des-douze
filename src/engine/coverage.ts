// Taux d'effets simulés par classe, pour afficher honnêtement la fiabilité du calcul.

import { makeBoard } from './grid';
import { castSpell, characterToFighter, levelFor, monsterToFighter } from './sim';
import { emptyStats, type GameData } from './types';

export interface Coverage {
  classId: number;
  simulated: number;
  notSimulated: number;
  ratio: number;
  examples: string[];
}

export function classCoverage(data: GameData, classId: number, level = 200): Coverage {
  const cls = data.classes.find((c) => c.id === classId);
  const res: Coverage = { classId, simulated: 0, notSimulated: 0, ratio: 1, examples: [] };
  const dummy = data.monsters.find((m) => m.grades.length > 0);
  if (!cls || !dummy) return res;
  const examples = new Map<string, number>();
  for (const variant of [false, true]) {
    const ch = { id: 'c', name: 'c', classId, stats: emptyStats(level), variants: cls.pairs.map(() => variant) };
    const f = characterToFighter(data, ch, { x: 5, y: 5 });
    const m = monsterToFighter(dummy, dummy.grades[0], { x: 6, y: 5 }, 'm');
    m.maxLp = 1e9;
    const state = { board: makeBoard(), fighters: [f, m] };
    for (const [id, lv] of Object.entries(f.spells ?? {})) {
      const sp = data.spells[Number(id)];
      if (!sp || !levelFor(sp, level)) continue;
      const target = lv.maxR === 0 ? f.cell : m.cell;
      const { report } = castSpell(data, state, 'c', Number(id), lv, target);
      res.simulated += report.hits.length + report.applied.length;
      res.notSimulated += report.notes.length;
      for (const n of report.notes) {
        const k = n.replace(/^[^:]*:\s*/, '').replace(/[-\d]+/g, '#');
        examples.set(k, (examples.get(k) ?? 0) + 1);
      }
    }
  }
  const total = res.simulated + res.notSimulated;
  res.ratio = total ? res.simulated / total : 1;
  res.examples = [...examples.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k);
  return res;
}
