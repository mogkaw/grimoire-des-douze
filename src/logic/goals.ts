// Objectifs : un but (Dofus, série de quêtes, donjon, quête) et le chemin qu'il reste à chaque personnage.

import { DOFUS_AU_LONG_COURS, DOFUS_IGNORES, DOFUS_PAR_QUETE } from '../content/objectifs';
import { evaluate, impossible, leaves, mandatoryLeaves, missing, type Group, type Leaf, type Missing, type Node } from './criteria';
import { alignmentStep, type CharView, type QuestStatus } from './progress';
import type { World } from './world';

export type GoalKind = 'dofus' | 'succes' | 'quete' | 'donjon';
export interface GoalRef {
  kind: GoalKind;
  id: number;
}
export const goalKey = (g: GoalRef) => `${g.kind}:${g.id}`;

export interface PathQuest {
  id: number;
  status: QuestStatus;
}
export interface PathChoice {
  /** Possibilités, en clair. */
  options: string[];
  /** Celle retenue pour le calcul : la plus courte. */
  picked: number;
}
export interface PathNeed {
  text: string;
  /** Ce que l'appli ne peut pas suivre toute seule : défi, condition à vérifier en jeu. */
  verdict: 'non' | 'voir';
}
export interface GoalPath {
  goal: GoalRef;
  done: boolean;
  /** Nombre total de quêtes du chemin, finies comprises. */
  total: number;
  /** Quêtes restantes, dans l'ordre. */
  remaining: PathQuest[];
  choices: PathChoice[];
  needs: PathNeed[];
  /** Donjons du chemin et quêtes restantes qui y passent. */
  dungeons: { id: number; quests: number[] }[];
  /** Ressources à prévoir pour un personnage (hors objets reçus pendant la quête). */
  items: { id: number; n: number }[];
  /** Métiers à monter. id 0 : un métier au choix. */
  jobs: { id: number; level: number; ok: boolean }[];
  /** Alignement à atteindre, et quêtes d'alignement qui restent pour y arriver. */
  align?: { side?: number; level: number; ok: boolean; quests: number[] };
  /** Niveau le plus élevé demandé par le chemin. */
  level: number;
}

export function goalSource(world: World, g: GoalRef): { ach?: number; quest?: number } | undefined {
  if (g.kind === 'succes') return { ach: g.id };
  if (g.kind === 'quete') return { quest: g.id };
  if (g.kind === 'dofus') return DOFUS_PAR_QUETE[g.id] ? { quest: DOFUS_PAR_QUETE[g.id].quete } : world.dofusSource.get(g.id);
  return undefined;
}

export function goalLabel(world: World, g: GoalRef): string {
  if (g.kind === 'dofus') return world.itemName(g.id);
  if (g.kind === 'succes') return world.names.achievement(g.id);
  if (g.kind === 'donjon') return world.dungeons.get(g.id)?.name ?? 'Donjon';
  return world.names.quest(g.id);
}

/** Dofus proposés comme objectifs, du plus accessible au plus haut niveau. */
export function dofusGoals(world: World): { id: number; name: string; level: number }[] {
  return Object.entries(world.data.items)
    .filter(([id, i]) => i.t === 23 && !DOFUS_IGNORES.has(Number(id)) && goalSource(world, { kind: 'dofus', id: Number(id) }))
    .map(([id, i]) => ({ id: Number(id), name: i.n, level: i.l }))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, 'fr'));
}

/** Séries de quêtes : succès de quêtes qui demandent au moins trois quêtes. Regroupées par famille. */
export function seriesGoals(view: { world: World; graph: CharView['graph'] }): { cat: string; items: { id: number; name: string; level: number; quests: number[] }[] }[] {
  const w = view.world;
  const catName = new Map(w.data.achCats.map((c) => [c.id, c]));
  const out = new Map<string, { order: number; items: { id: number; name: string; level: number; quests: number[] }[] }>();
  for (const a of w.data.achievements) {
    const cat = catName.get(a.cat);
    if (cat?.parent !== 8) continue;
    const quests = mandatoryLeaves(w.achCrit.get(a.id)!)
      .filter((l) => l.code === 'Qf' && l.op === '=')
      .map((l) => Number(l.args[0]))
      .filter((q) => w.quests.has(q) && !w.quests.get(q)!.ev);
    if (quests.length < 3) continue;
    const g = out.get(cat.name) ?? { order: cat.order, items: [] };
    g.items.push({ id: a.id, name: a.name, level: a.lvl, quests: view.graph.ordered(quests) });
    out.set(cat.name, g);
  }
  return [...out.entries()]
    .sort((a, b) => a[1].order - b[1].order || a[0].localeCompare(b[0], 'fr'))
    .map(([cat, g]) => ({ cat, items: g.items.sort((a, b) => a.level - b.level || a.id - b.id) }));
}

