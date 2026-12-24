<p align="center"><img src="docs/logo-grimoire.png" alt="Le Grimoire des Douze" width="520"></p>

# Le Grimoire des Douze

Le copilote de session des joueurs de **Dofus 3**. Il répond à une question :

> « J'ai 1 h 30, voici mes personnages : je fais quoi, dans quel ordre, et qu'est-ce que je dois préparer ? »

Gratuit, sans publicité, sans compte. Outil indépendant, **non affilié à Ankama**.

## Télécharger

**Le seul lien officiel : <https://github.com/mogkaw/grimoire-des-douze/releases/latest>**

Des copies piégées d'outils Dofus ont déjà circulé. Ne télécharge jamais le Grimoire ailleurs (Discord, vidéo, autre site),
et l'appli ne te demandera **jamais** ton identifiant, ton mot de passe ou un code Ankama.

1. Télécharge `Grimoire-des-Douze-Setup-x.y.z.exe`.
2. Vérifie le fichier (conseillé). Ouvre PowerShell dans le dossier du téléchargement et tape :
   ```powershell
   Get-FileHash .\Grimoire-des-Douze-Setup-*.exe
   ```
   Le résultat doit être le même que l'empreinte SHA-256 écrite sur la page de la version. Sinon, supprime le fichier.
3. Lance l'installateur. Windows peut afficher « Windows a protégé votre ordinateur », car l'appli n'est pas signée :
   clique sur **Informations complémentaires**, puis **Exécuter quand même**.
   Au premier lancement, l'antivirus peut examiner l'appli pendant une vingtaine de secondes : une fenêtre peut s'ouvrir puis se refermer.
   Attends, l'appli s'ouvre juste après.

Les mises à jour suivantes s'installent toutes seules.

## Ce que fait la v0.2

- **Ma session** : tu choisis ton temps, qui joue et ton envie. L'appli propose 3 à 7 activités dans l'ordre : où aller
  (bouton qui copie `/travel x,y`), pourquoi, quoi avoir sur soi pour toute l'équipe, durée estimée. Boutons « Fait »,
  « Pas envie » et « Bloqué », chronomètre facultatif, bilan en fin de session.
- **Mon équipe** : tableau des Dofus, séries de quêtes, donjons, métiers, alignement, quêtes du jour et de la semaine. Un clic
  sur une case bloquée dit ce qui manque. Saisie rapide : l'appli déduit les quêtes obligatoires déjà faites, et pose la
  question quand il y a un choix.
- **Objectifs** : le chemin restant vers un Dofus, une série ou un donjon, dans l'ordre, pour chaque personnage.
- **Combat** : placement, meilleures rotations de sorts et combos d'équipe.
- **Réglages** : serveur, sauvegardes (5 copies de secours, export, import), données du jeu, retours.

Les durées sont des **estimations**. Une condition que l'appli ne sait pas lire s'affiche « à vérifier en jeu ».
Ce qui n'est pas encore simulé en combat est indiqué sous chaque sort.

Prochaines versions : liste de courses, lien entre un donjon du plan et l'écran de combat, vue compacte (v0.3), puis constructeur
de stuff.

## Ce que l'appli ne fait jamais

Elle fonctionne de la même façon sur un PC où Dofus n'est pas installé. Elle ne lit ni la mémoire, ni les fichiers, ni l'écran, ni le
réseau du jeu. Elle n'envoie aucun clic ni aucune touche, ne touche pas aux fenêtres du jeu et n'affiche rien par-dessus.
Elle ne contient aucune image extraite du jeu. C'est toi qui lui dis où tu en es.

Tes sauvegardes restent sur ton PC. L'appli se connecte seulement à GitHub, pour chercher les mises à jour.

## Publier une nouvelle version (John)

1. Changer `version` dans `package.json` (ex. `0.2.0`).
2. Créer l'étiquette `v0.2.0` sur GitHub. **Tous les testeurs reçoivent alors la mise à jour.**
3. GitHub Actions lance les tests, fabrique l'installateur, le publie et ajoute son empreinte SHA-256 à la page de la version.

Pour fabriquer un installateur sans rien publier : onglet **Actions**, « Installateur Windows », **Run workflow**.

### Données du jeu

Chaque jour, la tâche « Données du jeu » cherche une nouvelle version de Dofus. Si elle en trouve une, elle construit une base
d'environ 1 Mo, lance les tests et la publie dans la release `donnees`. Cette release n'est pas une version de l'appli : elle ne
doit **jamais** être marquée « latest ». Après 60 jours sans activité sur le dépôt, GitHub met les tâches quotidiennes en pause :
il suffit de les réactiver dans l'onglet **Actions**.

## Développer

```bash
npm install
npm run dev           # interface dans le navigateur
npm test              # tous les tests
npm run typecheck     # vérification TypeScript
npm run app           # appli de bureau avec un profil d'essai
npm run data:latest   # télécharge les données du jeu et reconstruit data/game-data.json
npm run rapport       # rapport de lecture des conditions des quêtes
npm run dist:win      # installateur Windows (sur Windows)
```

Sous Windows, place le dossier à un chemin court. L'architecture et les règles du projet sont dans [CLAUDE.md](CLAUDE.md), les
choix et les erreurs dans [JOURNAL.md](JOURNAL.md), la lecture des conditions dans
[docs/rapport-conditions.md](docs/rapport-conditions.md).

## Données, crédits et licence

- Les données du jeu viennent des fichiers publiés par le projet communautaire
  [dofusdude/dofus3-main](https://github.com/dofusdude/dofus3-main), sous licence GPL-3.0. Merci à eux.
- Le nombre de combats à faire seul est relevé à la main, page par page, sur
  [Dofus pour les Noobs](https://www.dofuspourlesnoobs.com). Aucun texte de guide n'est recopié : l'appli met des liens.
- Les fiches de quêtes s'ouvrent sur [DofusDB](https://dofusdb.fr).
- DOFUS, ses noms et ses textes appartiennent à Ankama.
- Licence du code : à choisir par John. Proposition : GPL-3.0 ou ultérieure (voir [docs/licence.md](docs/licence.md)).

## Formulaire de retour (Google Form conseillé)

Questions suggérées : pseudo (facultatif) · type de retour (bug, écart de dégâts, plan bizarre, idée, combo) · texte copié depuis
l'appli · version de l'appli · capture d'écran (facultatif). Colle ensuite le lien dans **Réglages → Retours**.
