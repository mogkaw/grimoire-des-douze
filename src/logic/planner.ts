// Le planificateur : « j'ai 1 h 30, voici mes personnages, je fais quoi et dans quel ordre ? »
//
// Module pur et sans hasard : les mêmes réponses donnent toujours le même plan.
//   1. lister ce qui est faisable maintenant (quêtes, donjons, Almanax, métier) ;
//   2. noter chaque activité : valeur ÷ durée (réglages dans src/content/poids-plan.ts) ;
//   3. prendre la meilleure, faire « comme si » elle était finie, recommencer tant qu'il reste du temps ;
//   4. regrouper par région, sans jamais passer devant un prérequis.

import {
  ACTIVITES_CONFORT,
  ACTIVITES_MAX,
  AUTOUR_DU_DONJON,
  COUT_PLACE,
  DEPASSEMENT,
  DONJON_TROP_BAS,
  ENVIES,
  LOT_ARTISANAT,
  MORCEAU_MIN,
  PART_MAX,
  POINTS,
  RESSOURCES_A_FOURNIR,
  TROP_DUR,
  TROP_FACILE,
  type Critere,
  type Mood,
} from '../content/poids-plan';
import { MINUTES_ACHAT, MINUTES_ALMANAX, MINUTES_ARTISANAT, MINUTES_COMBAT_SOLO, MINUTES_RECOLTE, MINUTES_TRAJET, REPETABLES_IGNOREES } from '../content/durees';
import { COMBATS_SOLO } from '../content/combats-solo';
import { describeLeaf, leaves, mandatoryLeaves, type Missing } from './criteria';
import { correction, dungeonMinutes, objectivesMinutes, oneByOne, questLevel, soloFights, type SoloTable, type Timings } from './estimates';
import { criterionItems, goalKey, goalLabel, goalPath, neededItems, suggestGoal, type GoalRef } from './goals';
import { CharView, finishQuest, isServerWide, startQuest, type CharProgress } from './progress';
import type { ObjectiveDef } from './types';
import type { Place } from './world';

export type { Mood } from '../content/poids-plan';
export type ActivityKind = 'quete' | 'donjon' | 'almanax' | 'repetable' | 'recolte' | 'artisanat';

export interface PlanRequest {
  minutes: number;
  /** Personnages qui jouent, avec leur progression. */
  views: CharView[];
  mood: Mood;
  /** Objectifs suivis, le principal en premier. */
  goals: GoalRef[];
  jobId?: number;
  /** Activités refusées pendant cette session. */
  exclude?: string[];
  timings?: Timings;
  /** Proposer l'offrande d'Almanax du jour. */
  almanax?: boolean;
  solo?: SoloTable;
}

/** Ce qu'une activité fait avancer, pour un personnage. */
export interface Part {
  char: string;
  quest: number;
  objectives: number[];
  finishes: boolean;
}
export interface Bring {
  item: number;
  each: number;
  total: number;
  key?: boolean;
}
export interface Doubt {
  owner: string;
  raw: string;
  text: string;
  /** Réglage du serveur : la réponse vaut pour tous les personnages. */
  server: boolean;
  chars: string[];
}

/** Plus petit élément d'un plan : une quête (ou une partie), un passage de donjon… */
export interface Atom {
  key: string;
  kind: ActivityKind;
  quests: number[];
  dungeon?: number;
  /** Succès « donjon terminé » validé par ce passage. */
  dungeonAch?: number;
  job?: number;
  item?: number;
  sub?: number;
  chars: string[];
  parts: Part[];
  place?: Place;
  minutes: number;
  /** Durée hors correction du chronomètre, pour comparer avec la durée réelle. */
  baseMinutes: number;
  solo?: { each: number; total: number; known: boolean; source: string };
  value: number;
  kamas: number;
  unlocked: number[];
  goal?: string;
  bring: Bring[];
  steps: string[];
  until?: string;
  doubts: Doubt[];
}

export interface Activity {
  id: string;
  atoms: Atom[];
  kind: ActivityKind;
  title: string;
  why: string;
  chars: string[];
  place?: Place;
  minutes: number;
  solo?: { each: number; total: number; known: boolean };
  bring: Bring[];
  doubts: Doubt[];
  kamas: number;
}

export interface Plan {
  activities: Activity[];
  minutes: number;
  travel: number;
  budget: number;
  /** Objectif conseillé par l'appli, si le joueur n'en a pas. */
  suggested?: GoalRef;
  notes: string[];
}

// ─── Outils ──────────────────────────────────────────────────────────────────

const round = (n: number) => Math.max(1, Math.round(n));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
/** Clé d'exclusion : une quête refusée l'est en entier, quelle que soit l'étape. */
export const baseKey = (key: string) => key.split('#')[0];

function flattenDoubts(owner: string, char: string, view: CharView, items: Missing[], out: Doubt[]): void {
  for (const m of items) {
    if (m.kind === 'choice') {
      // Un choix entre plusieurs conditions : on montre la première branche qu'il suffit de vérifier
      const only = m.options.find((o) => o.every((x) => x.kind === 'leaf' && x.verdict === 'voir'));
      if (only) flattenDoubts(owner, char, view, only, out);
      continue;
    }
    if (m.verdict !== 'voir') continue;
    const known = out.find((d) => d.raw === m.leaf.raw && d.owner === owner);
    if (known) known.chars.push(char);
    else out.push({ owner, raw: m.leaf.raw, text: describeLeaf(m.leaf, view.world.names), server: isServerWide(m.leaf.raw), chars: [char] });
  }
}

/** Applique une activité à la progression d'un personnage. Sert à la simulation ET au bouton « Fait ». */
export function applyAtom(view: CharView, atom: Atom): CharProgress {
  let v = view;
  for (const p of atom.parts) {
    if (p.char !== view.hero.id) continue;
    const next = p.finishes ? finishQuest(v, p.quest).progress : startQuest(v.progress, p.quest, p.objectives);
    v = new CharView(v.graph, v.hero, next, v.opts);
  }
  if (atom.dungeonAch !== undefined && atom.chars.includes(view.hero.id) && !v.progress.ach.includes(atom.dungeonAch))
    return { ...v.progress, ach: [...v.progress.ach, atom.dungeonAch].sort((a, b) => a - b) };
  return v.progress;
}

