'use client';

import { useState } from 'react';
import { apiFetch, errorMessage } from '../../lib/api';

interface Draft { to: string; subject: string; body: string; blanks: string[]; generatedBy: 'ai' | 'rules'; warnings: string[] }

const words = (value: string) => value.split(/\s+/).filter(Boolean).length;
const MAX_WORDS = 150;

/**
 * Writes an email draft for the recruiter. It is only text to edit, copy or
 * download: ApplyMate never sends email.
 */
export function EmailDraftPanel({ jobId, contactEmail, slug }: { jobId: string; contactEmail: string; slug: string }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function generate() {
    setBusy(true); setNote('Writing a draft with local AI… about 10 seconds.');
    try {
      const response = await apiFetch(`/jobs/${encodeURIComponent(jobId)}/email-draft`, { method: 'POST' });
      if (!response.ok) { setNote(await errorMessage(response, 'Could not write a draft')); return; }
      const value = await response.json() as Draft;
      setDraft(value); setSubject(value.subject); setBody(value.body);
      setNote('Fill in the [blanks] before you send it yourself.');
    } catch {
      setNote('Backend is not reachable.');
    } finally { setBusy(false); }
  }

  const fullText = `To: ${draft?.to ?? contactEmail}\nSubject: ${subject}\n\n${body}\n`;
  const openBlanks = (draft?.blanks ?? []).filter((blank) => `${subject}\n${body}`.includes(blank));

  async function copy() {
    try {
      await navigator.clipboard.writeText(fullText);
      setNote('Copied. Paste it into your email app.');
    } catch {
      setNote('Could not copy; select the text and copy it by hand.');
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([fullText], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = `email-${slug}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="detail-card" aria-label="Email draft">
      <div className="detail-card-head">
        <h2 className="detail-card-title">Email the recruiter</h2>
      </div>
      <p className="detail-skills">{contactEmail}</p>
      <button type="button" onClick={() => void generate()} disabled={busy} className="ghost-button wide">{draft ? 'Write again' : 'Write email draft'}</button>
      <p className="detail-note" role="status">{note}</p>
      {draft && (
        <div className="draft-form">
          {draft.warnings.length > 0 && <div className="notice warn"><ul aria-label="Draft warnings">{draft.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div>}
          <label className="field mt-3"><span className="field-label">Subject</span>
            <input className="input" value={subject} onChange={(event) => setSubject(event.target.value)} />
          </label>
          <label className="field mt-3"><span className="field-label">Body</span>
            <textarea className="input" rows={14} value={body} onChange={(event) => setBody(event.target.value)} />
          </label>
          <p className={words(body) >= MAX_WORDS ? 'detail-note warn' : 'detail-note'} data-testid="word-count">{words(body)} words{words(body) >= MAX_WORDS ? ` (keep it under ${MAX_WORDS})` : ''}</p>
          {openBlanks.length > 0 && <p className="detail-note warn" data-testid="open-blanks">Still to fill in: {openBlanks.join(', ')}</p>}
          <div className="detail-actions row">
            <button type="button" onClick={() => void copy()} className="apply-link">Copy</button>
            <button type="button" onClick={download} className="ghost-button">Download .txt</button>
          </div>
          <p className="detail-note">ApplyMate never sends email. Send it from your own email app.</p>
        </div>
      )}
    </section>
  );
}
