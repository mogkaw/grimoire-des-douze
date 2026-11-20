// Optimiseur de rotations : recherche en faisceau (beam search) des meilleures
// séquences de sorts, sur un ou plusieurs tours, pour un personnage ou une équipe.

import { CH } from './damage';
import { key, reachable, zoneCells, type Cell } from './grid';
import {
  alive,
  canCast,
  castSpell,
  occupiedSet,
  startTurn,
  stat,
  type CastReport,
  type CombatState,
  type Fighter,
} from './sim';
import type { GameData, SpellLevelDef } from './types';

export interface PlanStep {
  kind: 'cast' | 'move' | 'delayed';
  casterId: string;
  turn: number;
  spellId?: number;
  target?: Cell;
  to?: Cell;
  mpCost?: number;
  report?: CastReport;
}

export interface Plan {
  steps: PlanStep[];
  /** Dégâts attendus (pondérés par le critique). */
  damage: number;
  /** Total des dégâts sans aucun coup critique. */
  normal: number;
  /** Total des dégâts si tous les sorts font un coup critique. */
  crit: number;
  friendly: number;
  perTurn: number[];
  final: CombatState;
  apUsed: number;
  /** Valeur de soutien estimée (bonus aux alliés, malus aux ennemis). */
  support: number;
}

export interface OptimizeOptions {
  turns: number;
  beamWidth: number;
  allowMove: boolean;
  /** 'total' : tous les ennemis ; 'primary' : seulement la cible principale. */
  scoreMode: 'total' | 'primary';
  primaryTargetId?: string;
  capAtLife: boolean;
  maxResults: number;
  /** Bonus d'évaluation pour les soutiens (mode équipe). */
  supportWeight: number;
}

export const DEFAULT_OPTIONS: OptimizeOptions = {
  turns: 1,
  beamWidth: 80,
  allowMove: true,
  scoreMode: 'total',
  capAtLife: false,
  maxResults: 3,
  supportWeight: 0,
};

interface Node {
  state: CombatState;
  steps: PlanStep[];
  moved: boolean;
  value: number;
  heur: number;
}

type Progress = (ratio: number) => void;

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function damageValue(s: CombatState, casterTeam: string, opts: OptimizeOptions, baseline: Map<string, number>) {
  let v = 0;
  for (const f of s.fighters) {
    const before = baseline.get(f.id) ?? 0;
    const after = opts.capAtLife ? Math.min(f.damageTaken, f.maxLp) : f.damageTaken;
    const delta = after - (opts.capAtLife ? Math.min(before, f.maxLp) : before);
    if (f.team === casterTeam) v -= delta;
    else if (opts.scoreMode === 'primary' && opts.primaryTargetId && f.id !== opts.primaryTargetId) v += delta * 0.05;
    else v += delta;
  }
  return v;
}

/** Valeur estimée des bonus donnés aux alliés et des malus posés sur les ennemis. */
export function supportValue(before: CombatState, after: CombatState, casterId: string): number {
  let v = 0;
  const weights: Record<number, number> = {
    [CH.power]: 0.15,
    [CH.spellPower]: 0.15,
    [CH.damage]: 1,
    [CH.finalDamage]: 8,
    [CH.ap]: 60,
    [CH.crit]: 2,
    [CH.critDamage]: 0.8,
    [CH.strength]: 0.12,
    [CH.intelligence]: 0.12,
    [CH.chance]: 0.12,
    [CH.agility]: 0.12,
    [CH.dmgEarth]: 0.8,
    [CH.dmgFire]: 0.8,
    [CH.dmgWater]: 0.8,
    [CH.dmgAir]: 0.8,
    [CH.dmgNeutral]: 0.8,
    [CH.spellPct]: 6,
    [CH.meleePct]: 5,
    [CH.rangedPct]: 5,
  };
  const debuff: Record<number, number> = {
    [CH.resEarth]: 4,
    [CH.resFire]: 4,
    [CH.resWater]: 4,
    [CH.resAir]: 4,
    [CH.resNeutral]: 4,
    [CH.resAll]: 12,
  };
  for (const f of after.fighters) {
    const old = before.fighters.find((x) => x.id === f.id);
    if (!old) continue;
    const added = f.buffs.slice(old.buffs.length);
    for (const b of added) {
      if (f.team === 'A' && f.id !== casterId && b.value > 0) v += (weights[b.char] ?? 0) * b.value;
      if (f.team === 'B' && b.value < 0) v += (debuff[b.char] ?? 0) * -b.value;
    }
    if (f.team === 'B') for (const t of f.taken.slice(old.taken.length)) v += Math.max(0, t.value - 100) * 6;
  }
  return v;
}

