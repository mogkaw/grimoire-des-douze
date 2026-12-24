// Progression d'un personnage : ce qui est fait, en cours, disponible, bloqué ou à vérifier.
// Module pur : chaque fonction rend une nouvelle progression, ce qui rend « Annuler » immédiat.

import {
  evaluate,
  impossible,
  leaves,
  mandatoryLeaves,
  missing,
  type CriteriaContext,
  type Group,
  type Leaf,
  type Missing,
  type Node,
  type Verdict,
} from './criteria';
import type { QuestGraph } from './questGraph';
import type { World } from './world';

export interface CharProgress {
  /** Quêtes finies au moins une fois. */
  done: number[];
  /** Quêtes en cours → objectifs déjà faits. */
  active: Record<number, number[]>;
  /** Succès déclarés. Ceux qui se déduisent des quêtes n'ont pas besoin d'y être. */
  ach: number[];
  /** Dofus obtenus (objets). */
  dofus: number[];
  jobs: Record<number, number>;
  align: { side?: number; level?: number; rank?: number };
  subscriber?: boolean;
  /** Quêtes répétables → dernière date, AAAA-MM-JJ. */
  daily: Record<number, string>;
  /** Conditions vérifiées en jeu par le joueur : « q123|BT=1 ». */
  confirmed: string[];
  /** Activités mises de côté : clé → raison et date. */
  aside: Record<string, { reason: string; date: string }>;
  /** Questions auxquelles le joueur a répondu « je ne sais plus ». */
  skipped: string[];
}

export const emptyProgress = (): CharProgress => ({ done: [], active: {}, ach: [], dofus: [], jobs: {}, align: {}, daily: {}, confirmed: [], aside: {}, skipped: [] });

export interface Hero {
  id: string;
  name: string;
  classId: number;
  level: number;
}

export type QuestStatus = 'faite' | 'en cours' | 'disponible' | 'bloquée' | 'à vérifier';

export interface ViewOptions {
  /** Date du jour en France, AAAA-MM-JJ. */
  date: string;
  serverType?: number;
  /** Contenus du serveur confirmés ouverts : « Sc=702 ». */
  open?: ReadonlySet<string>;
}

/** Date du jour pour le jeu : l'Almanax change à minuit, heure de Paris. */
export const parisDate = (d = new Date()): string => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(d);

const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/** Semaine de jeu : elle commence le mardi, jour où toutes les quêtes hebdomadaires reviennent (note de mise à jour 2.16). */
const gameWeek = (iso: string) => Math.floor((dayNumber(iso) - 5) / 7); // le jour 5 (6 janvier 1970) est un mardi

/** Une condition « Sc » est un réglage du serveur : elle vaut pour tous les personnages. */
export const isServerWide = (raw: string) => raw.startsWith('Sc');

export class CharView {
  private readonly doneSet: Set<number>;
  private readonly achSet: Set<number>;
  private readonly almanaxDay?: number;
  private readonly statusCache = new Map<number, QuestStatus>();
  private readonly achCache = new Map<number, boolean>();

  constructor(
    readonly graph: QuestGraph,
    readonly hero: Hero,
    readonly progress: CharProgress,
    readonly opts: ViewOptions,
  ) {
    this.doneSet = new Set(progress.done);
    this.achSet = new Set(progress.ach);
    this.almanaxDay = this.world.almanax(opts.date)?.day;
  }

  get world(): World {
    return this.graph.world;
  }

  quest(id: number): 'done' | 'active' | 'none' {
    // Une quête répétable peut être finie ET reprise : « en cours » l'emporte alors.
    if (this.progress.active[id]) return this.doneSet.has(id) && !this.world.quests.get(id)?.rep ? 'done' : 'active';
    return this.doneSet.has(id) ? 'done' : 'none';
  }

  /** Quête répétable déjà faite pour la période en cours, elle ou une quête qui la remplace. */
  repeatDone(id: number): boolean {
    return this.repeatedSelf(id) || (this.graph.exclusive.get(id) ?? []).some((x) => this.repeatedSelf(x));
  }

  private repeatedSelf(id: number): boolean {
    const q = this.world.quests.get(id);
    const last = this.progress.daily[id];
    if (!q || !last) return false;
    const gap = dayNumber(this.opts.date) - dayNumber(last);
    if (gap < 0) return true;
    return q.rep === 1 ? gap < 1 : q.rep === 2 ? gameWeek(this.opts.date) === gameWeek(last) : q.rep === 3 ? gap < 300 : false;
  }

