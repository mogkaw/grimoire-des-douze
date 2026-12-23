import { describe, expect, it } from 'vitest';
import type { Mood } from '../src/content/poids-plan';
import { soloFights } from '../src/logic/estimates';
import { makePlan, type Plan, type PlanRequest } from '../src/logic/planner';
import { completeActivity, extendSession, newSession, putAside, refuseActivity, summarize, toggleTimer, usedMinutes } from '../src/logic/session';
import type { CharView } from '../src/logic/progress';
import { boss, graph, hero, quest, smallWorld, soloIop, talk, team, world } from './aide';

const MOODS: Mood[] = ['auto', 'objectif', 'donjons', 'kamas', 'metier'];
const TIMES = [30, 60, 90, 120, 180, 240];
const ask = (views: CharView[], minutes: number, mood: Mood, more: Partial<PlanRequest> = {}): PlanRequest => ({ views, minutes, mood, goals: [], almanax: true, ...more });
const summary = (p: Plan) => p.activities.map((a) => [a.id, a.title, a.why, a.minutes, a.chars.join()]);

/** Chaque quête du plan doit être faisable au moment où elle arrive. */
function checkOrder(views: CharView[], plan: Plan) {
  const seen = new Set<string>();
  for (const a of plan.activities)
    for (const x of a.atoms)
      for (const q of x.quests)
        for (const id of x.chars) {
          const v = views.find((y) => y.hero.id === id)!;
          for (const need of graph.prereqs.get(q)?.quests ?? []) if (world.quests.has(need)) expect(v.quest(need) === 'done' || seen.has(`${id}:${need}`), `${q} avant ${need}`).toBe(true);
          if (x.parts.length === 0 || x.parts.some((p) => p.char === id && p.quest === q && p.finishes)) seen.add(`${id}:${q}`);
        }
}

describe('plan de session', () => {
  for (const [name, make] of [
    ['Iop seul niveau 185', soloIop],
    ['team de 4', team],
  ] as const)
    it(`${name} : dans le temps, 7 activités au plus, dans le bon ordre, et toujours le même`, () => {
      for (const mood of MOODS)
        for (const minutes of TIMES) {
          const views = make().map((v) => hero(v.hero.id, v.hero.classId, v.hero.level, { ...v.progress, jobs: { 2: 60, 26: 100 } }));
          const p = makePlan(ask(views, minutes, mood));
          const label = `${mood} ${minutes} min`;
          expect(p.minutes, label).toBeLessThanOrEqual(minutes * 1.1);
          expect(p.activities.length, label).toBeGreaterThan(0);
          expect(p.activities.length, label).toBeLessThanOrEqual(7);
          expect(p.minutes, label).toBe(p.travel + p.activities.reduce((n, a) => n + a.minutes, 0));
          for (const a of p.activities) {
            expect(a.why.length, label).toBeGreaterThan(10);
            expect(a.chars.length, label).toBeGreaterThan(0);
          }
          checkOrder(views, p);
          expect(summary(makePlan(ask(make().map((v) => hero(v.hero.id, v.hero.classId, v.hero.level, { ...v.progress, jobs: { 2: 60, 26: 100 } })), minutes, mood))), label).toEqual(summary(p));
        }
    }, 120_000);

  it('propose au moins 3 activités à partir d’une heure', () => {
    for (const views of [soloIop(), team()]) for (const minutes of [60, 90, 120]) expect(makePlan(ask(views, minutes, 'auto')).activities.length).toBeGreaterThanOrEqual(3);
  });
});

describe('combats à faire seul', () => {
  it('une quête avec 3 combats solo compte 3 combats en mono et 12 avec 4 personnages', () => {
    expect(soloFights(2039, 1).total).toBe(3); // Le creuset de Mériana
    expect(soloFights(2039, 4).total).toBe(12);
    const table = { 1: [3, 'test'] as [number, string] };
    const { graph: g } = smallWorld([quest(1, '', [talk(), talk()])]);
    const plan = (n: number) => makePlan(ask(Array.from({ length: n }, (_, i) => hero(`p${i}`, 8, 60, undefined, g)), 240, 'objectif', { solo: table, goals: [{ kind: 'quete', id: 1 }] }));
    const [one, four] = [1, 4].map((n) => plan(n).activities.find((a) => a.kind === 'quete')!);
    expect(one.solo).toMatchObject({ each: 3, total: 3 });
    expect(four.solo).toMatchObject({ each: 3, total: 12 });
    expect(four.minutes).toBeGreaterThan(one.minutes * 2);
  });

  it('une quête absente de la liste est « non renseignée », jamais devinée', () => {
    expect(soloFights(1, 4, {})).toMatchObject({ total: 0, known: false });
  });
});

