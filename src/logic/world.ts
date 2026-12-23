// Index de la base « monde » : accès rapide aux quêtes, conditions déjà lues, noms et lieux.

import type { GameData } from '../engine/types';
import { choices, CriteriaError, leaves, parseCriteria, type CriteriaNames, type Leaf, type Node } from './criteria';
import type { AchievementDef, ObjectiveDef, QuestDef, WorldData, WorldDungeonDef } from './types';

export interface Place {
  x: number;
  y: number;
  sub: number;
  /** « Champs d'Astrub (Astrub) » */
  label: string;
  area: number;
  areaName: string;
  npc?: string;
}

const NEVER: Leaf = { kind: 'leaf', code: '??', op: '=', args: [''], raw: 'condition illisible' };

export class World {
  readonly quests = new Map<number, QuestDef>();
  readonly achievements = new Map<number, AchievementDef>();
  readonly dungeons = new Map<number, WorldDungeonDef>();
  /** Objectif → quête, rang de l'objectif dans la quête. */
  readonly objectives = new Map<number, { quest: number; index: number; def: ObjectiveDef }>();
  readonly questCrit = new Map<number, Node>();
  readonly achCrit = new Map<number, Node>();
  /** Conditions que l'appli n'a pas réussi à découper. */
  readonly unreadable: string[] = [];
  readonly monsters = new Map<number, string>();
  readonly classes = new Map<number, string>();
  readonly names: CriteriaNames;
  /** Dofus (objet) → succès qui le donne. */
  readonly dofusSource = new Map<number, { ach?: number; quest?: number }>();

  constructor(
    readonly data: WorldData,
    game?: Pick<GameData, 'monsters' | 'classes'>,
  ) {
    for (const m of game?.monsters ?? []) this.monsters.set(m.id, m.name);
    for (const c of game?.classes ?? []) this.classes.set(c.id, c.name);
    for (const d of data.dungeons) this.dungeons.set(d.id, d);
    for (const q of data.quests) {
      this.quests.set(q.id, q);
      this.questCrit.set(q.id, this.read(q.crit, `quête ${q.id}`));
      let index = 0;
      for (const s of q.steps) for (const o of s.obj) this.objectives.set(o.id, { quest: q.id, index: index++, def: o });
    }
    for (const a of data.achievements) {
      this.achievements.set(a.id, a);
      const items = a.obj.filter(([, , c]) => c).map(([, , c]) => this.read(c, `succès ${a.id}`));
      this.achCrit.set(a.id, { kind: 'and', items });
      for (const [item] of a.it ?? []) if (data.items[item]?.t === 23) this.dofusSource.set(item, { ach: a.id });
    }
    for (const q of data.quests)
      for (const s of q.steps) for (const [item] of s.it ?? []) if (data.items[item]?.t === 23 && !this.dofusSource.has(item)) this.dofusSource.set(item, { quest: q.id });

    this.names = {
      quest: (id) => this.quests.get(id)?.name ?? `quête n°${id}`,
      achievement: (id) => this.achievements.get(id)?.name ?? `succès n°${id}`,
      item: (id) => this.itemName(id),
      job: (id) => data.jobs.find((j) => j.id === id)?.name ?? `métier n°${id}`,
      cls: (id) => this.classes.get(id) ?? `classe n°${id}`,
      rank: (id) => data.alignRanks[id]?.name ?? `rang n°${id}`,
      place: (id) => this.place(id)?.label ?? 'un lieu précis',
      serverType: (id) => data.serverTypes[id] ?? 'particulier',
      objective: (id) => {
        const o = this.objectives.get(id);
        return o && { quest: this.names.quest(o.quest), text: this.objectiveText(o.def) };
      },
    };
  }

  private read(text: string, where: string): Node {
    try {
      return parseCriteria(text);
    } catch (e) {
      if (!(e instanceof CriteriaError)) throw e;
      this.unreadable.push(`${where} : ${e.message}`);
      return NEVER;
    }
  }

  itemName(id: number): string {
    return this.data.items[id]?.n ?? `objet n°${id}`;
  }
  monsterName(id: number): string {
    return this.monsters.get(id) ?? `monstre n°${id}`;
  }
  npcName(id: number): string {
    return this.data.npcs[id] ?? 'un personnage';
  }

