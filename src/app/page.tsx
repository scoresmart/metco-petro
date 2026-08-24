'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessGate } from '@/components/AccessGate';
import { Dropzone } from '@/components/Dropzone';
import { QualityBanner } from '@/components/QualityBanner';
import { ReviewForm } from '@/components/ReviewForm';
import { Alert, Camera, Check, Lock, Sheet, Spinner } from '@/components/Icons';
import { ApiError, clearCode, loadCode, post, saveCode } from '@/lib/api';
import { COLUMNS } from '@/lib/columns';
import { BLUR_FLOOR, PrepareError, prepareFile, type Prepared } from '@/lib/image';
import type { ExtractResult } from '@/lib/types';

type Stage = 'locked' | 'idle' | 'preparing' | 'reading' | 'blurred' | 'review' | 'saved';

type Session = {
  sheetUrl: string | null;
  wroteHeaders: boolean;
  mismatch: string | null;
};

const emptyValues = () => Object.fromEntries(COLUMNS.map((c) => [c.key, '']));

export default function Page() {
  const [stage, setStage] = useState<Stage>('locked');
  const [code, setCode] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [gateError, setGateError] = useState<string | null>(null);
  const [gateBusy, setGateBusy] = useState(false);

  const [file, setFile] = useState<Prepared | null>(null);
  const [result, setResult] = useState<ExtractResult | null>(null);
  const [values, setValues] = useState<Record<string, string>>(emptyValues);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedRange, setSavedRange] = useState('');
  const [overrode, setOverrode] = useState(false);

  // Object URLs must be revoked or the browser holds every photo in memory.
  const previewRef = useRef<string | null>(null);
  useEffect(() => {
    previewRef.current = file?.previewUrl ?? null;
  }, [file]);
  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  const unlock = useCallback(async (candidate: string) => {
    setGateBusy(true);
    setGateError(null);
    try {
      const s = await post<Session>('/api/session', {}, candidate);
      saveCode(candidate);
      setCode(candidate);
      setSession(s);
      setStage('idle');
    } catch (e) {
      setGateError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setGateBusy(false);
    }
  }, []);

  // Try the remembered code once on load.
  useEffect(() => {
    const saved = loadCode();
    if (saved) void unlock(saved);
  }, [unlock]);

  function reset() {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
    setFile(null);
    setResult(null);
    setValues(emptyValues());
    setError(null);
    setSavedRange('');
    setOverrode(false);
  }

  function lock() {
    clearCode();
    setCode('');
    setSession(null);
    reset();
    setStage('locked');
  }

  function startOver() {
    reset();
    setStage('idle');
  }

  async function read(prepared: Prepared) {
    setStage('reading');
    setError(null);
    try {
      const r = await post<ExtractResult>(
        '/api/extract',
        { base64: prepared.base64, mediaType: prepared.mediaType },
        code,
      );
      setResult(r);
      setValues(Object.fromEntries(COLUMNS.map((c) => [c.key, r.fields[c.key]?.value ?? ''])));
      setStage('review');
    } catch (e) {
      if (e instanceof ApiError && e.isAuth) return lock();
      setError(e instanceof Error ? e.message : 'Could not read that receipt.');
      setStage('idle');
    }
  }

  async function onFile(picked: File) {
    reset();
    setStage('preparing');
    try {
      const prepared = await prepareFile(picked);
      setFile(prepared);
      previewRef.current = prepared.previewUrl;
      // Cheap local focus check first — no point paying for an OCR pass on a
      // photo that is visibly out of focus.
      if (prepared.sharpness !== null && prepared.sharpness < BLUR_FLOOR) {
        setStage('blurred');
        return;
      }
      await read(prepared);
    } catch (e) {
      setError(
        e instanceof PrepareError ? e.message : 'Could not open that file. Try a different one.',
      );
      setStage('idle');
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const r = await post<{ updatedRange: string }>('/api/append', { values }, code);
      setSavedRange(r.updatedRange);
      setStage('saved');
    } catch (e) {
      if (e instanceof ApiError && e.isAuth) return lock();
      setError(e instanceof Error ? e.message : 'Could not save the row.');
    } finally {
      setSaving(false);
    }
  }

  const mustReupload = result?.quality.verdict === 'reupload' && !overrode;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-4 pb-16 pt-6 sm:px-6">
      <Header onLock={session ? lock : undefined} />

      <div className="mt-7 flex-1">
        {stage === 'locked' && <AccessGate onUnlock={unlock} error={gateError} busy={gateBusy} />}

        {stage !== 'locked' && (
          <div className="panel p-5 sm:p-7">
            {/* Setup notices belong on the empty screen, not hovering over
                every later step of the session. */}
            {stage === 'idle' && session?.wroteHeaders && (
              <Notice tone="ok">
                The sheet was blank, so the column headings were written for you.
              </Notice>
            )}
            {stage === 'idle' && session?.mismatch && <Notice tone="warn">{session.mismatch}</Notice>}

            {error && (
              <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/[0.07] px-3.5 py-3">
                <Alert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <p className="text-[13px] leading-relaxed text-red-200">{error}</p>
              </div>
            )}

            {stage === 'idle' && <Dropzone onFile={onFile} />}

            {(stage === 'preparing' || stage === 'reading') && (
              <Busy
                preview={file?.previewUrl ?? null}
                kind={file?.kind ?? 'image'}
                label={stage === 'preparing' ? 'Preparing the image' : 'Reading the receipt'}
                sub={
                  stage === 'preparing'
                    ? 'Shrinking it on your device and checking focus.'
                    : 'Transcribing every line, then checking whether the numbers can be trusted.'
                }
              />
            )}

            {stage === 'blurred' && file && (
              <BlurStop
                preview={file.previewUrl}
                sharpness={file.sharpness ?? 0}
                onRetake={startOver}
                onAnyway={() => void read(file)}
              />
            )}

            {stage === 'review' && result && (
              <div className="space-y-6">
                <Preview file={file} />
                <QualityBanner quality={result.quality} />

                {!result.isReceipt && (
                  <p className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-2.5 text-[13px] text-amber-200/90">
                    This does not look like a receipt or invoice. Check you picked the right file.
                  </p>
                )}

                {mustReupload ? (
                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    <button className="btn-primary flex-1" onClick={startOver}>
                      <Camera />
                      Photograph it again
                    </button>
                    <button className="btn-ghost flex-1" onClick={() => setOverrode(true)}>
                      Enter it by hand instead
                    </button>
                  </div>
                ) : (
                  <ReviewForm
                    result={result}
                    values={values}
                    onChange={(key, v) => setValues((prev) => ({ ...prev, [key]: v }))}
                    onSave={save}
                    saving={saving}
                  />
                )}
              </div>
            )}

            {stage === 'saved' && (
              <Saved range={savedRange} url={session?.sheetUrl ?? null} onNext={startOver} />
            )}
          </div>
        )}
      </div>

      <footer className="mt-8 text-center text-[11px] leading-relaxed text-ink-600">
        {COLUMNS.map((c) => c.header).join(' · ')}
      </footer>
    </main>
  );
}

