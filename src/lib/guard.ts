import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { env } from './env';
import { check, consume, forget, record } from './ratelimit';

export const ACCESS_HEADER = 'x-metco-access';

/** How many wrong codes from one IP before that IP is frozen out. */
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60_000;

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) {
    // timingSafeEqual throws on a length mismatch, so burn an equivalent
    // comparison instead — the wrong-length path must not be measurably faster.
    timingSafeEqual(ab, ab);
    return false;
  }
  return timingSafeEqual(ab, bb);
}

export function clientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return req.headers.get('x-real-ip') ?? 'unknown';
}

export type GuardFailure = { response: NextResponse };

/**
 * Every API route calls this first. Order matters: the checks that cost
 * nothing and leak nothing come before anything that costs money.
 */
export function guard(
  req: NextRequest,
  opts: { limit: number; windowMs: number; scope: string },
): GuardFailure | null {
  // 1. Same-origin only, when configured. Blocks another website from
  //    scripting this API in a visitor's browser.
  const allowed = env.allowedOrigins;
  const origin = req.headers.get('origin');
  if (allowed.length > 0 && origin && !allowed.includes(origin)) {
    return { response: json({ error: 'Origin not allowed.' }, 403) };
  }

  const ip = clientIp(req);
  const failKey = `fail:${ip}`;

  // 2. Is this IP already frozen for guessing? Read-only — a legitimate
  //    caller's successful requests must never advance this counter.
  const frozen = check(failKey, MAX_FAILURES);
  if (!frozen.ok) {
    return {
      response: json(
        { error: 'Too many incorrect codes from this network. Try again later.' },
        429,
        { 'Retry-After': String(frozen.retryAfter) },
      ),
    };
  }

  // 3. The access code itself.
  let expected: string;
  try {
    expected = env.accessCode;
  } catch (e) {
    return { response: json({ error: (e as Error).message }, 500) };
  }

  const supplied = req.headers.get(ACCESS_HEADER) ?? '';
  if (!supplied || !safeEqual(supplied, expected)) {
    record(failKey, FAILURE_WINDOW_MS);
    return { response: json({ error: 'Invalid access code.' }, 401) };
  }

  // A correct code proves this caller is not guessing.
  forget(failKey);

  // 4. Per-route throughput cap for an authenticated caller. This is the
  //    ceiling that limits damage if the code ever leaks.
  const usage = consume(`${opts.scope}:${ip}`, opts.limit, opts.windowMs);
  if (!usage.ok) {
    return {
      response: json({ error: `Rate limit reached. Try again in ${usage.retryAfter}s.` }, 429, {
        'Retry-After': String(usage.retryAfter),
      }),
    };
  }

  return null;
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

/** Never let an internal message (which may name env vars or key material)
 *  reach the browser verbatim unless we wrote it ourselves. */
export function safeError(e: unknown, fallback: string): string {
  const msg = e instanceof Error ? e.message : '';
  if (msg.startsWith('Missing required environment variable')) return msg;
  if (msg.startsWith('APP_ACCESS_CODE')) return msg;
  return fallback;
}
