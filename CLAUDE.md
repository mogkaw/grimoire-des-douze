# Le Grimoire des Douze — consignes de travail

Appli de bureau Windows (Electron, React, TypeScript) pour les joueurs de Dofus 3.
John (Mogkaw) ne code pas : lui parler en français simple, sans jargon, et lui dire précisément quoi faire ou vérifier.

La question à laquelle l'appli répond :
**« J'ai 1 h 30, voici mes personnages : je fais quoi, dans quel ordre, et qu'est-ce que je dois préparer ? »**
En cas d'hésitation, garder la fonction qui aide à répondre à cette question.

## Règles absolues

Test simple : **l'appli doit fonctionner exactement pareil sur un PC où Dofus n'est pas installé.**
Une fonction qui échoue à ce test n'a pas sa place ici.

L'appli ne fait jamais ceci (entre parenthèses : article des CGU de Dofus, version d'août 2025 ; sans numéro : choix de prudence) :

- lire la mémoire, les fichiers, les journaux, l'écran ou le réseau du jeu (5.2.1, 5.2.6) ;
- envoyer un clic ou une touche au jeu, enchaîner des actions (5.2.5) ;
- piloter ou renommer les fenêtres du jeu, ou s'afficher par-dessus ;
- demander un identifiant, un mot de passe ou un code Ankama ;
- aspirer dofus.com ou le Launcher (13.5) : les notes de patch sont collées à la main par l'utilisateur ;
- contenir des images, icônes ou fichiers extraits du jeu (5.2.8) : pictogrammes originaux seulement ;
- être vendue ou contenir de la publicité (5.2.7).

Permis : copier un texte comme `/travel -4,-24` dans le presse-papiers **quand le joueur clique**. C'est lui qui le colle.

Ne pas recopier les textes des guides d'autres sites : mettre un lien.

Si une demande de John casse une de ces règles : le lui dire et proposer autre chose.

### Honnêteté des données

- Une condition que l'appli ne sait pas lire s'affiche « à vérifier en jeu ». Elle n'est **jamais** considérée comme remplie.
- Aucune donnée de jeu inventée. Ce qui n'existe pas dans les fichiers (durée réelle, combat solo, prix) va dans un fichier
  éditable de `src/content/`, avec sa source, et s'affiche comme une estimation.
- Déclarer une quête finie marque ses prérequis obligatoires, jamais un choix `|` : on pose la question.

### Mise à jour automatique

- **Ne jamais pousser d'étiquette `v…` sans l'accord de John** : elle envoie la mise à jour à tous les testeurs.
- La release de données (étiquette `donnees`) ne doit **jamais** être marquée « latest » : `electron-updater` la prendrait
  pour une nouvelle version de l'appli. Elle est publiée en préversion, avec `--latest=false`, et la tâche le vérifie.

## Architecture

- `src/engine` : moteur de combat (formule, grille, simulation, optimiseur). Il fonctionne : ne pas le casser.
- `src/logic` : logique pure, sans interface ni accès disque, donc testable.
  - `criteria.ts` : lecture des conditions du jeu, réponse à trois valeurs (rempli, manquant, à vérifier).
  - `world.ts` : index des quêtes, succès, lieux, objets ; textes affichés.
  - `questGraph.ts` : graphe des quêtes, boucles, références manquantes, prérequis obligatoires et choix.
  - `progress.ts` : progression d'un personnage (déduction, copie, statut de chaque quête).
  - `goals.ts` : objectifs (Dofus, séries, donjons) et chemin restant.
  - `estimates.ts` : durées et combats solo estimés.
  - `planner.ts` : plan de session. `session.ts` : déroulé, chronomètre, bilan.
  - `saves.ts` : format de sauvegarde, versions, migrations.
- `src/content` : fichiers éditables à la main (poids du plan, durées, combats solo, serveurs, objectifs particuliers).
- `src/pipeline` : transforme les fichiers bruts de dofusdude en une base compacte. Tourne dans GitHub Actions, plus chez le joueur.
- `src/ui` : écrans React. Cinq entrées de menu : Ma session, Mon équipe, Objectifs, Combat, Réglages.
- `electron` : fenêtre, sauvegardes sur disque (`saves.ts`), téléchargement de la base (`base-update.ts`), mise à jour de l'appli.
- `tests` : `quetes` (conditions, graphe, progression), `plan` (plan et session), `sauvegardes`, `base` (données), `engine` (combat).
  `tests/fixtures/sauvegarde-v0.1.0.json` est un vrai enregistrement de la v0.1.0 : il doit toujours s'ouvrir.
- `.github/workflows` : `build.yml` (installateur, sur étiquette `v…`), `donnees.yml` (base du jeu, chaque jour, et quand `src/pipeline` change dans `main`).

## Commandes

```bash
npm install
npm run dev            # interface dans le navigateur
npm test               # tous les tests
npm run typecheck      # vérification TypeScript
npm run data:latest    # télécharge les fichiers bruts et reconstruit data/game-data.json
npm run data -- <dossier> <version>   # reconstruit la base depuis un dossier de fichiers bruts
npm run rapport        # rapport de lecture des conditions (docs/rapport-conditions.md)
npm run app            # construit et lance l'appli de bureau avec un profil de test
npm run dist:win       # installateur Windows dans release/
```

Sous Windows, travailler dans un dossier au chemin court : au-delà de 260 caractères, esbuild et Electron ne se lancent pas.
Avant une étiquette `v…` (accord de John obligatoire) : réécrire `build/release-notes.md`, ce sont les notes que lisent les testeurs.

Pour tester la mise à jour des données sans rien publier : `GRIMOIRE_BASE_ESSAI=http://127.0.0.1:<port>` avec un petit serveur local.
Accès à Internet dans `electron/` : toujours `net.fetch`, jamais `fetch` (sinon Avast et les antivirus du même genre bloquent la connexion).

Pour tester l'appli à la main, toujours passer par `npm run app` : ce profil séparé ne touche pas à la vraie sauvegarde de John.

## Raccourcis de John

### « patch »

John colle des notes de patch. Alors :
1. `npm run data:latest`, puis comparer avec l'ancienne base (classes, quêtes, conditions inconnues dans le rapport) ;
2. mettre à jour `src/content/` si une durée, un combat solo, un serveur ou un objectif change, avec la source ;
3. adapter les tests, lancer `npm test` et `npm run typecheck` ;
4. noter dans `JOURNAL.md`, puis résumer à John ce qui change **pour le joueur**.

### « retour joueur »

John colle un message de testeur. Alors :
1. reproduire le problème, d'abord par un test qui échoue ;
2. corriger, garder le test ;
3. noter dans `JOURNAL.md`, puis proposer à John une réponse courte à envoyer au testeur.

## Habitudes

- Une branche par livraison, un commit clair par fonction terminée, messages en français.
- Choix, erreurs rencontrées et bonnes idées : `JOURNAL.md` (il est aussi affiché dans l'appli, donc écrit pour des joueurs).
- Vocabulaire du jeu, phrases courtes, aucun terme technique à l'écran. Chaque écran vide explique quoi faire et propose un bouton.
- Thème sombre : utiliser les variables de `src/styles.css`.
- Classes : pictogrammes originaux dans `src/ui/ClassIcon.tsx`. John aimerait les logos officiels : seulement avec l'accord écrit d'Ankama.
- Avant de dire « terminé » : tests, typecheck, appli lancée pour de vrai et captures regardées.
- Hors sujet : gestion de fenêtres, carte complète du monde, réécriture de guides, PvP, compte en ligne.
