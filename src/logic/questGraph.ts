// Graphe des quêtes : qui débloque quoi. Il signale les anomalies des données au lieu de planter.

import { choices, leaves, mandatoryLeaves, type Group, type Node } from './criteria';
import type { World } from './world';

export interface Prereqs {
  /** Quêtes à avoir finies, hors choix « | ». */
  quests: number[];
  /** Quêtes à avoir en cours, hors choix. */
  active: number[];
  /** Succès à avoir, hors choix. */
  achievements: number[];
  choices: Group[];
}

export interface GraphReport {
  quests: number;
  /** Groupes de quêtes qui s'attendent mutuellement. */
  loops: number[][];
  /** Références à une quête ou un succès absent de la base. */
  missing: { from: string; to: string }[];
  unreadable: string[];
}

const unique = (a: number[]) => [...new Set(a)];

function direct(node: Node, world: World): Prereqs {
  const m = mandatoryLeaves(node);
  // « Qo>123 » : avoir passé une étape, donc avoir au moins commencé sa quête
  const steps = m.filter((l) => l.code === 'Qo').map((l) => world.objectives.get(Number(l.args[0]))?.quest);
  return {
    quests: unique(m.filter((l) => (l.code === 'Qf' && l.op === '=') || (l.code === 'QF' && l.op === '>')).map((l) => Number(l.args[0]))),
    active: unique([...m.filter((l) => l.code === 'Qa' && l.op === '=').map((l) => Number(l.args[0])), ...steps.filter((q): q is number => q !== undefined)]),
    achievements: unique(m.filter((l) => l.code === 'OA' && l.op === '=').map((l) => Number(l.args[0]))),
    choices: choices(node),
  };
}

export class QuestGraph {
  readonly prereqs = new Map<number, Prereqs>();
  readonly achPrereqs = new Map<number, Prereqs>();
  /** Quête → quêtes qui la demandent (obligatoirement ou dans un choix). */
  readonly unlocks = new Map<number, number[]>();
  readonly report: GraphReport;
  /** Quêtes répétables dont une seule se fait par période (« ne pas avoir X en cours »). */
  readonly exclusive = new Map<number, number[]>();
  /** Rang d'une quête dans l'ordre logique : une quête vient toujours après ses prérequis. */
  readonly rank = new Map<number, number>();

  constructor(readonly world: World) {
    const missing: GraphReport['missing'] = [];
    for (const [id, node] of world.questCrit) this.prereqs.set(id, direct(node, world));
    for (const [id, node] of world.achCrit) this.achPrereqs.set(id, direct(node, world));

    const scan = (from: string, node: Node, quest?: number) => {
      for (const l of leaves(node)) {
        const n = Number(l.args[0]);
        if (['Qf', 'QF', 'Qa', 'Qc'].includes(l.code)) {
          if (!world.quests.has(n)) missing.push({ from, to: `quête ${n}` });
          else if (quest !== undefined && l.op !== '!') this.unlocks.set(n, [...(this.unlocks.get(n) ?? []), quest]);
        }
        if (l.code === 'Qo' && !world.objectives.has(n)) missing.push({ from, to: `étape de quête ${n}` });
        if (l.code === 'OA' && !world.achievements.has(n)) missing.push({ from, to: `succès ${n}` });
      }
    };
    for (const [id, node] of world.questCrit) scan(`quête ${id}`, node, id);
    for (const [id, node] of world.achCrit) scan(`succès ${id}`, node);
    for (const [k, v] of this.unlocks) this.unlocks.set(k, unique(v));

    const link = (a: number, b: number) => this.exclusive.set(a, unique([...(this.exclusive.get(a) ?? []), b]));
    for (const [id, node] of world.questCrit) {
      if (!world.quests.get(id)?.rep) continue;
      for (const l of mandatoryLeaves(node)) {
        const n = Number(l.args[0]);
        const sibling = (l.code === 'Qa' && l.op === '!') || (l.code === 'Qc' && l.op === '=');
        if (sibling && n !== id && world.quests.get(n)?.rep === world.quests.get(id)!.rep) {
          link(id, n);
          link(n, id);
        }
      }
    }

    const { order, loops } = this.sort();
    order.forEach((id, i) => this.rank.set(id, i));
    this.report = { quests: world.quests.size, loops, missing, unreadable: world.unreadable };
  }

