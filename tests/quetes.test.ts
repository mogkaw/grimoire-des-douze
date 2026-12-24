import { describe, expect, it } from 'vitest';
import { evaluate, parseCriteria } from '../src/logic/criteria';
import { answerChoice, copyProgress, declareDofus, declareDone, finishQuest, openQuestions, undeclare } from '../src/logic/progress';
import { criteriaReport } from '../src/logic/report';
import { goalPath, goalSource, type GoalRef } from '../src/logic/goals';
import { CLASSE, D, graph, hero, quest, smallWorld, soloIop, world } from './aide';

describe('base du jeu', () => {
  it('est en 3.8 ou plus récent, avec 20 classes dont la Bellaphone', () => {
    const [major, minor] = D.gameVersion.split('.').map(Number);
    expect(major * 100 + minor).toBeGreaterThanOrEqual(308);
    expect(D.classes.length).toBeGreaterThanOrEqual(20);
    expect(D.classes.some((c) => c.name === 'Bellaphone')).toBe(true);
  });
});

describe('conditions des quêtes', () => {
  it('sont toutes découpées, et le rapport donne le pourcentage compris et les codes inconnus', () => {
    const r = criteriaReport(world);
    expect(r.quests).toBeGreaterThan(1900);
    expect(r.read).toBe(r.quests);
    expect(r.understood / r.quests).toBeGreaterThan(0.85);
    expect(r.codes.find((c) => c.code === 'PL')?.who).toBe('app');
    for (const c of r.unknown) expect(r.codes.find((x) => x.code === c)?.label).toBe('sens non publié');
  });

  it("lit l'exemple « Offrande à Fako » : PL>19&Ad=250", () => {
    const node = parseCriteria('PL>19&Ad=250');
    expect(evaluate(node, hero('a', 8, 20).context('test'))).not.toBe('oui');
    expect(evaluate(parseCriteria('PL>19'), hero('a', 8, 20).context('test'))).toBe('oui');
    expect(evaluate(parseCriteria('PL>19'), hero('a', 8, 19).context('test'))).toBe('non');
  });

  it('gère les parenthèses, les & et les |', () => {
    const ctx = hero('a', 8, 50).context('test');
    expect(evaluate(parseCriteria('(PL>60|PG=8)&PL>10'), ctx)).toBe('oui');
    expect(evaluate(parseCriteria('PL>60|(PG=9&PL>10)'), ctx)).toBe('non');
  });

  it("ne considère jamais un code inconnu comme rempli", () => {
    const ctx = hero('a', 8, 200).context('test');
    expect(evaluate(parseCriteria('ZZ=1'), ctx)).toBe('voir');
    expect(evaluate(parseCriteria('ZZ=1&PL>1'), ctx)).toBe('voir');
    expect(evaluate(parseCriteria('ZZ=1&PL>300'), ctx)).toBe('non');
    const { graph: g } = smallWorld([quest(1, 'ZZ=1')]);
    expect(hero('a', 8, 200, undefined, g).status(1)).toBe('à vérifier');
  });
});

describe('graphe des quêtes', () => {
  it('signale les boucles et les références manquantes sans planter', () => {
    const { graph: g } = smallWorld([quest(1, 'Qf=2'), quest(2, 'Qf=3'), quest(3, 'Qf=1'), quest(4, 'Qf=999'), quest(5, 'OA=777'), quest(6, 'PL>')]);
    expect(g.report.loops.map((l) => [...l].sort())).toEqual([[1, 2, 3]]);
    expect(g.report.missing).toEqual(
      expect.arrayContaining([
        { from: 'quête 4', to: 'quête 999' },
        { from: 'quête 5', to: 'succès 777' },
      ]),
    );
    // Une boucle n'empêche ni de lire l'état d'une quête, ni de la déclarer
    const v = hero('a', 8, 200, undefined, g);
    expect(v.status(1)).toBe('bloquée');
    expect(declareDone(v, [1]).progress.done).toEqual([1, 2, 3]);
  });

  it('range chaque vraie quête après ses prérequis', () => {
    for (const [id, p] of graph.prereqs) for (const q of p.quests) if (world.quests.has(q) && !graph.report.loops.some((l) => l.includes(id))) expect(graph.rank.get(q)!).toBeLessThan(graph.rank.get(id)!);
  });
});

