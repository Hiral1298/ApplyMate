'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '../components/app-shell';
import { Dropzone } from '../components/dropzone';
import { PageHeader } from '../components/page-header';
import { readResumeText } from '../lib/read-resume';
import { apiFetch } from '../lib/api';


interface Resume {
  id: string;
  fileName: string;
  text: string;
  updatedAt: string;
}

export default function ResumePage() {
  const [resume, setResume] = useState<Resume | null>(null);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [upload, setUpload] = useState<{ state: 'idle' | 'busy' | 'ok' | 'error'; message: string }>({ state: 'idle', message: '' });

  useEffect(() => {
    void apiFetch(`/resume`, { cache: 'no-store' })
      .then(async (response) => (response.ok ? response.json().catch(() => null) : null))
      .then((value: Resume | null) => {
        setResume(value);
        setText(value?.text ?? '');
      })
      .catch(() => setUpload({ state: 'error', message: 'Backend is not reachable. Start the backend and reload this page.' }));
  }, []);

  async function uploadFile(file: File) {
    if (file.size > 5 * 1024 * 1024) {
      setUpload({ state: 'error', message: 'Resume must be 5 MB or smaller.' });
      return;
    }

    setUpload({ state: 'busy', message: `Reading ${file.name}…` });
    // Read here and send only the text (D-044); if this browser cannot read
    // the file (or it has no text layer), the server gets the file and tries.
    const read = await readResumeText(file);
    let response: Response;
    try {
      // Very long text (over 90,000 characters) goes as the file: the server's JSON limit is 100 KB.
      if (read && read.length <= 90_000) {
        response = await apiFetch(`/resume/read`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fileName: file.name, text: read }) });
      } else {
        const form = new FormData();
        form.append('file', file);
        setUpload({ state: 'busy', message: `Uploading ${file.name} and reading its text…` });
        response = await apiFetch(`/resume`, { method: 'POST', body: form });
      }
    } catch {
      setUpload({ state: 'error', message: 'Backend is not reachable. Start the backend and try again.' });
      return;
    }
    const value = await response.json().catch(() => ({}));
    if (!response.ok) {
      setUpload({ state: 'error', message: response.status === 413 ? 'Resume must be 5 MB or smaller.' : (value.message ?? `Upload failed (HTTP ${response.status}).`) });
      return;
    }
    setResume(value);
    setText(value.text ?? '');
    setUpload(value.warning ? { state: 'error', message: value.warning } : { state: 'ok', message: 'Resume uploaded and active.' });
    setStatus('');
  }

  async function saveText() {
    setStatus('Saving…');
    if (!text.trim()) {
      setStatus('Resume text cannot be empty.');
      return;
    }
    const response = await apiFetch(`/resume/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!response.ok) {
      setStatus('Could not save resume text');
      return;
    }
    const value = await response.json();
    setResume(value);
    setStatus('Saved.');
  }

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const updated = resume ? new Date(resume.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : null;

  return (
    <AppShell active="resume">
      <PageHeader
        eyebrow="For matching"
        title="Your resume"
        lede="ApplyMate scores every job against this text with local AI. Upload a PDF or DOCX, then fix anything the reader got wrong and save."
      />
      <div className="layout-split">
        <section className="card" aria-label="Resume text">
          <div className="card-head">
            <div>
              <h2 className="card-title">Resume text</h2>
              <p className="card-sub">This is what the AI reads. Edit it freely.</p>
            </div>
            <span className="badge">{words} words</span>
          </div>
          <label className="field">
            <span className="field-label">Extracted text</span>
            <textarea className="input" value={text} onChange={(event) => setText(event.target.value)} rows={24} />
          </label>
          <div className="card-foot">
            <button type="button" className="btn btn-primary" onClick={saveText}>Save text</button>
            <span role="status" className="field-hint">{status}</span>
          </div>
        </section>

        <aside className="stack side-first" aria-label="Upload">
          <section className="card">
            <h2 className="card-title">Upload a new file</h2>
            <p className="card-sub">The new file replaces the active resume.</p>
            <div className="mt-4">
              <Dropzone
                label="Resume file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                title="Drop a PDF or DOCX here"
                busyTitle="Uploading…"
                hint="Maximum 5 MB · one active resume"
                busy={upload.state === 'busy'}
                onFile={(file) => void uploadFile(file)}
              />
            </div>
            {upload.message && (
              <p className={`upload-message ${upload.state}`} role={upload.state === 'error' ? 'alert' : 'status'} data-testid="upload-message">
                {upload.state === 'busy' && <span className="spinner small" />}{upload.message}
              </p>
            )}
          </section>
          {resume && (
            <section className="card" aria-label="Active resume">
              <h2 className="card-title">Current file</h2>
              <p className="file-name mt-3">Active: {resume.fileName}</p>
              <p className="card-sub">Updated {updated} IST</p>
            </section>
          )}
        </aside>
      </div>
    </AppShell>
  );
}
