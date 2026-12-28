'use client';

import { useState } from 'react';
import { Upload } from 'lucide-react';

/**
 * A file picker that looks the same in every browser and theme. The real
 * <input type="file"> stays in the page (visually hidden, still focusable and
 * labelled), so keyboard, screen readers and tests use it as before. Files can
 * also be dropped onto the box.
 */
export function Dropzone({ label, accept, title, busyTitle, hint, busy, onFile }: {
  label: string;
  accept: string;
  title: string;
  busyTitle: string;
  hint: string;
  busy: boolean;
  onFile: (file: File) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <label
      className={`dropzone${over ? ' over' : ''}${busy ? ' busy' : ''}`}
      onDragOver={(event) => { event.preventDefault(); if (!busy) setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const file = event.dataTransfer.files?.[0];
        if (file && !busy) onFile(file);
      }}
    >
      <input
        className="visually-hidden"
        type="file"
        accept={accept}
        disabled={busy}
        aria-label={label}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Clear the input so picking the same file again uploads it again.
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
      <span className="dropzone-icon" aria-hidden="true"><Upload size={20} strokeWidth={2.2} /></span>
      <span className="dropzone-title">{busy ? busyTitle : title}</span>
      <span className="dropzone-hint">{hint}</span>
      <span className="btn btn-secondary btn-sm" aria-hidden="true">Choose file</span>
    </label>
  );
}