  /** Prérequis directs d'une quête, succès compris (un succès renvoie aux quêtes qu'il demande). */
  private before(id: number, seen = new Set<number>()): number[] {
    const p = this.prereqs.get(id);
    if (!p) return [];
    return unique([...p.quests, ...p.active, ...p.achievements.flatMap((a) => this.achievementQuests(a, seen))]).filter((q) => this.world.quests.has(q));
  }

  /** Quêtes obligatoires d'un succès (et des succès qu'il demande). */
  achievementQuests(ach: number, seen = new Set<number>()): number[] {
    if (seen.has(ach)) return [];
    seen.add(ach);
    const p = this.achPrereqs.get(ach);
    if (!p) return [];
    return unique([...p.quests, ...p.active, ...p.achievements.flatMap((a) => this.achievementQuests(a, seen))]).filter((q) => this.world.quests.has(q));
  }

  /** Tri logique (algorithme de Tarjan, sans récursion) : donne aussi les boucles. */
  private sort(): { order: number[]; loops: number[][] } {
    const index = new Map<number, number>();
    const low = new Map<number, number>();
    const onStack = new Set<number>();
    const stack: number[] = [];
    const order: number[] = [];
    const loops: number[][] = [];
    let n = 0;
    const ids = [...this.world.quests.values()].sort((a, b) => a.lmin - b.lmin || a.id - b.id).map((q) => q.id);
    for (const root of ids) {
      if (index.has(root)) continue;
      const work: { id: number; next: number; edges: number[] }[] = [];
      const open = (id: number) => {
        index.set(id, n);
        low.set(id, n++);
        stack.push(id);
        onStack.add(id);
        work.push({ id, next: 0, edges: this.before(id).sort((a, b) => a - b) });
      };
      open(root);
      while (work.length) {
        const f = work[work.length - 1];
        if (f.next < f.edges.length) {
          const to = f.edges[f.next++];
          if (!index.has(to)) open(to);
          else if (onStack.has(to)) low.set(f.id, Math.min(low.get(f.id)!, index.get(to)!));
          continue;
        }
        work.pop();
        const parent = work[work.length - 1];
        if (parent) low.set(parent.id, Math.min(low.get(parent.id)!, low.get(f.id)!));
        if (low.get(f.id) === index.get(f.id)) {
          const group: number[] = [];
          let x: number;
          do {
            x = stack.pop()!;
            onStack.delete(x);
            group.push(x);
          } while (x !== f.id);
          order.push(...group.sort((a, b) => a - b));
          if (group.length > 1 || this.before(f.id).includes(f.id)) loops.push(group);
        }
      }
    }
    return { order, loops };
  }

  /**
   * Tout ce qui est forcément fait quand une quête est finie.
   * Les choix « | » ne sont jamais tranchés : ils sont rendus à part, pour poser la question.
   */
  closure(quests: number[], achievements: number[] = []): { quests: Set<number>; achievements: Set<number>; choices: { owner: { quest?: number; ach?: number }; group: Group }[] } {
    const q = new Set<number>();
    const a = new Set<number>();
    const ch: { owner: { quest?: number; ach?: number }; group: Group }[] = [];
    const todo: { quest?: number; ach?: number }[] = [...quests.map((quest) => ({ quest })), ...achievements.map((ach) => ({ ach }))];
    while (todo.length) {
      const t = todo.pop()!;
      let p: Prereqs | undefined;
      if (t.quest !== undefined) {
        if (q.has(t.quest) || !this.world.quests.has(t.quest)) continue;
        q.add(t.quest);
        p = this.prereqs.get(t.quest);
      } else {
        if (a.has(t.ach!) || !this.world.achievements.has(t.ach!)) continue;
        a.add(t.ach!);
        p = this.achPrereqs.get(t.ach!);
      }
      if (!p) continue;
      for (const id of p.quests) todo.push({ quest: id });
      for (const id of p.achievements) todo.push({ ach: id });
      for (const group of p.choices) ch.push({ owner: t, group });
    }
    return { quests: q, achievements: a, choices: ch };
  }

  /** Trie des quêtes dans l'ordre logique. */
  ordered(ids: Iterable<number>): number[] {
    return [...ids].sort((a, b) => (this.rank.get(a) ?? 1e9) - (this.rank.get(b) ?? 1e9) || a - b);
  }
}
