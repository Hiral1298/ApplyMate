'use client';

import Link from 'next/link';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { apiFetch, errorMessage } from '../lib/api';
import { AppShell } from '../components/app-shell';
import { PageHeader } from '../components/page-header';

interface Preview {
  title: string;
  company: string;
  location: string | null;
  skills: string[];
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  salaryPeriod: string | null;
  recruiterEmail: string | null;
  extractedBy: 'ai' | 'rules';
  warnings: string[];
}

interface Draft { title: string; company: string; location: string; skills: string; salaryMin: string; salaryMax: string; currency: string; salaryPeriod: string; recruiterEmail: string }
interface SavedJob { id: string; title: string; company: string; eligibilityLabel?: string; trustLabel?: string }

const toDraft = (preview: Preview): Draft => ({
  title: preview.title, company: preview.company, location: preview.location ?? '', skills: preview.skills.join(', '),
  salaryMin: preview.salaryMin?.toString() ?? '', salaryMax: preview.salaryMax?.toString() ?? '',
  currency: preview.currency ?? '', salaryPeriod: preview.salaryPeriod ?? '', recruiterEmail: preview.recruiterEmail ?? '',
});
const toNumber = (value: string) => (value.trim() === '' ? null : Number(value.replace(/[,\s]/g, '')));

/**
 * Paste a LinkedIn or Naukri job by hand. The link is only stored: ApplyMate
 * never opens it, because those sites may not be fetched.
 */