  achievement(id: number): boolean {
    if (this.achSet.has(id)) return true;
    const hit = this.achCache.get(id);
    if (hit !== undefined) return hit;
    this.achCache.set(id, false); // garde-fou : un succès qui se demande lui-même
    const node = this.world.achCrit.get(id);
    const ok = !!node && leaves(node).length > 0 && evaluate(node, this.context(`a${id}`)) === 'oui';
    this.achCache.set(id, ok);
    return ok;
  }

  /** Contexte pour lire une condition. `owner` : quête (« q12 ») ou succès (« a12 ») qui la porte. */
  context(owner: string, override?: { done?: ReadonlySet<number> }): CriteriaContext {
    const p = this.progress;
    return {
      level: this.hero.level,
      classId: this.hero.classId,
      quest: (id) => (override?.done?.has(id) ? 'done' : this.quest(id)),
      objective: (id) => {
        const o = this.world.objectives.get(id);
        return o && p.active[o.quest]?.includes(id) ? true : undefined;
      },
      objectiveQuest: (id) => this.world.objectives.get(id)?.quest,
      available: (id) => {
        const s = this.status(id);
        return s === 'disponible' ? 'oui' : s === 'à vérifier' ? 'voir' : 'non';
      },
      achievement: (id) => this.achievement(id),
      job: (id) => p.jobs[id],
      bestJob: Object.keys(p.jobs).length ? Math.max(...Object.values(p.jobs)) : undefined,
      alignSide: p.align.side,
      alignLevel: p.align.level,
      alignRank: p.align.rank,
      almanaxDay: this.almanaxDay,
      serverType: this.opts.serverType,
      subscriber: p.subscriber,
      confirmed: (raw) => (isServerWide(raw) ? !!this.opts.open?.has(raw) : p.confirmed.includes(`${owner}|${raw}`)),
    };
  }

  verdict(id: number, override?: { done?: ReadonlySet<number> }): Verdict {
    const node = this.world.questCrit.get(id);
    return node ? evaluate(node, this.context(`q${id}`, override)) : 'voir';
  }

  status(id: number): QuestStatus {
    const hit = this.statusCache.get(id);
    if (hit) return hit;
    this.statusCache.set(id, 'bloquée'); // garde-fou contre une boucle « quête disponible »
    const q = this.world.quests.get(id);
    let s: QuestStatus;
    if (!q) s = 'à vérifier';
    else if (q.rep === 0 ? this.doneSet.has(id) : this.repeatDone(id)) s = 'faite';
    else if (this.progress.active[id]) s = 'en cours';
    else {
      const v = this.verdict(id);
      s = v === 'oui' ? 'disponible' : v === 'non' ? 'bloquée' : 'à vérifier';
    }
    this.statusCache.set(id, s);
    return s;
  }

  /** Ce qui manque pour commencer une quête. */
  questMissing(id: number): Missing[] {
    const node = this.world.questCrit.get(id);
    return node ? missing(node, this.context(`q${id}`)) : [];
  }

  /** La quête ne concernera jamais ce personnage (autre classe, autre type de serveur). */
  neverFor(id: number): boolean {
    const node = this.world.questCrit.get(id);
    return !!node && impossible(node, this.context(`q${id}`));
  }

  /** Objectifs restants d'une quête. */
  remaining(id: number) {
    const did = new Set(this.progress.active[id] ?? []);
    return this.world.objectivesOf(id).filter((o) => !did.has(o.id));
  }

  /** Quêtes débloquées si on finit `ids` : elles deviennent disponibles alors qu'elles ne l'étaient pas. */
  unlockedBy(ids: number[]): number[] {
    const done = new Set(ids);
    const next = new Set(ids.flatMap((id) => this.graph.unlocks.get(id) ?? []));
    return [...next].filter((u) => {
      if (done.has(u)) return false;
      const q = this.world.quests.get(u);
      if (!q || q.ev || this.status(u) !== 'bloquée') return false;
      return this.verdict(u, { done }) !== 'non';
    });
  }
}

// ─── Déclarer ────────────────────────────────────────────────────────────────

export interface ChoiceOption {
  label: string;
  quests: number[];
  achievements: number[];
  /** Quêtes seulement commencées dans cette option. */
  active: number[];
}
export interface ChoiceQuestion {
  key: string;
  /** Quête ou succès qui pose la condition. */
  owner: string;
  options: ChoiceOption[];
  /** Une seule réponse possible pour ce personnage (sa classe) : elle est présélectionnée. */
  only: boolean;
}

export interface DeclareResult {
  progress: CharProgress;
  /** Quêtes ajoutées, y compris celles déduites. */
  added: number[];
  questions: ChoiceQuestion[];
}

