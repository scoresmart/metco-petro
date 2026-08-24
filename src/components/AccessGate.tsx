'use client';

import { useState } from 'react';
import { Lock, Spinner } from './Icons';

export function AccessGate({
  onUnlock,
  error,
  busy,
}: {
  onUnlock: (code: string) => void;
  error: string | null;
  busy: boolean;
}) {
  const [code, setCode] = useState('');

  return (
    <form
      className="panel mx-auto w-full max-w-sm p-7"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) onUnlock(code.trim());
      }}
    >
      <div className="mb-5 flex items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-lg bg-flame-500/12 text-flame-400">
          <Lock className="h-4.5 w-4.5" />
        </span>
        <div>
          <h2 className="text-[15px] font-semibold text-white">Access code</h2>
          <p className="text-xs text-ink-400">Asked once on this device.</p>
        </div>
      </div>

      <input
        className="field font-mono tracking-widest"
        type="password"
        inputMode="text"
        autoComplete="off"
        autoFocus
        placeholder="••••••••"
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />

      {error && (
        <p className="mt-3 text-[13px] leading-relaxed text-red-400">{error}</p>
      )}

      <button className="btn-primary mt-5 w-full" disabled={busy || !code.trim()}>
        {busy && <Spinner />}
        {busy ? 'Checking' : 'Unlock'}
      </button>
    </form>
  );
}
