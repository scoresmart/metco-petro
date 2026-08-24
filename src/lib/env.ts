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
    // Vercel stores newlines as the two-character sequence \n, so restore them.
    return req('GOOGLE_PRIVATE_KEY').replace(/\n/g, '\n');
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
