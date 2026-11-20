// Simulateur de combat : applique les effets d'un sort sur l'état du combat.
// Le moteur lit directement les effets des données du jeu (dégâts, bonus, états,
// modificateurs de sorts, sous-sorts, poussées...). Ce qui n'est pas simulé est
// signalé dans le rapport du sort pour rester transparent.

import { CH, computeHit, pushDamage, type AttackerView, type DefenderView } from './damage';
import {
  dist,
  hasLineOfSight,
  inDiagonal,
  inLine,
  inside,
  key,
  kindAt,
  same,
  zoneCells,
  zoneDistance,
  type Board,
  type Cell,
} from './grid';
import {
  ELEMENT_BY_ID,
  ELEMENTS,
  type Character,
  type EffectDef,
  type Element,
  type GameData,
  type MonsterDef,
  type MonsterGrade,
  type SpellDef,
  type SpellLevelDef,
} from './types';

export type Team = 'A' | 'B';

export interface Buff {
  char: number;
  value: number;
  turns: number;
  casterId: string;
  spellId: number;
}

export type ModKind = 'baseDamage' | 'range' | 'perTurn' | 'perTarget' | 'apCost' | 'cooldown';

export interface SpellMod {
  spellId: number;
  kind: ModKind;
  value: number;
  turns: number;
  casterId: string;
  sourceSpell: number;
}

export interface StateInst {
  id: number;
  /** -1 = jusqu'à retrait */
  turns: number;
  casterId: string;
}

export interface TakenMult {
  value: number;
  turns: number;
  casterId: string;
  spellId: number;
}

export interface Fighter {
  id: string;
  name: string;
  team: Team;
  kind: 'player' | 'monster';
  cell: Cell;
  level: number;
  base: Record<number, number>;
  maxLp: number;
  /** PV réels quand l'optimiseur rend les ennemis immortels (mode poutch). */
  realLp?: number;
  damageTaken: number;
  buffs: Buff[];
  states: StateInst[];
  mods: SpellMod[];
  taken: TakenMult[];
  classId?: number;
  monsterId?: number;
  /** Sorts disponibles (personnages) : id du sort -> niveau utilisé. */
  spells?: Record<number, SpellLevelDef>;
  ap: number;
  mp: number;
  casts: Record<number, number>;
  castsTarget: Record<string, number>;
  cooldowns: Record<number, number>;
}

export interface PendingEffect {
  casterId: string;
  spellId: number;
  effects: EffectDef[];
  castCell: Cell;
  critical: boolean;
  /** Tours du lanceur restants avant déclenchement. */
  turns: number;
}

export interface CombatState {
  board: Board;
  fighters: Fighter[];
  pending?: PendingEffect[];
}

export interface Range3 {
  min: number;
  max: number;
  avg: number;
}

export interface HitLine {
  targetId: string;
  targetName: string;
  team: Team;
  kind: 'damage' | 'steal' | 'push';
  element: Element | 'poussée';
  normal: Range3;
  crit: Range3;
  expected: number;
}

export interface CastReport {
  casterId: string;
  spellId: number;
  spellName: string;
  target: Cell;
  apCost: number;
  critChance: number;
  hits: HitLine[];
  /** Dégâts attendus sur les ennemis (moyenne pondérée par le critique). */
  expected: number;
  normalTotal: number;
  critTotal: number;
  /** Dégâts infligés aux alliés (comptés en négatif par l'optimiseur). */
  friendly: number;
  applied: string[];
  notes: string[];
}

// ---------------------------------------------------------------- utilitaires

export function cloneState(s: CombatState): CombatState {
  return {
    board: s.board,
    fighters: s.fighters.map((f) => ({
      ...f,
      cell: { ...f.cell },
      buffs: f.buffs.slice(),
      states: f.states.slice(),
      mods: f.mods.slice(),
      taken: f.taken.slice(),
      casts: { ...f.casts },
      castsTarget: { ...f.castsTarget },
      cooldowns: { ...f.cooldowns },
    })),
    pending: s.pending ? s.pending.slice() : [],
  };
}

export function fighterAt(s: CombatState, c: Cell): Fighter | undefined {
  return s.fighters.find((f) => same(f.cell, c) && alive(f));
}

export function alive(f: Fighter) {
  return f.damageTaken < f.maxLp;
}

export function occupiedSet(s: CombatState, except?: string[]): Set<string> {
  const out = new Set<string>();
  for (const f of s.fighters) if (alive(f) && !except?.includes(f.id)) out.add(key(f.cell));
  return out;
}

export function stat(f: Fighter, char: number): number {
  let v = f.base[char] ?? 0;
  for (const b of f.buffs) if (b.char === char) v += b.value;
  return v;
}

export function hasState(f: Fighter, id: number) {
  return f.states.some((s) => s.id === id);
}

function takenMultiplier(f: Fighter) {
  let m = 1;
  for (const t of f.taken) m *= t.value / 100;
  return m;
}

function attackerView(f: Fighter): AttackerView {
  return { level: f.level, stat: (c) => stat(f, c) };
}

function defenderView(f: Fighter): DefenderView {
  return { stat: (c) => stat(f, c), takenMultiplier: takenMultiplier(f) };
}