interface Interest {
  weight: number;
  goal: string;
}

/** Une activité à prendre en bloc : par exemple deux débuts de quêtes, puis le donjon qui les valide. */
interface Candidate {
  atoms: Atom[];
  value: number;
  minutes: number;
}

const TALK = new Set([0, 1, 2, 3, 9]);

class Builder {
  readonly world;
  readonly graph;
  readonly solo: SoloTable;
  readonly w: Record<Critere, number>;
  readonly interest = new Map<string, Map<number, Interest>>();
  readonly dungeonInterest = new Map<number, Interest>();
  /** Quête à garder en cours tant qu'une autre, qui en a besoin, n'est pas finie. */
  readonly holds = new Map<string, Map<number, { child: number; limit: number }[]>>();
  views: CharView[];
  excluded: Set<string>;

  constructor(
    readonly req: PlanRequest,
    readonly goals: GoalRef[],
  ) {
    this.views = req.views;
    this.graph = req.views[0].graph;
    this.world = this.graph.world;
    this.solo = req.solo ?? COMBATS_SOLO;
    this.w = ENVIES[req.mood];
    this.excluded = new Set((req.exclude ?? []).map(baseKey));
    goals.forEach((g, rank) => {
      const weight = rank === 0 ? POINTS.objectif : POINTS.objectifSecondaire;
      if (g.kind === 'donjon') {
        if (!this.dungeonInterest.has(g.id)) this.dungeonInterest.set(g.id, { weight, goal: goalKey(g) });
        return;
      }
      for (const v of this.views) {
        const path = goalPath(v, g);
        const mine = this.interest.get(v.hero.id) ?? new Map<number, Interest>();
        for (const q of [...path.remaining.map((r) => r.id), ...(path.align && !path.align.ok ? path.align.quests : [])])
          if (!mine.has(q)) mine.set(q, { weight, goal: goalKey(g) });
        this.interest.set(v.hero.id, mine);
      }
    });
    for (const v of this.views) this.holds.set(v.hero.id, this.findHolds(v));
  }

  private findHolds(v: CharView) {
    const out = new Map<number, { child: number; limit: number }[]>();
    for (const child of this.interest.get(v.hero.id)?.keys() ?? []) {
      const m = mandatoryLeaves(this.world.questCrit.get(child)!);
      for (const l of m) {
        if (l.code !== 'Qa' || l.op !== '=') continue;
        const parent = Number(l.args[0]);
        let limit = 0;
        for (const o of m) {
          if (o.code !== 'Qo') continue;
          const at = this.world.objectives.get(Number(o.args[0]));
          if (at?.quest === parent) limit = o.op === '>' ? at.index + 1 : at.index;
        }
        out.set(parent, [...(out.get(parent) ?? []), { child, limit }]);
      }
    }
    return out;
  }

  interestOf(char: string, quest: number): Interest | undefined {
    return this.interest.get(char)?.get(quest);
  }

  private aside(v: CharView, key: string) {
    return !!v.progress.aside[key];
  }

  /** Personnages qui peuvent jouer cette quête maintenant. */
  private players(quest: number): CharView[] {
    const q = this.world.quests.get(quest)!;
    if (this.excluded.has(`quete:${quest}`)) return [];
    return this.views.filter((v) => {
      const wanted = !!this.interestOf(v.hero.id, quest);
      if (!wanted && (q.ev || REPETABLES_IGNOREES.has(quest) || !this.world.questPlace(quest))) return false;
      const s = v.status(quest);
      if (s !== 'disponible' && s !== 'en cours' && !(s === 'à vérifier' && wanted)) return false;
      if (!wanted && (q.lmin > v.hero.level || questLevel(this.world, quest) > v.hero.level + TROP_DUR)) return false;
      return !this.aside(v, `quete:${quest}`);
    });
  }

  /** Objectifs restants d'un personnage, jusqu'à l'éventuelle pause imposée par une autre quête. */
  private open(v: CharView, quest: number): { list: ObjectiveDef[]; paused: boolean } {
    const all = this.world.objectivesOf(quest);
    const did = new Set(v.progress.active[quest] ?? []);
    let limit = all.length;
    for (const h of this.holds.get(v.hero.id)?.get(quest) ?? []) if (v.quest(h.child) !== 'done' && !v.neverFor(h.child)) limit = Math.min(limit, h.limit);
    return { list: all.slice(0, limit).filter((o) => !did.has(o.id)), paused: limit < all.length };
  }

  /** Combats solo compris dans une partie de quête, au prorata des étapes. */
  private soloIn(quest: number, objectives: ObjectiveDef[]): number {
    const total = this.solo[quest]?.[0] ?? 0;
    if (!total) return 0;
    const all = this.world.objectivesOf(quest);
    const idx = objectives.map((o) => all.findIndex((x) => x.id === o.id));
    return idx.reduce((n, i) => n + Math.round((total * (i + 1)) / all.length) - Math.round((total * i) / all.length), 0);
  }

  private minutesOf(quest: number, objectives: ObjectiveDef[], chars: number): number {
    const times = oneByOne(this.world, quest) ? chars : 1;
    return (
      objectivesMinutes(this.world, quest, objectives) * times +
      neededItems(this.world, objectives).size * MINUTES_ACHAT +
      this.soloIn(quest, objectives) * MINUTES_COMBAT_SOLO * chars
    );
  }

