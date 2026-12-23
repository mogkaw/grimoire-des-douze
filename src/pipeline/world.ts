// Transforme les fichiers bruts de quêtes, succès, lieux et métiers en base « monde » compacte.
// Tourne dans GitHub Actions et dans le script `npm run data`, jamais chez le joueur.

import type {
  AchievementDef,
  AlmanaxDay,
  CategoryDef,
  GatherDef,
  ItemDef,
  ObjectiveDef,
  QuestDef,
  RecipeDef,
  RepeatType,
  StepDef,
  WorldData,
  WorldDungeonDef,
} from '../logic/types';
import { arr, cleanText, unityObjects } from './normalize';

type AnyRec = Record<string, any>;

/** À augmenter quand la forme de la base change : l'appli refuse une base trop récente pour elle. */
export const WORLD_FORMAT = 1;

export const WORLD_FILES = [
  'quests',
  'quest_steps',
  'quest_objectives',
  'quest_objective_types',
  'quest_step_rewards',
  'quest_categories',
  'achievements',
  'achievement_objectives',
  'achievement_rewards',
  'achievement_categories',
  'areas',
  'subareas',
  'maps_information',
  'npcs',
  'jobs',
  'skills',
  'challenges',
  'items',
  'item_types',
  'recipes',
  'almanax',
  'alignment_ranks',
  'server_game_types',
  'MAPPED_ALMANAX',
] as const;
export type WorldFileName = (typeof WORLD_FILES)[number];

const ITEM_TYPE_DOFUS = 23;
/** Familles de succès gardées : Donjons (3) et Quêtes (8). Les autres seulement s'ils servent à un chemin. */
const ACH_ROOTS = new Set([3, 8]);
/** Types d'objectifs dont le premier paramètre est un texte du jeu. */
const TEXT_OBJECTIVES = new Set([0, 4, 10, 13]);
const NO_COORD = -1_000_000;

const values = (v: AnyRec): number[] => arr<number>(v?.values ?? v);

