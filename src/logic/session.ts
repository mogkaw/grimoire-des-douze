// Une session de jeu : le plan, ce qui est fait, refusé ou bloqué, le chronomètre et le bilan.
// Module pur : l'heure est toujours donnée par l'appelant.

import { ACTIVITES_MAX, type Mood } from '../content/poids-plan';
import { addTiming, type Timings } from './estimates';
import type { GoalRef } from './goals';
import { goalSource, dofusGoals } from './goals';
import { applyAtom, baseKey, refill, type Activity, type Plan, type PlanRequest } from './planner';
import { CharView, type CharProgress } from './progress';

export type ActivityState = 'todo' | 'done';

export interface SessionActivity extends Activity {
  state: ActivityState;
  /** Temps mesuré, en millisecondes. */
  spent: number;
  /** Chronomètre en marche depuis cette heure. */
  since?: number;
}

export interface Session {
  id: string;
  date: string;
  startedAt: number;
  minutes: number;
  charIds: string[];
  mood: Mood;
  goals: GoalRef[];
  jobId?: number;
  list: SessionActivity[];
  /** Activités refusées : elles ne reviennent pas pendant cette session. */
  exclude: string[];
  suggested?: GoalRef;
  travel: number;
  notes: string[];
  kamasStart?: number;
  kamasEnd?: number;
  /** Progression au début de la session, pour le bilan. */
  before: Record<string, CharProgress>;
}

const asTodo = (a: Activity): SessionActivity => ({ ...a, state: 'todo', spent: 0 });

export function newSession(req: PlanRequest, plan: Plan, id: string, now: number): Session {
  return {
    id,
    date: req.views[0]?.opts.date ?? '',
    startedAt: now,
    minutes: req.minutes,
    charIds: req.views.map((v) => v.hero.id),
    mood: req.mood,
    goals: req.goals,
    jobId: req.jobId,
    list: plan.activities.map(asTodo),
    exclude: [],
    suggested: plan.suggested,
    travel: plan.travel,
    notes: plan.notes,
    before: Object.fromEntries(req.views.map((v) => [v.hero.id, v.progress])),
  };
}

export const spentMinutes = (a: SessionActivity, now: number): number => (a.spent + (a.since === undefined ? 0 : now - a.since)) / 60_000;

/** Temps déjà utilisé : mesuré par le chronomètre, sinon estimé. */
export function usedMinutes(s: Session): number {
  return s.list.filter((a) => a.state === 'done').reduce((n, a) => n + (a.spent > 0 ? a.spent / 60_000 : a.minutes), 0);
}

/** Lance ou arrête le chronomètre d'une activité. Une seule tourne à la fois. */
export function toggleTimer(s: Session, id: string, now: number): Session {
  return {
    ...s,
    list: s.list.map((a) => {
      const running = a.since !== undefined;
      if (a.id !== id && !running) return a;
      if (running) return { ...a, spent: a.spent + (now - a.since!), since: undefined };
      return a.state === 'todo' ? { ...a, since: now } : a;
    }),
  };
}

export interface DoneResult {
  session: Session;
  progress: Record<string, CharProgress>;
  timings: Timings;
}

/** « Fait » : la progression de chaque personnage avance, et le chronomètre corrige les durées estimées. */
export function completeActivity(s: Session, id: string, views: CharView[], timings: Timings, now: number): DoneResult {
  const act = s.list.find((a) => a.id === id);
  if (!act || act.state === 'done') return { session: s, progress: {}, timings };
  const spent = act.spent + (act.since === undefined ? 0 : now - act.since);
  const progress: Record<string, CharProgress> = {};
  for (const v of views) {
    if (!act.chars.includes(v.hero.id)) continue;
    let cur = v;
    for (const atom of act.atoms) cur = new CharView(cur.graph, cur.hero, applyAtom(cur, atom), cur.opts);
    progress[v.hero.id] = cur.progress;
  }
  let next = timings;
  if (spent >= 60_000) {
    // Temps réparti entre les quêtes regroupées, selon leur durée estimée
    const base = act.atoms.reduce((n, a) => n + a.baseMinutes, 0);
    for (const a of act.atoms) {
      const [kind, key] = a.kind === 'donjon' ? ['donjon', String(a.dungeon)] : a.kind === 'almanax' ? ['almanax', 'jour'] : a.kind === 'recolte' || a.kind === 'artisanat' ? [a.kind, String(a.job)] : ['quete', String(a.quests[0])];
      next = addTiming(next, kind, key, a.baseMinutes, ((spent / 60_000) * a.baseMinutes) / base);
    }
  }
  return {
    session: { ...s, list: s.list.map((a) => (a.id === id ? { ...a, state: 'done', spent, since: undefined } : a)) },
    progress,
    timings: next,
  };
}

