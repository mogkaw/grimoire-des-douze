// RÉGLAGES DU PLAN DE SESSION
//
// L'appli classe les activités par rapport « valeur ÷ durée », puis remplit le temps choisi.
// Augmenter un nombre rend ce type d'activité plus fréquent dans les plans. Rien d'autre n'est à changer.
// Ces valeurs sont un choix de départ (v0.2.0), à ajuster avec les retours des joueurs.

export type Mood = 'objectif' | 'donjons' | 'kamas' | 'metier' | 'auto';

/** Points gagnés, pour CHAQUE personnage qui en profite. */
export const POINTS = {
  /** Faire en entier une quête du chemin de l'objectif principal. Une partie de quête rapporte une part des points. */
  objectif: 10,
  /** Même chose pour les autres objectifs suivis. */
  objectifSecondaire: 5,
  /** Finir une quête déjà commencée. */
  dejaCommencee: 2,
  /** Par quête débloquée… */
  debloque: 1.5,
  /** …sans compter au-delà de ce nombre. */
  debloqueMax: 4,
  /** Offrande d'Almanax du jour : elle ne revient pas avant un an. */
  almanax: 8,
  quotidienne: 2,
  hebdomadaire: 3,
  /** Donjon dont le succès n'est pas encore obtenu. */
  donjonNouveau: 6,
  /** Par tranche de 10 000 kamas donnés par la quête. */
  kamas: 1,
  /** Une tournée de récolte ou une série de fabrications. */
  metier: 6,
};

export type Critere = 'objectif' | 'debloque' | 'urgence' | 'donjon' | 'kamas' | 'metier';

/** Ce que chaque envie met en avant (1 = normal, 0 = ignoré). */
export const ENVIES: Record<Mood, Record<Critere, number>> = {
  objectif: { objectif: 1, debloque: 0.6, urgence: 0.6, donjon: 0.15, kamas: 0.1, metier: 0 },
  donjons: { objectif: 0.4, debloque: 0.3, urgence: 0.2, donjon: 2.5, kamas: 0.05, metier: 0 },
  kamas: { objectif: 0.1, debloque: 0.1, urgence: 0.3, donjon: 0.05, kamas: 3, metier: 0 },
  metier: { objectif: 0, debloque: 0, urgence: 0.2, donjon: 0, kamas: 0, metier: 3 },
  auto: { objectif: 1, debloque: 0.8, urgence: 1, donjon: 0.6, kamas: 0.3, metier: 0 },
};

/** Quête hors objectif bien en dessous du niveau du personnage : ses points sont réduits. [écart de niveau, coefficient] */
export const TROP_FACILE: [number, number][] = [
  [30, 1],
  [60, 0.6],
  [999, 0.3],
];
/** Une quête (hors objectif) ou un donjon n'est pas proposé au-delà de ce nombre de niveaux au-dessus du personnage. */
export const TROP_DUR = 5;
/** Écart de niveau, vers le bas, au-delà duquel un donjon déjà facile n'est plus proposé hors objectif. */
export const DONJON_TROP_BAS = 60;
/** Une quête hors objectif qui demande d'apporter des ressources vaut moins : l'appli ne connaît pas leur prix. */
export const RESSOURCES_A_FOURNIR = 0.5;

export const ACTIVITES_MAX = 7;
/**
 * Chaque activité occupe une des 7 places du plan. Plus la session est longue, plus une activité
 * de deux minutes « coûte » : cette part du temps choisi est ajoutée à la durée de chacune pour les comparer.
 */
export const COUT_PLACE = 0.06;
/** Au-dessus de ce nombre, l'appli regroupe les quêtes voisines en une seule activité. */
export const ACTIVITES_CONFORT = 5;
/** Une longue quête ne prend pas plus de cette part du temps choisi, tant qu'il y a autre chose à faire. */
export const PART_MAX = 0.4;
/** En dessous de ce nombre de minutes, avancer un petit bout de quête n'a pas d'intérêt. */
export const MORCEAU_MIN = 5;
/** Étapes avant ou après un donjon regroupées avec lui si elles tiennent dans ces minutes. */
export const AUTOUR_DU_DONJON = 8;
/** Dépassement toléré du temps choisi. */
export const DEPASSEMENT = 1.1;
/** Nombre de fabrications proposées d'un coup. */
export const LOT_ARTISANAT = 10;
