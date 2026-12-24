JOURNAL DES ERREURS ET BONNES IDÉES — Le Grimoire des Douze
(tenu à jour à chaque version : ce qui a coincé, comment c'est réglé, ce qu'il reste à vérifier)

━━ v0.2.0 — 24 décembre 2026 — données Dofus 3.8.4.9 ━━

CE QUI CHANGE
• L'appli devient un copilote de session : temps disponible + personnages + envie = un plan de 3 à 7 activités.
• Nouveaux écrans : Ma session, Mon équipe (tableau et saisie rapide), Objectifs. Rotations, combos et placement sont dans Combat.
• 20 classes, dont la Bellaphone. 1 998 quêtes, 1 082 succès, 207 donjons, Almanax jusqu'au 15 décembre 2027.
• Sauvegarde dans un fichier avec 5 copies de secours. Les personnages de la v0.1.0 sont repris automatiquement.
• Données du jeu : un fichier d'environ 1 Mo au lieu de 218 Mo à transformer sur le PC du joueur.

CHOIX
• Trois réponses possibles à une condition : remplie, manquante, « à vérifier en jeu ». La dernière n'est jamais comptée comme remplie.
• Certaines quêtes dépendent d'un réglage du serveur que les fichiers n'expliquent pas (code « Sc »). Un clic sur « C'est bon chez moi »
  suffit pour toute l'équipe, car le serveur est le même. Une quête déjà faite derrière ce réglage vaut aussi réponse.
• Un seul personnage en avance ne met pas les autres « en retard » : la mention désigne la moitié de l'équipe au plus.
• « Pas envie » vaut pour la session, « Bloqué » met de côté jusqu'à ce que le joueur le retire.
• Une quête longue peut être coupée en plusieurs sessions. Un donjon, jamais.
• Le chronomètre corrige les durées peu à peu. Il ignore un arrêt immédiat et limite l'effet d'un oubli.
• Quêtes de la semaine : elles reviennent toutes le mardi (note de mise à jour 2.16, confirmée par des joueurs), et non sept jours après la
  dernière fois comme l'appli le comptait d'abord. L'heure exacte n'est pas connue : l'appli compte à partir de minuit.
• Serveurs monocomptes : liste écrite à la main dans l'appli, à tenir à jour.
• Classes : 20 pictogrammes dessinés pour le Grimoire (épée, cœur, goutte, lance…), avec des couleurs familières aux joueurs. Les logos et
  portraits officiels appartiennent à Ankama : la question leur est posée dans le message de présentation. S'ils acceptent par écrit, seul
  le fichier src/ui/ClassIcon.tsx est à changer.
• Contrôle du 24/12/2026 sur Dofus pour les Noobs : 16 quêtes et 3 donjons, toutes les positions de départ sont justes, un seul prérequis
  diffère (« Le tour de guet » : le site dit « avoir lancé La vie de Château », les fichiers du jeu disent « Le pic qui glace » finie).
• Le grand logo n'est plus affiché : fond blanc sur thème sombre, et il parle encore d'« assistant de combat ». Il reste sur la page du projet.

ERREURS RENCONTRÉES ET CORRECTIONS
• Au premier vrai lancement, l'appli plantait alors que tous les tests passaient : deux fichiers du programme s'attendaient l'un l'autre.
  → Séparés. Leçon : toujours lancer la vraie appli avant de dire « terminé ».
• Ce plantage avait aussi écrit des fichiers de cache dans le vrai dossier de l'appli (aucune sauvegarde touchée).
  → Le dossier d'essai est maintenant imposé avant le démarrage.
• « J'ai 30 min de plus » n'ajoutait rien quand le plan comptait déjà 7 activités. → Corrigé, avec un test.
• Après une reprise de sauvegarde, la même copie de secours était gardée deux fois. → Une copie identique n'est plus refaite.
• Une version du jeu est parfois publiée avec une partie des fichiers seulement (vu sur la 3.8.3.7). → On prend la dernière version complète.
• Sous Windows, un dossier de projet au chemin trop long empêche les outils de se lancer. → Travailler dans un chemin court.
• La mise à jour des données échouait sur un vrai PC (« Impossible de joindre GitHub ») alors que l'essai avec un serveur local passait.
  Avast inspecte les connexions avec son propre certificat, que le téléchargement de Node ne connaît pas. → L'appli passe par celui
  d'Electron (net.fetch), qui lit les certificats de Windows. Leçon : essayer aussi l'appli installée, lancée comme le ferait un joueur.
• Tout premier lancement avec Avast : une copie de l'appli tourne d'abord, s'arrête, puis la vraie s'ouvre 20 secondes après (sans doute
  l'examen d'un programme inconnu). Les lancements suivants sont immédiats. → Testeurs prévenus dans les notes de version et le README.
• La publication de la v0.2.0 a créé deux pages sur GitHub, avec les fichiers partagés entre les deux : aucun testeur ne pouvait se mettre à
  jour. → Fichiers réunis sur une page, doublon passé en brouillon. La publication se fait maintenant en une seule fois, en brouillon
  jusqu'à ce que tout soit en place.
• Fenêtre étroite : menus et listes débordaient. → L'appli tient maintenant jusqu'à 360 px de large.

LIMITES CONNUES
• Durées : ordres de grandeur choisis à la main (src/content/durees.ts), pas des mesures.
• Combats à faire seul : les fichiers du jeu ne les indiquent pas. 39 quêtes sont renseignées à la main, avec leur source.
  Les autres affichent « non renseigné ».
• Conditions : 87,5 % des quêtes sont entièrement comprises. Codes sans explication connue : Sc, BT, Sv, Nf (docs/rapport-conditions.md).
• 76 donjons n'ont pas de succès « terminé » dans les fichiers : l'appli ne peut pas savoir s'ils ont déjà été faits.
• Bellaphone : environ deux tiers des effets de ses sorts sont simulés. Le détail est sous chaque sort.
• Kamas : seules les récompenses de quête sont comptées. Les prix de l'hôtel de vente ne sont pas dans les fichiers.
• La tâche quotidienne de GitHub se met en pause après 60 jours sans activité sur le projet : la réactiver dans l'onglet Actions.

BONNES IDÉES À GARDER
• Regrouper par lieu après avoir choisi, pas avant : le trajet compte, mais il ne décide pas à la place du joueur.
• Demander aux testeurs leurs durées réelles : c'est la donnée qui manque le plus.
• Demander aux testeurs quelles quêtes ont un combat à faire seul, avec la source.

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