const rawOf = (n: Node): string => (n.kind === 'leaf' ? n.raw : `(${n.items.map(rawOf).join(n.kind === 'and' ? '&' : '|')})`);
const isDone = (l: Leaf) => (l.code === 'Qf' && l.op === '=') || (l.code === 'QF' && l.op === '>');

const sorted = (s: Iterable<number>) => [...new Set(s)].sort((a, b) => a - b);

function withDone(p: CharProgress, quests: Iterable<number>, achievements: Iterable<number> = []): CharProgress {
  const active = { ...p.active };
  for (const q of quests) delete active[q];
  return { ...p, done: sorted([...p.done, ...quests]), ach: sorted([...p.ach, ...achievements]), active };
}

/** Transforme un choix « | » en question, ou rien s'il n'y a rien à demander. */
function question(view: CharView, owner: { quest?: number; ach?: number }, group: Group): ChoiceQuestion | null {
  const w = view.world;
  const ownerKey = owner.quest !== undefined ? `q${owner.quest}` : `a${owner.ach}`;
  const ctx = view.context(ownerKey);
  if (evaluate(group, ctx) === 'oui') return null;
  const options: ChoiceOption[] = [];
  for (const item of group.items) {
    if (impossible(item, ctx)) continue;
    const m = mandatoryLeaves(item);
    const quests = m.filter(isDone).map((l) => Number(l.args[0]));
    const achievements = m.filter((l) => l.code === 'OA' && l.op === '=').map((l) => Number(l.args[0]));
    const active = m.filter((l) => l.code === 'Qa' && l.op === '=').map((l) => Number(l.args[0]));
    if (!quests.length && !achievements.length && !active.length) continue;
    if (quests.some((q) => view.neverFor(q))) continue;
    const label = [
      ...quests.map((q) => `« ${w.names.quest(q)} » finie`),
      ...achievements.map((a) => `succès « ${w.names.achievement(a)} » obtenu`),
      ...active.map((q) => `« ${w.names.quest(q)} » encore en cours`),
    ].join(' et ');
    if (!options.some((o) => o.label === label)) options.push({ label, quests, achievements, active });
  }
  if (!options.length) return null;
  const key = options.map((o) => o.label).join('|');
  if (view.progress.skipped.includes(key)) return null;
  return {
    key,
    owner: owner.quest !== undefined ? w.names.quest(owner.quest) : w.names.achievement(owner.ach!),
    options,
    only: options.length === 1,
  };
}

/** Questions encore ouvertes pour tout ce que le personnage a déjà fini. */
export function openQuestions(view: CharView, quests: Iterable<number> = view.progress.done, achievements: Iterable<number> = view.progress.ach): ChoiceQuestion[] {
  const g = view.graph;
  const out = new Map<string, ChoiceQuestion>();
  const scan = (owner: { quest?: number; ach?: number }, groups: Group[]) => {
    for (const group of groups) {
      const q = question(view, owner, group);
      if (q && !out.has(q.key)) out.set(q.key, q);
    }
  };
  for (const id of quests) scan({ quest: id }, g.prereqs.get(id)?.choices ?? []);
  for (const id of achievements) scan({ ach: id }, g.achPrereqs.get(id)?.choices ?? []);
  return [...out.values()];
}

/**
 * Déclare des quêtes (et succès) finis. Tous les prérequis obligatoires sont marqués.
 * Un choix « | » n'est jamais tranché : il revient sous forme de question.
 */
export function declareDone(view: CharView, quests: number[], achievements: number[] = []): DeclareResult {
  const c = view.graph.closure(quests, achievements);
  const before = new Set(view.progress.done);
  const progress = withDone(view.progress, c.quests, c.achievements);
  // « Avoir la quête X en cours » pour commencer Y : si Y est finie, X a forcément été commencée.
  const finished = new Set(progress.done);
  for (const id of c.quests)
    for (const parent of view.graph.prereqs.get(id)?.active ?? [])
      if (!finished.has(parent) && view.world.quests.get(parent)?.rep === 0) progress.active[parent] ??= [];
  const after = new CharView(view.graph, view.hero, progress, view.opts);
  return { progress, added: [...c.quests].filter((q) => !before.has(q)), questions: openQuestions(after, c.quests, c.achievements) };
}