  private score(parts: Part[], extra: { urgence?: number; donjon?: number; dungeonGoal?: number } = {}) {
    let objectif = 0;
    let debloque = 0;
    let kamas = 0;
    let money = 0;
    let goal: string | undefined;
    const unlocked = new Set<number>();
    for (const v of this.views) {
      const mine = parts.filter((p) => p.char === v.hero.id);
      const finished = mine.filter((p) => p.finishes).map((p) => p.quest);
      for (const p of mine) {
        const total = Math.max(1, this.world.objectivesOf(p.quest).length);
        const share = p.finishes ? Math.max(p.objectives.length / total, 0.3) : p.objectives.length / total;
        const i = this.interestOf(v.hero.id, p.quest);
        if (i) {
          objectif += i.weight * share;
          goal ??= i.goal;
        }
        if (v.quest(p.quest) === 'active' && p.finishes) objectif += POINTS.dejaCommencee;
        if (p.finishes) money += this.world.questKamas(p.quest, v.hero.level);
      }
      const u = finished.length ? v.unlockedBy(finished) : [];
      for (const q of u) unlocked.add(q);
      debloque += Math.min(u.length, POINTS.debloqueMax) * POINTS.debloque;
    }
    kamas = (money / 10_000) * POINTS.kamas;
    const value =
      (objectif + (extra.dungeonGoal ?? 0)) * this.w.objectif + debloque * this.w.debloque + kamas * this.w.kamas + (extra.urgence ?? 0) * this.w.urgence + (extra.donjon ?? 0) * this.w.donjon;
    return { value, kamas: money, unlocked: [...unlocked].sort((a, b) => a - b), goal };
  }

  /** Coefficient d'une quête hors objectif : trop facile, ou ressources à fournir. */
  private offGoal(quest: number, chars: CharView[], brings: boolean): number {
    if (chars.some((v) => this.interestOf(v.hero.id, quest))) return 1;
    const gap = Math.min(...chars.map((v) => v.hero.level)) - questLevel(this.world, quest);
    return TROP_FACILE.find(([max]) => gap <= max)![1] * (brings ? RESSOURCES_A_FOURNIR : 1);
  }

  private bring(parts: Part[], chars: string[]): Bring[] {
    const need = new Map<number, Map<string, number>>();
    const add = (char: string, items: Map<number, number>) => {
      for (const [i, n] of items) {
        const m = need.get(i) ?? new Map<string, number>();
        m.set(char, (m.get(char) ?? 0) + n);
        need.set(i, m);
      }
    };
    for (const p of parts) {
      add(p.char, neededItems(this.world, p.objectives.map((id) => this.world.objectives.get(id)!.def)));
      const v = this.views.find((x) => x.hero.id === p.char)!;
      if (v.quest(p.quest) !== 'active') add(p.char, criterionItems(this.world, this.world.questCrit.get(p.quest)!));
    }
    return [...need]
      .map(([item, m]) => ({ item, each: Math.max(...m.values()), total: chars.reduce((n, c) => n + (m.get(c) ?? 0), 0) }))
      .sort((a, b) => a.item - b.item);
  }

  private doubts(quests: number[], chars: CharView[]): Doubt[] {
    const out: Doubt[] = [];
    for (const q of quests) for (const v of chars) if (v.status(q) === 'à vérifier') flattenDoubts(`q${q}`, v.hero.id, v, v.questMissing(q), out);
    return out;
  }

  private factor(kind: string, key: string) {
    return correction(this.req.timings ?? {}, kind, key);
  }

  /** Une quête, ou la partie qui tient dans `max` minutes. S'arrête devant un donjon. */
  questAtom(quest: number, max: number, only?: CharView[]): Atom | undefined {
    const q = this.world.quests.get(quest)!;
    let chars = only ?? this.players(quest);
    if (!chars.length) return undefined;
    const factor = this.factor('quete', String(quest));
    const all = this.world.objectivesOf(quest);
    const opens = new Map(chars.map((v) => [v.hero.id, this.open(v, quest)]));
    // Un personnage déjà devant le donjon n'a rien à faire ici
    const before = (list: ObjectiveDef[]) => {
      const i = list.findIndex((o) => o.d !== undefined);
      return i < 0 ? list : list.slice(0, i);
    };
    const starting = (v: CharView) => v.quest(quest) !== 'active';
    chars = chars.filter((v) => {
      const o = opens.get(v.hero.id)!;
      return before(o.list).length > 0 || (starting(v) && o.paused && !o.list.length) || (!o.list.length && !o.paused);
    });
    if (!chars.length) return undefined;
    const wanted = new Set(chars.flatMap((v) => before(opens.get(v.hero.id)!.list).map((o) => o.id)));
    const union = all.filter((o) => wanted.has(o.id));
    let cut = union.length;
    while (cut > 0 && Math.max(2, this.minutesOf(quest, union.slice(0, cut), chars.length)) * factor > max) cut--;
    const taken = union.slice(0, cut);
    const base = Math.max(2, this.minutesOf(quest, taken, chars.length));
    if (base * factor > max) return undefined;
    if (cut < union.length && base * factor < MORCEAU_MIN) return undefined;
    const ids = new Set(taken.map((o) => o.id));
    const parts: Part[] = chars.map((v) => {
      const o = opens.get(v.hero.id)!;
      const mine = o.list.filter((x) => ids.has(x.id)).map((x) => x.id);
      return { char: v.hero.id, quest, objectives: mine, finishes: !o.paused && mine.length === o.list.length };
    });
    const rep = q.rep === 1 ? POINTS.quotidienne : q.rep === 2 ? POINTS.hebdomadaire : 0;
    const s = this.score(parts, { urgence: rep * chars.length });
    const names = chars.map((v) => v.hero.id);
    const each = this.soloIn(quest, taken);
    const bring = this.bring(parts, names);
    const first = all.findIndex((o) => o.id === taken[0]?.id);
    return {
      key: first > 0 ? `quete:${quest}#${first}` : `quete:${quest}`,
      kind: q.rep === 1 || q.rep === 2 ? 'repetable' : 'quete',
      quests: [quest],
      chars: names,
      parts,
      place: this.world.questPlace(quest, chars[0].hero.classId, Math.max(0, first)),
      minutes: round(base * factor),
      baseMinutes: base,
      solo: { ...soloFights(quest, chars.length, this.solo), each, total: each * chars.length },
      value: s.value * this.offGoal(quest, chars, bring.length > 0),
      kamas: s.kamas,
      unlocked: s.unlocked,
      goal: s.goal,
      bring,
      steps: taken.map((o) => this.world.objectiveText(o)),
      until: parts.some((p) => !p.finishes) ? (taken.length ? this.world.objectiveText(taken[taken.length - 1]) : 'prends seulement la quête') : undefined,
      doubts: this.doubts([quest], chars),
    };
  }