function stateKey(n: Node, casterId: string): string {
  const parts: string[] = [];
  for (const f of n.state.fighters) {
    parts.push(
      f.id,
      key(f.cell),
      String(Math.round(f.damageTaken)),
      f.states.map((s) => `${s.id}:${s.turns}`).sort().join('.'),
      f.buffs.map((b) => `${b.char}:${b.value}:${b.turns}`).sort().join('.'),
      f.taken.map((t) => `${t.value}:${t.turns}`).join('.'),
    );
    if (f.id === casterId) {
      parts.push(
        String(f.ap),
        String(f.mp),
        JSON.stringify(f.casts),
        JSON.stringify(f.castsTarget),
        JSON.stringify(f.cooldowns),
        f.mods.map((m) => `${m.spellId}${m.kind}${m.value}${m.turns}`).sort().join('.'),
      );
    }
  }
  parts.push(String(n.moved), String(n.state.pending?.length ?? 0));
  return parts.join('|');
}

function damagingSpell(data: GameData, lv: SpellLevelDef): number {
  let size = 0;
  for (const e of lv.fx) if (e.z.shape !== 'P' && e.z.size > size) size = Math.min(e.z.size, 4);
  return size;
}

function candidateTargets(data: GameData, s: CombatState, caster: Fighter, lv: SpellLevelDef): Cell[] {
  const out = new Map<string, Cell>();
  out.set(key(caster.cell), caster.cell);
  const zone = damagingSpell(data, lv);
  for (const f of s.fighters) {
    if (!alive(f)) continue;
    out.set(key(f.cell), f.cell);
    if (zone > 0 && f.team !== caster.team) {
      for (const c of zoneCells(s.board, f.cell, f.cell, 'C', zone, 1)) out.set(key(c), c);
    }
  }
  if (lv.flags.freeCell || (lv.minR === 0 && lv.maxR === 0)) {
    // sorts de placement : cases autour des ennemis
    for (const f of s.fighters)
      if (alive(f) && f.team !== caster.team)
        for (const c of zoneCells(s.board, f.cell, f.cell, 'C', 1, 1)) out.set(key(c), c);
  }
  return [...out.values()];
}

const dpaCache = new Map<string, number>();

/** Estimation optimiste des dégâts par PA restants (pour guider la recherche). */
function damagePerAp(data: GameData, s: CombatState, caster: Fighter, opts: OptimizeOptions): number {
  const sig =
    caster.id +
    caster.buffs.map((b) => `${b.char}:${b.value}`).sort().join('.') +
    caster.mods.map((m) => `${m.spellId}${m.kind}${m.value}`).sort().join('.') +
    caster.states.map((x) => x.id).sort().join('.') +
    s.fighters.map((f) => f.taken.length + ':' + f.buffs.length).join('.');
  const cached = dpaCache.get(sig);
  if (cached !== undefined) return cached;
  const v = damagePerApRaw(data, s, caster, opts);
  if (dpaCache.size > 5000) dpaCache.clear();
  dpaCache.set(sig, v);
  return v;
}

