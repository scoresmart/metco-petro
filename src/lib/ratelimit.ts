/**
 * Best-effort in-memory sliding-window counters.
 *
 * On Vercel each serverless instance keeps its own copy, so this bounds abuse
 * per instance rather than globally. It is deliberately paired with the access
 * code: the code is the real gate, this is the blast-radius cap that stops a
 * leaked code from being used to burn the Anthropic budget.
 * Swap in Upstash Redis if you ever need a hard global ceiling.
 */

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

// Keep the map from growing without bound on a long-lived warm instance.
function sweep(now: number) {
  if (buckets.size < 5000) return;
  for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
}

function live(key: string, now: number): Bucket | null {
  const b = buckets.get(key);
  return b && b.resetAt > now ? b : null;
}

export type RateVerdict = { ok: true } | { ok: false; retryAfter: number };

/** Count this call against the window and say whether it is allowed. */
export function consume(key: string, limit: number, windowMs: number): RateVerdict {
  const now = Date.now();
  sweep(now);
  const b = live(key, now);
  if (!b) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }
  if (b.count >= limit) return { ok: false, retryAfter: Math.ceil((b.resetAt - now) / 1000) };
  b.count += 1;
  return { ok: true };
}

/** Read the window without counting against it. */
export function check(key: string, limit: number): RateVerdict {
  const now = Date.now();
  const b = live(key, now);
  if (!b || b.count < limit) return { ok: true };
  return { ok: false, retryAfter: Math.ceil((b.resetAt - now) / 1000) };
}

/** Count one failure. Used for the wrong-code counter, which must not be
 *  advanced by the successful calls of somebody doing legitimate work. */
export function record(key: string, windowMs: number): void {
  const now = Date.now();
  sweep(now);
  const b = live(key, now);
  if (b) b.count += 1;
  else buckets.set(key, { count: 1, resetAt: now + windowMs });
}

/** Clear a counter. A correct code proves the caller is not a guesser. */
export function forget(key: string): void {
  buckets.delete(key);
}
