// Outils des tests : la vraie base du jeu, et un petit monde inventé pour les cas précis.

import game from '../data/game-data.json';
import type { GameData } from '../src/engine/types';
import { CharView, emptyProgress, type CharProgress } from '../src/logic/progress';
import { QuestGraph } from '../src/logic/questGraph';
import type { ObjectiveDef, QuestDef, WorldData } from '../src/logic/types';
import { World } from '../src/logic/world';

export const D = game as unknown as GameData;
export const world = new World(D.world!, D);
export const graph = new QuestGraph(world);
export const DATE = '2026-12-24';

export const CLASSE = { iop: 8, huppermage: 17, eniripsa: 7, sacrieur: 11, forgelance: 20 };

export const hero = (id: string, classId: number, level: number, progress: CharProgress = emptyProgress(), g: QuestGraph = graph, open?: Set<string>) =>
  new CharView(g, { id, name: id, classId, level }, progress, { date: DATE, serverType: 0, open });

export const soloIop = () => [hero('iop', CLASSE.iop, 185)];
export const team = () => [hero('huppermage', CLASSE.huppermage, 200), hero('eniripsa', CLASSE.eniripsa, 200), hero('sacrieur', CLASSE.sacrieur, 200), hero('forgelance', CLASSE.forgelance, 200)];

let n = 1;
export const talk = (map = 1): ObjectiveDef => ({ id: n++, t: 1, p: [1], m: map });
export const boss = (dungeon: number): ObjectiveDef => ({ id: n++, t: 6, p: [1, 1], m: 2, d: dungeon });
export const quest = (id: number, crit = '', obj: ObjectiveDef[] = [talk()], more: Partial<QuestDef> = {}): QuestDef => ({
  id,
  name: `Quête ${id}`,
  cat: 1,
  lmin: 50,
  lmax: 50,
  crit,
  rep: 0,
  start: [[1, 1]],
  steps: [{ id: id * 10, name: 'Étape', lvl: 50, dur: 1, obj }],
  ...more,
});

/** Un monde minuscule : une région, un donjon, les quêtes données. */
export function smallWorld(quests: QuestDef[], more: Partial<WorldData> = {}): { world: World; graph: QuestGraph } {
  const w = new World({
    format: 1,
    quests,
    questCats: [{ id: 1, name: 'Tests', order: 0 }],
    achievements: [],
    achCats: [],
    dungeons: [{ id: 1, min: 40, lvl: 50, name: 'Donjon des tests', bosses: [1], ach: [900], m: 2, key: [] }],
    items: { 5: { n: 'Pomme', l: 1, t: 1, c: 2 } },
    npcs: { 1: 'Testeur' },
    maps: { 1: [3, 4, 1], 2: [5, 6, 1] },
    subareas: { 1: ['Prairie', 1, 50, 1] },
    areas: { 1: 'Région' },
    jobs: [],
    recipes: {},
    gather: [],
    challenges: {},
    alignRanks: {},
    serverTypes: { 0: 'classique' },
    almanax: {},
    ...more,
  });
  return { world: w, graph: new QuestGraph(w) };
}
