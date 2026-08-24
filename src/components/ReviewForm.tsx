'use client';

import { useMemo, useState } from 'react';
import { COLUMNS, type ColumnSpec } from '@/lib/columns';
import { LOW_CONFIDENCE, type ExtractResult } from '@/lib/types';
import { Check, Spinner } from './Icons';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = /^\d+(\.\d{1,2})?$/;

/** A soft warning shown under a field — never blocks saving. */
function formatWarning(col: ColumnSpec, value: string): string | null {
  const v = value.trim();
  if (v === '') return null;
  if (col.kind === 'date' && !ISO_DATE.test(v)) return 'Expected YYYY-MM-DD.';
  if (col.kind === 'money' && !MONEY.test(v)) return 'Expected digits only, e.g. 1875.00';
  return null;
}

function confidenceChip(conf: number, filled: boolean) {
  if (!filled) return { cls: 'bg-ink-800 text-ink-400', label: 'not on receipt' };
  if (conf >= 90) return { cls: 'bg-emerald-500/12 text-emerald-300', label: `${conf}%` };
  if (conf >= LOW_CONFIDENCE) return { cls: 'bg-ink-800 text-ink-300', label: `${conf}%` };
  return { cls: 'bg-amber-500/15 text-amber-300', label: `${conf}% — check` };
}

export function ReviewForm({
  result,
  values,
  onChange,
  onSave,
  saving,
}: {
  result: ExtractResult;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  onSave: () => void;
  saving: boolean;
}) {
  const [showRaw, setShowRaw] = useState(false);

  const uncertain = useMemo(
    () =>
      COLUMNS.filter((c) => {
        const f = result.fields[c.key];
        return f && f.value !== '' && f.confidence < LOW_CONFIDENCE;
      }).map((c) => c.header),
    [result],
  );

  const allEmpty = COLUMNS.every((c) => (values[c.key] ?? '').trim() === '');

  return (
    <div className="space-y-5">
      <div>
        <h3 className="mb-3 text-[15px] font-semibold text-white">Row to be saved</h3>

        {/* Dense flow so a full-width field (Description) never leaves a hole
            beside the short field above it, whatever the column list becomes. */}
        <div className="grid gap-4 sm:grid-cols-2 sm:[grid-auto-flow:dense]">
          {COLUMNS.map((col) => {
            const f = result.fields[col.key] ?? { value: '', confidence: 0, note: '' };
            const current = values[col.key] ?? '';
            const edited = current !== f.value;
            const chip = confidenceChip(f.confidence, f.value !== '');
            const warning = formatWarning(col, current);
            const wide = col.kind === 'long';

            return (
              <div key={col.key} className={wide ? 'sm:col-span-2' : undefined}>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="label" htmlFor={`f-${col.key}`}>
                    {col.header}
                  </label>
                  <span className={`chip ${edited ? 'bg-flame-500/15 text-flame-400' : chip.cls}`}>
                    {edited ? 'edited' : chip.label}
                  </span>
                </div>

                {wide ? (
                  <textarea
                    id={`f-${col.key}`}
                    className="field min-h-[76px] resize-y"
                    value={current}
                    onChange={(e) => onChange(col.key, e.target.value)}
                  />
                ) : (
                  <input
                    id={`f-${col.key}`}
                    className={`field ${col.kind === 'money' || col.kind === 'date' ? 'font-mono' : ''}`}
                    inputMode={col.kind === 'money' ? 'decimal' : undefined}
                    placeholder={
                      col.kind === 'date' ? 'YYYY-MM-DD' : col.kind === 'money' ? '0.00' : ''
                    }
                    value={current}
                    onChange={(e) => onChange(col.key, e.target.value)}
                  />
                )}

                {warning && <p className="mt-1.5 text-[12px] text-amber-300/85">{warning}</p>}
                {!warning && !edited && f.note && (
                  <p className="mt-1.5 text-[12px] leading-relaxed text-amber-300/85">{f.note}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {uncertain.length > 0 && (
        <p className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-2.5 text-[13px] leading-relaxed text-amber-200/90">
          Compare {uncertain.length === 1 ? 'this field' : 'these fields'} against the receipt before
          saving: <span className="font-semibold">{uncertain.join(', ')}</span>.
        </p>
      )}

      <div>
        <button
          type="button"
          onClick={() => setShowRaw((v) => !v)}
          className="text-[13px] font-medium text-ink-400 underline decoration-ink-700 underline-offset-4 hover:text-white"
        >
          {showRaw ? 'Hide' : 'Show'} everything the OCR read
        </button>
        {showRaw && (
          <pre className="mt-2.5 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-ink-800 bg-ink-950/80 p-3.5 font-mono text-[12px] leading-relaxed text-ink-300">
            {result.rawText || 'No text was found in this file.'}
          </pre>
        )}
      </div>

      <button className="btn-primary w-full" onClick={onSave} disabled={saving || allEmpty}>
        {saving ? <Spinner /> : <Check />}
        {saving ? 'Saving to the sheet' : 'Save row to Google Sheet'}
      </button>
    </div>
  );
}
