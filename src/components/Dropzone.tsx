'use client';

import { useRef, useState } from 'react';
import { Camera, Upload } from './Icons';

export function Dropzone({
  onFile,
  disabled,
}: {
  onFile: (file: File) => void;
  disabled?: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  function handle(list: FileList | null) {
    const f = list?.[0];
    if (f) onFile(f);
  }

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-disabled={disabled}
        onClick={() => !disabled && fileInput.current?.click()}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            fileInput.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!disabled) handle(e.dataTransfer.files);
        }}
        className={`grid cursor-pointer place-items-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition
          ${over ? 'border-flame-500 bg-flame-500/[0.07]' : 'border-ink-700 hover:border-ink-600 hover:bg-white/[0.02]'}
          ${disabled ? 'pointer-events-none opacity-50' : ''}`}
      >
        <span className="mb-4 grid h-12 w-12 place-items-center rounded-xl bg-flame-500/12 text-flame-400">
          <Camera className="h-6 w-6" />
        </span>
        <p className="text-[15px] font-semibold text-white">Drop a receipt, or tap to choose</p>
        <p className="mt-1.5 text-[13px] text-ink-400">
          JPG · PNG · WEBP · GIF · PDF — photos are shrunk on your device before upload
        </p>
      </div>

      <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
        <button
          type="button"
          className="btn-primary flex-1"
          disabled={disabled}
          onClick={() => cameraInput.current?.click()}
        >
          <Camera />
          Take a photo
        </button>
        <button
          type="button"
          className="btn-ghost flex-1"
          disabled={disabled}
          onClick={() => fileInput.current?.click()}
        >
          <Upload />
          Choose a file
        </button>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => {
          handle(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          handle(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