function damagePerApRaw(data: GameData, s: CombatState, caster: Fighter, opts: OptimizeOptions): number {
  const enemies = s.fighters.filter((f) => f.team !== caster.team && alive(f));
  const target = (opts.primaryTargetId && enemies.find((e) => e.id === opts.primaryTargetId)) || enemies[0];
  if (!target || !caster.spells) return 0;
  let best = 0;
  for (const [id, lv] of Object.entries(caster.spells)) {
    if (lv.ap <= 0) continue;
    const r = castSpell(data, s, caster.id, Number(id), lv, target.cell).report;
    best = Math.max(best, r.expected / lv.ap);
  }
  return best;
}

async function searchTurn(
  data: GameData,
  starts: Node[],
  casterId: string,
  turn: number,
  opts: OptimizeOptions,
  baseline: Map<string, number>,
  onProgress?: Progress,
): Promise<Node[]> {
  let frontier = starts;
  const finished: Node[] = [];
  let expansions = 0;
  for (let depth = 0; depth < 14 && frontier.length; depth++) {
    const children = new Map<string, Node>();
    for (const node of frontier) {
      finished.push(node);
      const caster = node.state.fighters.find((f) => f.id === casterId);
      if (!caster || !caster.spells) continue;
      const casterTeam = caster.team;
      // Lancers de sorts
      for (const [sid, lv] of Object.entries(caster.spells)) {
        const spellId = Number(sid);
        for (const target of candidateTargets(data, node.state, caster, lv)) {
          if (!canCast(node.state, casterId, spellId, lv, target).ok) continue;
          const { state, report } = castSpell(data, node.state, casterId, spellId, lv, target);
          const support = opts.supportWeight ? supportValue(node.state, state, casterId) * opts.supportWeight : 0;
          if (report.expected <= 0 && support <= 0 && report.applied.length === 0) continue;
          const value = damageValue(state, casterTeam, opts, baseline) + support + (node.value - damageValue(node.state, casterTeam, opts, baseline));
          const child: Node = {
            state,
            steps: [...node.steps, { kind: 'cast', casterId, turn, spellId, target, report }],
            moved: node.moved,
            value,
            heur: 0,
          };
          const k = stateKey(child, casterId);
          const prev = children.get(k);
          if (!prev || prev.value < child.value) children.set(k, child);
          if (++expansions % 150 === 0) await tick();
        }
      }
      // Déplacement (une fois par tour)
      if (opts.allowMove && !node.moved && caster.mp > 0) {
        const occ = occupiedSet(node.state, [casterId]);
        const reach = reachable(node.state.board, caster.cell, caster.mp, occ);
        const scored: { cell: Cell; cost: number; score: number }[] = [];
        for (const [k, cost] of reach) {
          if (cost === 0) continue;
          const [x, y] = k.split(',').map(Number);
          const cell = { x, y };
          const moved = { ...node.state, fighters: node.state.fighters.map((f) => (f.id === casterId ? { ...f, cell } : f)) };
          let score = 0;
          for (const [sid, lv] of Object.entries(caster.spells)) {
            for (const e of node.state.fighters) {
              if (e.team === casterTeam || !alive(e)) continue;
              if (canCast(moved, casterId, Number(sid), lv, e.cell).ok) score += 1 + lv.ap;
            }
          }
          scored.push({ cell, cost, score: score - cost * 0.01 });
        }
        scored.sort((a, b) => b.score - a.score);
        for (const m of scored.slice(0, 5)) {
          const state = {
            ...node.state,
            fighters: node.state.fighters.map((f) => (f.id === casterId ? { ...f, cell: m.cell, mp: f.mp - m.cost } : f)),
          };
          const child: Node = {
            state,
            steps: [...node.steps, { kind: 'move', casterId, turn, to: m.cell, mpCost: m.cost }],
            moved: true,
            value: node.value,
            heur: 0,
          };
          children.set(stateKey(child, casterId), child);
        }
      }
    }
    // Sélection du faisceau : valeur + potentiel des PA restants
    const list = [...children.values()];
    for (const c of list) {
      const caster = c.state.fighters.find((f) => f.id === casterId)!;
      c.heur = c.value + caster.ap * damagePerAp(data, c.state, caster, opts) * 0.6;
      if (++expansions % 60 === 0) await tick();
    }
    list.sort((a, b) => b.heur - a.heur);
    frontier = list.slice(0, opts.beamWidth);
    onProgress?.(Math.min(0.99, (turn - 1 + (depth + 1) / 8) / opts.turns));
  }
  finished.push(...frontier);
  finished.sort((a, b) => b.value - a.value);
  // dédoublonnage par état
  const seen = new Set<string>();
  const out: Node[] = [];
  for (const n of finished) {
    const k = stateKey(n, casterId);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(n);
  }
  return out;
}