  /** Texte court d'un objectif, dans les mots du jeu. */
  objectiveText(o: ObjectiveDef): string {
    const [a, b, c] = o.p;
    const times = (n: number | undefined) => (n && n > 1 ? `${n} × ` : '');
    switch (o.t) {
      case 0:
        return o.x || 'Objectif détaillé en jeu';
      case 1:
        return `Aller voir ${this.npcName(a)}`;
      case 2:
        return `Montrer à ${this.npcName(a)} : ${times(c)}${this.itemName(b)}`;
      case 3:
        return `Ramener à ${this.npcName(a)} : ${times(c)}${this.itemName(b)}`;
      case 4:
        return `Découvrir la carte : ${o.x || 'voir en jeu'}`;
      case 5:
        return `Découvrir la zone : ${this.data.subareas[a]?.[0] ?? 'voir en jeu'}`;
      case 6:
        return `Vaincre ${times(b)}${this.monsterName(a)} en un seul combat`;
      case 7:
      case 13:
        return `Vaincre ${o.x || this.monsterName(a)}`;
      case 8:
        return `Utiliser : ${this.itemName(a)}`;
      case 9:
        return `Retourner voir ${this.npcName(a)}`;
      case 10:
        return `Escorter ${o.x || 'un personnage'}`;
      case 11:
        return 'Vaincre un joueur en défi';
      case 12:
        return `Rapporter à ${this.npcName(a)} : ${times(c)}âme de ${this.monsterName(b)}`;
      case 14:
        return `Vaincre ${times(b)}${this.monsterName(a)}`;
      case 16:
        return `Vaincre ${times(b)}${this.monsterName(a)} dans la salle indiquée`;
      case 17:
        return `Fabriquer ${times(b)}${this.itemName(a)}`;
      default:
        return 'Objectif détaillé en jeu';
    }
  }

  place(mapId: number, npc?: number): Place | undefined {
    const m = this.data.maps[mapId];
    if (!m) return undefined;
    const [x, y, sub] = m;
    const s = this.data.subareas[sub];
    const areaName = s ? (this.data.areas[s[1]] ?? '') : '';
    const label = s ? (areaName && areaName !== s[0] ? `${s[0]} (${areaName})` : s[0]) : areaName || 'lieu inconnu';
    return { x, y, sub, label, area: s?.[1] ?? -1, areaName: areaName || s?.[0] || '', npc: npc ? this.data.npcs[npc] : undefined };
  }

  /** Où commencer (ou reprendre) une quête. Le lieu peut dépendre de la classe. */
  questPlace(id: number, classId?: number, fromObjective = 0): Place | undefined {
    const q = this.quests.get(id);
    if (!q) return undefined;
    if (fromObjective === 0) {
      if (q.start.length > 1 && classId !== undefined) {
        // « (PG=9&Pm=183765004)|… » : un lieu par classe
        for (const g of choices(this.questCrit.get(id)!)) {
          const mine = g.items.find((n) => leaves(n).some((l) => l.code === 'PG' && Number(l.args[0]) === classId));
          const map = mine && leaves(mine).find((l) => l.code === 'Pm');
          const p = map && this.place(Number(map.args[0]));
          if (p) return p;
        }
      }
      for (const [m, npc] of q.start) {
        const p = this.place(m, npc);
        if (p) return p;
      }
    }
    const obj = q.steps.flatMap((s) => s.obj).slice(fromObjective);
    for (const o of obj) {
      const p = o.m ? this.place(o.m, [1, 2, 3, 9, 12].includes(o.t) ? o.p[0] : undefined) : undefined;
      if (p) return p;
    }
    return undefined;
  }

  dungeonPlace(id: number): Place | undefined {
    const d = this.dungeons.get(id);
    return d ? this.place(d.m) : undefined;
  }

  /** Point d'arrivée pratique pour une zone : son zaap le plus proche. */
  subareaPlace(sub: number): Place | undefined {
    const s = this.data.subareas[sub];
    const p = s && this.place(s[3]);
    return p && { ...p, sub, label: this.data.areas[s[1]] && this.data.areas[s[1]] !== s[0] ? `${s[0]} (${this.data.areas[s[1]]})` : s[0] };
  }

  objectivesOf(id: number): ObjectiveDef[] {
    return this.quests.get(id)?.steps.flatMap((s) => s.obj) ?? [];
  }

  /** Almanax d'une date AAAA-MM-JJ. */
  almanax(date: string) {
    const a = this.data.almanax[date];
    if (!a) return undefined;
    const day = leaves(this.questCrit.get(a.q) ?? NEVER).find((l) => l.code === 'Ad' && l.op === '=');
    return { ...a, day: day ? Number(day.args[0]) : undefined };
  }

  /** Dernier jour d'Almanax connu de la base. */
  almanaxUntil(): string {
    return Object.keys(this.data.almanax).sort().at(-1) ?? '';
  }

  /** Kamas d'une quête à un niveau donné (formule du jeu : niveau² + 20 × niveau − 20, × durée × coefficient). */
  questKamas(id: number, level: number): number {
    let total = 0;
    for (const s of this.quests.get(id)?.steps ?? []) {
      if (!s.k) continue;
      const l = s.kp ? level : s.lvl;
      total += Math.floor((l * l + 20 * l - 20) * s.dur * s.k);
    }
    return total;
  }
}

/** Texte à coller dans le chat du jeu. Rien n'est envoyé : le joueur le colle lui-même. */
export const travelCommand = (p: { x: number; y: number }) => `/travel ${p.x},${p.y}`;