  /** Un passage de donjon et TOUT ce qu'il valide : quêtes de tous les personnages, succès, objectif. */
  dungeonCandidate(id: number, max: number, quests: number[]): Candidate | undefined {
    const d = this.world.dungeons.get(id)!;
    if (this.excluded.has(`donjon:${id}`)) return undefined;
    const able = this.views.filter((v) => v.hero.level >= d.min && !this.aside(v, `donjon:${id}`));
    if (!able.length) return undefined;
    const factor = this.factor('donjon', String(id));
    const run = dungeonMinutes(this.world, id);
    let left = max - run * factor;
    if (left < 0) return undefined;

    interface Slot {
      quest: number;
      chars: CharView[];
      pre: ObjectiveDef[];
      parts: Part[];
      post: ObjectiveDef[];
      preMin: number;
      postMin: number;
      value: number;
    }
    const slots: Slot[] = [];
    for (const quest of quests) {
      const chars = this.players(quest).filter((v) => able.includes(v));
      const parts: Part[] = [];
      const pre = new Set<number>();
      const post = new Set<number>();
      const mine: CharView[] = [];
      for (const v of chars) {
        const o = this.open(v, quest);
        const at = o.list.findIndex((x) => x.d !== undefined);
        if (at < 0 || o.list[at].d !== id) continue;
        let end = at + 1;
        while (end < o.list.length && o.list[end].d === id) end++;
        const tail = o.list.slice(end);
        const tailMin = objectivesMinutes(this.world, quest, tail);
        const close = !o.paused && tail.every((x) => TALK.has(x.t) && x.d === undefined) && tailMin <= AUTOUR_DU_DONJON;
        const did = o.list.slice(0, close ? o.list.length : end);
        for (const x of o.list.slice(0, at)) pre.add(x.id);
        if (close) for (const x of tail) post.add(x.id);
        mine.push(v);
        parts.push({ char: v.hero.id, quest, objectives: did.map((x) => x.id), finishes: close });
      }
      if (!parts.length) continue;
      const all = this.world.objectivesOf(quest);
      const preList = all.filter((o) => pre.has(o.id));
      const postList = all.filter((o) => post.has(o.id));
      const f = this.factor('quete', String(quest));
      const s: Slot = {
        quest,
        chars: mine,
        pre: preList,
        parts,
        post: postList,
        preMin: this.minutesOf(quest, preList, mine.length) * f,
        postMin: this.minutesOf(quest, postList, mine.length) * f,
        value: this.score(parts).value * this.offGoal(quest, mine, false),
      };
      slots.push(s);
    }
    slots.sort((a, b) => b.value / (1 + b.preMin + b.postMin) - a.value / (1 + a.preMin + a.postMin) || a.quest - b.quest);
    const kept: Slot[] = [];
    for (const s of slots)
      if (s.preMin + s.postMin <= left) {
        kept.push(s);
        left -= s.preMin + s.postMin;
      }

    const kill = d.ach[0];
    const fresh = kill === undefined ? [] : able.filter((v) => !v.achievement(kill));
    const goal = this.dungeonInterest.get(id);
    const lowest = Math.min(...able.map((v) => v.hero.level));
    const levelOk = d.lvl <= lowest + TROP_DUR && d.lvl >= lowest - DONJON_TROP_BAS;
    // Un donjon proche du niveau de l'équipe vaut mieux qu'un donjon dépassé
    const near = goal ? 1 : 1 - (0.6 * Math.max(0, lowest - d.lvl)) / DONJON_TROP_BAS;
    if (!kept.length && !(goal && fresh.length) && !(levelOk && fresh.length)) return undefined;

    // Un début de quête trop long devient une activité à part, juste avant le donjon
    const atoms: Atom[] = [];
    const inside: Part[] = [];
    const steps: string[] = [];
    let around = 0;
    for (const s of kept.sort((a, b) => this.graph.rank.get(a.quest)! - this.graph.rank.get(b.quest)!)) {
      const name = `« ${this.world.names.quest(s.quest)} »`;
      const apart = s.preMin > AUTOUR_DU_DONJON;
      if (apart) {
        const a = this.questAtom(s.quest, 1e9, s.chars);
        if (a) atoms.push(a);
        const pre = new Set(s.pre.map((o) => o.id));
        inside.push(...s.parts.map((p) => ({ ...p, objectives: p.objectives.filter((o) => !pre.has(o)) })));
      } else {
        if (s.pre.length || s.chars.some((v) => v.quest(s.quest) !== 'active')) steps.push(`Avant d'entrer, ${name} : ${s.pre.length ? s.pre.map((o) => this.world.objectiveText(o)).join(' ; ') : 'prends la quête'}`);
        around += s.preMin;
        inside.push(...s.parts);
      }
      if (s.post.length) steps.push(`Après le donjon, ${name} : ${s.post.map((o) => this.world.objectiveText(o)).join(' ; ')}`);
      around += s.postMin;
    }
    const chars = able.filter((v) => fresh.includes(v) || inside.some((p) => p.char === v.hero.id));
    if (!chars.length) return undefined;
    const names = chars.map((v) => v.hero.id);
    const s = this.score(inside, { donjon: levelOk || goal ? fresh.length * POINTS.donjonNouveau * near : 0, dungeonGoal: goal ? goal.weight * fresh.length : 0 });
    const keys: Bring[] = d.key.map(([item, n]) => ({ item, each: n, total: n * chars.length, key: true }));
    const quests2 = [...new Set(inside.map((p) => p.quest))];
    const dungeon: Atom = {
      key: `donjon:${id}`,
      kind: 'donjon',
      quests: quests2,
      dungeon: id,
      dungeonAch: kill,
      chars: names,
      parts: inside,
      place: this.world.dungeonPlace(id),
      minutes: round(run * factor + around),
      baseMinutes: run + around,
      value: s.value,
      kamas: s.kamas,
      unlocked: s.unlocked,
      goal: s.goal ?? goal?.goal,
      bring: [...keys, ...this.bring(inside, names).filter((b) => !keys.some((k) => k.item === b.item))],
      steps,
      solo: this.dungeonSolo(kept, chars.length),
      doubts: this.doubts(quests2, chars),
    };
    atoms.push(dungeon);
    return { atoms, value: atoms.reduce((n, a) => n + a.value, 0), minutes: atoms.reduce((n, a) => n + a.minutes, 0) };
  }

