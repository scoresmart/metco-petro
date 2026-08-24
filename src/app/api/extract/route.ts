import { NextRequest } from 'next/server';
import { guard, json, safeError } from '@/lib/guard';
import { MAX_IMAGE_BYTES } from '@/lib/env';
import { extractReceipt, isAcceptedType } from '@/lib/extract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60; // vision + reasoning on a dense receipt takes a while

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export async function POST(req: NextRequest) {
  // This is the route that costs money, so it gets the tightest limit.
  const blocked = guard(req, { limit: 20, windowMs: 60_000, scope: 'extract' });
  if (blocked) return blocked.response;

  let body: { base64?: unknown; mediaType?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Malformed request.' }, 400);
  }

  const mediaType = typeof body.mediaType === 'string' ? body.mediaType : '';
  const base64 = typeof body.base64 === 'string' ? body.base64 : '';

  if (!isAcceptedType(mediaType)) {
    return json({ error: 'Unsupported file type. Use JPG, PNG, WEBP, GIF or PDF.' }, 415);
  }
  if (!base64 || !BASE64.test(base64)) {
    return json({ error: 'No usable file data was received.' }, 400);
  }

  // base64 inflates by 4/3; check the decoded size before spending anything.
  const decodedBytes = Math.floor((base64.length * 3) / 4);
  if (decodedBytes > MAX_IMAGE_BYTES) {
    return json(
      {
        error:
          'That file is too large. Keep it under 3 MB — the app normally shrinks photos for you.',
      },
      413,
    );
  }

  try {
    return json(await extractReceipt({ base64, mediaType }));
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (msg.startsWith('The model declined')) return json({ error: msg }, 422);
    if (/rate limit|429/i.test(msg)) {
      return json({ error: 'The OCR service is busy. Try again in a moment.' }, 503);
    }
    console.error('extract failed:', e);
    return json({ error: safeError(e, 'Could not read that receipt. Try again.') }, 500);
  }
}
