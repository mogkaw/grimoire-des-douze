JOURNAL DES ERREURS ET BONNES IDÉES — Le Grimoire des Douze
(tenu à jour à chaque version : ce qui a coincé, comment c'est réglé, ce qu'il reste à vérifier)

━━ v0.1.0 — 20 novembre 2026 — données Dofus 3.7.14.18 ━━

ERREURS RENCONTRÉES ET CORRECTIONS
• Téléchargement des données : lancer plusieurs téléchargements en même temps laissait des fichiers .tmp.
  → Télécharger les fichiers un par un.
• Certains états n'étaient pas gardés dans la base (ceux qui n'apparaissent que dans les conditions « état requis » des sorts).
  → Le pipeline lit aussi les conditions HS=… / HS!…
• Les conditions d'un sort étaient évaluées pendant le sort : Fureur appliquait ses deux paliers d'un coup.
  → Les états sont figés au début du lancer (comme en jeu), puis appliqués.
• Optimiseur trop lent (13 s pour un tour).
  → Cache des estimations et moins de copies : environ 1,5 s par tour et par personnage.
• Le « cumul max des effets » n'était pas respecté : un bonus relancé s'empilait sans fin (Huppermage à 17 000 dégâts en un tour).
  → Au-delà du cumul max, le bonus le plus ancien est remplacé. Huppermage revenu à environ 4 200.
• Sur plusieurs tours, le monstre « mourait » et les tours suivants valaient 0.
  → Par défaut, calcul en dégâts bruts (monstre immortel). Case à cocher « Les monstres peuvent mourir ».

HYPOTHÈSES À VÉRIFIER EN JEU (priorité aux retours des testeurs)
• Formule de dégâts : base × (100 + carac + puissance)/100 + dommages, puis % sorts, % mêlée/distance, % finaux,
  diminution de zone, résistances fixes puis %. Arrondi à l'inférieur à chaque étape.
• Dommages de poussée : (niveau/2 + 32 + do pou − ré pou) × cases restantes / 4.
• Lecture des drapeaux des sorts (ligne, diagonale, ligne de vue, case libre, cible nécessaire, portée modifiable),
  déduite par recoupement : à confirmer sur quelques sorts.
• Durées : un bonus « 0 tour » dure jusqu'à la fin du tour ; un état « 0 tour » dure jusqu'à ce qu'il soit retiré.
• Formes de zones rares (cône, demi-cercle, fourche…) : approximées.
• Huppermage : Supernova pose les 4 états élémentaires d'un coup et Cycle Élémentaire rembourse des PA, ce qui donne des
  tours à plus de 20 PA dans le calcul. Les conditions des runes ne sont pas encore lues → à tester en jeu en priorité.

PAS ENCORE SIMULÉ (signalé dans le détail de chaque sort)
• Effets déclenchés (quand la cible subit des dégâts, en début/fin de tour…), glyphes, pièges, runes, invocations,
  boucliers, effets aléatoires (Ecaflip), soins.

BONNES IDÉES À GARDER
• Les mécaniques sont lues dans les données du jeu (états, sous-sorts, bonus, modificateurs de sorts) :
  une mise à jour d'Ankama se récupère en un clic, sans tout recoder.
• Bouton « Signaler un écart » : chaque écart calcul/jeu devient un test pour corriger la formule.
• Fichier « Notes de patch pour Claude » : la mise à jour des mécaniques part d'un fichier propre.
• Icône vectorielle à part du logo : nette en 16 px dans la barre des tâches.

IDÉES POUR LA SUITE
• Constructeur de stuff (v2) avec les équipements de l'API dofusdude, en gardant la saisie manuelle.
• Composition des salles de donjon (fichiers subareas / maps à ajouter au pipeline).
• Simulation des glyphes, pièges et effets déclenchés les plus utilisés.
• Import d'un personnage depuis un lien de simulateur de stuff.