/** Évalue un critère d'états du type « HS=3|(HS=35&HS!7) ». */
export function evalStatesCriterion(expr: string, f: Fighter): boolean {
  if (!expr) return true;
  let i = 0;
  const peek = () => expr[i];
  const parseAtom = (): boolean => {
    if (peek() === '(') {
      i++;
      const v = parseOr();
      if (peek() === ')') i++;
      return v;
    }
    const m = /^([A-Za-z]+)([=!<>])(-?\d+)/.exec(expr.slice(i));
    if (!m) {
      i = expr.length;
      return true;
    }
    i += m[0].length;
    if (m[1] === 'HS') return m[2] === '=' ? hasState(f, Number(m[3])) : !hasState(f, Number(m[3]));
    return true;
  };
  const parseAnd = (): boolean => {
    let v = parseAtom();
    while (peek() === '&') {
      i++;
      const r = parseAtom();
      v = v && r;
    }
    return v;
  };
  const parseOr = (): boolean => {
    let v = parseAnd();
    while (peek() === '|') {
      i++;
      const r = parseAnd();
      v = v || r;
    }
    return v;
  };
  return parseOr();
}

// ----------------------------------------------------------- masques de cibles

const SELECTORS = new Set(['A', 'a', 'C', 'c', 'g', 'H', 'h', 'L', 'l', 'M', 'm', 'D', 'd', 'I', 'i', 'J', 'j', 'S', 's']);

function selectorMatches(sel: string, caster: Fighter, t: Fighter): boolean {
  const ally = t.team === caster.team;
  const isCaster = t.id === caster.id;
  switch (sel) {
    case 'A':
      return !ally;
    case 'a':
      return ally;
    case 'C':
    case 'c':
      return isCaster;
    case 'g':
      return ally && !isCaster;
    case 'H':
    case 'L':
      return !ally && t.kind === 'player';
    case 'h':
    case 'l':
      return ally && t.kind === 'player';
    case 'M':
      return !ally && t.kind === 'monster';
    case 'm':
      return ally && t.kind === 'monster';
    default:
      // compagnons et invocations : non présents dans la simulation
      return false;
  }
}

export interface MaskInfo {
  selectors: string[];
  casterOnly: boolean;
}

export function parseMask(mask: string): MaskInfo {
  const toks = mask ? mask.split(',') : [];
  const selectors = toks.filter((t) => SELECTORS.has(t));
  return { selectors, casterOnly: selectors.length > 0 && selectors.every((s) => s === 'C' || s === 'c') };
}

export type StateSnapshot = Map<string, Set<number>>;

export function snapshotStates(s: CombatState): StateSnapshot {
  return new Map(s.fighters.map((f) => [f.id, new Set(f.states.map((x) => x.id))]));
}

export function maskMatches(mask: string, caster: Fighter, t: Fighter, snap?: StateSnapshot): boolean {
  const has = (f: Fighter, id: number) => (snap?.get(f.id) ? snap.get(f.id)!.has(id) : hasState(f, id));
  if (!mask) return true;
  const toks = mask.split(',');
  let anySelector = false;
  let selectorOk = false;
  for (const raw of toks) {
    if (SELECTORS.has(raw)) {
      anySelector = true;
      if (selectorMatches(raw, caster, t)) selectorOk = true;
      continue;
    }
    const onCaster = raw.startsWith('*');
    const tok = onCaster ? raw.slice(1) : raw;
    const subject = onCaster ? caster : t;
    const m = /^([A-Za-z]+?)(-?\d+)?$/.exec(tok);
    if (!m) continue;
    const [, p, n] = m;
    const num = n !== undefined ? Number(n) : NaN;
    switch (p) {
      case 'E':
        if (!has(subject, num)) return false;
        break;
      case 'e':
        if (has(subject, num)) return false;
        break;
      case 'F':
        if (subject.monsterId !== num) return false;
        break;
      case 'f':
        if (subject.monsterId === num) return false;
        break;
      case 'B':
        if (subject.classId !== num) return false;
        break;
      case 'b':
        if (subject.classId === num) return false;
        break;
      case 'P': // est une invocation
      case 'K': // tué par l'action déclenchante
      case 'U':
      case 'W':
      case 'T':
      case 'R':
        return false;
      case 'V': {
        const pct = (100 * (subject.maxLp - subject.damageTaken)) / subject.maxLp;
        if (pct > num) return false;
        break;
      }
      case 'v': {
        const pct = (100 * (subject.maxLp - subject.damageTaken)) / subject.maxLp;
        if (pct <= num) return false;
        break;
      }
      default:
        // p (pas une invocation), u, r, x, o, PR... : considérés comme vrais
        break;
    }
  }
  return anySelector ? selectorOk : true;
}

// --------------------------------------------------------------- construction

export function characterToFighter(data: GameData, ch: Character, cell: Cell, id = ch.id): Fighter {
  const s = ch.stats;
  const base: Record<number, number> = {
    [CH.ap]: s.ap,
    [CH.mp]: s.mp,
    [CH.range]: s.range,
    [CH.strength]: s.strength,
    [CH.intelligence]: s.intelligence,
    [CH.chance]: s.chance,
    [CH.agility]: s.agility,
    [CH.power]: s.power,
    [CH.spellPower]: s.spellPower,
    [CH.damage]: s.damage,
    [CH.dmgNeutral]: s.elemDamage.neutre,
    [CH.dmgEarth]: s.elemDamage.terre,
    [CH.dmgFire]: s.elemDamage.feu,
    [CH.dmgWater]: s.elemDamage.eau,
    [CH.dmgAir]: s.elemDamage.air,
    [CH.crit]: s.critChance,
    [CH.critDamage]: s.critDamage,
    [CH.pushDamage]: s.pushDamage,
    [CH.spellPct]: s.spellDamagePct,
    [CH.meleePct]: s.meleeDamagePct,
    [CH.rangedPct]: s.rangedDamagePct,
    [CH.finalDamage]: s.finalDamagePct,
  };
  return {
    id,
    name: ch.name,
    team: 'A',
    kind: 'player',
    cell,
    level: s.level,
    base,
    maxLp: Math.max(1, s.lifePoints),
    damageTaken: 0,
    buffs: [],
    states: [],
    mods: [],
    taken: [],
    classId: ch.classId,
    spells: availableSpells(data, ch),
    ap: s.ap,
    mp: s.mp,
    casts: {},
    castsTarget: {},
    cooldowns: {},
  };
}

