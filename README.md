# Fléchettes

Compteur de points 301/501 pour téléphone, bientôt avec détection automatique par la caméra.

- `src/board.ts` : dimensions de la cible, position en mm → score
- `src/game.ts` : règles, bust, corrections, statistiques, sauvegarde
- `src/checkout.ts` : combinaisons de fin
- `src/main.tsx`, `src/Dartboard.tsx` : écrans

`npm ci`, puis `npm run dev` (développement), `npm test` (tests), `npm run build` (version publiée).

État : étape 2 sur 6. La caméra et la détection n'existent pas encore.
