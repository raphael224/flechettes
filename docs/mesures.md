# Mesures de la détection

**Rien n'est encore mesuré sur un vrai iPhone ni sur de vrais lancers en direct.** Les chiffres ci-dessous viennent
de photos publiques (jeu de données dartscribe). Le modèle a été entraîné sur ce même jeu : ils sont donc
probablement optimistes.

## App complète, fausse caméra montrant de vraies photos
40 volées (120 fléchettes) prises à l'iPhone, tirées au hasard, application réelle dans Chromium :

| Résultat | Fléchettes |
|---|---|
| Comptées seules | 107, dont 104 justes et 3 fausses |
| Confirmation demandée | 10, dont 8 avec la bonne proposition |
| Pointe non vue, signalée | 3 |

Soit 87 % de fléchettes comptées juste sans aucune aide. Retrait des fléchettes reconnu : 40 fois sur 40.

## Réglage des seuils (hors app, 669 fléchettes, 223 volées)
Confiance ≥ 0,3, fil à ≥ 1 mm, pas de pointe rivale (> 60 %), changement à moins de 20 mm :
84 % comptées seules, dont 98 % justes. Seuils choisis sur ces mêmes volées.

## Téléphone sur le côté (hors app, mêmes 669 fléchettes)
| Position | Angle | Fléchettes | Score exact |
|---|---|---|---|
| À droite | < 30° | 42 | 95 % |
| À droite | 40–50° | 129 | 93 % |
| À droite | 50–60° | 63 | 94 % |
| À gauche | 30–60° | 291 | 92 à 96 % |
| Presque de face | < 30° | 33 | 76 % |

Aucune photo au-delà de 56° : l'app avertit quand l'angle est plus fort.

## Limites connues
Fléchettes très groupées ou cachées, pointe à moins de 1 mm d'un fil, forte pénombre (non mesurée),
rebonds sans fléchette plantée (non comptés : bouton « Manqué »).