function Header({ onLock }: { onLock?: () => void }) {
  return (
    <header className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-flame-500 text-[15px] font-black tracking-tight text-ink-950">
          M
        </span>
        <div className="leading-tight">
          <h1 className="text-[15px] font-bold tracking-tight text-white">METCO Petroleum</h1>
          <p className="text-[12px] text-ink-400">Receipt log</p>
        </div>
      </div>

      {onLock && (
        <button
          onClick={onLock}
          title="Forget the access code on this device"
          className="grid h-9 w-9 place-items-center rounded-lg border border-ink-800 text-ink-400 transition hover:border-ink-700 hover:text-white"
        >
          <Lock />
        </button>
      )}
    </header>
  );
}

function Notice({ tone, children }: { tone: 'ok' | 'warn'; children: React.ReactNode }) {
  const cls =
    tone === 'ok'
      ? 'border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-200/90'
      : 'border-amber-500/25 bg-amber-500/[0.06] text-amber-200/90';
  return (
    <p className={`mb-5 rounded-lg border px-3.5 py-2.5 text-[13px] leading-relaxed ${cls}`}>
      {children}
    </p>
  );
}

function Busy({
  preview,
  kind,
  label,
  sub,
}: {
  preview: string | null;
  kind: 'image' | 'pdf';
  label: string;
  sub: string;
}) {
  return (
    <div className="flex flex-col items-center gap-5 py-8">
      {preview && kind === 'image' ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt=""
          className="max-h-56 rounded-xl border border-ink-800 object-contain opacity-70"
        />
      ) : (
        <div className="grid h-20 w-20 place-items-center rounded-xl border border-ink-800 bg-ink-950 text-[11px] font-semibold tracking-widest text-ink-600">
          PDF
        </div>
      )}
      <div className="flex items-center gap-2.5 text-flame-400">
        <Spinner className="h-4.5 w-4.5" />
        <span className="text-sm font-semibold">{label}</span>
      </div>
      <p className="max-w-sm text-center text-[13px] leading-relaxed text-ink-400">{sub}</p>
    </div>
  );
}