describe('déclarer une quête finie', () => {
  const small = () => smallWorld([quest(1), quest(2, 'Qf=1'), quest(3), quest(4), quest(5, 'Qf=2&(Qf=3|Qf=4)'), quest(6, 'Qf=5')]);

  it('marque les prérequis obligatoires, jamais un choix |', () => {
    const { graph: g } = small();
    const r = declareDone(hero('a', 8, 200, undefined, g), [6]);
    expect(r.progress.done).toEqual([1, 2, 5, 6]);
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0].options.map((o) => o.quests)).toEqual([[3], [4]]);
  });

  it('pose la question, puis suit la réponse', () => {
    const { graph: g } = small();
    const v = hero('a', 8, 200, declareDone(hero('a', 8, 200, undefined, g), [6]).progress, g);
    const [q] = openQuestions(v);
    const yes = answerChoice(v, q, q.options[1]);
    expect(yes.progress.done).toEqual([1, 2, 4, 5, 6]);
    expect(openQuestions(hero('a', 8, 200, yes.progress, g))).toHaveLength(0);
    const unsure = answerChoice(v, q, null);
    expect(unsure.progress.done).toEqual([1, 2, 5, 6]);
    expect(openQuestions(hero('a', 8, 200, unsure.progress, g))).toHaveLength(0);
  });

  it('ne tranche aucun choix dans les vraies données', () => {
    const v = hero('a', CLASSE.iop, 200);
    for (const [id, q] of world.quests) {
      if (q.rep !== 0) continue;
      const done = new Set(declareDone(v, [id]).progress.done);
      const allowed = new Set([id]);
      // Fermeture « obligatoire » recalculée ici, à part
      const stack = [id];
      const achSeen = new Set<number>();
      const addAch = (a: number) => {
        if (achSeen.has(a)) return;
        achSeen.add(a);
        const p = graph.achPrereqs.get(a);
        p?.quests.forEach(push);
        p?.achievements.forEach(addAch);
      };
      const push = (x: number) => {
        if (!allowed.has(x)) {
          allowed.add(x);
          stack.push(x);
        }
      };
      while (stack.length) {
        const p = graph.prereqs.get(stack.pop()!);
        p?.quests.forEach(push);
        p?.achievements.forEach(addAch);
      }
      for (const x of done) expect(allowed.has(x), `${x} déduite de ${id}`).toBe(true);
    }
  });

  it('retirer une quête retire aussi celles qui en dépendent', () => {
    const { graph: g } = small();
    const v = hero('a', 8, 200, declareDone(hero('a', 8, 200, undefined, g), [6]).progress, g);
    expect(undeclare(v, 2).done).toEqual([1]);
  });
});

describe('progression', () => {
  it('un Dofus obtenu marque tout son chemin obligatoire', () => {
    const emeraude: GoalRef = { kind: 'dofus', id: 737 };
    const [v] = soloIop();
    const r = declareDofus(v, 737, goalSource(world, emeraude));
    expect(r.progress.dofus).toContain(737);
    const path = goalPath(v, emeraude).remaining.map((q) => q.id);
    expect(r.added.length).toBeGreaterThan(10);
    for (const q of r.added) expect(path).toContain(q);
    expect(goalPath(hero('iop', CLASSE.iop, 185, r.progress), emeraude).done).toBe(true);
  });

  it('copie vers un autre personnage sans ses quêtes de classe', () => {
    const { graph: g } = smallWorld([quest(1), quest(2, 'PG=8'), quest(3, 'PL>150')]);
    const from = hero('a', 8, 200, declareDone(hero('a', 8, 200, undefined, g), [1, 2, 3]).progress, g);
    const r = copyProgress(from, hero('b', 7, 100, undefined, g));
    expect(r.progress.done).toEqual([1]);
    expect(r.skipped).toBe(2);
  });

  it('une quête quotidienne se refait le lendemain, pas le jour même', () => {
    const { graph: g } = smallWorld([quest(1, '', undefined, { rep: 1 })]);
    const v = hero('a', 8, 200, undefined, g);
    const p = finishQuest(v, 1).progress;
    expect(hero('a', 8, 200, p, g).status(1)).toBe('faite');
    v.opts.date = '2026-12-25';
    const next = hero('a', 8, 200, p, g);
    next.opts.date = '2026-12-25';
    expect(next.status(1)).toBe('disponible');
  });

  it('une quête de la semaine revient le mardi, pas sept jours après la dernière fois', () => {
    const { graph: g } = smallWorld([quest(1, '', undefined, { rep: 2 })]);
    const p = finishQuest(hero('a', 8, 200, undefined, g), 1).progress; // faite le jeudi 24 décembre 2026
    const on = (date: string) => {
      const v = hero('a', 8, 200, p, g);
      v.opts.date = date;
      return v.status(1);
    };
    expect(on('2026-12-24')).toBe('faite');
    expect(on('2026-12-28')).toBe('faite'); // lundi
    expect(on('2026-12-29')).toBe('disponible'); // mardi, cinq jours après
  });
});
