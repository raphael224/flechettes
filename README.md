# Fléchettes

Compteur de fléchettes 301 / 501 pour téléphone : l'app filme la cible, repère les pointes et compte.
Tout se passe sur le téléphone, aucune image n'est envoyée. Fonctionne hors connexion une fois installée.

- App : https://raphael224.github.io/flechettes/
- Précision mesurée et limites : [docs/mesures.md](docs/mesures.md)

## Développement
`npm ci`, `npm run dev`, `npm test`, `npm run build`. Un envoi sur `main` met l'app en ligne.

- `src/game.ts`, `checkout.ts`, `board.ts` : règles du jeu
- `src/vision/` : calibration, comparaison d'images, suivi des fléchettes, modèles

## Licence et crédits
Code sous [AGPL-3.0](LICENSE). Modèles `public/models/*.onnx` :
[dartscribe](https://huggingface.co/geforcefan/dartscribe) d'Ercan Akyürek, AGPL-3.0, non modifiés ;
jeu de données associé sous CC BY-SA 4.0. Exécution : ONNX Runtime Web (MIT).
