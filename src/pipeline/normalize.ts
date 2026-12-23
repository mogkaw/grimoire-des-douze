// Transforme les fichiers bruts du jeu (export Unity publié par dofusdude/dofus3-main)
// en une base compacte utilisée par l'appli. Ce module tourne en Node, dans le script
// `npm run data` et dans GitHub Actions. L'appli, elle, ne télécharge que la base finie.

import type {
  ClassDef,
  DungeonDef,
  EffectDef,
  EffectMeta,
  GameData,
  MonsterDef,
  MonsterGrade,
  SpellDef,
  SpellLevelDef,
  StateDef,
  ZoneDef,
} from '../engine/types';
import { normalizeWorld, WORLD_FILES, type WorldFileName } from './world';

/** Fichiers nécessaires dans la release dofusdude (sans l'extension .json). */
export const RAW_FILES = [
  'breeds',
  'spells',
  'spell_levels',
  'spell_variants',
  'spell_states',
  'effects',
  'monsters',
  'monster_races',
  'dungeons',
  'fr',
  ...WORLD_FILES,
] as const;
export type RawFileName = (typeof RAW_FILES)[number] | WorldFileName;
export type RawFiles = Record<RawFileName, unknown>;

type AnyRec = Record<string, any>;

/** Les fichiers Unity rangent les objets dans references.RefIds[].data. */
export function unityObjects(raw: unknown): AnyRec[] {
  const refs = (raw as AnyRec)?.references?.RefIds;
  if (!Array.isArray(refs)) throw new Error('Format de fichier inattendu (references.RefIds absent)');
  const out: AnyRec[] = [];
  for (const r of refs) if (r && r.data) out.push(r.data);
  return out;
}

export function arr<T = any>(v: unknown): T[] {
  if (Array.isArray(v)) return v as T[];
  if (v && typeof v === 'object' && Array.isArray((v as AnyRec).Array)) return (v as AnyRec).Array as T[];
  return [];
}

/** Effets qui lancent un autre sort (diceNum = id du sort, diceSide = grade). */
export const SUB_SPELL_ACTIONS = new Set([1160, 2794, 792, 2960, 2160, 1017]);

/**
 * Décodage des drapeaux m_flags des niveaux de sorts. Déduit par recoupement
 * (pièges sans ligne de vue, invocations sur case libre, etc.). À confirmer en jeu :
 * voir JOURNAL.md.
 */
export const FLAG_BITS = { line: 0, diag: 1, los: 2, freeCell: 3, takenCell: 4, trapCell: 5, boostRange: 6 } as const;

function zone(z: AnyRec | undefined): ZoneDef {
  const shapeCode = z?.shape ? String.fromCharCode(z.shape) : 'P';
  return {
    shape: shapeCode,
    size: z?.param1 ?? 0,
    minSize: z?.param2 ?? 0,
    decreaseStep: z?.damageDecreaseStepPercent ?? 0,
    maxDecrease: z?.maxDamageDecreaseApplyCount ?? 0,
  };
}

function effect(e: AnyRec): EffectDef {
  return {
    a: e.actionId,
    min: e.diceNum ?? 0,
    max: e.diceSide ?? 0,
    v: e.value ?? 0,
    dur: e.duration ?? 0,
    delay: e.delay ?? 0,
    mask: e.targetMask ?? '',
    trig: e.triggers ?? 'I',
    z: zone(e.zoneDescr),
    el: e.effectElement ?? -1,
    rnd: e.random ?? 0,
    grp: e.group ?? 0,
  };
}

