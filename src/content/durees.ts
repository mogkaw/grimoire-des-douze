// DURÉES ESTIMÉES (en minutes)
//
// Les fichiers du jeu ne donnent aucune durée réelle. Ces valeurs sont des ordres de grandeur de départ,
// choisis pour la v0.2.0 (décembre 2026) et affichés comme des estimations.
// Le chronomètre de « Ma session » les corrige ensuite pour chaque joueur.
// Source : estimation de l'auteur, à affiner avec les retours des testeurs.

/** Temps moyen par type d'objectif de quête. */
export const MINUTES_OBJECTIF: Record<number, number> = {
  0: 2, // objectif libre (chercher, fouiller, lire…)
  1: 1.5, // aller voir un personnage
  2: 1.5, // montrer un objet
  3: 2, // ramener un objet
  4: 2, // découvrir une carte
  5: 2, // découvrir une zone
  6: 5, // vaincre un groupe précis en un combat
  7: 5, // monstre à vaincre
  8: 1, // utiliser un objet
  9: 1, // retourner voir un personnage
  10: 4, // escorter
  11: 5, // vaincre un joueur en défi
  12: 6, // rapporter une âme
  13: 5, // éliminer une cible
  14: 6, // vaincre plusieurs monstres
  16: 5, // combat dans une salle précise
  17: 2, // fabriquer un objet
};
export const MINUTES_OBJECTIF_INCONNU = 2;

/** Un passage de donjon, selon le niveau conseillé du donjon : [jusqu'au niveau, minutes]. */
export const MINUTES_DONJON: [number, number][] = [
  [50, 12],
  [100, 18],
  [150, 25],
  [190, 35],
  [999, 45],
];

/** Un combat à faire seul, refait par chaque personnage. */
export const MINUTES_COMBAT_SOLO = 6;

/** Changer de région entre deux activités (zaap, trajet, chargements). */
export const MINUTES_TRAJET = 3;

/** Offrande d'Almanax, objet déjà en main. */
export const MINUTES_ALMANAX = 4;

/** Une tournée de récolte, une série de fabrications. */
export const MINUTES_RECOLTE = 15;
export const MINUTES_ARTISANAT = 10;

/** Le chronomètre ne peut pas corriger une estimation au-delà de ces bornes (une pause oubliée fausserait tout). */
export const CORRECTION_MIN = 0.4;
export const CORRECTION_MAX = 3;
