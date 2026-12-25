import { createHash, timingSafeEqual } from 'node:crypto';

const hash = (s) => createHash('sha256').update(s).digest();

// Vrai seulement si la requête porte le bon APP_CODE. Sans code configuré, personne ne peut écrire.
export function isOwner(req) {
  const code = process.env.APP_CODE;
  const sent = req.headers['x-code'];
  if (!code || !sent) return false;
  try { return timingSafeEqual(hash(decodeURIComponent(sent)), hash(code)); } catch { return false; }
}
