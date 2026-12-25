# 33 Turns

Collection de vinyles et wishlist, avec recherche dans la base Discogs. Tout le monde peut consulter, seule la personne qui a le code peut modifier.

## Mise en ligne

1. **Token Discogs** : « Generate new token » sur https://www.discogs.com/settings/developers.
2. **Vercel** : « Add New > Project », choisis ce dépôt, preset « Other ». Ajoute les variables :
   - `DISCOGS_TOKEN` : le token de l'étape 1
   - `APP_CODE` : une longue phrase secrète
3. **Stockage** : dans le projet Vercel, onglet Storage, crée un Blob en accès **privé** et relie-le au projet. Redéploie.

La page `/#wishlist` ouvre directement la wishlist : c'est le lien à partager.

## Où sont les données ?

Dans un seul fichier, `vinyles.json`, sur Vercel Blob. Le fichier est privé, mais le site en montre le contenu à ses visiteurs, sauf les notes des disques de la collection.

## En local

`npm install`, `npx vercel link`, `npx vercel env pull .env.local`, puis `npx vercel dev`. Attention : si le même Blob est relié au développement, tu modifies les vraies données.

## Fichiers

- `public/` : la page
- `api/search.js` : recherche Discogs (le token reste côté serveur)
- `api/vinyls.js` : lecture et écriture de `vinyles.json`
- `public/vendor/` : lecteur de codes-barres [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) 3.1.9 (licence MIT)
- `lib/auth.js` : vérification du code
