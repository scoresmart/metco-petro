import { NextRequest } from 'next/server';
import { guard, json, safeError } from '@/lib/guard';
import { appendRow, SheetsError } from '@/lib/sheets';
import { COLUMNS } from '@/lib/columns';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_CELL_CHARS = 2000;

export async function POST(req: NextRequest) {
  const blocked = guard(req, { limit: 40, windowMs: 60_000, scope: 'append' });
  if (blocked) return blocked.response;

  let body: { values?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Malformed request.' }, 400);
  }

  const incoming = body.values;
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
    return json({ error: 'No row data was received.' }, 400);
  }

  // Only the known columns are read, so nothing extra from the client can
  // reach the sheet.
  const values: Record<string, string> = {};
  for (const col of COLUMNS) {
    const raw = (incoming as Record<string, unknown>)[col.key];
    let cell = raw == null ? '' : String(raw).trim();
    if (cell.length > MAX_CELL_CHARS) cell = cell.slice(0, MAX_CELL_CHARS);
    // A leading =, +, - or @ makes Sheets treat the text as a formula, which is
    // both a data bug and a CSV-injection vector. Prefix-quote it as text.
    if (/^[=+\-@]/.test(cell)) cell = `'${cell}`;
    values[col.key] = cell;
  }

  if (Object.values(values).every((v) => v === '')) {
    return json({ error: 'Every field is empty — nothing to save.' }, 400);
  }

  try {
    const { updatedRange } = await appendRow(values);
    return json({ ok: true, updatedRange });
  } catch (e) {
    if (e instanceof SheetsError) return json({ error: e.hint }, 502);
    console.error('append failed:', e);
    return json({ error: safeError(e, 'Could not write to the spreadsheet.') }, 500);
  }
}