function spellLevel(l: AnyRec): SpellLevelDef {
  const f: number = l.m_flags ?? 0;
  const bit = (b: number) => ((f >> b) & 1) === 1;
  return {
    grade: l.grade,
    lvl: l.minPlayerLevel ?? 1,
    ap: l.apCost ?? 0,
    minR: l.minRange ?? 0,
    maxR: l.range ?? 0,
    crit: l.criticalHitProbability ?? 0,
    perTurn: l.maxCastPerTurn ?? 0,
    perTarget: l.maxCastPerTarget ?? 0,
    interval: l.minCastInterval ?? 0,
    initCd: l.initialCooldown ?? 0,
    globalCd: l.globalCooldown ?? 0,
    maxStack: l.maxStack ?? 0,
    flags: {
      line: bit(FLAG_BITS.line),
      diag: bit(FLAG_BITS.diag),
      los: bit(FLAG_BITS.los),
      freeCell: bit(FLAG_BITS.freeCell),
      takenCell: bit(FLAG_BITS.takenCell),
      trapCell: bit(FLAG_BITS.trapCell),
      boostRange: bit(FLAG_BITS.boostRange),
    },
    statesCrit: l.statesCriterion ?? '',
    fx: arr<AnyRec>(l.effects).map(effect),
    cfx: arr<AnyRec>(l.criticalEffect).map(effect),
  };
}

const RES_KEYS = ['Neutral', 'Earth', 'Fire', 'Water', 'Air'] as const;