/** Sorts équipés (variante choisie) et niveau correspondant au niveau du personnage. */
export function availableSpells(data: GameData, ch: Character): Record<number, SpellLevelDef> {
  const cls = data.classes.find((c) => c.id === ch.classId);
  const out: Record<number, SpellLevelDef> = {};
  if (!cls) return out;
  cls.pairs.forEach((pair, i) => {
    const id = ch.variants[i] ? pair[1] : pair[0];
    const sp = data.spells[id];
    const lv = sp ? levelFor(sp, ch.stats.level) : undefined;
    if (lv) out[id] = lv;
  });
  return out;
}

export function levelFor(sp: SpellDef, charLevel: number): SpellLevelDef | undefined {
  let best: SpellLevelDef | undefined;
  for (const l of sp.levels) if (l.lvl <= charLevel && (!best || l.grade > best.grade)) best = l;
  return best;
}

export function monsterToFighter(m: MonsterDef, grade: MonsterGrade, cell: Cell, id: string): Fighter {
  const base: Record<number, number> = {
    [CH.resNeutral]: grade.res[0],
    [CH.resEarth]: grade.res[1],
    [CH.resFire]: grade.res[2],
    [CH.resWater]: grade.res[3],
    [CH.resAir]: grade.res[4],
    [CH.fixNeutral]: grade.fix[0],
    [CH.fixEarth]: grade.fix[1],
    [CH.fixFire]: grade.fix[2],
    [CH.fixWater]: grade.fix[3],
    [CH.fixAir]: grade.fix[4],
    [CH.pushRes]: grade.pushRes,
    [CH.critRes]: grade.critRes,
    [CH.ap]: grade.ap,
    [CH.mp]: grade.mp,
  };
  return {
    id,
    name: m.name,
    team: 'B',
    kind: 'monster',
    cell,
    level: grade.lvl,
    base,
    maxLp: Math.max(1, grade.lp),
    damageTaken: 0,
    buffs: [],
    states: [],
    mods: [],
    taken: [],
    monsterId: m.id,
    ap: grade.ap,
    mp: grade.mp,
    casts: {},
    castsTarget: {},
    cooldowns: {},
  };
}

// ------------------------------------------------------------------- tours

/** Début du tour d'un combattant : les effets qu'il a lancés perdent un tour,
 * et ses effets différés arrivés à échéance se déclenchent. */
export function startTurn(s: CombatState, fighterId: string, data?: GameData): { state: CombatState; reports: CastReport[] } {
  let next = cloneState(s);
  for (const f of next.fighters) {
    const dec = <T extends { turns: number; casterId: string }>(list: T[]) =>
      list
        .map((b) => (b.casterId === fighterId && b.turns > 0 ? { ...b, turns: b.turns - 1 } : b))
        .filter((b) => b.turns !== 0);
    f.buffs = dec(f.buffs);
    f.mods = dec(f.mods);
    f.taken = dec(f.taken);
    f.states = dec(f.states);
  }
  const me = next.fighters.find((f) => f.id === fighterId);
  if (me) {
    me.casts = {};
    me.castsTarget = {};
    const cds: Record<number, number> = {};
    for (const [k, v] of Object.entries(me.cooldowns)) if (v > 1) cds[Number(k)] = v - 1;
    me.cooldowns = cds;
    me.ap = Math.max(0, stat(me, CH.ap));
    me.mp = Math.max(0, stat(me, CH.mp));
  }
  const reports: CastReport[] = [];
  const pending = next.pending ?? [];
  const due = pending.filter((p) => p.casterId === fighterId && p.turns <= 1);
  next.pending = pending
    .filter((p) => !(p.casterId === fighterId && p.turns <= 1))
    .map((p) => (p.casterId === fighterId ? { ...p, turns: p.turns - 1 } : p));
  if (data && me) {
    for (const p of due) {
      const r = applyRaw(data, next, fighterId, p.spellId, p.effects, p.castCell, p.critical);
      next = r.state;
      reports.push(r.report);
    }
  }
  return { state: next, reports };
}

