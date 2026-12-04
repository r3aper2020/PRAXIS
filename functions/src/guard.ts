/** Shared protections for public endpoints: allowed origins and a per-address rate limit. */
import { createHash } from 'node:crypto';
import { ALLOWED_ORIGINS, emulated } from './config.js';
import { firestore } from './store.js';

const RATE_LIMIT = { max: 5, windowMs: 60 * 60 * 1000 };

export function originAllowed(origin: string | undefined): boolean {
  if (!origin) return false;
  const allowed = ALLOWED_ORIGINS.value().split(',').map((o) => o.trim()).filter(Boolean);
  if (allowed.includes(origin)) return true;
  return emulated && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

/** At most RATE_LIMIT.max inquiries an hour from one address. Only a hash of the address is stored. */
export async function withinRateLimit(ip: string, scope = 'praxis'): Promise<boolean> {
  const key = createHash('sha256').update(`${scope}:${ip}`).digest('hex').slice(0, 40);
  const ref = firestore().collection('rateLimits').doc(key);
  return firestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const now = Date.now();
    const d = snap.data() as { count: number; windowStart: number } | undefined;
    if (!d || now - d.windowStart > RATE_LIMIT.windowMs) {
      tx.set(ref, { count: 1, windowStart: now, expiresAt: new Date(now + RATE_LIMIT.windowMs) });
      return true;
    }
    if (d.count >= RATE_LIMIT.max) return false;
    tx.update(ref, { count: d.count + 1 });
    return true;
  });
}