/** Nettoie les balises du client (liens de sorts, icônes) dans les textes. */
export function cleanText(s: string): string {
  return s
    .replace(/\{\{spell,\d+,\d+::([^}<]*?)\s*(<[^}]*)?\}\}/g, '$1')
    .replace(/\{\{[a-z]+,\d+(?:,\d+)?::([^}]*)\}\}/gi, '$1')
    .replace(/<sprite[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface NormalizeOptions {
  gameVersion: string;
  source?: string;
  /** Appelé pour chaque anomalie rencontrée dans les fichiers du jeu. */
  warn?: (msg: string) => void;
}

export function normalize(raw: RawFiles, opts: NormalizeOptions): GameData {
  const fr: Record<string, string> = (raw.fr as AnyRec).entries ?? {};
  const t = (id: unknown): string => {
    if (id === undefined || id === null) return '';
    return cleanText(fr[String(id)] ?? '');
  };

  // Sorts et niveaux
  const spellsRaw = new Map<number, AnyRec>();
  for (const s of unityObjects(raw.spells)) spellsRaw.set(s.id, s);
  const levelsRaw = new Map<number, AnyRec>();
  for (const l of unityObjects(raw.spell_levels)) levelsRaw.set(l.id, l);

  // Classes et paires de variantes
  const breeds = unityObjects(raw.breeds);
  const variants = unityObjects(raw.spell_variants);
  const classes: ClassDef[] = breeds
    .map((b) => {
      const pairs = variants
        .filter((v) => v.breedId === b.id)
        .map((v) => arr<number>(v.spellIds))
        .filter((ids) => ids.length >= 2)
        .map((ids) => [ids[0], ids[1]] as [number, number]);
      // Ordre : celui des sorts de base dans breedSpellsId (ordre d'obtention)
      const order = arr<number>(b.breedSpellsId);
      pairs.sort((p, q) => {
        const ip = order.indexOf(p[0]);
        const iq = order.indexOf(q[0]);
        return (ip < 0 ? 999 : ip) - (iq < 0 ? 999 : iq);
      });
      return { id: b.id, name: t(b.shortNameId), pairs };
    })
    .filter((c) => c.pairs.length > 0)
    .sort((a, b) => a.id - b.id);

  // Sorts à inclure : sorts de classe + sous-sorts lancés par leurs effets (récursif)
  const wanted = new Set<number>();
  const stack: number[] = classes.flatMap((c) => c.pairs.flat());
  while (stack.length) {
    const id = stack.pop()!;
    if (wanted.has(id) || !spellsRaw.has(id)) continue;
    wanted.add(id);
    for (const lid of arr<number>(spellsRaw.get(id)!.spellLevels)) {
      const l = levelsRaw.get(lid);
      if (!l) continue;
      for (const e of [...arr<AnyRec>(l.effects), ...arr<AnyRec>(l.criticalEffect)]) {
        if (SUB_SPELL_ACTIONS.has(e.actionId) && spellsRaw.has(e.diceNum)) stack.push(e.diceNum);
      }
    }
  }

  const spells: Record<number, SpellDef> = {};
  for (const id of wanted) {
    const s = spellsRaw.get(id)!;
    const levels = arr<number>(s.spellLevels)
      .map((lid) => levelsRaw.get(lid))
      .filter((l): l is AnyRec => !!l)
      .map(spellLevel)
      .sort((a, b) => a.grade - b.grade);
    const firstRaw = levelsRaw.get(arr<number>(s.spellLevels)[0]);
    spells[id] = { id, name: t(s.nameId) || `Sort ${id}`, breed: firstRaw?.spellBreed ?? 0, levels };
  }

  // Effets (métadonnées)
  const effects: Record<number, EffectMeta> = {};
  for (const e of unityObjects(raw.effects)) {
    effects[e.id] = {
      id: e.id,
      text: t(e.descriptionId),
      char: e.characteristic ?? 0,
      op: e.characteristicOperator ?? '',
      pct: !!e.isInPercent,
      el: e.elementId ?? -1,
      cat: e.category ?? 0,
    };
  }

  // États : on ne garde que ceux référencés par nos sorts (pour l'affichage)
  const usedStates = new Set<number>();
  const stateRe = /[Ee](\d+)/g;
  for (const s of Object.values(spells)) {
    for (const l of s.levels) {
      for (const e of [...l.fx, ...l.cfx]) {
        if (e.a === 950 || e.a === 951 || e.a === 952) usedStates.add(e.v);
        for (const m of e.mask.matchAll(stateRe)) usedStates.add(Number(m[1]));
      }
      for (const m of l.statesCrit.matchAll(/HS[=!](\d+)/g)) usedStates.add(Number(m[1]));
    }
  }
  const states: Record<number, StateDef> = {};
  for (const st of unityObjects(raw.spell_states)) {
    const keep = usedStates.has(st.id) || st.invulnerable || st.invulnerableMelee || st.invulnerableRange;
    if (!keep) continue;
    const d: StateDef = { id: st.id, name: t(st.nameId) || `État ${st.id}` };
    if (st.invulnerable) d.invul = true;
    if (st.invulnerableMelee) d.invulMelee = true;
    if (st.invulnerableRange) d.invulRange = true;
    if (st.cantDealDamage) d.noDamage = true;
    states[st.id] = d;
  }

  // Donjons
  const dungeons: DungeonDef[] = unityObjects(raw.dungeons)
    .map((d) => ({
      id: d.id,
      name: t(d.nameId),
      lvl: d.optimalPlayerLevel ?? d.minLevel ?? 0,
      bosses: arr<number>(d.bosses),
    }))
    .filter((d) => d.name)
    .sort((a, b) => a.lvl - b.lvl || a.name.localeCompare(b.name, 'fr'));
  const bossIds = new Set(dungeons.flatMap((d) => d.bosses));

  // Monstres
  const monsters: MonsterDef[] = [];
  for (const m of unityObjects(raw.monsters)) {
    const name = t(m.nameId);
    if (!name || name.startsWith('[')) continue;
    const grades: MonsterGrade[] = arr<AnyRec>(m.grades).map((g) => ({
      g: g.grade,
      lvl: g.level,
      lp: g.lifePoints,
      ap: g.actionPoints,
      mp: g.movementPoints,
      res: RES_KEYS.map((k) => g[`reduction${k}`] ?? 0) as MonsterGrade['res'],
      fix: RES_KEYS.map((k) => g[`reduction${k}Flat`] ?? 0) as MonsterGrade['fix'],
      pushRes: g.pushDamageReduction ?? 0,
      critRes: g.criticalDamageReduction ?? 0,
    }));
    if (!grades.length) continue;
    monsters.push({ id: m.id, name, race: m.race ?? 0, boss: bossIds.has(m.id), grades });
  }
  monsters.sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  const races: Record<number, string> = {};
  for (const r of unityObjects(raw.monster_races)) races[r.id] = t(r.nameId);

  return {
    gameVersion: opts.gameVersion,
    generatedAt: new Date().toISOString(),
    source: opts.source ?? 'dofusdude/dofus3-main',
    classes,
    spells,
    monsters,
    dungeons,
    effects,
    states,
    races,
    world: normalizeWorld(raw, { warn: opts.warn }),
  };
}