/** Réponse à une question : l'option choisie, ou null pour « je ne sais plus ». */
export function answerChoice(view: CharView, q: ChoiceQuestion, option: ChoiceOption | null): DeclareResult {
  if (!option) return { progress: { ...view.progress, skipped: [...view.progress.skipped, q.key] }, added: [], questions: [] };
  const r = declareDone(view, option.quests, option.achievements);
  const active = { ...r.progress.active };
  for (const id of option.active) if (!r.progress.done.includes(id)) active[id] = active[id] ?? [];
  // Réponse notée : la même question ne revient pas, même si la quête est seulement en cours.
  return { ...r, progress: { ...r.progress, active, skipped: [...r.progress.skipped, q.key] } };
}

/** Dofus obtenu : tout son chemin obligatoire est marqué. */
export function declareDofus(view: CharView, item: number, source: { ach?: number; quest?: number } | undefined): DeclareResult {
  const r = declareDone(view, source?.quest !== undefined ? [source.quest] : [], source?.ach !== undefined ? [source.ach] : []);
  return { ...r, progress: { ...r.progress, dofus: sorted([...r.progress.dofus, item]) } };
}

/** Rang porté dans un ordre à un niveau d'alignement donné. */
export function rankIn(world: World, order: number | undefined, level: number): number | undefined {
  if (order === undefined) return undefined;
  const list = Object.entries(world.data.alignRanks).filter(([, r]) => r.order === order && r.min <= level);
  return list.length ? Number(list.sort((a, b) => b[1].min - a[1].min)[0][0]) : undefined;
}

/** Quête d'alignement : le camp et le niveau exact qu'elle demande. */
export function alignmentStep(world: World, id: number): { side: number; level: number } | undefined {
  const node = world.questCrit.get(id);
  if (!node) return undefined;
  const m = mandatoryLeaves(node);
  const side = m.find((l) => l.code === 'Ps' && l.op === '=');
  const at = m.find((l) => l.code === 'Pa' && l.op === '=');
  return side && at ? { side: Number(side.args[0]), level: Number(at.args[0]) } : undefined;
}

/** Alignement : un niveau N veut dire que les quêtes d'alignement jusqu'à N ont été faites. */
export function declareAlignment(view: CharView, side: number | undefined, level: number | undefined, rank?: number): DeclareResult {
  const base: CharProgress = { ...view.progress, align: { side, level, rank } };
  const v = new CharView(view.graph, view.hero, base, view.opts);
  if (!side || level === undefined) return { progress: base, added: [], questions: [] };
  // Plusieurs quêtes pour un même niveau : une seule suffisait, on ne devine pas laquelle.
  const byLevel = new Map<number, number[]>();
  for (const [id, q] of view.world.quests) {
    const at = alignmentStep(view.world, id);
    if (q.rep === 0 && at?.side === side && at.level < level) byLevel.set(at.level, [...(byLevel.get(at.level) ?? []), id]);
  }
  return declareDone(
    v,
    [...byLevel.values()].filter((x) => x.length === 1).map((x) => x[0]),
  );
}

/** Retire une quête finie, et tout ce qui n'a pu être fait qu'après elle. */
export function undeclare(view: CharView, id: number): CharProgress {
  const drop = new Set([id]);
  const todo = [id];
  while (todo.length) {
    const cur = todo.pop()!;
    for (const u of view.graph.unlocks.get(cur) ?? []) {
      if (drop.has(u) || !view.graph.prereqs.get(u)?.quests.includes(cur)) continue;
      drop.add(u);
      todo.push(u);
    }
  }
  const p = view.progress;
  const active = { ...p.active };
  for (const q of drop) delete active[q];
  const ach = p.ach.filter((a) => !view.graph.achievementQuests(a).some((q) => drop.has(q)));
  const dofus = p.dofus.filter((i) => {
    const s = view.world.dofusSource.get(i);
    return !s || (s.ach !== undefined ? ach.includes(s.ach) || !p.ach.includes(s.ach) : !drop.has(s.quest!));
  });
  return { ...p, done: p.done.filter((q) => !drop.has(q)), active, ach, dofus };
}

/** Le Dofus n'est finalement pas obtenu : la dernière quête de son chemin redevient à faire. */
export function undeclareDofus(view: CharView, item: number, source: { ach?: number; quest?: number } | undefined): CharProgress {
  const p = { ...view.progress, dofus: view.progress.dofus.filter((d) => d !== item) };
  const last = source?.quest ?? (source?.ach === undefined ? undefined : view.graph.ordered(view.graph.achievementQuests(source.ach)).at(-1));
  if (source?.ach !== undefined) p.ach = p.ach.filter((a) => a !== source.ach);
  return last === undefined ? p : undeclare(new CharView(view.graph, view.hero, p, view.opts), last);
}

