// COMBATS À FAIRE SEUL
//
// Les fichiers du jeu n'indiquent pas quels combats de quête se font en solo.
// Cette liste se remplit à la main. Chaque ligne doit avoir une source vérifiable.
//   quête : [nombre de combats à faire seul, source]
// 0 veut dire « vérifié : aucun combat à faire seul ».
// Une quête absente de la liste s'affiche « combats solo : non renseigné ». L'appli ne devine jamais.
//
// Seul le nombre de combats est repris des pages citées, jamais leur texte. Relevé fait le 23/12/2026.

const dpln = (page: string) => `https://www.dofuspourlesnoobs.com/${page}.html`;
const EN_JEU = "Texte de l'objectif en jeu";

export const COMBATS_SOLO: Record<number, [number, string]> = {
  1509: [1, EN_JEU], // « Vaincre seul et à mains nues un Phozami agressif »
  2495: [1, EN_JEU], // « Faire face à Erdnasyl seul »

  // Quêtes des Dofus (Dofus Argenté, Pourpre, Turquoise, Ivoire, Ébène…)
  1463: [1, dpln('retourner-voir-le-dark-vlad-toujours-sans-mourir')], // Retourner voir le Dark Vlad, toujours sans mourir
  1466: [1, dpln('lamour-perdu-de-nabur')], // L'amour perdu de Nabur
  1524: [1, dpln('il-faut-battre-le-lait-quand-il-est-chaud')], // Il faut battre le lait quand il est chaud
  1654: [1, dpln('extinction-des-feux')], // Extinction des feux
  1658: [1, dpln('autel-du-nord')], // Autel du Nord
  1906: [4, dpln('examen-de-passage')], // Examen de passage
  1907: [1, dpln('le-pays-gris')], // Le Pays Gris
  1909: [1, dpln('nordalie')], // Nordalie
  1911: [1, dpln('le-bonheur-est-dans-le-spray')], // Le bonheur est dans le spray
  1915: [1, dpln('il-est-temps-de-mourir')], // Il est temps de mourir
  1960: [1, dpln('ca-sent-le-gaz')], // Ça sent le gaz
  2036: [1, dpln('le-forgeur-de-legende')], // Le forgeur de légende
  2038: [1, dpln('a-la-recherche-de-crocoburio')], // À la recherche de Crocoburio
  2039: [3, dpln('le-creuset-de-meriana')], // Le creuset de Mériana
  2040: [2, dpln('une-douloureuse-separation')], // Une douloureuse séparation
  2042: [2, dpln('la-vengeance-du-dernier-empereur')], // La vengeance du dernier empereur
  2044: [3, dpln('un-nouvel-heritier')], // Un nouvel héritier
  2192: [1, dpln('le-receptacle-des-dofus')], // Le réceptacle des Dofus
  2193: [1, dpln('un-sage-parmi-les-sages')], // Un sage parmi les sages
  2194: [1, dpln('protection-divine')], // Protection divine
  2195: [2, dpln('voir-le-dark-vlad-et-mourir-ou-pas')], // Voir le Dark Vlad et mourir... ou pas

  // Autres quêtes relevées en vérifiant l'appli (24/12/2026)
  1806: [3, dpln('ne-pas-payer-de-mine')], // Ne pas payer de mine

  // Vérifié : tous les combats se font en groupe
  332: [0, dpln('le-roi-estitch')], // Le roi Estitch
  1335: [0, dpln('le-tour-de-guet')], // Le tour de guet
  1947: [0, dpln('krobe-en-bourg')], // Krobe en bourg
  2016: [0, dpln('le-gang-des-postiches')], // Le gang des postiches
  1962: [0, dpln('balade-en-foret')], // Balade en forêt
  1467: [0, dpln('naissance-dune-vocation')], // Naissance d'une vocation
  1469: [0, dpln('les-bandits-de-cania')], // Les bandits de Cania
  1470: [0, dpln('draconanthropie')], // Draconanthropie
  1653: [0, dpln('plongeon-et-dragon')], // Plongeon et dragon
  1521: [0, dpln('le-livre-des-taures')], // Le livre des Taures
  1526: [0, dpln('lanneau-de-tot')], // L'anneau de Tot
  1656: [0, dpln('on-dirait-le-sud')], // On dirait le Sud
  1908: [0, dpln('casse-en-enutrosor')], // Casse en Enutrosor
  1914: [0, dpln('le-guerrier-noir')], // Le guerrier noir
  2041: [0, dpln('le-dragon-noir')], // Le dragon noir
};