const QUEST_ITEM = 3;

/** Objets à avoir pour des objectifs donnés, pour un personnage. Les objets de quête se trouvent en chemin. */
export function neededItems(world: World, objectives: { t: number; p: number[] }[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const o of objectives) {
    const [id, n] = o.t === 2 || o.t === 3 ? [o.p[1], o.p[2] ?? 1] : o.t === 17 ? [o.p[0], o.p[1] ?? 1] : [0, 0];
    const item = world.data.items[id];
    if (!item || item.c === QUEST_ITEM) continue;
    out.set(id, (out.get(id) ?? 0) + Math.max(1, n));
  }
  return out;
}

/** Objets demandés par la condition de départ elle-même. */
export function criterionItems(world: World, node: Node): Map<number, number> {
  const out = new Map<number, number>();
  for (const l of mandatoryLeaves(node)) {
    if (l.code !== 'PO' || (l.op !== '=' && l.op !== '>')) continue;
    const id = Number(l.args[0]);
    if (world.data.items[id]) out.set(id, Math.max(out.get(id) ?? 0, l.op === '>' ? Number(l.args[1] ?? 0) + 1 : 1));
  }
  return out;
}

interface Draft {
  quests: Set<number>;
  ach: Set<number>;
  choices: PathChoice[];
  needs: Map<string, PathNeed>;
  seen: Set<string>;
}

/** Ajoute tout ce que demande une condition. Pour un choix « | », la branche la plus courte est suivie. */
function follow(view: CharView, owner: string, node: Node, d: Draft): void {
  const w = view.world;
  const ctx = view.context(owner);
  if (evaluate(node, ctx) === 'oui') return;
  if (node.kind === 'leaf') return followLeaf(view, node, d);
  if (node.kind === 'and') {
    for (const n of node.items) follow(view, owner, n, d);
    return;
  }
  {
    const open = node.items.filter((n) => !impossible(n, ctx) && !mandatoryLeaves(n).some((l) => l.code === 'Qf' && l.op === '=' && view.neverFor(Number(l.args[0]))));
    if (!open.length) return;
    const sizes = open.map((n) => {
      const t: Draft = { quests: new Set(d.quests), ach: new Set(d.ach), choices: [], needs: new Map(), seen: new Set(d.seen) };
      const before = t.quests.size;
      follow(view, owner, n, t);
      return (t.quests.size - before) * 10 + t.needs.size;
    });
    const picked = sizes.indexOf(Math.min(...sizes));
    // Un choix ne mérite d'être montré que s'il porte sur des quêtes ou des succès différents
    const labels = open.map((n) => optionLabel(w, n));
    if (open.length > 1 && new Set(labels).size > 1 && labels.every(Boolean)) d.choices.push({ options: labels, picked });
    follow(view, owner, open[picked], d);
  }
}

function optionLabel(w: World, n: Node): string {
  const ids = [...new Set(leaves(n).filter((l) => ['Qf', 'Qa', 'Qc'].includes(l.code) && l.op !== '!').map((l) => Number(l.args[0])))];
  const ach = leaves(n).filter((l) => l.code === 'OA' && l.op === '=').map((l) => Number(l.args[0]));
  return [...ids.map((q) => `« ${w.names.quest(q)} »`), ...ach.map((a) => `succès « ${w.names.achievement(a)} »`)].join(' + ');
}

