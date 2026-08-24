/**
 * Central env access. Every secret is read here and nowhere else, so it is
 * obvious at a glance that none of them can leak into a client bundle.
 * Nothing in this file may be imported from a "use client" module.
 */

function req(name: string): string {
  const v = process.env[name];
  if (!v || !v.trim()) {
    throw new Error(
      `Missing required environment variable: ${name}. Set it in Vercel > Project > Settings > Environment Variables.`,
    );
  }
  return v.trim();
}

function opt(name: string, fallback: string): string {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : fallback;
}

/**
 * Copying a private key out of a JSON file and into a dashboard field goes
 * wrong in a handful of predictable ways. Rather than make the operator debug
 * OpenSSL, accept every reasonable paste:
 *   - the whole service account JSON file
 *   - the key wrapped in the quotes it had in the JSON
 *   - literal \n escapes instead of real newlines
 *   - Windows line endings, or a missing trailing newline
 */
function normaliseKey(raw: string): string {
  let key = raw.trim();

  // The entire JSON file was pasted in.
  if (key.startsWith('{')) {
    try {
      const parsed = JSON.parse(key) as { private_key?: string };
      if (parsed.private_key) key = parsed.private_key.trim();
    } catch {
      /* not valid JSON — fall through and treat it as a raw key */
    }
  }

  // Surrounding quotes carried over from the JSON value.
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1);
  }

  key = key
    .replace(/\\n/g, '\n') // literal backslash-n escapes
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  // OpenSSL wants the PEM to end with a newline.
  return key + '\n';
}

export const env = {
  get accessCode() {
    const code = req('APP_ACCESS_CODE');
    if (code.length < 8) {
      throw new Error('APP_ACCESS_CODE must be at least 8 characters.');
    }
    return code;
  },
  get anthropicKey() {
    return req('ANTHROPIC_API_KEY');
  },
  get model() {
    return opt('ANTHROPIC_MODEL', 'claude-opus-5');
  },
  /** Reasoning depth. Receipts carry money values, so default to the careful end. */
  get effort(): 'low' | 'medium' | 'high' {
    const v = opt('ANTHROPIC_EFFORT', 'high');
    return v === 'low' || v === 'medium' ? v : 'high';
  },
  get sheetId() {
    return req('GOOGLE_SHEET_ID');
  },
  get sheetTab() {
    return opt('GOOGLE_SHEET_TAB', 'Sheet1');
  },
  get googleEmail() {
    return req('GOOGLE_SERVICE_ACCOUNT_EMAIL');
  },
  get googleKey() {
    return normaliseKey(req('GOOGLE_PRIVATE_KEY'));
  },
  get allowedOrigins(): string[] {
    const raw = process.env.ALLOWED_ORIGINS;
    return raw ? raw.split(',').map((s) => s.trim()).filter(Boolean) : [];
  },
  /** Public link shown after a successful save. Optional. */
  get sheetUrl(): string | null {
    const id = process.env.GOOGLE_SHEET_ID;
    return id ? `https://docs.google.com/spreadsheets/d/${id.trim()}/edit` : null;
  },
};

/** Max decoded bytes accepted for one upload. Vercel caps request bodies at
 *  4.5 MB, and base64 inflates by ~33%, so keep the decoded image well under. */
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