  private dungeonSolo(slots: { quest: number; parts: Part[]; chars: CharView[] }[], chars: number): Atom['solo'] {
    let total = 0;
    for (const s of slots) total += this.soloIn(s.quest, [...new Set(s.parts.flatMap((p) => p.objectives))].map((o) => this.world.objectives.get(o)!.def)) * s.chars.length;
    return total ? { each: Math.ceil(total / chars), total, known: true, source: '' } : undefined;
  }

  almanaxAtom(): Atom | undefined {
    const date = this.views[0].opts.date;
    const a = this.world.almanax(date);
    if (!a || this.req.almanax === false || this.excluded.has(`almanax:${date}`)) return undefined;
    const chars = this.views.filter((v) => v.status(a.q) === 'disponible' && !this.aside(v, `almanax:${date}`));
    if (!chars.length) return undefined;
    const obj = this.world.objectivesOf(a.q);
    const parts = chars.map((v) => ({ char: v.hero.id, quest: a.q, objectives: obj.map((o) => o.id), finishes: true }));
    const s = this.score(parts, { urgence: POINTS.almanax * chars.length });
    const base = MINUTES_ALMANAX;
    return {
      key: `almanax:${date}`,
      kind: 'almanax',
      quests: [a.q],
      item: a.i,
      chars: chars.map((v) => v.hero.id),
      parts,
      place: this.world.questPlace(a.q),
      minutes: round(base * this.factor('almanax', 'jour')),
      baseMinutes: base,
      value: s.value,
      kamas: s.kamas,
      unlocked: [],
      goal: s.goal,
      bring: [{ item: a.i, each: a.n, total: a.n * chars.length }],
      steps: obj.map((o) => this.world.objectiveText(o)),
      doubts: [],
    };
  }

  /** Récolte et fabrication, au plus près du niveau de métier. */
  jobAtoms(): Atom[] {
    if (this.req.mood !== 'metier') return [];
    const w = this.world;
    const out: Atom[] = [];
    const pick = (job: number) => this.views.filter((v) => (v.progress.jobs[job] ?? 1) < 200).sort((a, b) => (b.progress.jobs[job] ?? 1) - (a.progress.jobs[job] ?? 1) || a.hero.id.localeCompare(b.hero.id))[0];
    const job = this.req.jobId ?? this.bestJob();
    if (job === undefined) return [];
    const who = pick(job);
    if (!who) return [];
    const level = who.progress.jobs[job] ?? 1;
    const common = { job, quests: [], parts: [], chars: [who.hero.id], kamas: 0, unlocked: [], doubts: [] };
    // Récolte : les zones qui réunissent les meilleures ressources accessibles
    const mine = w.data.gather.filter((g) => g.j === job && g.l <= level).sort((a, b) => b.l - a.l || a.i - b.i);
    const zones = new Map<number, number[]>();
    for (const g of mine.slice(0, 4)) for (const s of g.s) zones.set(s, [...(zones.get(s) ?? []), g.i]);
    const ranked = [...zones]
      .map(([sub, items]) => ({ sub, items, score: items.reduce((n, i) => n + mine.find((g) => g.i === i)!.l + 10, 0), place: w.subareaPlace(sub) }))
      .filter((z) => z.place && w.data.subareas[z.sub][2] <= who.hero.level + TROP_DUR)
      .sort((a, b) => b.score - a.score || a.sub - b.sub)
      .slice(0, 8);
    ranked.forEach((z, rank) => {
      const key = `recolte:${job}:${z.sub}`;
      if (this.excluded.has(key) || this.aside(who, key)) return;
      const base = MINUTES_RECOLTE;
      out.push({ ...common, key, kind: 'recolte', sub: z.sub, place: z.place, minutes: round(base * this.factor('recolte', String(job))), baseMinutes: base, value: POINTS.metier * this.w.metier * (1 - rank * 0.04), bring: [], steps: z.items.map((i) => `Récolter : ${w.itemName(i)}`) });
    });
    // Fabrication : les recettes les plus proches du niveau, avec le moins d'ingrédients différents
    const recipes = Object.entries(w.data.recipes)
      .map(([id, r]) => ({ id: Number(id), ...r }))
      .filter((r) => r.j === job && r.l <= level && r.l >= level - 20 && w.data.items[r.id])
      .sort((a, b) => b.l - a.l || a.i.length - b.i.length || a.id - b.id)
      .slice(0, 8);
    recipes.forEach((r, rank) => {
      const key = `artisanat:${job}:${r.id}`;
      if (this.excluded.has(key) || this.aside(who, key)) return;
      const base = MINUTES_ARTISANAT;
      out.push({ ...common, key, kind: 'artisanat', item: r.id, minutes: round(base * this.factor('artisanat', String(job))), baseMinutes: base, value: POINTS.metier * this.w.metier * (0.8 - rank * 0.08), bring: r.i.map(([item, n]) => ({ item, each: n * LOT_ARTISANAT, total: n * LOT_ARTISANAT })), steps: [] });
    });
    return out;
  }

  bestJob(): number | undefined {
    const all = this.views.flatMap((v) => Object.entries(v.progress.jobs).map(([j, l]) => ({ j: Number(j), l })));
    return all.filter((x) => x.l < 200).sort((a, b) => b.l - a.l || a.j - b.j)[0]?.j;
  }

