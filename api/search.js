import { isOwner } from '../lib/auth.js';

// Discogs numérote les homonymes "Nirvana (2)" et marque les variantes "Nirvana*".
const clean = (s) => s.replace(/ \(\d+\)(?=,|$| [&/])/g, '').replace(/\*/g, '').trim();

function toItem(r) {
  const cut = r.title.indexOf(' - ');
  const cover = r.cover_image || r.thumb || '';
  return {
    id: `${r.type}-${r.id}`,
    artist: cut < 0 ? '' : clean(r.title.slice(0, cut)),
    title: cut < 0 ? r.title : r.title.slice(cut + 3).trim(),
    year: r.year || '',
    country: r.country || '',
    label: r.label?.[0] || '',
    catno: r.catno || '',
    format: [...new Set(r.format || [])].join(', '),
    cover: cover.includes('spacer.gif') ? '' : cover,
    url: `https://www.discogs.com/${r.type}/${r.id}`,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Méthode non autorisée' });
  if (!isOwner(req)) return res.status(401).json({ error: 'Code incorrect' });
  const token = process.env.DISCOGS_TOKEN;
  if (!token) return res.status(501).json({ error: 'Il manque DISCOGS_TOKEN dans les réglages Vercel.' });

  const q = String(req.query.q || '').trim().slice(0, 200);
  if (!q) return res.status(400).json({ error: 'Recherche vide' });

  const digits = q.replace(/[\s-]/g, '');
  const byCatno = req.query.type === 'catno';
  const isBarcode = !byCatno && /^\d{8,14}$/.test(digits);
  const params = new URLSearchParams({
    format: 'Vinyl',
    type: isBarcode || byCatno || req.query.type === 'release' ? 'release' : 'master',
    page: String(Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), 100)),
    per_page: '24',
  });
  params.set(isBarcode ? 'barcode' : byCatno ? 'catno' : 'q', isBarcode ? digits : q);

  const ask = () => fetch(`https://api.discogs.com/database/search?${params}`, {
    headers: { Authorization: `Discogs token=${token}`, 'User-Agent': '33Turns/1.0' },
    signal: AbortSignal.timeout(4500),
  });

  try {
    let r = await ask();
    if (r.status === 429) return res.status(429).json({ error: 'Trop de recherches d’un coup. Réessaie dans une minute.' });
    if (r.status === 401) return res.status(502).json({ error: 'Discogs refuse le token : vérifie DISCOGS_TOKEN.' });
    if (!r.ok) return res.status(502).json({ error: 'Discogs ne répond pas correctement. Réessaie plus tard.' });
    let data = await r.json();
    // Un même code américain s'écrit avec ou sans zéro devant (EAN-13 ou UPC-A).
    const twin = /^0\d{12}$/.test(digits) ? digits.slice(1) : /^\d{12}$/.test(digits) ? `0${digits}` : '';
    if (isBarcode && twin && !data.pagination.items) {
      params.set('barcode', twin);
      r = await ask();
      if (r.ok) data = await r.json();
    }
    res.status(200).json({
      items: data.results.map(toItem),
      total: data.pagination.items,
      more: data.pagination.page < data.pagination.pages,
    });
  } catch {
    res.status(502).json({ error: 'Impossible de joindre Discogs. Réessaie plus tard.' });
  }
}