function BlurStop({
  preview,
  sharpness,
  onRetake,
  onAnyway,
}: {
  preview: string;
  sharpness: number;
  onRetake: () => void;
  onAnyway: () => void;
}) {
  return (
    <div className="space-y-5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={preview}
        alt="The receipt you uploaded"
        className="mx-auto max-h-64 rounded-xl border border-ink-800 object-contain"
      />
      <div className="rounded-xl border border-red-500/35 bg-red-500/[0.08] p-4">
        <div className="flex items-start gap-3">
          <Alert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <div>
            <p className="text-sm font-semibold text-red-300">This photo is out of focus</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-300">
              Focus score {Math.round(sharpness)} — anything under {BLUR_FLOOR} is too soft to read
              digits from reliably. Rest the receipt flat, hold still, and let the camera focus
              before you shoot.
            </p>
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <button className="btn-primary flex-1" onClick={onRetake}>
          <Camera />
          Upload a better photo
        </button>
        <button className="btn-ghost flex-1" onClick={onAnyway}>
          Read it anyway
        </button>
      </div>
    </div>
  );
}

function Preview({ file }: { file: Prepared | null }) {
  if (!file) return null;
  if (file.kind === 'pdf') {
    return <p className="text-[13px] text-ink-400">PDF · {(file.bytes / 1024).toFixed(0)} KB</p>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={file.previewUrl}
      alt="The receipt you uploaded"
      className="mx-auto max-h-56 rounded-xl border border-ink-800 object-contain"
    />
  );
}

function Saved({ range, url, onNext }: { range: string; url: string | null; onNext: () => void }) {
  return (
    <div className="flex flex-col items-center gap-5 py-8 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-emerald-500/12 text-emerald-400">
        <Check className="h-6 w-6" />
      </span>
      <div>
        <h3 className="text-[17px] font-semibold text-white">Row saved</h3>
        <p className="mt-1.5 text-[13px] text-ink-400">
          {range ? `Written to ${range}.` : 'Appended to the sheet.'}
        </p>
      </div>
      <div className="flex w-full max-w-xs flex-col gap-2.5">
        <button className="btn-primary" onClick={onNext}>
          <Camera />
          Next receipt
        </button>
        {url && (
          <a className="btn-ghost" href={url} target="_blank" rel="noreferrer noopener">
            <Sheet />
            Open the sheet
          </a>
        )}
      </div>
    </div>
  );
}