  /** Tout ce qui est faisable maintenant et tient dans `max` minutes. */
  candidates(max: number, share: number, used: Set<string>, usedDungeons: Set<number>, cutQuests: Set<number>): Candidate[] {
    const out: Candidate[] = [];
    const single = (a: Atom | undefined) => a && !used.has(a.key) && a.minutes <= max && out.push({ atoms: [a], value: a.value, minutes: a.minutes });
    single(this.almanaxAtom());
    for (const a of this.jobAtoms()) single(a);
    const byDungeon = new Map<number, number[]>();
    for (const q of this.world.quests.values()) {
      if (q.rep === 3 || q.rep === -1) continue;
      const players = this.players(q.id);
      if (!players.length) continue;
      for (const v of players) {
        const d = this.open(v, q.id).list.find((o) => o.d !== undefined)?.d;
        if (d === undefined) continue;
        const l = byDungeon.get(d) ?? [];
        if (!l.includes(q.id)) byDungeon.set(d, [...l, q.id]);
      }
      if (!cutQuests.has(q.id)) single(this.questAtom(q.id, Math.min(max, share)));
    }
    const dungeons = new Set([...byDungeon.keys(), ...this.dungeonInterest.keys()]);
    if (this.w.donjon >= 0.5) for (const d of this.world.dungeons.keys()) dungeons.add(d);
    for (const d of [...dungeons].sort((a, b) => a - b)) {
      if (usedDungeons.has(d)) continue;
      const c = this.dungeonCandidate(d, max, byDungeon.get(d) ?? []);
      if (c && c.minutes <= max && !c.atoms.some((a) => used.has(a.key))) out.push(c);
    }
    return out.filter((c) => c.value > 0);
  }

  apply(atom: Atom): void {
    this.views = this.views.map((v) => (atom.chars.includes(v.hero.id) ? new CharView(v.graph, v.hero, applyAtom(v, atom), v.opts) : v));
  }

  /** L'atome a-t-il besoin qu'un autre soit fait avant lui ? */
  dependsOn(b: Atom, a: Atom): boolean {
    if (a === b) return false;
    const mine = new Set(b.quests);
    if (a.quests.some((q) => mine.has(q))) return true;
    for (const q of b.quests)
      for (const l of leaves(this.world.questCrit.get(q)!)) {
        const n = Number(l.args[0]);
        if (['Qf', 'QF', 'Qa', 'Qc'].includes(l.code) && a.quests.includes(n)) return true;
        if (l.code === 'Qo' && a.quests.includes(this.world.objectives.get(n)?.quest ?? -1)) return true;
        if (l.code === 'OA' && (a.dungeonAch === n || this.graph.achievementQuests(n).some((x) => a.quests.includes(x)))) return true;
        if (l.code === 'Pa' && a.quests.some((x) => leaves(this.world.questCrit.get(x)!).some((y) => y.code === 'Pa'))) return true;
      }
    return false;
  }
}

// ─── Choix ───────────────────────────────────────────────────────────────────

const areaOf = (a: Atom) => a.place?.area;

/** Temps de trajet d'une suite d'activités : un trajet à chaque changement de région. */
function travelTime(atoms: Atom[]): number {
  let n = 0;
  let last: number | undefined;
  for (const a of atoms) {
    const here = areaOf(a);
    if (here === undefined) continue;
    if (here !== last) n++;
    last = here;
  }
  return n * MINUTES_TRAJET;
}
const total = (atoms: Atom[]) => atoms.reduce((n, a) => n + a.minutes, 0) + travelTime(atoms);

/** Range les activités par région, sans jamais passer devant un prérequis. */
function arrange(b: Builder, picks: Atom[]): Atom[] {
  const before = picks.map((x, i) => picks.slice(0, i).filter((y) => b.dependsOn(x, y)));
  const out: Atom[] = [];
  const left = picks.map((_, i) => i);
  while (left.length) {
    const ready = left.filter((i) => before[i].every((x) => out.includes(x)));
    const last = out.length ? areaOf(out[out.length - 1]) : undefined;
    // L'Almanax d'abord (il expire à minuit), puis rester dans la région, puis la région la plus fournie
    const crowd = (i: number) => ready.filter((j) => areaOf(picks[j]) === areaOf(picks[i])).length;
    ready.sort(
      (x, y) =>
        Number(picks[y].kind === 'almanax') - Number(picks[x].kind === 'almanax') || Number(areaOf(picks[y]) === last) - Number(areaOf(picks[x]) === last) || crowd(y) - crowd(x) || x - y,
    );
    out.push(picks[ready[0]]);
    left.splice(left.indexOf(ready[0]), 1);
  }
  return out;
}

interface Choice {
  atoms: Atom[];
}

/** `places` : nombre d'activités nouvelles au maximum, en plus de celles déjà gardées. */
function choose(b: Builder, budget: number, kept: Atom[], places = ACTIVITES_MAX): Choice {
  const picks = [...kept];
  const used = new Set(kept.map((a) => a.key));
  const usedDungeons = new Set(kept.filter((a) => a.dungeon !== undefined).map((a) => a.dungeon!));
  const cut = new Set<number>();
  const slot = budget * COUT_PLACE;
  for (let guard = 0; guard < 80; guard++) {
    const left = budget - total(arrange(b, picks)) - MINUTES_TRAJET;
    if (left < 2) break;
    const areas = new Set(picks.map(areaOf));
    const rate = (c: Candidate) => c.value / (c.minutes + slot + (areas.has(areaOf(c.atoms[0])) ? 0 : MINUTES_TRAJET));
    const share = Math.max(12, budget * PART_MAX);
    let list = b.candidates(left, share, used, usedDungeons, cut);
    if (!list.length) list = b.candidates(left, left, used, usedDungeons, new Set());
    if (!list.length) break;
    list.sort((x, y) => rate(y) - rate(x) || y.value - x.value || x.atoms[0].key.localeCompare(y.atoms[0].key));
    // Quand toutes les places sont prises, seule une quête voisine d'une autre peut encore s'ajouter
    const fresh = picks.slice(kept.length);
    const best = fresh.length + list[0].atoms.length <= places ? list[0] : list.slice(0, 40).find((c) => group(arrange(b, [...fresh, ...c.atoms]), places).length <= places);
    if (!best) break;
    for (const a of best.atoms) {
      picks.push(a);
      used.add(a.key);
      b.apply(a);
      if (a.dungeon !== undefined) usedDungeons.add(a.dungeon);
      if (a.kind === 'quete' && a.until) cut.add(a.quests[0]);
    }
  }
  return { atoms: picks };
}

