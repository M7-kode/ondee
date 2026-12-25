# Ondée

Envoyer un message court par le son. Un téléphone émet, toute la salle reçoit, sans internet.

## Démarrer

Il faut un navigateur récent, Python 3 et Node 20 ou plus. Aucune dépendance à installer.

```bash
npm test      # 19 tests
npm start     # http://localhost:8080
```

Ouvre la page dans deux onglets ou sur deux appareils : l'un émet, l'autre écoute.

## Sur téléphone

Le micro ne s'ouvre que sur une page en `https://`. L'app est en ligne sur
https://ondee-app.pages.dev (Cloudflare Pages). Pour publier une nouvelle version : `npm run deploy`.

Ondée est une PWA : elle s'installe sur l'écran d'accueil et marche sans internet après la première visite.
Le build calcule la version du cache à partir des fichiers ; les téléphones proposent alors « Mettre à jour ».
Pour essayer le hors-ligne en local : `http://localhost:8080/?pwa`.

## Comprendre le code

Lis dans cet ordre : `src/fft.js`, `src/rs.js`, `src/frame.js`, `src/modem.js`, puis `src/app.js`.

## Tester sans téléphone

```bash
node tools/faux-micro.mjs "Salut" salle amphi 3 essai.wav   # message, mode, pièce, SNR (dB), fichier
node tools/lire-wav.mjs essai.wav
```

## Refaire les mesures

```bash
node bench/bench.js 60 classe > classe.json   # essais par point ; pièce : proche, classe, amphi, echo
node bench/theorie.js 4000                    # comparaison avec la formule exacte
```

Les résultats du dossier sont dans `bench/resultats/`. Ce sont des simulations :
aucun essai n'a encore été fait avec de vrais téléphones.

## Licence

Code sous licence MIT. Polices Mona Sans et Commit Mono sous licence SIL OFL, voir `fonts/`.
