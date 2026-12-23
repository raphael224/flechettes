# Fléchettes

Compteur de fléchettes pour téléphone : l'app filme la cible, repère les pointes et compte.
Modes : 301/501/701, Cricket, Tour de l'horloge, Doubles, Shanghai, Score max. Statistiques par joueur.
Tout se passe sur le téléphone, aucune image n'est envoyée. Fonctionne hors connexion une fois installée.

- App : https://raphael224.github.io/flechettes/
- Précision mesurée et limites : [docs/mesures.md](docs/mesures.md)

## Développement
`npm ci`, `npm run dev`, `npm test`, `npm run build`. Un envoi sur `main` met l'app en ligne.

- `src/game.ts`, `checkout.ts`, `board.ts` : règles du jeu
- `src/screens/`, `ui.tsx`, `style.css` : écrans
- `src/vision/` : calibration, comparaison d'images, suivi des fléchettes, modèles

## Licence et crédits
Code sous [AGPL-3.0](LICENSE).
- `crossings.onnx`, `orientation.onnx` : [dartscribe](https://huggingface.co/geforcefan/dartscribe) d'Ercan Akyürek, AGPL-3.0, non modifiés.
- `tip.onnx`, `point.onnx` : entraînés pour cette app à partir du jeu de données dartscribe (CC BY-SA 4.0).
- Police Barlow Condensed (SIL OFL 1.1). Exécution : ONNX Runtime Web (MIT).
