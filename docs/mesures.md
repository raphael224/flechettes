# Mesures de la détection

**Rien n'est encore mesuré sur un vrai iPhone ni sur de vrais lancers en direct.** L'objectif de 95 % se vérifiera
sur au moins 100 vrais lancers.

## Méthode
Deux modèles entraînés pour cette app comparent l'image d'avant et celle d'après le lancer :
`tip.onnx` cherche la nouvelle fléchette sur toute la cible, puis `point.onnx` regarde sa pointe de près (1280 px).
Entraînement : photos publiques du jeu dartscribe, et leurs fléchettes découpées puis collées sur d'autres cibles.

## Hors app, images jamais vues à l'entraînement
| Images | Lancers | Score juste | Quand l'app est sûre d'elle |
|---|---|---|---|
| Vraies photos avant/après, 3 séances mises de côté | 137 | 96,4 % | 99,2 % (93 % des lancers) |
| Autre cible vue de côté, fléchettes **collées** par ordinateur | 160 | 88,8 % | 94,9 % (86 % des lancers) |

- Les positions du second essai reprennent celles de vrais lancers. Si on fait exprès de viser les fils, c'est
  nettement moins bon (80 % avec un modèle intermédiaire).
- Une partie des erreurs du second essai vient des collages (aiguille mal découpée).
- Les versions successives du modèle ont été comparées sur ces mêmes images : chiffres légèrement optimistes.
- Ancien modèle (jusqu'à la version 0.6) sur la seconde cible, essai voisin mais pas identique : 71 %.

## App complète, fausse caméra qui tremble (1 à 2 pixels)
30 volées, 90 fléchettes : 86 justes (44 sur 45 sur les photos publiques, 42 sur 45 sur les fléchettes collées),
4 fausses dont 2 signalées « pas sûr », aucune oubliée, 30 retraits sur 30 vus. Une partie des photos publiques a
servi à l'entraînement : résultat optimiste.
Moins de 2 s en général entre la fléchette et le score sur ordinateur, sans puce graphique ; non mesuré sur iPhone.

## Limites connues
Fléchettes très groupées ou cachées, deux fléchettes plantées en moins d'une seconde, pointe à moins de 2 mm d'un fil,
pénombre (non mesurée), rebonds sans fléchette plantée (bouton « Manqué »).
