# 33 Turns

Collection de vinyles et wishlist, avec recherche dans la base Discogs. HTML, CSS et JavaScript sans dépendance, plus deux fonctions Vercel.

## Mise en ligne

1. **Token Discogs** : crée un compte gratuit, puis « Generate new token » sur https://www.discogs.com/settings/developers.
2. **GitHub** : mets ce dossier dans un dépôt.
3. **Vercel** : « Add New > Project », choisis le dépôt, preset « Other ». Dans les variables d'environnement, ajoute :
   - `DISCOGS_TOKEN` : le token de l'étape 1
   - `APP_CODE` : une longue phrase secrète, demandée à la première visite
4. **Synchro téléphone / ordinateur** (conseillé) : dans le projet Vercel, onglet Storage, ajoute une base Upstash Redis et relie-la au projet. Redéploie.

Sans l'étape 4, la collection reste dans le navigateur utilisé. À la première synchro, ce qui s'y trouve est envoyé en ligne.

## En local

Copie `.env.example` en `.env.local`, remplis-le, puis lance `npx vercel dev`.

## Fichiers

- `public/` : la page
- `api/search.js` : recherche Discogs (le token reste côté serveur)
- `api/vinyls.js` : lecture et écriture de la collection
- `lib/auth.js` : vérification du code d'accès

Pour changer le nom du site, remplace « 33 Turns » dans `public/index.html`.