function rebuild(s: Session, req: PlanRequest, refused?: string): Session {
  const done = s.list.filter((a) => a.state === 'done');
  const todo = s.list.filter((a) => a.state === 'todo');
  const index = todo.findIndex((a) => a.id === refused);
  const act = index < 0 ? undefined : todo[index];
  const exclude = act ? [...new Set([...s.exclude, ...act.atoms.map((a) => baseKey(a.key))])] : s.exclude;
  // Un donjon déjà fait pendant la session n'est pas reproposé
  const closed = done.flatMap((a) => a.atoms.filter((x) => x.dungeon !== undefined).map((x) => baseKey(x.key)));
  const minutes = Math.max(0, s.minutes - usedMinutes(s));
  // Une activité refusée est remplacée ; du temps en plus ouvre de nouvelles places
  const places = Math.max(ACTIVITES_MAX - done.length, act ? todo.length : todo.length + 3);
  const plan = refill({ ...req, minutes, exclude: [...exclude, ...closed] }, todo.filter((a) => a !== act), act && { activity: act, index }, places);
  const old = new Map(todo.map((a) => [a.id, a]));
  return { ...s, exclude, list: [...done, ...plan.activities.map((a) => old.get(a.id) ?? asTodo(a))], travel: plan.travel, notes: plan.activities.length ? [] : plan.notes };
}

/** « Pas envie » : une autre activité prend sa place. */
export const refuseActivity = (s: Session, id: string, req: PlanRequest): Session => rebuild(s, req, id);

/** Il reste du temps : ajoute des activités sans toucher aux autres. */
export const extendSession = (s: Session, req: PlanRequest, minutes = 0): Session => rebuild({ ...s, minutes: s.minutes + minutes }, req);

/** « Bloqué » : mise de côté pour ces personnages, jusqu'à ce que le joueur la reprenne. */
export function putAside(p: CharProgress, act: Activity, reason: string, date: string): CharProgress {
  const aside = { ...p.aside };
  for (const a of act.atoms) aside[baseKey(a.key)] = { reason, date };
  return { ...p, aside };
}

export interface SessionSummary {
  id: string;
  date: string;
  minutes: number;
  chars: string[];
  activities: string[];
  /** Quêtes finies, et par combien de personnages. */
  quests: { id: number; chars: number }[];
  dungeons: number[];
  /** Quêtes devenues disponibles pour au moins un personnage. */
  unlocked: number[];
  dofus: { id: number; chars: string[] }[];
  kamas?: number;
}

/** Bilan : ce qui a avancé, ce qui est débloqué, et les kamas si le joueur a saisi son début et sa fin. */
export function summarize(s: Session, views: CharView[], now: number): SessionSummary {
  const done = s.list.filter((a) => a.state === 'done');
  const quests = new Map<number, number>();
  const unlocked = new Set<number>();
  const dofus = new Map<number, string[]>();
  for (const v of views) {
    const start = s.before[v.hero.id];
    if (!start) continue;
    const old = new CharView(v.graph, v.hero, start, v.opts);
    const had = new Set(start.done);
    const fresh = v.progress.done.filter((q) => !had.has(q));
    for (const q of fresh) quests.set(q, (quests.get(q) ?? 0) + 1);
    for (const q of old.unlockedBy(fresh)) if (v.status(q) !== 'bloquée' && v.status(q) !== 'faite') unlocked.add(q);
    for (const d of dofusGoals(v.world)) {
      const src = goalSource(v.world, { kind: 'dofus', id: d.id });
      const has = (x: CharView) => x.progress.dofus.includes(d.id) || (src?.ach !== undefined ? x.achievement(src.ach) : src?.quest !== undefined && x.quest(src.quest) === 'done');
      if (has(v) && !has(old)) dofus.set(d.id, [...(dofus.get(d.id) ?? []), v.hero.id]);
    }
  }
  const measured = done.reduce((n, a) => n + a.spent, 0) / 60_000;
  return {
    id: s.id,
    date: s.date,
    minutes: Math.round(measured > 0 ? usedMinutes(s) : Math.min((now - s.startedAt) / 60_000, usedMinutes(s))),
    chars: s.charIds,
    activities: done.map((a) => a.title),
    quests: [...quests].map(([id, chars]) => ({ id, chars })).sort((a, b) => b.chars - a.chars || a.id - b.id),
    dungeons: [...new Set(done.flatMap((a) => a.atoms.flatMap((x) => (x.dungeon === undefined ? [] : [x.dungeon]))))],
    unlocked: [...unlocked].sort((a, b) => a - b),
    dofus: [...dofus].map(([id, chars]) => ({ id, chars })),
    kamas: s.kamasStart !== undefined && s.kamasEnd !== undefined ? s.kamasEnd - s.kamasStart : undefined,
  };
}
