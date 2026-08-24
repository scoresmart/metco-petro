'use client';

/**
 * Thin fetch wrapper. The access code lives in localStorage and is attached as
 * a header on every call — it never appears in a URL, so it cannot end up in
 * browser history, a bookmark, or a server access log.
 */

export const CODE_KEY = 'metco.access';

export function loadCode(): string {
  try {
    return localStorage.getItem(CODE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveCode(code: string) {
  try {
    localStorage.setItem(CODE_KEY, code);
  } catch {
    /* private mode — the session still works, it just won't be remembered */
  }
}

export function clearCode() {
  try {
    localStorage.removeItem(CODE_KEY);
  } catch {
    /* nothing to do */
  }
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  get isAuth() {
    return this.status === 401;
  }
}

export async function post<T>(path: string, body: unknown, code: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-metco-access': code },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'No connection. Check your network and try again.');
  }

  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new ApiError(res.status, data.error ?? `Request failed (${res.status}).`);
  }
  return data as T;
}