/** Applique une liste d'effets (effets différés) sans coût en PA. */
function applyRaw(
  data: GameData,
  s: CombatState,
  casterId: string,
  spellId: number,
  effects: EffectDef[],
  castCell: Cell,
  critical: boolean,
): { state: CombatState; report: CastReport } {
  const st = cloneState(s);
  const ctx: EvalCtx = {
    data,
    state: st,
    casterId,
    castCell: { ...castCell },
    spellId,
    critical,
    lines: [],
    applied: new Set(),
    notes: new Set(),
    depth: 0,
    snap: snapshotStates(st),
    maxStack: data.spells[spellId] ? (data.spells[spellId].levels[data.spells[spellId].levels.length - 1]?.maxStack ?? 0) : 0,
    sourceSpell: spellId,
  };
  applyEffects(ctx, effects);
  const caster = st.fighters.find((f) => f.id === casterId)!;
  const hits = ctx.lines.map((l) => {
    const r = critical ? l.crit : l.normal;
    return { ...l, normal: r, crit: r, expected: r.avg };
  });
  const enemy = hits.filter((h) => h.team !== caster.team);
  const total = enemy.reduce((a, h) => a + h.expected, 0);
  return {
    state: st,
    report: {
      casterId,
      spellId,
      spellName: `${data.spells[spellId]?.name ?? 'Sort'} (effet différé)`,
      target: { ...castCell },
      apCost: 0,
      critChance: 0,
      hits,
      expected: total,
      normalTotal: total,
      critTotal: total,
      friendly: hits.filter((h) => h.team === caster.team).reduce((a, h) => a + h.expected, 0),
      applied: [...ctx.applied],
      notes: [...ctx.notes],
    },
  };
}

/** Applique les relances initiales (début de combat). */
export function applyInitialCooldowns(s: CombatState): CombatState {
  const next = cloneState(s);
  for (const f of next.fighters) {
    if (!f.spells) continue;
    for (const [id, lv] of Object.entries(f.spells)) if (lv.initCd > 0) f.cooldowns[Number(id)] = lv.initCd;
  }
  return next;
}

// --------------------------------------------------------- lancer de sorts

function modSum(f: Fighter, spellId: number, kind: ModKind) {
  let v = 0;
  for (const m of f.mods) if (m.spellId === spellId && m.kind === kind) v += m.value;
  return v;
}

export function effectiveApCost(f: Fighter, spellId: number, lv: SpellLevelDef) {
  return Math.max(0, lv.ap - modSum(f, spellId, 'apCost'));
}

export function maxRange(f: Fighter, spellId: number, lv: SpellLevelDef) {
  const boost = lv.flags.boostRange ? stat(f, CH.range) : 0;
  return Math.max(lv.minR, lv.maxR + boost + modSum(f, spellId, 'range'));
}

export type CastCheck = { ok: true } | { ok: false; reason: string };

export function canCast(s: CombatState, casterId: string, spellId: number, lv: SpellLevelDef, target: Cell): CastCheck {
  const f = s.fighters.find((x) => x.id === casterId);
  if (!f) return { ok: false, reason: 'Lanceur introuvable' };
  if (!inside(s.board, target) || kindAt(s.board, target) !== 'floor') return { ok: false, reason: 'Case invalide' };
  if (effectiveApCost(f, spellId, lv) > f.ap) return { ok: false, reason: 'Pas assez de PA' };
  if ((f.cooldowns[spellId] ?? 0) > 0) return { ok: false, reason: 'Sort en relance' };
  const perTurn = lv.perTurn > 0 ? lv.perTurn + modSum(f, spellId, 'perTurn') : 0;
  if (perTurn > 0 && (f.casts[spellId] ?? 0) >= perTurn) return { ok: false, reason: 'Nombre de lancers par tour atteint' };
  const tgt = fighterAt(s, target);
  const perTarget = lv.perTarget > 0 ? lv.perTarget + modSum(f, spellId, 'perTarget') : 0;
  if (tgt && perTarget > 0 && (f.castsTarget[`${spellId}:${tgt.id}`] ?? 0) >= perTarget)
    return { ok: false, reason: 'Nombre de lancers par cible atteint' };
  const d = dist(f.cell, target);
  if (d < lv.minR || d > maxRange(f, spellId, lv)) return { ok: false, reason: 'Hors de portée' };
  if (d > 0) {
    if (lv.flags.line && lv.flags.diag) {
      if (!inLine(f.cell, target) && !inDiagonal(f.cell, target)) return { ok: false, reason: 'Lancer en ligne ou diagonale' };
    } else if (lv.flags.line && !inLine(f.cell, target)) return { ok: false, reason: 'Lancer en ligne uniquement' };
    else if (lv.flags.diag && !inDiagonal(f.cell, target)) return { ok: false, reason: 'Lancer en diagonale uniquement' };
  }
  if (lv.flags.los && !hasLineOfSight(s.board, f.cell, target, occupiedSet(s, [f.id]))) return { ok: false, reason: 'Pas de ligne de vue' };
  if (lv.flags.freeCell && tgt) return { ok: false, reason: 'La case doit être libre' };
  if (lv.flags.takenCell && !tgt) return { ok: false, reason: 'Cible nécessaire' };
  if (!evalStatesCriterion(lv.statesCrit, f)) return { ok: false, reason: "État requis ou interdit" };
  return { ok: true };
}

const DAMAGE_ELEMENT: Record<number, number> = { 96: 3, 97: 1, 98: 4, 99: 2, 100: 0 };
const STEAL_ELEMENT: Record<number, number> = { 91: 3, 92: 1, 93: 4, 94: 2, 95: 0 };
const BEST_ELEMENT = new Set([2822, 2828]);
const WORST_ELEMENT = new Set([2832]);
const CASTER_LP_DAMAGE = new Set([89, 671]);
const SUB_SPELL = new Set([1160, 2794, 792, 2960, 2160, 1017]);
const IGNORED_SILENT = new Set([3792, 3793, 335, 202, 776]);
/** Effets sans influence sur les dégâts (soins, boucliers, apparence...) : ignorés sans alerte. */
const NO_DAMAGE_IMPACT = new Set([
  108, 2998, 2999, 3000, 3001, 3002, 1109, 2973, 786, 2020, 2935, 90, 1020, 1039, 1040, 280, 295, 2971, 1078, 2844, 150,
]);

