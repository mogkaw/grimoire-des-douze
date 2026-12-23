// Types de la base « monde » : quêtes, succès, lieux, objets, métiers, Almanax.
// Les noms courts gardent la base compacte (elle est téléchargée par les joueurs).

/** Objectif d'une étape de quête. `t` est le type du jeu (0 texte libre, 1 aller voir, 3 ramener, 6 vaincre…). */
export interface ObjectiveDef {
  id: number;
  t: number;
  /** Paramètres du jeu (monstre, PNJ, objet, quantité…), selon le type. */
  p: number[];
  /** Texte du jeu, seulement pour les types à texte libre. */
  x?: string;
  /** Carte de l'objectif. */
  m?: number;
  /** Position donnée directement (quand il n'y a pas de carte). */
  c?: [number, number];
  /** Donjon où se fait l'objectif. */
  d?: number;
}

export interface StepDef {
  id: number;
  name: string;
  /** Niveau conseillé de l'étape. */
  lvl: number;
  /** Coefficient de durée utilisé par le jeu pour les récompenses (pas une durée réelle). */
  dur: number;
  obj: ObjectiveDef[];
  /** Coefficient de kamas, et niveau du joueur utilisé ou non. */
  k?: number;
  kp?: boolean;
  /** Objets reçus : [objet, quantité, niveau min, niveau max] (−1 = tous niveaux). */
  it?: [number, number, number, number][];
}

/** Répétition : 0 une fois, 1 chaque jour, 2 chaque semaine, 3 offrande d'Almanax, −1 sans limite. */
export type RepeatType = -1 | 0 | 1 | 2 | 3;

export interface QuestDef {
  id: number;
  name: string;
  cat: number;
  lmin: number;
  lmax: number;
  /** Condition de départ, telle que dans le jeu. */
  crit: string;
  rep: RepeatType;
  /** Quête de donjon, quête à faire en groupe, quête d'événement (indications du jeu). */
  dj?: boolean;
  party?: boolean;
  ev?: boolean;
  /** Lieux de départ possibles : [carte, PNJ]. */
  start: [number, number][];
  steps: StepDef[];
}

export interface AchievementDef {
  id: number;
  name: string;
  cat: number;
  lvl: number;
  pts: number;
  /** Objectifs : [identifiant, texte, condition]. */
  obj: [number, string, string][];
  /** Objets gagnés : [objet, quantité]. */
  it?: [number, number][];
  /** Succès partagé par tout le compte. */
  acc?: boolean;
}

export interface CategoryDef {
  id: number;
  name: string;
  parent?: number;
  order: number;
}

export interface ItemDef {
  n: string;
  l: number;
  /** Type d'objet. */
  t: number;
  /** Famille : 0 équipement, 1 consommable, 2 ressource, 3 objet de quête, autres. */
  c: number;
}

export interface WorldDungeonDef {
  id: number;
  min: number;
  lvl: number;
  name: string;
  bosses: number[];
  ach: number[];
  /** Carte d'entrée. */
  m: number;
  /** Objets demandés à l'entrée (clef). */
  key: [number, number][];
}

export interface RecipeDef {
  /** Métier. */
  j: number;
  l: number;
  i: [number, number][];
}

export interface GatherDef {
  /** Ressource récoltée. */
  i: number;
  j: number;
  l: number;
  /** Zones où on la trouve. */
  s: number[];
}

export interface AlmanaxDay {
  q: number;
  i: number;
  n: number;
  bonus: string;
}

export interface WorldData {
  /** Version du format de la base « monde ». */
  format: number;
  quests: QuestDef[];
  questCats: CategoryDef[];
  achievements: AchievementDef[];
  achCats: CategoryDef[];
  dungeons: WorldDungeonDef[];
  items: Record<number, ItemDef>;
  npcs: Record<number, string>;
  /** Cartes utiles : [x, y, zone]. */
  maps: Record<number, [number, number, number]>;
  /** Zones : [nom, région, niveau, carte du zaap le plus proche]. */
  subareas: Record<number, [string, number, number, number]>;
  areas: Record<number, string>;
  jobs: { id: number; name: string; gather: boolean; craft: boolean }[];
  recipes: Record<number, RecipeDef>;
  gather: GatherDef[];
  challenges: Record<number, string>;
  alignRanks: Record<number, { name: string; order: number; min: number }>;
  serverTypes: Record<number, string>;
  /** Offrande de chaque jour, par date AAAA-MM-JJ. */
  almanax: Record<string, AlmanaxDay>;
}
