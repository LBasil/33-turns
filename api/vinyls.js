import { allowed } from '../lib/auth.js';

const KEY = '33-turns:vinyls';
const FIELDS = ['id', 'artist', 'title', 'year', 'country', 'label', 'catno', 'format', 'cover', 'url', 'note', 'state'];

async function redis(...command) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(8000),
  });
  const data = await r.json();
  if (!r.ok || data.error) throw new Error(data.error || `Redis ${r.status}`);
  return data.result;
}

function sanitize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const item = {};
  for (const f of FIELDS) item[f] = String(raw[f] ?? '').slice(0, f === 'note' ? 2000 : 500);
  item.list = raw.list === 'wish' ? 'wish' : 'own';
  item.added = Number(raw.added) || Date.now();
  return item.id && item.title ? item : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!allowed(req)) return res.status(401).json({ error: 'Code incorrect' });
  const hasRedis = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  // Sans code d'accès, n'importe qui pourrait modifier la collection : pas de synchro.
  if (!hasRedis || !process.env.APP_CODE) return res.status(501).json({ error: 'Synchro non configurée' });

  try {
    if (req.method === 'GET') {
      const flat = await redis('HGETALL', KEY) || [];
      return res.status(200).json({ items: flat.filter((_, i) => i % 2).map((s) => JSON.parse(s)) });
    }
    if (req.method === 'PUT') {
      const items = (Array.isArray(req.body) ? req.body : [req.body]).slice(0, 200).map(sanitize);
      if (!items.length || items.includes(null)) return res.status(400).json({ error: 'Vinyle invalide' });
      await redis('HSET', KEY, ...items.flatMap((i) => [i.id, JSON.stringify(i)]));
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'DELETE') {
      await redis('HDEL', KEY, String(req.query.id || ''));
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Méthode non autorisée' });
  } catch (e) {
    console.error(e);
    res.status(502).json({ error: 'La sauvegarde en ligne ne répond pas. Réessaie.' });
  }
}
