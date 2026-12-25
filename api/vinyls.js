import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import { isOwner } from '../lib/auth.js';

// Toute la collection tient dans ce fichier : { "id": { vinyle }, ... }
const FILE = 'vinyles.json';
const FIELDS = ['id', 'artist', 'title', 'year', 'country', 'label', 'catno', 'format', 'cover', 'url', 'note', 'state'];

// Vercel peut préfixer ces variables selon le nom choisi en reliant le Blob.
function storage() {
  const find = (end) => process.env[`BLOB_${end}`]
    || Object.entries(process.env).find(([k, v]) => v && k.endsWith(`_${end}`))?.[1];
  const token = find('READ_WRITE_TOKEN');
  if (token) return { token };
  const storeId = find('STORE_ID');
  return storeId ? { storeId } : null;
}

async function read() {
  // useCache: false, sinon on pourrait relire une ancienne version juste après un ajout.
  const file = await get(FILE, { ...storage(), access: 'private', useCache: false });
  if (!file) return { data: {}, etag: null };
  return { data: await new Response(file.stream).json(), etag: file.blob.etag.replace(/^W\//, '') };
}

// Relit, modifie, réécrit. Si le fichier a changé entre-temps, on recommence.
async function update(change) {
  for (let attempt = 1; ; attempt++) {
    const { data, etag } = await read();
    change(data);
    try {
      return await put(FILE, JSON.stringify(data), {
        ...storage(),
        access: 'private',
        contentType: 'application/json',
        ...(etag && { allowOverwrite: true, ifMatch: etag }),
      });
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError) || attempt === 4) throw e;
    }
  }
}

function sanitize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const item = {};
  for (const f of FIELDS) item[f] = String(raw[f] ?? '').slice(0, f === 'note' ? 2000 : 500);
  item.list = raw.list === 'wish' ? 'wish' : 'own';
  item.added = Number(raw.added) || Date.now();
  return /^(master|release|manual)-\d+$/.test(item.id) && item.title ? item : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const owner = isOwner(req);
  if (!storage()) {
    return res.status(501).json({ error: 'Il manque le stockage : relie un Blob privé au projet dans Vercel, puis redéploie.' });
  }

  try {
    if (req.method === 'GET') {
      const items = Object.values((await read()).data);
      // Tout le monde peut lire, sauf les notes sur les disques déjà possédés.
      return res.status(200).json({ owner, items: owner ? items : items.map((i) => (i.list === 'own' ? { ...i, note: '' } : i)) });
    }
    if (!owner) return res.status(401).json({ error: 'Code incorrect' });
    if (req.method === 'PUT') {
      const items = (Array.isArray(req.body) ? req.body : [req.body]).map(sanitize);
      if (!items.length || items.length > 200 || items.includes(null)) return res.status(400).json({ error: 'Vinyle invalide' });
      await update((data) => { for (const i of items) data[i.id] = i; });
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'DELETE') {
      await update((data) => { delete data[String(req.query.id || '')]; });
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Méthode non autorisée' });
  } catch (e) {
    console.error(e);
    res.status(502).json({ error: 'Le stockage ne répond pas. Réessaie.' });
  }
}