function followLeaf(view: CharView, l: Leaf, d: Draft): void {
  const n = Number(l.args[0]);
  if (((l.code === 'Qf' || l.code === 'Qa' || l.code === 'Qc') && l.op === '=') || (l.code === 'QF' && l.op === '>')) return addQuest(view, n, d);
  if (l.code === 'Qo') {
    const q = view.world.objectives.get(n)?.quest;
    if (q !== undefined) addQuest(view, q, d);
    return;
  }
  if (l.code === 'OA' && l.op === '=') return addAchievement(view, n, d);
}

function addQuest(view: CharView, id: number, d: Draft): void {
  if (d.quests.has(id) || !view.world.quests.has(id)) return;
  d.quests.add(id);
  if (view.quest(id) === 'done') return;
  follow(view, `q${id}`, view.world.questCrit.get(id)!, d);
}

function addAchievement(view: CharView, id: number, d: Draft): void {
  if (d.ach.has(id) || view.achievement(id)) return;
  d.ach.add(id);
  const a = view.world.achievements.get(id);
  if (!a) return;
  const node = view.world.achCrit.get(id)! as Group;
  follow(view, `a${id}`, node, d);
  // Objectifs du succès que l'appli ne suit pas : battre un boss avec un défi, parler à un dieu…
  const shown = a.obj.filter(([, , c]) => c);
  node.items.forEach((n, i) => {
    const text = shown[i]?.[1] || a.name;
    if (leaves(n).some((l) => ['Qf', 'QF', 'OA', 'Qo', 'PL', 'SC', 'Sc'].includes(l.code))) return;
    const v = evaluate(n, view.context(`a${id}`));
    if (v !== 'oui') d.needs.set(`${id}:${i}`, { text: `${text} (succès « ${a.name} »)`, verdict: v });
  });
}

export function goalPath(view: CharView, goal: GoalRef): GoalPath {
  const w = view.world;
  const d: Draft = { quests: new Set(), ach: new Set(), choices: [], needs: new Map(), seen: new Set() };
  const src = goalSource(w, goal);
  let done = goal.kind === 'dofus' && view.progress.dofus.includes(goal.id);
  if (goal.kind === 'donjon') {
    const kill = w.dungeons.get(goal.id)?.ach[0];
    done = kill !== undefined && view.achievement(kill);
  } else if (src?.ach !== undefined) done ||= view.achievement(src.ach);
  else if (src?.quest !== undefined) done ||= view.quest(src.quest) === 'done';

  if (!done && src?.ach !== undefined) addAchievement(view, src.ach, d);
  if (!done && src?.quest !== undefined) addQuest(view, src.quest, d);

  const all = src ? view.graph.closure(src.quest !== undefined ? [src.quest] : [], src.ach !== undefined ? [src.ach] : []).quests : new Set<number>();
  for (const q of d.quests) all.add(q);
  const ids = view.graph.ordered([...d.quests].filter((q) => view.quest(q) !== 'done'));

  const dungeons = new Map<number, Set<number>>();
  const items = new Map<number, number>();
  const jobs = new Map<number, number>();
  let side: number | undefined;
  let alignLevel = 0;
  let level = 0;
  for (const id of ids) {
    const node = w.questCrit.get(id)!;
    const rest = view.remaining(id);
    for (const o of rest) if (o.d !== undefined) dungeons.set(o.d, (dungeons.get(o.d) ?? new Set()).add(id));
    for (const [i, n] of [...neededItems(w, rest), ...criterionItems(w, node)]) items.set(i, (items.get(i) ?? 0) + n);
    for (const o of rest) {
      const r = o.t === 17 ? w.data.recipes[o.p[0]] : undefined;
      if (r) jobs.set(r.j, Math.max(jobs.get(r.j) ?? 0, r.l));
    }
    for (const l of mandatoryLeaves(node)) {
      const n = Number(l.args[0]);
      if (l.code === 'PL' && l.op === '>') level = Math.max(level, n + 1);
      if ((l.code === 'PJ' || l.code === 'Pj') && l.op === '>') {
        const j = l.args[0] === 'a' ? 0 : n;
        jobs.set(j, Math.max(jobs.get(j) ?? 0, Number(l.args[1] ?? 0) + 1));
      }
      if (l.code === 'Ps' && l.op === '=') side = n;
      if (l.code === 'Pa') alignLevel = Math.max(alignLevel, l.op === '>' ? n + 1 : l.op === '=' ? n : 0);
    }
  }
  const p = view.progress;
  const needAlign = side !== undefined || alignLevel > 0;
  const alignQuests: number[] = [];
  const mySide = side ?? p.align.side;
  if (needAlign && mySide && (p.align.side === undefined || p.align.side === mySide))
    for (const [id, q] of w.quests) {
      const at = q.rep === 0 ? alignmentStep(w, id) : undefined;
      if (at?.side === mySide && at.level >= (p.align.level ?? 0) && at.level < alignLevel && view.quest(id) !== 'done') alignQuests.push(id);
    }
  return {
    goal,
    done,
    total: Math.max(all.size, done ? 0 : d.quests.size),
    remaining: ids.map((id) => ({ id, status: view.status(id) })),
    choices: d.choices,
    needs: [...d.needs.values()],
    dungeons: [...dungeons].map(([id, q]) => ({ id, quests: [...q] })).sort((a, b) => b.quests.length - a.quests.length || a.id - b.id),
    items: [...items].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n || a.id - b.id),
    // Tout le monde a déjà chaque métier au niveau 1
    jobs: [...jobs].filter(([, lvl]) => lvl > 1).map(([id, lvl]) => ({ id, level: lvl, ok: (id === 0 ? Math.max(0, ...Object.values(p.jobs)) : (p.jobs[id] ?? 0)) >= lvl })).sort((a, b) => b.level - a.level || a.id - b.id),
    align: needAlign ? { side, level: alignLevel, ok: (side === undefined || p.align.side === side) && (p.align.level ?? 0) >= alignLevel, quests: view.graph.ordered(alignQuests) } : undefined,
    level,
  };
}

