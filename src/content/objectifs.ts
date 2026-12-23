// OBJECTIFS PARTICULIERS
//
// Le chemin de presque tous les Dofus se lit dans les fichiers du jeu : un succès donne le Dofus,
// et ce succès dit quelles quêtes il faut. Ici, seulement les exceptions, avec leur source.

/** Dofus dont la récompense n'est écrite nulle part dans les fichiers : objet → quête qui le donne. */
export const DOFUS_PAR_QUETE: Record<number, { quete: number; source: string }> = {
  // Dofus Ocre : quête « L'éternelle moisson » (capture d'archimonstres et de boss)
  7754: { quete: 439, source: 'Connaissance du jeu, à confirmer en jeu' },
};

/** Dofus de saison ou variantes : ils existent dans les fichiers mais ne sont pas proposés comme objectifs. */
export const DOFUS_IGNORES = new Set<number>([
  29134, // Dofus Sylvestre, version de quête
  29135, // Dofus Verdoyant, version de quête
  20987, // Dofus Cacao, doublon
]);

/**
 * Dofus qui demandent des mois quoi qu'on fasse. L'appli ne les propose jamais d'elle-même :
 * ce serait un mauvais « objectif du soir ». Le joueur peut toujours les choisir.
 */
export const DOFUS_AU_LONG_COURS: Record<number, string> = {
  13344: "Dolmanax : une offrande d'Almanax par jour, pendant toute une année",
  7754: 'Dofus Ocre : capture de tous les archimonstres',
};