function planSignature(n: Node): string {
  const byTurn = new Map<number, number[]>();
  for (const st of n.steps) if (st.kind === 'cast') byTurn.set(st.turn, [...(byTurn.get(st.turn) ?? []), st.spellId!]);
  return [...byTurn.entries()].map(([t, ids]) => `${t}:${ids.sort((a, b) => a - b).join(',')}`).join('/');
}

function toPlan(n: Node, casterTeam: string, turns: number): Plan {
  const perTurn = new Array(turns).fill(0);
  let normal = 0;
  let crit = 0;
  let friendly = 0;
  let damage = 0;
  let apUsed = 0;
  for (const st of n.steps) {
    if (!st.report) continue;
    perTurn[st.turn - 1] += st.report.expected;
    damage += st.report.expected;
    normal += st.report.normalTotal;
    crit += st.report.critTotal;
    friendly += st.report.friendly;
    apUsed += st.report.apCost;
  }
  void casterTeam;
  const final: CombatState = {
    ...n.state,
    fighters: n.state.fighters.map((f) => (f.realLp !== undefined ? { ...f, maxLp: f.realLp, realLp: undefined } : f)),
  };
  return { steps: n.steps, damage, normal, crit, friendly, perTurn, final, apUsed, support: Math.max(0, n.value - damage) };
}

/** Meilleures rotations d'un personnage sur `turns` tours. */
export async function optimizeCharacter(
  data: GameData,
  initial: CombatState,
  casterId: string,
  options: Partial<OptimizeOptions> = {},
  onProgress?: Progress,
): Promise<Plan[]> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const caster0 = initial.fighters.find((f) => f.id === casterId);
  if (!caster0) return [];
  dpaCache.clear();
  if (!opts.capAtLife) {
    // Mode « poutch » : les ennemis ne meurent pas, pour mesurer les dégâts bruts.
    initial = {
      ...initial,
      fighters: initial.fighters.map((f) => (f.team !== caster0.team ? { ...f, realLp: f.realLp ?? f.maxLp, maxLp: 1e9 } : f)),
    };
  }
  if (!opts.primaryTargetId) opts.primaryTargetId = initial.fighters.find((f) => f.team !== caster0.team)?.id;
  const baseline = new Map(initial.fighters.map((f) => [f.id, f.damageTaken]));
  let nodes: Node[] = [{ state: initial, steps: [], moved: false, value: 0, heur: 0 }];
  for (let turn = 1; turn <= opts.turns; turn++) {
    const starts: Node[] = nodes.slice(0, turn === 1 ? 1 : Math.max(8, Math.floor(opts.beamWidth / 6))).map((n) => {
      const r = startTurn(n.state, casterId, data);
      const delayed: PlanStep[] = r.reports
        .filter((rep) => rep.expected > 0 || rep.applied.length)
        .map((rep) => ({ kind: 'delayed', casterId, turn, spellId: rep.spellId, target: rep.target, report: rep }));
      return {
        state: r.state,
        steps: [...n.steps, ...delayed],
        moved: false,
        value: damageValue(r.state, caster0.team, opts, baseline),
        heur: 0,
      };
    });
    nodes = await searchTurn(data, starts, casterId, turn, opts, baseline, onProgress);
  }
  // Diversité : meilleure version de chaque combinaison de sorts
  const bySig = new Map<string, Node>();
  for (const n of nodes) {
    const sig = planSignature(n);
    const prev = bySig.get(sig);
    if (!prev || prev.value < n.value) bySig.set(sig, n);
  }
  const ranked = [...bySig.values()].sort((a, b) => b.value - a.value).slice(0, opts.maxResults);
  onProgress?.(1);
  return ranked.map((n) => toPlan(n, caster0.team, opts.turns));
}

