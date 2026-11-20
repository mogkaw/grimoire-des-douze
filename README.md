# Le Grimoire des Douze

Assistant de combat et d'optimisation pour **Dofus 3** : rotations de sorts qui font le plus de dégâts (seul ou en équipe),
combos entre classes et meilleur élément contre chaque monstre.

Outil indépendant, non affilié à Ankama. Il ne touche jamais au jeu : pas de lecture de la mémoire ou du réseau du client,
rien d'affiché par-dessus le jeu, aucune action automatisée. Les caractéristiques sont saisies à la main.

## Ce que fait la v0.1

- **Personnages** : classe, niveau, caractéristiques de la fiche, variantes de sorts. Import et export en fichier.
- **Équipes** : jusqu'à 8 personnages, dans l'ordre d'initiative.
- **Combat** : monstres (recherche ou donjon), placement sur une grille isométrique, murs et trous.
- **Rotations** : top 3 expliqué, sur 1 à 4 tours, moyenne avec critiques, sans critique et tout en critique. Portée, lancer en
  ligne, ligne de vue, PA, relances, lancers par tour et par cible, bonus, états, modificateurs de sorts, sous-sorts et effets
  différés sont lus dans les données du jeu.
- **Combos** : sorts de soutien des classes de l'équipe et gain de dégâts mesuré pour chaque allié.
- **Données** : mise à jour en un clic après un patch, et fichier « Notes de patch pour Claude ».
- **Retours** : lien vers le formulaire, signalement d'écart de dégâts et proposition de combo.

Ce qui n'est pas encore simulé est indiqué sous chaque sort et résumé par classe (page Personnages). Voir `JOURNAL.md`.

## Installer (testeurs)

1. Va dans l'onglet **Releases** du projet GitHub et télécharge `Grimoire-des-Douze-Setup-x.y.z.exe`.
2. Lance l'installateur. Windows peut afficher « Windows a protégé votre ordinateur » (l'appli n'est pas signée) :
   clique sur **Informations complémentaires** puis **Exécuter quand même**.
3. Les mises à jour de l'appli s'installent ensuite automatiquement.

## Publier une nouvelle version (John)

1. Mettre à jour `version` dans `package.json` (ex. `0.2.0`).
2. Créer une étiquette `v0.2.0` sur GitHub (ou demander à Claude de le faire).
3. GitHub Actions télécharge les dernières données du jeu, lance les tests, fabrique l'installateur Windows et le publie dans
   les Releases. Les testeurs reçoivent la mise à jour au prochain lancement.

## Développer

```bash
npm install
npm run data:latest   # télécharge les données du jeu et reconstruit data/game-data.json
npm run dev           # interface dans le navigateur (données incluses)
npm test              # tests du moteur
npm run build         # interface + processus Electron
npm run dist:win      # installateur Windows (sur Windows)
npm run build:preview # page HTML autonome (préversion à partager)
```

Structure :

- `src/engine` : moteur (formule de dégâts, grille, simulation des sorts, optimiseur, combos, couverture).
- `src/pipeline` : transformation des fichiers bruts du jeu (projet communautaire dofusdude) en base compacte.
- `src/ui` : interface React.
- `electron` : appli de bureau (fenêtre, mise à jour des données, mise à jour automatique).
- `JOURNAL.md` : erreurs rencontrées, hypothèses à vérifier et bonnes idées.

## Formulaire de retour (Google Form conseillé)

Questions suggérées : pseudo (facultatif) · type de retour (bug, écart de dégâts, idée, combo) · texte copié depuis l'appli ·
version de l'appli · capture d'écran (facultatif). Colle ensuite le lien du formulaire dans la page **Retours** de l'appli.

## Données

Les données du jeu viennent des fichiers publiés par le projet communautaire
[dofusdude/dofus3-main](https://github.com/dofusdude/dofus3-main). DOFUS est une marque d'Ankama.