/** Les noms d'une même personne diffèrent parfois d'un fichier à l'autre par les accents (Jujü, Juju). */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function normalizeWorld(raw: Record<string, unknown>, opts: { warn?: (msg: string) => void } = {}): WorldData {
  const warn = opts.warn ?? (() => undefined);
  const fr: Record<string, string> = (raw.fr as AnyRec).entries ?? {};
  const t = (id: unknown): string => (id === undefined || id === null || id === 0 ? '' : cleanText(fr[String(id)] ?? '').replace(/<[^>]+>/g, ''));
  const list = (f: WorldFileName | 'dungeons') => unityObjects(raw[f]);

  const usedItems = new Set<number>();
  const usedNpcs = new Set<number>();
  const usedMaps = new Set<number>();
  const useItem = (id: number) => {
    if (id > 0) usedItems.add(id);
    return id;
  };

  // Donjons : pour savoir quels objectifs se font en donjon
  const dungeonsRaw = list('dungeons').filter((d) => t(d.nameId));
  const dungeonByMap = new Map<number, number>();
  const dungeonsByBoss = new Map<number, number[]>();
  for (const d of dungeonsRaw) {
    for (const m of arr<number>(d.mapIds)) dungeonByMap.set(m, d.id);
    for (const b of arr<number>(d.bosses)) dungeonsByBoss.set(b, [...(dungeonsByBoss.get(b) ?? []), d.id]);
  }

  const objectiveRaw = new Map(list('quest_objectives').map((o) => [o.id as number, o]));
  const objective = (o: AnyRec): ObjectiveDef => {
    const pr = o.parameters ?? {};
    const p = [pr.parameter0 ?? 0, pr.parameter1 ?? 0, pr.parameter2 ?? 0].slice(0, Math.max(1, pr.numParams ?? 1));
    const out: ObjectiveDef = { id: o.id, t: o.typeId, p };
    if (TEXT_OBJECTIVES.has(o.typeId)) {
      out.x = t(pr.parameter0);
      out.p = [];
    }
    if (o.mapId) {
      out.m = o.mapId;
      usedMaps.add(o.mapId);
    } else if (o.coords && o.coords.x > NO_COORD) out.c = [o.coords.x, o.coords.y];
    if ([1, 2, 3, 9, 12].includes(o.typeId)) usedNpcs.add(p[0]);
    if ([2, 3].includes(o.typeId)) useItem(p[1]);
    if ([8, 17].includes(o.typeId)) useItem(p[0]);
    // Donjon : la carte de l'objectif est dans un donjon, ou le jeu précise « en donjon » pour un boss connu
    let dj = o.mapId ? dungeonByMap.get(o.mapId) : undefined;
    if (dj === undefined && pr.dungeonOnly && [6, 14, 16].includes(o.typeId)) {
      const cands = dungeonsByBoss.get(p[0]);
      if (cands?.length === 1) dj = cands[0];
      else if (!cands) warn(`Objectif ${o.id} : boss ${p[0]} sans donjon connu`);
      else dj = cands[0];
    }
    // Ramener l'âme d'un boss : la capture se fait dans son donjon
    if (o.typeId === 12) dj = dungeonsByBoss.get(p[1])?.[0];
    if (dj !== undefined) out.d = dj;
    return out;
  };

  const rewardsByStep = new Map<number, AnyRec[]>();
  for (const r of list('quest_step_rewards')) rewardsByStep.set(r.stepId, [...(rewardsByStep.get(r.stepId) ?? []), r]);

  const stepRaw = new Map(list('quest_steps').map((s) => [s.id as number, s]));
  const step = (s: AnyRec): StepDef => {
    const out: StepDef = {
      id: s.id,
      name: t(s.nameId),
      lvl: s.optimalLevel ?? 0,
      dur: s.duration ?? 0,
      obj: arr<number>(s.objectiveIds)
        .map((id) => objectiveRaw.get(id))
        .filter((o): o is AnyRec => !!o)
        .map(objective),
    };
    const rw = rewardsByStep.get(s.id) ?? [];
    const k = Math.max(0, ...rw.map((r) => r.kamasRatio ?? 0));
    if (k > 0) {
      out.k = k;
      if (rw.some((r) => r.kamasScaleWithPlayerLevel)) out.kp = true;
    }
    const it: [number, number, number, number][] = [];
    for (const r of rw)
      for (const v of arr<AnyRec>(r.itemsReward)) {
        const [id, n] = values(v);
        if (id) it.push([useItem(id), n ?? 1, r.levelMin ?? -1, r.levelMax ?? -1]);
      }
    if (it.length) out.it = it;
    return out;
  };

  const quests: QuestDef[] = [];
  for (const q of list('quests')) {
    const name = t(q.nameId);
    if (!name) {
      warn(`Quête ${q.id} sans nom : ignorée`);
      continue;
    }
    const def: QuestDef = {
      id: q.id,
      name,
      cat: q.categoryId,
      lmin: q.levelMin ?? 0,
      lmax: q.levelMax ?? 0,
      crit: q.startCriterion ?? '',
      rep: (q.repeatType ?? 0) as RepeatType,
      start: arr<AnyRec>(q.startPosition).map((p) => {
        usedMaps.add(p.mapId);
        if (p.npcId) usedNpcs.add(p.npcId);
        return [p.mapId, p.npcId ?? 0] as [number, number];
      }),
      steps: arr<number>(q.stepIds)
        .map((id) => stepRaw.get(id))
        .filter((s): s is AnyRec => !!s)
        .map(step),
    };
    if (q.isDungeonQuest) def.dj = true;
    if (q.isPartyQuest) def.party = true;
    if (q.isEvent) def.ev = true;
    quests.push(def);
    for (const m of def.crit.matchAll(/PO[=!<>E](\d+)/g)) useItem(Number(m[1]));
    for (const m of def.crit.matchAll(/D[DHM][=<>]\d+,(\d+)/g)) useItem(Number(m[1]));
    for (const m of def.crit.matchAll(/Pm=(\d+)/g)) usedMaps.add(Number(m[1]));
  }
  quests.sort((a, b) => a.id - b.id);

  // Succès : donjons, quêtes, succès qui donnent un Dofus, et tous ceux dont ils dépendent
  const itemsRaw = new Map<number, AnyRec>();
  for (const i of list('items')) if (i.nameId !== undefined && i.typeId !== undefined) itemsRaw.set(i.id, i);
  const achCatsRaw = new Map(list('achievement_categories').map((c) => [c.id as number, c]));
  const rootOf = (cat: number): number => {
    const c = achCatsRaw.get(cat);
    return c?.parentId ? rootOf(c.parentId) : cat;
  };
  const achRaw = new Map(list('achievements').map((a) => [a.id as number, a]));
  const achObj = new Map(list('achievement_objectives').map((o) => [o.id as number, o]));
  const achRewards = new Map<number, [number, number][]>();
  for (const r of list('achievement_rewards')) {
    const ids = arr<number>(r.itemsReward);
    const qty = arr<number>(r.itemsQuantityReward);
    if (ids.length) achRewards.set(r.achievementId, [...(achRewards.get(r.achievementId) ?? []), ...ids.map((id, i) => [id, qty[i] ?? 1] as [number, number])]);
  }
  const wantedAch = new Set<number>();
  const pending: number[] = [];
  for (const a of achRaw.values()) {
    const givesDofus = (achRewards.get(a.id) ?? []).some(([id]) => itemsRaw.get(id)?.typeId === ITEM_TYPE_DOFUS);
    if (ACH_ROOTS.has(rootOf(a.categoryId)) || givesDofus) pending.push(a.id);
  }
  for (const q of quests) for (const m of q.crit.matchAll(/OA[=!](\d+)/g)) pending.push(Number(m[1]));
  while (pending.length) {
    const id = pending.pop()!;
    const a = achRaw.get(id);
    if (!a || wantedAch.has(id)) continue;
    wantedAch.add(id);
    for (const oid of arr<number>(a.objectiveIds))
      for (const m of String(achObj.get(oid)?.criterion ?? '').matchAll(/OA[=!](\d+)/g)) pending.push(Number(m[1]));
  }
  const achievements: AchievementDef[] = [...wantedAch]
    .sort((a, b) => a - b)
    .map((id) => {
      const a = achRaw.get(id)!;
      const out: AchievementDef = {
        id,
        name: t(a.nameId) || `Succès ${id}`,
        cat: a.categoryId,
        lvl: a.level ?? 0,
        pts: a.points ?? 0,
        obj: arr<number>(a.objectiveIds)
          .map((o) => achObj.get(o))
          .filter((o): o is AnyRec => !!o)
          .map((o) => [o.id, t(o.nameId), o.criterion ?? ''] as [number, string, string]),
      };
      for (const [, , c] of out.obj) for (const m of c.matchAll(/PO[=!<>E](\d+)/g)) useItem(Number(m[1]));
      const it = achRewards.get(id);
      if (it?.length) out.it = it.map(([i, n]) => [useItem(i), n] as [number, number]);
      if (a.accountLinked) out.acc = true;
      return out;
    });
  const usedAchCats = new Set<number>();
  for (const a of achievements) for (let c: number | undefined = a.cat; c && !usedAchCats.has(c); c = achCatsRaw.get(c)?.parentId) usedAchCats.add(c);

  const cat = (c: AnyRec): CategoryDef => {
    const out: CategoryDef = { id: c.id, name: t(c.nameId), order: c.order ?? 0 };
    if (c.parentId) out.parent = c.parentId;
    return out;
  };

  const dungeons: WorldDungeonDef[] = dungeonsRaw
    .map((d) => {
      if (d.entranceMapId) usedMaps.add(d.entranceMapId);
      return {
        id: d.id,
        name: t(d.nameId),
        min: d.minLevel ?? 0,
        lvl: d.optimalPlayerLevel ?? d.minLevel ?? 0,
        bosses: arr<number>(d.bosses),
        ach: arr<number>(d.achievements).filter((a) => wantedAch.has(a)),
        m: d.entranceMapId ?? 0,
        key: arr<AnyRec>(d.requiredObjects)
          .filter((o) => o.id > 0)
          .map((o) => [useItem(o.id), o.quantity ?? 1] as [number, number]),
      };
    })
    .sort((a, b) => a.lvl - b.lvl || a.id - b.id);

  // Récolte : ressource, métier, niveau et zones
  const subRaw = list('subareas');
  const gatherSkills = list('skills').filter((s) => s.gatheredRessourceItem > 0 && s.parentJobId > 1);
  const gather: GatherDef[] = [];
  const seenGather = new Set<number>();
  for (const s of gatherSkills.sort((a, b) => a.parentJobId - b.parentJobId || a.levelMin - b.levelMin || a.gatheredRessourceItem - b.gatheredRessourceItem)) {
    const item = s.gatheredRessourceItem as number;
    if (seenGather.has(item)) continue;
    const subs = subRaw.filter((z) => arr<number>(z.harvestables).includes(item) && t(z.nameId)).map((z) => z.id as number);
    if (!subs.length) continue;
    seenGather.add(item);
    gather.push({ i: useItem(item), j: s.parentJobId, l: s.levelMin ?? 1, s: subs });
  }

  // Recettes
  const recipes: Record<number, RecipeDef> = {};
  for (const r of list('recipes')) {
    const ids = arr<number>(r.ingredientIds);
    const qty = arr<number>(r.quantities);
    if (!itemsRaw.has(r.resultId) || !t(itemsRaw.get(r.resultId)!.nameId)) continue;
    recipes[useItem(r.resultId)] = { j: r.jobId, l: r.resultLevel ?? 0, i: ids.map((id, i) => [useItem(id), qty[i] ?? 1] as [number, number]) };
  }

  const gatherJobs = new Set(gather.map((g) => g.j));
  const craftJobs = new Set(Object.values(recipes).map((r) => r.j));
  const jobs = list('jobs')
    .map((j) => ({ id: j.id as number, name: t(j.nameId), gather: gatherJobs.has(j.id), craft: craftJobs.has(j.id) }))
    .filter((j) => j.id > 1 && j.name)
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  // Almanax : la quête vient du fichier du jeu, la date de la version préparée par dofusdude
  const stepQuest = new Map<number, number>();
  for (const q of quests) for (const s of q.steps) stepQuest.set(s.id, q.id);
  const questByOffering = new Map<string, number>();
  const questName = new Map(quests.map((q) => [plain(q.name), q.id]));
  const npcNames = new Map(list('npcs').map((n) => [n.id as number, n.nameId]));
  for (const a of list('almanax')) {
    const o = objectiveRaw.get(a.objectiveId);
    const q = o && stepQuest.get(o.stepId);
    const npc = t(npcNames.get(a.npcId));
    if (q && npc) questByOffering.set(plain(npc), q);
  }
  const almanax: Record<string, AlmanaxDay> = {};
  const lost: string[] = [];
  for (const a of raw.MAPPED_ALMANAX as AnyRec[]) {
    if (!a.offering) continue;
    const q = questName.get(plain(`Offrande à ${a.offeringReceiver}`)) ?? questByOffering.get(plain(a.offeringReceiver));
    for (const day of a.days ?? []) {
      if (!q) {
        lost.push(`${day} ${a.offeringReceiver}`);
        continue;
      }
      almanax[day] = { q, i: useItem(a.offering.itemId), n: a.offering.quantity, bonus: cleanText(a.bonus?.fr ?? '') };
    }
  }
  if (lost.length) warn(`Almanax : ${lost.length} jours sans quête reconnue (${lost.slice(0, 5).join(', ')})`);

  // Dictionnaires limités à ce qui sert
  const typeFamily = new Map(list('item_types').map((x) => [x.id as number, x.categoryId as number]));
  for (const [id, i] of itemsRaw) if (i.typeId === ITEM_TYPE_DOFUS) usedItems.add(id);
  const items: Record<number, ItemDef> = {};
  for (const id of [...usedItems].sort((a, b) => a - b)) {
    const i = itemsRaw.get(id);
    const name = i && t(i.nameId);
    if (!name) continue;
    items[id] = { n: name, l: i!.level ?? 0, t: i!.typeId, c: typeFamily.get(i!.typeId) ?? -1 };
  }
  const npcs: Record<number, string> = {};
  for (const id of [...usedNpcs].sort((a, b) => a - b)) {
    const n = t(npcNames.get(id));
    if (n) npcs[id] = n;
  }
  const subareas: WorldData['subareas'] = {};
  for (const s of subRaw) {
    if (!t(s.nameId)) continue;
    const zaap = s.associatedZaapMapId > 0 ? s.associatedZaapMapId : 0;
    if (zaap) usedMaps.add(zaap);
    subareas[s.id] = [t(s.nameId), s.areaId, s.level ?? 0, zaap];
  }
  const maps: WorldData['maps'] = {};
  const mapsRaw = new Map(list('maps_information').map((m) => [m.id as number, m]));
  for (const id of [...usedMaps].sort((a, b) => a - b)) {
    const m = mapsRaw.get(id);
    if (m) maps[id] = [m.posX, m.posY, m.subAreaId];
  }
  const areas: WorldData['areas'] = {};
  for (const a of list('areas')) if (t(a.nameId)) areas[a.id] = t(a.nameId);
  const challenges: Record<number, string> = {};
  for (const c of list('challenges')) if (t(c.nameId)) challenges[c.id] = t(c.nameId);
  const alignRanks: WorldData['alignRanks'] = {};
  for (const r of list('alignment_ranks')) alignRanks[r.id] = { name: t(r.nameId), order: r.orderId, min: r.minimumAlignment };
  const serverTypes: Record<number, string> = {};
  for (const s of list('server_game_types')) serverTypes[s.id] = t(s.nameId);

  return {
    format: WORLD_FORMAT,
    quests,
    questCats: list('quest_categories').map(cat).sort((a, b) => a.order - b.order || a.id - b.id),
    achievements,
    achCats: [...usedAchCats].sort((a, b) => a - b).map((id) => cat(achCatsRaw.get(id)!)),
    dungeons,
    items,
    npcs,
    maps,
    subareas,
    areas,
    jobs,
    recipes,
    gather,
    challenges,
    alignRanks,
    serverTypes,
    almanax,
  };
}