export interface TeamTurn {
  casterId: string;
  turn: number;
  plan: Plan;
}

export interface TeamResult {
  turns: TeamTurn[];
  total: number;
  final: CombatState;
}

/**
 * Optimisation d'équipe : chaque membre joue à son tour (ordre d'initiative).
 * Pour chaque membre, on compare ses meilleures rotations (dont celles qui
 * soutiennent les alliés) en simulant la suite du tour des alliés suivants.
 */
export async function optimizeTeam(
  data: GameData,
  initial: CombatState,
  order: string[],
  options: Partial<OptimizeOptions> = {},
  onProgress?: Progress,
): Promise<TeamResult> {
  const opts = { ...DEFAULT_OPTIONS, ...options, turns: 1 };
  const rounds = options.turns ?? 1;
  let state = initial;
  const turns: TeamTurn[] = [];
  let total = 0;
  const steps = rounds * order.length;
  let done = 0;
  for (let round = 1; round <= rounds; round++) {
    for (let i = 0; i < order.length; i++) {
      const id = order[i];
      const candidates = await optimizeCharacter(data, state, id, { ...opts, maxResults: 3, supportWeight: 1 });
      let best: { plan: Plan; score: number } | undefined;
      const needLookahead = i < order.length - 1 && candidates.some((c) => c.support > 1);
      for (const plan of needLookahead ? candidates : candidates.slice(0, 1)) {
        // Suite gloutonne : les alliés suivants de ce tour jouent leur meilleure rotation
        let s = plan.final;
        let score = plan.damage;
        for (const nextId of order.slice(i + 1)) {
          const [p] = await optimizeCharacter(data, s, nextId, { ...opts, maxResults: 1, beamWidth: Math.max(20, Math.floor(opts.beamWidth / 3)) });
          if (p) {
            score += p.damage;
            s = p.final;
          }
        }
        if (!best || score > best.score) best = { plan, score };
      }
      if (best) {
        const plan = { ...best.plan, steps: best.plan.steps.map((s) => ({ ...s, turn: round })) };
        turns.push({ casterId: id, turn: round, plan });
        total += plan.damage;
        state = plan.final;
      }
      onProgress?.(++done / steps);
    }
  }
  return { turns, total, final: state };
}

/** Comparaison des éléments contre un monstre : dégâts moyens par PA de chaque sort. */
export function spellEfficiency(data: GameData, state: CombatState, casterId: string, targetId: string) {
  const caster = state.fighters.find((f) => f.id === casterId);
  const target = state.fighters.find((f) => f.id === targetId);
  if (!caster?.spells || !target) return [];
  const out: { spellId: number; name: string; ap: number; expected: number; perAp: number; elements: string[] }[] = [];
  for (const [id, lv] of Object.entries(caster.spells)) {
    const r = castSpell(data, state, casterId, Number(id), lv, target.cell).report;
    if (r.expected <= 0) continue;
    const elements = [...new Set(r.hits.filter((h) => h.targetId === targetId).map((h) => String(h.element)))];
    out.push({ spellId: Number(id), name: r.spellName, ap: lv.ap, expected: r.expected, perAp: lv.ap ? r.expected / lv.ap : r.expected, elements });
  }
  return out.sort((a, b) => b.perAp - a.perAp);
}

export { stat };