export type CellStatus = 'faite' | 'en cours' | 'disponible' | 'bloquée' | 'à vérifier';

/** Résumé d'un objectif pour une case du tableau d'équipe. */
export function goalStatus(path: GoalPath): CellStatus {
  if (path.done) return 'faite';
  const s = path.remaining.map((q) => q.status);
  if (s.includes('en cours') || (path.remaining.length < path.total && s.some((x) => x === 'disponible'))) return 'en cours';
  if (s.includes('disponible')) return 'disponible';
  if (s.includes('à vérifier') || (!s.length && path.needs.length)) return 'à vérifier';
  return 'bloquée';
}

/** Premier obstacle d'un chemin : la quête la plus avancée qu'on ne peut pas commencer, et pourquoi. */
export function goalBlock(view: CharView, path: GoalPath): { quest: number; missing: Missing[] } | undefined {
  for (const q of path.remaining) {
    if (q.status !== 'bloquée' && q.status !== 'à vérifier') continue;
    // Une quête bloquée par une autre quête du chemin n'est pas l'obstacle de fond
    const m = missing(view.world.questCrit.get(q.id)!, view.context(`q${q.id}`));
    const onlyQuests = m.every((x) => x.kind === 'leaf' && ['Qf', 'Qa', 'Qo', 'QF', 'OA'].includes(x.leaf.code));
    if (!onlyQuests) return { quest: q.id, missing: m };
  }
  return undefined;
}

/** Objectif conseillé : le Dofus le plus proche, à la portée des personnages. */
export function suggestGoal(views: CharView[]): GoalRef | undefined {
  if (!views.length) return undefined;
  const w = views[0].world;
  let best: { ref: GoalRef; score: number } | undefined;
  for (const d of dofusGoals(w)) {
    if (DOFUS_AU_LONG_COURS[d.id]) continue;
    const ref: GoalRef = { kind: 'dofus', id: d.id };
    let score = 0;
    let useful = 0;
    for (const v of views) {
      const p = goalPath(v, ref);
      if (p.done) continue;
      if (!p.remaining.length || p.level > v.hero.level || w.quests.get(p.remaining[0].id)?.ev) {
        score += 1000;
        continue;
      }
      if (p.remaining.some((q) => q.status === 'disponible' || q.status === 'en cours')) useful++;
      score += p.remaining.length + p.needs.length * 3;
    }
    if (useful === 0) continue;
    const s = score / useful;
    if (!best || s < best.score) best = { ref, score: s };
  }
  return best?.ref;
}