// ─── Mise en forme ───────────────────────────────────────────────────────────

function mergeBring(atoms: Atom[], chars: string[]): Bring[] {
  const out = new Map<number, Bring>();
  for (const a of atoms)
    for (const x of a.bring) {
      const cur = out.get(x.item);
      out.set(x.item, cur ? { ...cur, each: cur.each + x.each, total: cur.total + x.total } : { ...x });
    }
  return [...out.values()].map((x) => (chars.length === 1 ? { ...x, each: x.total } : x));
}

const forChars = (n: number) => (n > 1 ? ` pour ${n} personnages` : '');
const quote = (b: Builder, q: number) => `« ${b.world.names.quest(q)} »`;

function titleOf(b: Builder, atoms: Atom[]): string {
  const a = atoms[0];
  const w = b.world;
  switch (a.kind) {
    case 'almanax':
      return `Almanax du jour : ${w.names.quest(a.quests[0])}`;
    case 'donjon':
      return `Donjon : ${w.dungeons.get(a.dungeon!)!.name}`;
    case 'recolte':
      return `Récolte (${w.names.job(a.job!)}) : ${w.data.subareas[a.sub!][0]}`;
    case 'artisanat':
      return `Fabriquer ${LOT_ARTISANAT} × ${w.itemName(a.item!)}`;
  }
  const quests = [...new Set(atoms.flatMap((x) => x.quests))];
  if (quests.length > 1) return `Enchaîner ${quests.length} quêtes${a.place?.areaName ? ` : ${a.place.areaName}` : ''}`;
  const last = atoms[atoms.length - 1];
  return last.until ? `Avancer la quête ${quote(b, quests[0])}` : `Quête ${quote(b, quests[0])}`;
}

