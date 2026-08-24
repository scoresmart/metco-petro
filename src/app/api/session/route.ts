import { NextRequest } from 'next/server';
import { guard, json, safeError } from '@/lib/guard';
import { ensureHeaders, SheetsError } from '@/lib/sheets';
import { COLUMNS } from '@/lib/columns';
import { env } from '@/lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Called on unlock. Validates the access code, proves the sheet is reachable,
 * and writes the header row if the sheet is still blank — so a bad Google
 * setup shows up here, not halfway through someone's first receipt.
 */
export async function POST(req: NextRequest) {
  const blocked = guard(req, { limit: 60, windowMs: 60_000, scope: 'session' });
  if (blocked) return blocked.response;

  const columns = COLUMNS.map(({ header, key, kind }) => ({ header, key, kind }));

  try {
    const status = await ensureHeaders();
    return json({ columns, sheetUrl: env.sheetUrl, ...status });
  } catch (e) {
    if (e instanceof SheetsError) return json({ error: e.hint }, 502);
    return json({ error: safeError(e, 'Could not reach the spreadsheet.') }, 500);
  }
}
