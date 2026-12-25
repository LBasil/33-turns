import { createHash, timingSafeEqual } from 'node:crypto';

const hash = (s) => createHash('sha256').update(s).digest();

// Vrai si la requête porte le bon code, ou si aucun code n'est configuré.
export function allowed(req) {
  const code = process.env.APP_CODE;
  if (!code) return true;
  let sent = '';
  try { sent = decodeURIComponent(req.headers['x-code'] || ''); } catch { /* code illisible */ }
  return timingSafeEqual(hash(sent), hash(code));
}