function whyOf(b: Builder, req: PlanRequest, goals: GoalRef[], atoms: Atom[], chars: string[]): string {
  const a = atoms[0];
  const w = b.world;
  const n = chars.length;
  const goal = goals.find((g) => atoms.some((x) => x.goal === goalKey(g)));
  const unlocked = new Set(atoms.flatMap((x) => x.unlocked));
  for (const x of atoms) for (const p of x.parts) if (p.finishes) unlocked.delete(p.quest);
  const bits: string[] = [];
  if (a.kind === 'almanax') bits.push("l'offrande du jour ne reviendra pas avant un an");
  if (a.kind === 'recolte') bits.push(`ce sont les meilleures ressources à ton niveau de ${w.names.job(a.job!)}`);
  if (a.kind === 'artisanat') bits.push(`la recette est proche de ton niveau de ${w.names.job(a.job!)}`);
  if (a.kind === 'repetable') {
    const when = w.quests.get(a.quests[0])!.rep === 1 ? 'chaque jour' : 'chaque semaine';
    bits.push(atoms.length > 1 ? `elles se refont ${when}` : `elle se refait ${when}`);
  }
  if (a.kind === 'donjon') {
    const q = new Set(a.parts.map((p) => p.quest)).size;
    if (q) bits.push(`un seul passage fait avancer ${plural(q, 'quête')}${forChars(new Set(a.parts.map((p) => p.char)).size)}`);
    else bits.push(`le succès du donjon manque encore${n > 1 ? ` à ${n} personnages` : ''}`);
  }
  if (goal) bits.unshift(`${goal.kind === 'donjon' ? "c'est ton objectif" : `c'est sur le chemin de « ${goalLabel(w, goal)} »`}${a.kind === 'donjon' ? '' : forChars(n)}`);
  if (unlocked.size) bits.push(`débloque ${plural(unlocked.size, 'quête')}${goal || a.kind === 'donjon' ? '' : forChars(n)}`);
  const kamas = atoms.reduce((s, x) => s + x.kamas, 0);
  if (kamas > 0 && (req.mood === 'kamas' || !bits.length))
    bits[req.mood === 'kamas' ? 'unshift' : 'push'](`rapporte environ ${Math.round(kamas / n).toLocaleString('fr-FR')} kamas${n > 1 ? ' par personnage' : ''}${atoms.some((x) => x.bring.length) ? ' (sans compter le prix des ressources à fournir)' : ''}`);
  if (!bits.length) bits.push('elle est faisable tout de suite');
  const s = bits.slice(0, 2).join(', et ');
  return `${s[0].toUpperCase()}${s.slice(1)}.`;
}

function toActivity(b: Builder, req: PlanRequest, goals: GoalRef[], atoms: Atom[]): Activity {
  const chars = req.views.map((v) => v.hero.id).filter((id) => atoms.some((a) => a.chars.includes(id)));
  const each = atoms.reduce((n, a) => n + (a.solo?.each ?? 0), 0);
  const quests = atoms.filter((a) => a.kind === 'quete' || a.kind === 'repetable');
  return {
    id: atoms[0].key,
    atoms,
    kind: atoms[0].kind,
    title: titleOf(b, atoms),
    why: whyOf(b, req, goals, atoms, chars),
    chars,
    place: atoms.find((a) => a.place)?.place,
    minutes: atoms.reduce((n, a) => n + a.minutes, 0),
    solo: each || quests.length ? { each, total: atoms.reduce((n, a) => n + (a.solo?.total ?? 0), 0), known: quests.every((a) => a.solo?.known) } : undefined,
    bring: mergeBring(atoms, chars),
    doubts: atoms.flatMap((a) => a.doubts),
    kamas: atoms.reduce((n, a) => n + a.kamas, 0),
  };
}

const sameChars = (a: Atom, b: Atom) => a.chars.length === b.chars.length && a.chars.every((c) => b.chars.includes(c));

/** Réunit les quêtes voisines pour garder un plan court. */
function group(atoms: Atom[], most = ACTIVITES_MAX): Atom[][] {
  const groups = atoms.map((a) => [a]);
  const quest = (g: Atom[]) => g[0].kind === 'quete' || g[0].kind === 'repetable';
  const mergeable = (level: number) => (i: number) => {
    const [x, y] = [groups[i], groups[i + 1]];
    if (!quest(x) || !quest(y) || !sameChars(x[0], y[0])) return false;
    if (x[x.length - 1].quests[0] === y[0].quests[0]) return true;
    if (level === 0) return false;
    if (x.length + y.length > 4 && level < 3) return false;
    return level >= 2 || areaOf(x[x.length - 1]) === areaOf(y[0]);
  };
  const size = (g: Atom[]) => g.reduce((n, a) => n + a.minutes, 0);
  const pass = (level: number, max: number) => {
    for (;;) {
      const spots = groups.slice(0, -1).map((_, i) => i).filter(mergeable(level));
      if (!spots.length || groups.length <= max) return;
      spots.sort((i, j) => size(groups[i]) + size(groups[i + 1]) - size(groups[j]) - size(groups[j + 1]) || i - j);
      groups.splice(spots[0], 2, [...groups[spots[0]], ...groups[spots[0] + 1]]);
    }
  };
  pass(0, 1); // deux morceaux de la même quête, l'un derrière l'autre
  pass(1, Math.min(most, ACTIVITES_CONFORT)); // même région
  pass(2, most);
  pass(3, most);
  return groups;
}

/** Vérifie la durée et le nombre d'activités, en retirant d'abord ce qui rapporte le moins. */
function trim(b: Builder, ordered: Atom[], budget: number, most = ACTIVITES_MAX): Atom[][] {
  let atoms = ordered;
  for (;;) {
    const groups = group(atoms, most);
    const tooLong = total(atoms) > budget * DEPASSEMENT;
    if (groups.length <= most && !tooLong) return groups;
    const removable = atoms.filter((a) => !atoms.some((x) => x !== a && atoms.indexOf(x) > atoms.indexOf(a) && b.dependsOn(x, a)));
    if (!removable.length) return groups;
    removable.sort((x, y) => x.value / x.minutes - y.value / y.minutes || y.key.localeCompare(x.key));
    atoms = atoms.filter((a) => a !== removable[0]);
  }
}

function goalsOf(req: PlanRequest): { goals: GoalRef[]; suggested?: GoalRef } {
  if (req.goals.length || req.mood === 'metier') return { goals: req.goals };
  const s = suggestGoal(req.views);
  return s ? { goals: [s], suggested: s } : { goals: [] };
}

function finish(b: Builder, req: PlanRequest, goals: GoalRef[], suggested: GoalRef | undefined, groups: Atom[][]): Plan {
  const atoms = groups.flat();
  const travel = travelTime(atoms);
  const notes: string[] = [];
  if (!atoms.length) notes.push(req.mood === 'metier' ? "Aucun métier renseigné sous le niveau 200 : indique tes niveaux de métier dans « Mon équipe »." : "Rien à proposer dans ce temps avec cette envie. Essaie plus de temps, ou « Choisis pour moi ».");
  return {
    // Les textes se calculent sur la progression de départ, pas sur la progression simulée
    activities: groups.map((g) => toActivity(b, req, goals, g)),
    minutes: atoms.reduce((n, a) => n + a.minutes, 0) + travel,
    travel,
    budget: req.minutes,
    suggested: suggested && atoms.some((a) => a.goal === goalKey(suggested)) ? suggested : undefined,
    notes,
  };
}

/** Construit le plan d'une session. */
export function makePlan(req: PlanRequest): Plan {
  if (!req.views.length) return { activities: [], minutes: 0, travel: 0, budget: req.minutes, notes: ['Choisis au moins un personnage.'] };
  const { goals, suggested } = goalsOf(req);
  const b = new Builder(req, goals);
  const { atoms } = choose(b, req.minutes, []);
  return finish(b, req, goals, suggested, trim(b, arrange(b, atoms), req.minutes));
}

/**
 * Remplace une activité refusée (ou complète le plan si `refused` est absent), sans toucher aux autres.
 * `places` : nombre d'activités à faire au maximum, une fois le plan complété.
 * `kept` : activités encore à faire, dans leur ordre. Celles qui dépendaient de l'activité refusée partent avec elle.
 */
export function refill(req: PlanRequest, kept: Activity[], refused?: { activity: Activity; index: number }, places = ACTIVITES_MAX): Plan {
  if (!req.views.length) return { activities: kept, minutes: 0, travel: 0, budget: req.minutes, notes: [] };
  const { goals, suggested } = goalsOf(req);
  const exclude = [...(req.exclude ?? []), ...(refused?.activity.atoms.map((a) => baseKey(a.key)) ?? [])];
  const b = new Builder({ ...req, exclude }, goals);
  const gone = [...(refused?.activity.atoms ?? [])];
  const stay: Activity[] = [];
  for (const act of kept) {
    if (act.atoms.some((x) => gone.some((g) => b.dependsOn(x, g)))) gone.push(...act.atoms);
    else stay.push(act);
  }
  const old = stay.flatMap((a) => a.atoms);
  for (const a of old) b.apply(a);
  const free = Math.max(0, places - stay.length);
  const { atoms } = free ? choose(b, req.minutes, old, free) : { atoms: old };
  const added = atoms.slice(old.length);
  // Les nouvelles activités prennent la place de l'ancienne, mais après leurs prérequis
  const out = stay.map((a) => a.atoms);
  let at = Math.min(refused?.index ?? out.length, out.length);
  const fresh = trim(b, arrange(b, added), Math.max(1, req.minutes - total(old)), free);
  for (const g of fresh) {
    const need = out.reduce((n, o, i) => (o.some((x) => g.some((y) => b.dependsOn(y, x))) ? i + 1 : n), 0);
    at = Math.max(at, need);
    out.splice(at++, 0, g);
  }
  const plan = finish(b, { ...req, exclude }, goals, suggested, out);
  // Une activité gardée ne change ni de texte ni de durée sous les yeux du joueur
  return { ...plan, activities: plan.activities.map((a) => stay.find((s) => s.id === a.id) ?? a) };
}