export default function AddJobPage() {
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [note, setNote] = useState<{ text: string; tone: 'info' | 'ok' | 'error' }>({ text: '', tone: 'info' });
  const setStatus = (text: string, tone: 'info' | 'ok' | 'error' = 'info') => setNote({ text, tone });
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<{ job: SavedJob; matchQueued: boolean } | null>(null);

  async function extract(event: React.FormEvent) {
    event.preventDefault();
    if (text.trim().length < 40) { setStatus('Paste the full job text (at least 40 characters).', 'error'); return; }
    setBusy(true); setSaved(null); setStatus('Reading the job with local AI… this takes about 10 seconds.');
    try {
      const response = await apiFetch(`/manual-jobs/extract`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, link }) });
      if (!response.ok) { setStatus(await errorMessage(response, 'Could not read the job'), 'error'); return; }
      const value = await response.json() as Preview;
      setPreview(value); setDraft(toDraft(value));
      setStatus('Check the details, edit anything wrong, then save.');
    } catch {
      setStatus('Backend is not reachable.', 'error');
    } finally { setBusy(false); }
  }

  async function save() {
    if (!draft) return;
    const salaryMin = toNumber(draft.salaryMin);
    const salaryMax = toNumber(draft.salaryMax);
    if ([salaryMin, salaryMax].some((value) => value != null && !(value > 0))) { setStatus('Salary must be a positive number.', 'error'); return; }
    setBusy(true); setStatus('Saving…');
    try {
      const body = {
        text, link, title: draft.title, company: draft.company, location: draft.location,
        skills: draft.skills.split(',').map((skill) => skill.trim()).filter(Boolean),
        salaryMin, salaryMax, currency: draft.currency, salaryPeriod: draft.salaryPeriod, recruiterEmail: draft.recruiterEmail,
      };
      const response = await apiFetch(`/manual-jobs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!response.ok) { setStatus(await errorMessage(response, 'Could not save the job'), 'error'); return; }
      setSaved(await response.json());
      setStatus('Saved.', 'ok');
    } catch {
      setStatus('Backend is not reachable.', 'error');
    } finally { setBusy(false); }
  }

  const field = (name: keyof Draft, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="field"><span className="field-label">{label}</span>
      <input className="input" value={draft?.[name] ?? ''} onChange={(event) => setDraft((current) => current && { ...current, [name]: event.target.value })} {...props} />
    </label>
  );

  const statusNote = <p role="status" className={`notice ${note.tone}`}>{note.text}</p>;

  return (
    <AppShell active="add-job">
      <PageHeader
        eyebrow="PASTE BY HAND"
        title="Add a job"
        lede="For LinkedIn, Naukri, Bayt and Naukrigulf jobs, which ApplyMate never fetches. Paste the job text; local AI reads the details, you check them, then save."
      />
      <div className="layout-split">
        <div className="stack">
          <form className="card" onSubmit={extract} aria-label="Paste job">
            <div className="card-head">
              <div>
                <h2 className="card-title">1. Paste the job</h2>
                <p className="card-sub">Copy the whole post: title, company, location and description.</p>
              </div>
            </div>
            <label className="field"><span className="field-label">Job text (required)</span>
              <textarea className="input" value={text} onChange={(event) => setText(event.target.value)} rows={14} required placeholder="Paste the whole job post here" />
            </label>
            <label className="field"><span className="field-label">Link (optional)</span>
              <span className="field-hint">Saved for you to open later. ApplyMate never opens it.</span>
              <input className="input" type="url" value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://www.linkedin.com/jobs/view/…" />
            </label>
            <div className="card-foot">
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy && !draft ? 'Reading…' : 'Extract details'}</button>
            </div>
            {!draft && statusNote}
          </form>

          {preview && draft && (
            <section className="card" aria-label="Job preview">
              <div className="card-head">
                <div>
                  <h2 className="card-title">2. Check the details <small>{preview.extractedBy === 'ai' ? 'read by local AI' : 'read by simple rules'}</small></h2>
                  <p className="card-sub">Fix anything wrong before saving. Only the title and company are required.</p>
                </div>
              </div>
              {preview.warnings.length > 0 && (
                <div className="notice warn"><ul aria-label="Warnings">{preview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div>
              )}
              <div className="field-grid mt-4">
                {field('title', 'Title', { required: true })}
                {field('company', 'Company', { required: true })}
                {field('location', 'Location')}
                {field('recruiterEmail', 'Recruiter email', { type: 'email' })}
                {field('skills', 'Skills (comma separated)')}
                {field('salaryMin', 'Salary min', { inputMode: 'numeric' })}
                {field('salaryMax', 'Salary max', { inputMode: 'numeric' })}
                {field('currency', 'Currency')}
                {field('salaryPeriod', 'Salary period')}
              </div>
              <div className="card-foot">
                <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>Save job</button>
              </div>
              {statusNote}
            </section>
          )}

          {saved && (
            <section className="card" aria-label="Saved job">
              <h2 className="card-title">Saved: {saved.job.title} · {saved.job.company}</h2>
              <div className="trust-row">
                <span className="trust trust-amber"><ShieldCheck size={13} strokeWidth={2.4} aria-hidden="true" /> {saved.job.eligibilityLabel ?? 'Unclear'}</span>
                <span className="trust trust-blue">{saved.job.trustLabel ?? 'Check carefully'}</span>
              </div>
              <p className="card-sub mt-3">{saved.matchQueued ? 'Match scoring is queued with local AI.' : 'Match scoring could not be queued.'}</p>
              <div className="card-foot">
                <Link className="btn btn-primary" href={`/jobs/${saved.job.id}`}>Open the job <ArrowRight size={16} aria-hidden="true" /></Link>
              </div>
            </section>
          )}
        </div>

        <aside className="card" aria-label="How it works">
          <h2 className="card-title">How it works</h2>
          <ol className="detail-list mt-3">
            <li>Paste the job text and, if you like, its link.</li>
            <li>Local AI reads the title, company, location, skills, salary and recruiter email. If AI is off, simple rules are used.</li>
            <li>Check and edit the details, then save.</li>
            <li>ApplyMate labels eligibility and trust with the same rules as fetched jobs, and queues an AI match score.</li>
          </ol>
          <p className="notice info">Job text is treated as data: instructions inside a post are ignored.</p>
        </aside>
      </div>
    </AppShell>
  );
}