export function startQuest(p: CharProgress, id: number, objectives: number[] = []): CharProgress {
  return { ...p, active: { ...p.active, [id]: sorted([...(p.active[id] ?? []), ...objectives]) } };
}

/** Finit une quête, à une date donnée (utile pour les quêtes répétables). */
export function finishQuest(view: CharView, id: number): DeclareResult {
  const r = declareDone(view, [id]);
  const rep = view.world.quests.get(id)?.rep ?? 0;
  if (rep !== 0) r.progress = { ...r.progress, daily: { ...r.progress.daily, [id]: view.opts.date } };
  // Quête d'alignement « niveau N exactement » : la finir fait passer au niveau N + 1.
  const at = alignmentStep(view.world, id);
  const { side, level } = r.progress.align;
  if (rep === 0 && at && side === at.side && level === at.level) r.progress = { ...r.progress, align: withLevel(view.world, r.progress.align, level + 1) };
  return r;
}

/** Nouveau niveau d'alignement : le rang suit, dans le même ordre. */
const withLevel = (world: World, a: CharProgress['align'], level: number): CharProgress['align'] => ({
  ...a,
  level,
  rank: a.rank === undefined ? undefined : (rankIn(world, world.data.alignRanks[a.rank]?.order, level) ?? a.rank),
});

/** Le joueur a vérifié une condition en jeu. */
export function confirm(p: CharProgress, owner: string, raw: string): CharProgress {
  const key = `${owner}|${raw}`;
  return p.confirmed.includes(key) ? p : { ...p, confirmed: [...p.confirmed, key] };
}

/**
 * Contenus de serveur prouvés ouverts : si un personnage a fini une quête (hors événement) qui
 * demande « Sc=702 », c'est que ce contenu est ouvert sur son serveur.
 */
export function provenOpen(world: World, all: Iterable<CharProgress>): Set<string> {
  const open = new Set<string>();
  for (const p of all)
    for (const id of p.done) {
      if (world.quests.get(id)?.ev) continue;
      const node = world.questCrit.get(id);
      if (node) for (const l of mandatoryLeaves(node)) if (l.code === 'Sc') open.add(l.raw);
    }
  return open;
}

/** Copie la progression vers un autre personnage, sans ce qui ne peut pas être le sien (classe, niveau, alignement). */
export function copyProgress(from: CharView, to: CharView): { progress: CharProgress; copied: number; skipped: number } {
  const w = from.world;
  const sameSide = to.progress.align.side === undefined || to.progress.align.side === from.progress.align.side;
  const align = to.progress.align.side === undefined ? from.progress.align : to.progress.align;
  const target = new CharView(from.graph, to.hero, { ...to.progress, align }, to.opts);
  const refused = new Set<number>();
  for (const id of from.progress.done) {
    const node = w.questCrit.get(id);
    if (!node) continue;
    const ctx = target.context(`q${id}`);
    const m = mandatoryLeaves(node);
    const tooLow = m.some((l) => l.code === 'PL' && l.op === '>' && to.hero.level <= Number(l.args[0]));
    const otherSide = !sameSide && leaves(node).some((l) => l.code === 'Ps' || l.code === 'Pa' || l.code === 'Pr');
    if (impossible(node, ctx) || tooLow || otherSide) refused.add(id);
  }
  // Ce qui dépend d'une quête refusée est refusé aussi
  for (const id of from.graph.ordered(from.progress.done)) if (from.graph.prereqs.get(id)?.quests.some((q) => refused.has(q))) refused.add(id);
  const done = from.progress.done.filter((q) => !refused.has(q));
  const ach = from.progress.ach.filter((a) => !from.graph.achievementQuests(a).some((q) => refused.has(q)) && (w.achievements.get(a)?.lvl ?? 0) <= Math.max(1, to.hero.level));
  const dofus = from.progress.dofus.filter((i) => {
    const s = w.dofusSource.get(i);
    return !s || (s.quest !== undefined ? !refused.has(s.quest) : ach.includes(s.ach!));
  });
  const base = target.progress;
  const active = Object.fromEntries(Object.entries({ ...from.progress.active, ...base.active }).filter(([q]) => !done.includes(Number(q)) && !refused.has(Number(q))));
  const have = new Set(base.done);
  return {
    progress: { ...base, done: sorted([...base.done, ...done]), ach: sorted([...base.ach, ...ach]), dofus: sorted([...base.dofus, ...dofus]), active, subscriber: base.subscriber ?? from.progress.subscriber },
    copied: done.filter((q) => !have.has(q)).length,
    skipped: refused.size,
  };
}
