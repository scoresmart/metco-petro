import { JWT } from 'google-auth-library';
import { env } from './env';
import { COLUMNS, HEADERS } from './columns';

const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];
const API = 'https://sheets.googleapis.com/v4/spreadsheets';

let cachedClient: JWT | null = null;

function client(): JWT {
  if (!cachedClient) {
    cachedClient = new JWT({
      email: env.googleEmail,
      key: env.googleKey,
      scopes: SCOPES,
    });
  }
  return cachedClient;
}

async function authHeader(): Promise<string> {
  try {
    const { token } = await client().getAccessToken();
    if (!token) throw new Error('no token');
    return `Bearer ${token}`;
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    // By far the most common deployment mistake: the private key arrives
    // mangled, so OpenSSL cannot parse it. Say exactly that.
    if (/DECODER|unsupported|PEM|asn1|no start line/i.test(msg)) {
      throw new SheetsError(
        0,
        'GOOGLE_PRIVATE_KEY could not be read. Paste the whole key from the service account JSON, including the BEGIN and END lines, with its line breaks intact.',
      );
    }
    if (/invalid_grant|unauthorized_client|invalid_client/i.test(msg)) {
      throw new SheetsError(
        0,
        'Google rejected the service account credentials. Check GOOGLE_SERVICE_ACCOUNT_EMAIL matches the key, and that the Google Sheets API is enabled on that project.',
      );
    }
    throw new SheetsError(0, 'Could not authenticate with Google. Check the service account settings.');
  }
}

/** A1 ranges need the tab name quoted, and inner quotes doubled. */
function quoteTab(tab: string): string {
  return `'${tab.replace(/'/g, "''")}'`;
}

export class SheetsError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'SheetsError';
  }

  /** Google's wording, turned into something an operator can act on. */
  get hint(): string {
    if (this.status === 403) {
      return `The sheet is not shared with the service account. Open the sheet, click Share, and give Editor access to ${process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? 'the service account email'}.`;
    }
    if (this.status === 404) {
      return 'GOOGLE_SHEET_ID does not match any spreadsheet. Check the long id in the sheet URL.';
    }
    if (this.status === 400 && /Unable to parse range/i.test(this.message)) {
      return `The tab "${process.env.GOOGLE_SHEET_TAB ?? 'Sheet1'}" does not exist in that spreadsheet. Check GOOGLE_SHEET_TAB — the name is case-sensitive.`;
    }
    return this.message;
  }
}

async function callSheets(path: string, init?: RequestInit) {
  const res = await fetch(`${API}/${env.sheetId}${path}`, {
    ...init,
    headers: {
      Authorization: await authHeader(),
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    const body = await res.text();
    let detail = body.slice(0, 400);
    try {
      detail = JSON.parse(body)?.error?.message ?? detail;
    } catch {
      /* keep the raw snippet */
    }
    throw new SheetsError(res.status, detail);
  }
  return res.json();
}

async function readHeaderRow(): Promise<string[]> {
  const range = `${quoteTab(env.sheetTab)}!1:1`;
  const data = await callSheets(`/values/${encodeURIComponent(range)}?majorDimension=ROWS`);
  const row: string[] = data?.values?.[0] ?? [];
  return row.map((c) => String(c ?? '').trim());
}

export type SheetStatus = {
  /** True when this call created the header row. */
  wroteHeaders: boolean;
  /** Set when row 1 exists but does not match the columns in code. */
  mismatch: string | null;
};

/**
 * Makes the sheet usable without any manual setup: a blank sheet gets its
 * header row written here. If row 1 already exists but differs from the
 * columns in code, we do not touch it — we report it, because silently
 * rewriting somebody's headings would be the wrong call.
 */
export async function ensureHeaders(): Promise<SheetStatus> {
  const existing = await readHeaderRow();
  const filled = existing.filter((c) => c.length > 0);

  if (filled.length === 0) {
    const range = `${quoteTab(env.sheetTab)}!A1`;
    await callSheets(
      `/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
      { method: 'PUT', body: JSON.stringify({ values: [HEADERS] }) },
    );
    return { wroteHeaders: true, mismatch: null };
  }

  const same =
    existing.length >= HEADERS.length &&
    HEADERS.every((h, i) => existing[i]?.toLowerCase() === h.toLowerCase());

  return {
    wroteHeaders: false,
    mismatch: same
      ? null
      : `Row 1 of the sheet reads "${filled.join(' | ')}", but the app writes columns in the order "${HEADERS.join(' | ')}". Rows will still be appended in the app's order — line row 1 up with it to avoid confusion.`,
  };
}

/** Append one row. `values` is keyed by ColumnSpec.key; order comes from code. */
export async function appendRow(
  values: Record<string, string>,
): Promise<{ updatedRange: string }> {
  const row = COLUMNS.map((c) => values[c.key] ?? '');
  const range = `${quoteTab(env.sheetTab)}!A1`;
  const qs = 'valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS';
  const data = await callSheets(`/values/${encodeURIComponent(range)}:append?${qs}`, {
    method: 'POST',
    body: JSON.stringify({ values: [row] }),
  });
  return { updatedRange: data?.updates?.updatedRange ?? '' };
}