interface EvalCtx {
  data: GameData;
  state: CombatState;
  casterId: string;
  castCell: Cell;
  spellId: number;
  critical: boolean;
  lines: HitLine[];
  applied: Set<string>;
  notes: Set<string>;
  depth: number;
  snap: StateSnapshot;
  /** Cumul max des effets du sort en cours (0 = illimité). */
  maxStack: number;
  /** Sort dont les effets sont en train d'être appliqués (sous-sort compris). */
  sourceSpell: number;
}

/** Ajoute un effet durable en respectant le cumul max : au-delà, le plus ancien est remplacé. */
function pushStacked<T extends { spellId: number }>(list: T[], item: T, maxStack: number, same: (x: T) => boolean): T[] {
  if (maxStack > 0) {
    const existing = list.filter((x) => x.spellId === item.spellId && same(x));
    if (existing.length >= maxStack) {
      const oldest = existing[0];
      list = list.filter((x) => x !== oldest);
    }
  }
  return [...list, item];
}

function rollRange(e: EffectDef): [number, number] {
  const lo = e.min;
  const hi = e.max > e.min ? e.max : e.min;
  return [lo, hi];
}

function effectText(data: GameData, e: EffectDef): string {
  const meta = data.effects[e.a];
  if (!meta?.text) return `effet ${e.a}`;
  const [lo, hi] = rollRange(e);
  let t = meta.text
    .replace(/\{\{~1~2 à -?\}\}/g, hi > lo ? ' à ' : '')
    .replace(/\{\{~ps\}\}/g, Math.max(lo, hi) > 1 ? 's' : '')
    .replace(/\{\{~[a-z]+\}\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace('#1', String(lo))
    .replace('#2', hi > lo ? String(hi) : '')
    .replace('#3', String(e.v));
  if (e.a === 950 || e.a === 951) t = t.replace(String(e.v), data.states[e.v]?.name ?? String(e.v));
  if (SUB_SPELL.has(e.a)) t = `Lance « ${data.spells[e.min]?.name ?? e.min} »`;
  return t.replace(/\s+/g, ' ').trim();
}

function chooseElement(ctx: EvalCtx, caster: Fighter, target: Fighter, best: boolean): Element {
  let pick: Element = 'neutre';
  let pickVal = best ? -Infinity : Infinity;
  for (const el of ELEMENTS) {
    const v = computeHit(attackerView(caster), defenderView(target), {
      element: el,
      baseRoll: 100,
      critical: false,
      melee: false,
      spell: true,
      zoneFactor: 100,
      baseBonus: 0,
    });
    if (best ? v > pickVal : v < pickVal) {
      pick = el;
      pickVal = v;
    }
  }
  return pick;
}

function targetsOf(ctx: EvalCtx, e: EffectDef, caster: Fighter): { f: Fighter; zoneFactor: number }[] {
  const mask = parseMask(e.mask);
  if (mask.casterOnly) return maskMatches(e.mask, caster, caster, ctx.snap) ? [{ f: caster, zoneFactor: 100 }] : [];
  const cells = zoneCells(ctx.state.board, ctx.castCell, caster.cell, e.z.shape, e.z.size, e.z.minSize);
  const out: { f: Fighter; zoneFactor: number }[] = [];
  for (const c of cells) {
    const f = fighterAt(ctx.state, c);
    if (!f || !maskMatches(e.mask, caster, f, ctx.snap)) continue;
    const steps = Math.min(zoneDistance(ctx.castCell, c, e.z.shape), e.z.maxDecrease || 0);
    const zf = Math.max(0, 100 - steps * (e.z.decreaseStep || 0));
    out.push({ f, zoneFactor: zf });
  }
  return out;
}

function pushTarget(ctx: EvalCtx, caster: Fighter, t: Fighter, cells: number, away: boolean): number {
  const from = same(t.cell, ctx.castCell) ? caster.cell : ctx.castCell;
  let dx = Math.sign(t.cell.x - from.x);
  let dy = Math.sign(t.cell.y - from.y);
  if (dx === 0 && dy === 0) return 0;
  const adx = Math.abs(t.cell.x - from.x);
  const ady = Math.abs(t.cell.y - from.y);
  if (adx !== ady) {
    if (adx > ady) dy = 0;
    else dx = 0;
  }
  if (!away) {
    dx = -dx;
    dy = -dy;
  }
  const occ = occupiedSet(ctx.state, [t.id]);
  let moved = 0;
  for (let i = 0; i < cells; i++) {
    const n = { x: t.cell.x + dx, y: t.cell.y + dy };
    if (!away && same(n, caster.cell)) break;
    if (!inside(ctx.state.board, n) || kindAt(ctx.state.board, n) !== 'floor' || occ.has(key(n))) {
      return away ? cells - moved : 0;
    }
    t.cell = n;
    moved++;
  }
  return 0;
}

function moveCaster(ctx: EvalCtx, caster: Fighter, toward: Cell, cells: number, forward: boolean) {
  let dx = Math.sign(toward.x - caster.cell.x);
  let dy = Math.sign(toward.y - caster.cell.y);
  if (Math.abs(toward.x - caster.cell.x) !== Math.abs(toward.y - caster.cell.y)) {
    if (Math.abs(toward.x - caster.cell.x) > Math.abs(toward.y - caster.cell.y)) dy = 0;
    else dx = 0;
  }
  if (!forward) {
    dx = -dx;
    dy = -dy;
  }
  const occ = occupiedSet(ctx.state, [caster.id]);
  for (let i = 0; i < cells; i++) {
    const n = { x: caster.cell.x + dx, y: caster.cell.y + dy };
    if (!inside(ctx.state.board, n) || kindAt(ctx.state.board, n) !== 'floor' || occ.has(key(n))) break;
    caster.cell = n;
  }
}

function freeFloor(ctx: EvalCtx, c: Cell) {
  return inside(ctx.state.board, c) && kindAt(ctx.state.board, c) === 'floor' && !fighterAt(ctx.state, c);
}

function applyEffects(ctx: EvalCtx, effects: EffectDef[]) {
  const caster = ctx.state.fighters.find((f) => f.id === ctx.casterId)!;
  for (const e of effects) {
    const immediate = !e.trig || e.trig.split('|').includes('I');
    if (!immediate) {
      if (e.a !== 0) ctx.notes.add(`Effet déclenché non simulé : ${effectText(ctx.data, e)}`);
      continue;
    }
    if (e.delay > 0) {
      if (IGNORED_SILENT.has(e.a)) continue;
      ctx.state.pending = ctx.state.pending ?? [];
      ctx.state.pending.push({
        casterId: caster.id,
        spellId: ctx.spellId,
        effects: [{ ...e, delay: 0 }],
        castCell: { ...ctx.castCell },
        critical: ctx.critical,
        turns: e.delay,
      });
      ctx.applied.add(`Dans ${e.delay} tour${e.delay > 1 ? 's' : ''} : ${effectText(ctx.data, e)}`);
      continue;
    }
    const chance = e.rnd > 0 ? e.rnd / 100 : 1;
    const a = e.a;

    // --- dégâts directs, vols de vie, meilleur / pire élément
    if (a in DAMAGE_ELEMENT || a in STEAL_ELEMENT || BEST_ELEMENT.has(a) || WORST_ELEMENT.has(a) || CASTER_LP_DAMAGE.has(a)) {
      for (const { f: t, zoneFactor } of targetsOf(ctx, e, caster)) {
        const element: Element =
          a in DAMAGE_ELEMENT
            ? ELEMENT_BY_ID[DAMAGE_ELEMENT[a]]
            : a in STEAL_ELEMENT
              ? ELEMENT_BY_ID[STEAL_ELEMENT[a]]
              : CASTER_LP_DAMAGE.has(a)
                ? 'neutre'
                : chooseElement(ctx, caster, t, BEST_ELEMENT.has(a));
        const melee = dist(caster.cell, t.cell) <= 1;
        let lo: number;
        let hi: number;
        if (CASTER_LP_DAMAGE.has(a)) {
          // % des PV du lanceur : non affecté par les caractéristiques
          const [pl, ph] = rollRange(e);
          lo = Math.floor((caster.maxLp * pl) / 100);
          hi = Math.floor((caster.maxLp * ph) / 100);
          const res = stat(t, CH.resNeutral) + stat(t, CH.resAll);
          lo = Math.floor((Math.max(0, lo - stat(t, CH.fixNeutral)) * (100 - Math.min(100, res))) / 100);
          hi = Math.floor((Math.max(0, hi - stat(t, CH.fixNeutral)) * (100 - Math.min(100, res))) / 100);
        } else {
          const [rl, rh] = rollRange(e);
          const bonus = modSum(caster, ctx.spellId, 'baseDamage');
          const mk = (roll: number) =>
            computeHit(attackerView(caster), defenderView(t), {
              element,
              baseRoll: roll,
              critical: ctx.critical,
              melee,
              spell: true,
              zoneFactor,
              baseBonus: bonus,
            });
          lo = mk(rl);
          hi = mk(rh);
        }
        const avg = ((lo + hi) / 2) * chance;
        const r: Range3 = { min: Math.round(lo * chance), max: Math.round(hi * chance), avg };
        ctx.lines.push({
          targetId: t.id,
          targetName: t.name,
          team: t.team,
          kind: a in STEAL_ELEMENT || a === 2828 ? 'steal' : 'damage',
          element,
          normal: ctx.critical ? { min: 0, max: 0, avg: 0 } : r,
          crit: ctx.critical ? r : { min: 0, max: 0, avg: 0 },
          expected: 0,
        });
        t.damageTaken += avg;
      }
      continue;
    }

    // --- sous-sorts lancés immédiatement
    if (SUB_SPELL.has(a)) {
      const sub = ctx.data.spells[e.min];
      if (!sub || ctx.depth >= 4) continue;
      const lv = sub.levels.find((l) => l.grade === (e.max || 1)) ?? sub.levels[0];
      if (!lv) continue;
      const targets = targetsOf(ctx, e, caster);
      for (const { f: t } of targets) {
        const saved = ctx.castCell;
        const savedSnap = ctx.snap;
        const savedStack = ctx.maxStack;
        const savedSource = ctx.sourceSpell;
        ctx.castCell = { ...t.cell };
        ctx.snap = snapshotStates(ctx.state);
        ctx.maxStack = lv.maxStack;
        ctx.sourceSpell = sub.id;
        ctx.depth++;
        applyEffects(ctx, ctx.critical && lv.cfx.length ? lv.cfx : lv.fx);
        ctx.depth--;
        ctx.castCell = saved;
        ctx.snap = savedSnap;
        ctx.maxStack = savedStack;
        ctx.sourceSpell = savedSource;
      }
      continue;
    }

    if (chance < 1) {
      ctx.notes.add(`Effet aléatoire (${e.rnd} %) non simulé : ${effectText(ctx.data, e)}`);
      continue;
    }

    // --- états
    if (a === 950 || a === 951 || a === 952) {
      for (const { f: t } of targetsOf(ctx, e, caster)) {
        if (a === 950) {
          t.states = t.states.filter((s) => s.id !== e.v);
          t.states.push({ id: e.v, turns: e.dur > 0 ? e.dur : -1, casterId: caster.id });
        } else t.states = t.states.filter((s) => s.id !== e.v);
      }
      ctx.applied.add(effectText(ctx.data, e));
      continue;
    }

    // --- modificateurs de sorts (catégorie 3)
    const modKind: Partial<Record<number, ModKind>> = { 293: 'baseDamage', 281: 'range', 290: 'perTurn', 291: 'perTarget', 296: 'apCost' };
    if (a in modKind) {
      const kind = modKind[a]!;
      const mod: SpellMod = { spellId: e.min, kind, value: e.v, turns: e.dur > 0 ? e.dur : 1, casterId: caster.id, sourceSpell: ctx.sourceSpell };
      if (ctx.maxStack > 0) {
        const same = caster.mods.filter((m) => m.spellId === mod.spellId && m.kind === kind && m.sourceSpell === mod.sourceSpell);
        if (same.length >= ctx.maxStack) caster.mods = caster.mods.filter((m) => m !== same[0]);
      }
      caster.mods.push(mod);
      ctx.applied.add(`${ctx.data.spells[e.min]?.name ?? 'Sort'} : ${effectText(ctx.data, e).replace(/^[^:]*:\s*/, '')}`);
      continue;
    }
    if (a === 1045) {
      caster.cooldowns[e.min] = e.v;
      ctx.applied.add(effectText(ctx.data, e));
      continue;
    }
    if (a === 406) {
      const sid = e.max || e.min;
      for (const t of ctx.state.fighters) {
        t.buffs = t.buffs.filter((b) => b.spellId !== sid);
        t.mods = t.mods.filter((m) => m.sourceSpell !== sid);
        t.taken = t.taken.filter((m) => m.spellId !== sid);
      }
      continue;
    }

    // --- dommages subis x%
    if (a === 1163) {
      for (const { f: t } of targetsOf(ctx, e, caster))
        t.taken = pushStacked(t.taken, { value: e.min, turns: e.dur > 0 ? e.dur : 1, casterId: caster.id, spellId: ctx.sourceSpell }, ctx.maxStack, () => true);
      ctx.applied.add(effectText(ctx.data, e));
      continue;
    }

    // --- déplacements
    if (a === 5 || a === 1103 || a === 6) {
      for (const { f: t } of targetsOf(ctx, e, caster)) {
        const away = a !== 6;
        const remaining = pushTarget(ctx, caster, t, e.min, away);
        if (a === 5 && remaining > 0) {
          const d = pushDamage(caster.level, stat(caster, CH.pushDamage), stat(t, CH.pushRes), remaining);
          ctx.lines.push({
            targetId: t.id,
            targetName: t.name,
            team: t.team,
            kind: 'push',
            element: 'poussée',
            normal: { min: d, max: d, avg: d },
            crit: { min: d, max: d, avg: d },
            expected: d,
          });
          t.damageTaken += d;
        }
      }
      ctx.applied.add(effectText(ctx.data, e));
      continue;
    }
    if (a === 1041 || a === 1042) {
      moveCaster(ctx, caster, ctx.castCell, e.min, a === 1042);
      ctx.applied.add(effectText(ctx.data, e));
      continue;
    }
    if (a === 4) {
      if (freeFloor(ctx, ctx.castCell)) caster.cell = { ...ctx.castCell };
      ctx.applied.add(effectText(ctx.data, e));
      continue;
    }
    if (a === 8) {
      const t = fighterAt(ctx.state, ctx.castCell);
      if (t && t.id !== caster.id) {
        const c = caster.cell;
        caster.cell = t.cell;
        t.cell = c;
      }
      ctx.applied.add(effectText(ctx.data, e));
      continue;
    }
    if (a === 1104 || a === 1105 || a === 1106) {
      const t = fighterAt(ctx.state, ctx.castCell);
      if (t && t.id !== caster.id) {
        if (a === 1105) {
          const dest = { x: 2 * caster.cell.x - t.cell.x, y: 2 * caster.cell.y - t.cell.y };
          if (freeFloor(ctx, dest)) t.cell = dest;
        } else {
          const dest = { x: 2 * t.cell.x - caster.cell.x, y: 2 * t.cell.y - caster.cell.y };
          if (freeFloor(ctx, dest)) caster.cell = dest;
        }
      }
      ctx.applied.add(effectText(ctx.data, e));
      continue;
    }

    // --- bonus / malus de caractéristiques
    const meta = ctx.data.effects[a];
    if (meta && meta.char > 0 && (meta.op === '+' || meta.op === '-') && a !== 776) {
      const [lo, hi] = rollRange(e);
      const value = ((lo + hi) / 2) * (meta.op === '-' ? -1 : 1);
      for (const { f: t } of targetsOf(ctx, e, caster))
        t.buffs = pushStacked(
          t.buffs,
          { char: meta.char, value, turns: e.dur > 0 ? e.dur : 1, casterId: caster.id, spellId: ctx.sourceSpell },
          ctx.maxStack,
          (b) => b.char === meta.char,
        );
      ctx.applied.add(effectText(ctx.data, e));
      continue;
    }

    if (a === 120) {
      // « Rembourse X PA » : PA rendus immédiatement au lanceur
      const [lo, hi] = rollRange(e);
      caster.ap += Math.round((lo + hi) / 2);
      ctx.applied.add(effectText(ctx.data, e));
      continue;
    }
    if (IGNORED_SILENT.has(a) || a === 0) continue;
    if (NO_DAMAGE_IMPACT.has(a) || /^Pas d'effet suppl/.test(ctx.data.effects[a]?.text ?? '')) {
      ctx.applied.add(effectText(ctx.data, e));
      continue;
    }
    ctx.notes.add(`Non simulé : ${effectText(ctx.data, e)}`);
  }
}

export interface CastOptions {
  /** 'expected' : état après lancer = effets normaux, dégâts pondérés par le critique. */
  mode?: 'expected' | 'normal' | 'crit';
}

export function critChanceOf(caster: Fighter, lv: SpellLevelDef): number {
  if (lv.crit <= 0) return 0;
  return Math.max(0, Math.min(100, lv.crit + stat(caster, CH.crit))) / 100;
}

/** Lance un sort et renvoie le nouvel état et le rapport détaillé. */
export function castSpell(
  data: GameData,
  s: CombatState,
  casterId: string,
  spellId: number,
  lv: SpellLevelDef,
  target: Cell,
  opts: CastOptions = {},
): { state: CombatState; report: CastReport } {
  const mode = opts.mode ?? 'expected';
  const base = s;
  const casterBase = base.fighters.find((f) => f.id === casterId)!;
  const apCost = effectiveApCost(casterBase, spellId, lv);
  const p = critChanceOf(casterBase, lv);

  const run = (critical: boolean) => {
    const st = cloneState(base);
    const ctx: EvalCtx = {
      data,
      state: st,
      casterId,
      castCell: { ...target },
      spellId,
      critical,
      lines: [],
      applied: new Set(),
      notes: new Set(),
      depth: 0,
      snap: snapshotStates(st),
      maxStack: lv.maxStack,
      sourceSpell: spellId,
    };
    const fx = critical && lv.cfx.length ? lv.cfx : lv.fx;
    applyEffects(ctx, fx);
    return ctx;
  };

  const normal = run(false);
  const crit = p > 0 ? run(true) : null;

  // Fusion des lignes normales et critiques (même ordre d'application)
  const hits: HitLine[] = normal.lines.map((l, i) => {
    const c = crit?.lines[i];
    const critR = c && c.targetId === l.targetId ? c.crit : l.normal;
    const expected = (1 - p) * l.normal.avg + p * critR.avg;
    return { ...l, crit: critR, expected };
  });
  if (crit && crit.lines.length > normal.lines.length) {
    for (const c of crit.lines.slice(normal.lines.length))
      hits.push({ ...c, normal: { min: 0, max: 0, avg: 0 }, expected: p * c.crit.avg });
  }

  const chosen = mode === 'crit' && crit ? crit : normal;
  const next = chosen.state;
  // Dégâts subis : on garde l'espérance pour l'enchaînement
  for (const f of next.fighters) {
    const before = base.fighters.find((b) => b.id === f.id)!.damageTaken;
    const exp = hits.filter((h) => h.targetId === f.id).reduce((a, h) => a + h.expected, 0);
    f.damageTaken = mode === 'expected' ? before + exp : f.damageTaken;
  }
  const caster = next.fighters.find((f) => f.id === casterId)!;
  caster.ap -= apCost;
  caster.casts[spellId] = (caster.casts[spellId] ?? 0) + 1;
  const tgt = fighterAt(base, target);
  if (tgt) caster.castsTarget[`${spellId}:${tgt.id}`] = (caster.castsTarget[`${spellId}:${tgt.id}`] ?? 0) + 1;
  if (lv.interval > 0) caster.cooldowns[spellId] = lv.interval;

  const enemyHits = hits.filter((h) => h.team !== casterBase.team);
  const report: CastReport = {
    casterId,
    spellId,
    spellName: data.spells[spellId]?.name ?? `Sort ${spellId}`,
    target: { ...target },
    apCost,
    critChance: p,
    hits,
    expected: enemyHits.reduce((a, h) => a + h.expected, 0),
    normalTotal: enemyHits.reduce((a, h) => a + h.normal.avg, 0),
    critTotal: enemyHits.reduce((a, h) => a + (p > 0 ? h.crit.avg : h.normal.avg), 0),
    friendly: hits.filter((h) => h.team === casterBase.team).reduce((a, h) => a + h.expected, 0),
    applied: [...chosen.applied],
    notes: [...new Set([...normal.notes, ...(crit?.notes ?? [])])],
  };
  return { state: next, report };
}

/** Déplacement à pied (PM). */
export function moveTo(s: CombatState, fighterId: string, cell: Cell, cost: number): CombatState {
  const next = cloneState(s);
  const f = next.fighters.find((x) => x.id === fighterId)!;
  f.cell = { ...cell };
  f.mp -= cost;
  return next;
}
