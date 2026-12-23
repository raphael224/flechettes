# Mesures de la détection

**Rien n'est encore mesuré sur un vrai iPhone ni sur de vrais lancers en direct.** Les chiffres ci-dessous viennent
de photos publiques (jeu de données dartscribe). Le modèle a été entraîné sur ce même jeu : ils sont donc
probablement optimistes.

## App complète, fausse caméra montrant de vraies photos
40 volées (120 fléchettes) prises à l'iPhone, tirées au hasard, application réelle dans Chromium :

| Résultat | Fléchettes |
|---|---|
| Comptées seules | 106, dont 102 justes et 4 fausses |
| Confirmation demandée | 11, dont 10 avec la bonne proposition |
| Pointe non vue, signalée | 3 |

Soit 85 % de fléchettes comptées juste sans aucune aide. Retrait des fléchettes reconnu : 40 fois sur 40.

## Réglage des seuils (hors app, 669 fléchettes, 223 volées)
Confiance ≥ 0,3, fil à ≥ 1 mm, pas de pointe rivale (> 60 %), changement à moins de 20 mm :
84 % comptées seules, dont 98 % justes. Seuils choisis sur ces mêmes volées.

## Limites connues
Fléchettes très groupées ou cachées, pointe à moins de 1 mm d'un fil, forte pénombre (non mesurée),
rebonds sans fléchette plantée (non comptés : bouton « Manqué »).
