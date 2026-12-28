import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Simple limit per address: enough to stop a script from filling the whole calendar. */
export function rateLimiter({ max, windowMs, now = Date.now }) {
  const hits = new Map();
  return (key) => {
    const time = now();
    const recent = (hits.get(key) ?? []).filter((t) => time - t < windowMs);
    if (recent.length >= max) { hits.set(key, recent); return false; }
    recent.push(time);
    hits.set(key, recent);
    if (hits.size > 5000) for (const [k, list] of hits) if (time - list.at(-1) > windowMs) hits.delete(k);
    return true;
  };
}

const digest = (value) => createHash('sha256').update(String(value)).digest();
export const sameText = (a, b) => timingSafeEqual(digest(a), digest(b));

/** Signed cookie for the admin page. The secret is new on every start, so a restart signs everyone out. */
export function createSessions(secret = randomBytes(32), lifeMs = 12 * 60 * 60 * 1000) {
  const sign = (value) => createHmac('sha256', secret).update(value).digest('hex');
  return {
    issue(now = Date.now()) {
      const until = String(now + lifeMs);
      return `${until}.${sign(until)}`;
    },
    check(token, now = Date.now()) {
      const [until, signature] = String(token ?? '').split('.');
      return Boolean(until && signature) && sameText(signature, sign(until)) && Number(until) > now;
    },
  };
}