describe('donjon partagé', () => {
  it('un donjon utile à 3 quêtes et 4 personnages apparaît une seule fois, avec tout ce qu’il valide', () => {
    const { graph: g } = smallWorld([1, 2, 3].map((id) => quest(id, '', [talk(), boss(1), talk()])));
    const views = ['a', 'b', 'c', 'd'].map((id) => hero(id, 8, 60, undefined, g));
    const p = makePlan(ask(views, 120, 'auto'));
    const runs = p.activities.flatMap((a) => a.atoms).filter((a) => a.dungeon === 1);
    expect(runs).toHaveLength(1);
    expect(runs[0].chars).toEqual(['a', 'b', 'c', 'd']);
    expect(new Set(runs[0].parts.map((x) => `${x.char}${x.quest}`)).size).toBe(12);
    expect(runs[0].parts.every((x) => x.finishes)).toBe(true);
    expect(p.activities.find((a) => a.kind === 'donjon')!.why).toContain('3 quêtes');
  });
});

describe('session', () => {
  const start = () => {
    const views = team();
    const req = ask(views, 90, 'auto');
    return { views, req, s: newSession(req, makePlan(req), 's1', 0) };
  };

  it('« Fait » avance la progression de chaque personnage concerné', () => {
    const { views, s } = start();
    const act = s.list.find((a) => a.kind === 'quete' && a.atoms.every((x) => !x.until))!;
    const r = completeActivity(s, act.id, views, {}, 1000);
    expect(r.session.list.find((a) => a.id === act.id)!.state).toBe('done');
    for (const id of act.chars) for (const x of act.atoms) expect(r.progress[id].done).toContain(x.quests[0]);
    const sum = summarize(r.session, views.map((v) => hero(v.hero.id, v.hero.classId, v.hero.level, r.progress[v.hero.id] ?? v.progress)), 1000);
    expect(sum.quests.length).toBeGreaterThan(0);
    expect(sum.activities).toEqual([act.title]);
  });

  it('« Pas envie » remplace aussitôt, sans dépasser le temps ni reproposer la même chose', () => {
    const { req, s } = start();
    let cur = s;
    const refused: string[] = [];
    for (let i = 0; i < 5; i++) {
      const a = cur.list.find((x) => x.state === 'todo')!;
      refused.push(...a.atoms.map((x) => x.key.split('#')[0]));
      cur = refuseActivity(cur, a.id, req);
      expect(cur.list.length).toBeGreaterThan(0);
      expect(cur.list.length).toBeLessThanOrEqual(7);
      expect(cur.travel + cur.list.reduce((n, x) => n + x.minutes, 0)).toBeLessThanOrEqual(99);
      for (const x of cur.list.flatMap((y) => y.atoms)) expect(refused).not.toContain(x.key.split('#')[0]);
    }
  });

  it('« Bloqué » met de côté : l’activité ne revient pas dans un autre plan', () => {
    const { views, s } = start();
    const a = s.list.find((x) => x.kind === 'quete')!;
    const next = views.map((v) => hero(v.hero.id, v.hero.classId, v.hero.level, a.chars.includes(v.hero.id) ? putAside(v.progress, a, 'test', '2026-12-24') : v.progress));
    const keys = makePlan(ask(next, 90, 'auto')).activities.flatMap((x) => x.atoms.map((y) => y.key.split('#')[0]));
    for (const x of a.atoms) expect(keys).not.toContain(x.key.split('#')[0]);
  });

  it('30 minutes de plus ajoutent des activités, même quand le plan en a déjà 7', () => {
    const { req, s } = start();
    const full = { ...s, minutes: s.travel + s.list.reduce((n, a) => n + a.minutes, 0) };
    const more = extendSession(full, req, 30);
    expect(more.list.length).toBeGreaterThan(s.list.length);
    expect(more.list.slice(0, s.list.length).map((a) => a.id)).toEqual(s.list.map((a) => a.id));
  });

  it('le chronomètre corrige peu à peu la durée estimée', () => {
    const { views, s } = start();
    const a = s.list.find((x) => x.kind === 'quete')!;
    const run = toggleTimer(s, a.id, 0);
    const long = completeActivity(run, a.id, views, {}, a.minutes * 2 * 60_000);
    expect(usedMinutes(long.session)).toBeCloseTo(a.minutes * 2);
    expect(long.timings.quete.f).toBeGreaterThan(1);
    // Un chronomètre arrêté tout de suite ne fausse rien
    expect(completeActivity(run, a.id, views, {}, 2000).timings).toEqual({});
  });
});
