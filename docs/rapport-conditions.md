# Lecture des conditions des quêtes — Dofus 3.8.4.9

Rapport produit par `npm run rapport`. Ne pas modifier à la main.

- Quêtes : 1998. Conditions découpées sans erreur : **100,0 %**.
- Conditions élémentaires : 6046, dont **95,8 %** comprises.
- Quêtes dont toute la condition est comprise : **87,5 %** (1749).
- Quêtes que l'appli vérifie seule : **84,0 %** (1678).
- Codes inconnus : `Sc`, `BT`, `Sv`, `Nf`.

Une condition inconnue ou à vérifier s'affiche « à vérifier en jeu » et n'est jamais considérée comme remplie.

| Code | Sens | Fois | Quêtes | Réponse | Exemple |
|---|---|---:|---:|---|---|
| `PL` | niveau du personnage | 1526 | 1485 | l'appli répond | `PL>109` |
| `Qf` | quête finie | 1437 | 1009 | l'appli répond | `Qf=55` |
| `Qa` | quête en cours | 813 | 257 | l'appli répond | `Qa!216` |
| `Ad` | jour de l'Almanax | 390 | 387 | l'appli répond | `Ad=16` |
| `Pr` | rang dans l'ordre | 348 | 45 | l'appli répond | `Pr=2` |
| `Ps` | alignement | 281 | 248 | l'appli répond | `Ps=1` |
| `Pa` | niveau d'alignement | 264 | 263 | l'appli répond | `Pa=0` |
| `Sc` | sens non publié | 206 | 206 | code inconnu, à vérifier en jeu | `Sc=993` |
| `PO` | objet possédé | 122 | 71 | à vérifier en jeu | `PO!8576` |
| `Qo` | étape d'une quête | 117 | 95 | l'appli répond | `Qo=4594` |
| `Pm` | lieu | 95 | 20 | l'appli répond | `Pm=69207040` |
| `PG` | classe | 80 | 42 | l'appli répond | `PG=13` |
| `Qc` | quête disponible | 71 | 49 | l'appli répond | `Qc=715` |
| `PZ` | abonnement | 63 | 63 | l'appli répond | `PZ=1` |
| `PJ` | niveau de métier | 53 | 33 | l'appli répond | `PJ>26,79` |
| `BT` | sens non publié | 45 | 45 | code inconnu, à vérifier en jeu | `BT=1` |
| `OA` | succès obtenu | 28 | 8 | l'appli répond | `OA=586` |
| `Pj` | niveau de métier | 25 | 5 | l'appli répond | `Pj>26,99` |
| `WE` | événement en cours | 18 | 5 | à vérifier en jeu | `WE=229` |
| `QF` | nombre de fois où une quête a été finie | 16 | 15 | l'appli répond | `QF>333,0` |
| `DD` | délai en jours depuis un objet reçu | 12 | 8 | à vérifier en jeu | `DD>6,11267` |
| `SC` | type de serveur | 10 | 10 | l'appli répond | `SC=5` |
| `ST` | saison Temporis | 9 | 9 | à vérifier en jeu | `ST=7` |
| `DH` | délai en heures depuis un objet reçu | 4 | 4 | à vérifier en jeu | `DH>12,32105` |
| `SH` | heure du serveur | 4 | 1 | à vérifier en jeu | `SH>19` |
| `DM` | délai en minutes depuis un objet reçu | 3 | 3 | à vérifier en jeu | `DM>29,32113` |
| `Sv` | sens non publié | 3 | 1 | code inconnu, à vérifier en jeu | `Sv=970,1` |
| `HA` | altération active | 1 | 1 | à vérifier en jeu | `HA=88` |
| `Nf` | sens non publié | 1 | 1 | code inconnu, à vérifier en jeu | `Nf!508` |
| `Pz` | compte en mode restreint | 1 | 1 | à vérifier en jeu | `Pz=0` |

## Graphe des quêtes

- Boucles : aucune.
- Références à une quête, une étape ou un succès absent : aucune.
- Conditions illisibles : aucune.
