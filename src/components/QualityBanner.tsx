'use client';

import type { Quality } from '@/lib/types';
import { Alert, Check } from './Icons';

const TONE = {
  good: {
    wrap: 'border-emerald-500/25 bg-emerald-500/[0.07]',
    text: 'text-emerald-300',
    title: 'Clear scan',
  },
  usable: {
    wrap: 'border-amber-500/30 bg-amber-500/[0.07]',
    text: 'text-amber-300',
    title: 'Readable, but check the flagged fields',
  },
  reupload: {
    wrap: 'border-red-500/35 bg-red-500/[0.08]',
    text: 'text-red-300',
    title: 'Too unclear to trust',
  },
} as const;

export function QualityBanner({ quality }: { quality: Quality }) {
  const tone = TONE[quality.verdict];
  const Icon = quality.verdict === 'good' ? Check : Alert;

  return (
    <div className={`rounded-xl border p-4 ${tone.wrap}`}>
      <div className="flex items-start gap-3">
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone.text}`} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className={`text-sm font-semibold ${tone.text}`}>{tone.title}</p>
            <span className="text-[11px] font-medium uppercase tracking-wider text-ink-400">
              legibility {quality.score}/100
            </span>
          </div>

          {quality.issues.length > 0 && (
            <ul className="mt-2 space-y-1">
              {quality.issues.map((issue, i) => (
                <li key={i} className="flex gap-2 text-[13px] leading-relaxed text-ink-300">
                  <span className="text-ink-600">—</span>
                  <span>{issue}</span>
                </li>
              ))}
            </ul>
          )}

          {quality.advice && (
            <p className="mt-2.5 text-[13px] font-medium leading-relaxed text-white">
              {quality.advice}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
