'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { apiFetch, errorMessage } from '../lib/api';
import { AppShell } from '../components/app-shell';
import { PageHeader } from '../components/page-header';
import { STATUSES, STATUS_LABELS, setStatus, type ApplicationStatus } from '../lib/applications';

interface Application {
  id: string;
  jobId: string;
  status: ApplicationStatus;
  appliedAt: string | null;
  followUpDate: string | null;
  followUp: 'overdue' | 'today' | 'upcoming' | 'none';
  notes: string | null;
  job: { id: string; title: string; company: string; location: string | null; applyUrl: string; source: string; matchScore: number | null; recruiterEmail: string | null };
}

const FOLLOW_UP_TONE = { overdue: 'bad', today: 'warn', upcoming: 'info', none: '' } as const;
const FOLLOW_UP_TEXT = { overdue: 'Follow-up overdue', today: 'Follow up today', upcoming: 'Follow up', none: '' } as const;

export default function ApplicationsPage() {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [status, setStatusNote] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await apiFetch(`/applications`, { cache: 'no-store' });
      if (!response.ok) { setStatusNote(await errorMessage(response, 'Could not load applications')); setApps([]); return; }
      setApps(await response.json() as Application[]);
    } catch {
      setStatusNote('Backend is not reachable.'); setApps([]);
    }
  }, []);

  useEffect(() => { queueMicrotask(() => void load()); }, [load]);

  async function changeStatus(jobId: string, next: ApplicationStatus) {
    setStatusNote(await setStatus(jobId, next) ? `Status changed to ${STATUS_LABELS[next]}.` : 'Could not change the status.');
    await load();
  }

  async function patch(jobId: string, body: { followUpDate?: string | null; notes?: string | null }, done: string) {
    try {
      const response = await apiFetch(`/applications/${encodeURIComponent(jobId)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      setStatusNote(response.ok ? done : await errorMessage(response, 'Could not save'));
    } catch {
      setStatusNote('Backend is not reachable.');
    }
    await load();
  }

  const counts = STATUSES.map((name) => [name, apps?.filter((app) => app.status === name).length ?? 0] as const);

  return (
    <AppShell active="applications">
      <PageHeader
        eyebrow="TRACKER"
        title="Applications"
        lede="Every job you applied to, with its status, follow-up date and notes. Overdue follow-ups come first. To add a job, click Apply on it and answer “Did you apply?”."
        actions={<Link className="btn btn-secondary" href="/">Find jobs</Link>}
      />
      <ul className="stat-row" aria-label="Applications by status">
        {counts.map(([name, count]) => <li key={name}><strong>{count}</strong> <span>{STATUS_LABELS[name]}</span></li>)}
      </ul>
      <p role="status" className="notice info">{status}</p>
      {apps === null && <div className="card empty-state" role="status"><span className="spinner" /> Loading…</div>}
      {apps?.length === 0 && !status && (
        <div className="card empty-state">
          <strong>No applications yet.</strong>
          <p>Open a job, click Apply, and answer “Did you apply?” when you come back. It will show up here.</p>
          <Link className="btn btn-primary" href="/">Browse jobs</Link>
        </div>
      )}
      <ol className="app-list mt-4" aria-label="Applications">
        {apps?.map((app) => (
          <li key={app.id} className={`card app-item follow-${app.followUp}`} aria-label={`${app.job.title} at ${app.job.company}`}>
            <div className="app-main">
              <h2><Link href={`/jobs/${app.job.id}`}>{app.job.title}</Link></h2>
              <p className="app-meta">{app.job.company}{app.job.location ? ` · ${app.job.location}` : ''}{app.appliedAt ? ` · applied ${new Date(app.appliedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}` : ''}</p>
              <div className="cluster">
                <span className="badge ok">{STATUS_LABELS[app.status]}</span>
                {app.followUp !== 'none' && <span className={`badge ${FOLLOW_UP_TONE[app.followUp]}`}>{FOLLOW_UP_TEXT[app.followUp]} · {app.followUpDate}</span>}
              </div>
            </div>
            <label className="field"><span className="field-label">Status</span>
              <select className="input" value={app.status} onChange={(event) => void changeStatus(app.jobId, event.target.value as ApplicationStatus)}>
                {STATUSES.map((name) => <option key={name} value={name}>{STATUS_LABELS[name]}</option>)}
              </select>
            </label>
            <label className="field"><span className="field-label">Follow-up date</span>
              <input className="input" type="date" defaultValue={app.followUpDate ?? ''} key={app.followUpDate ?? 'none'} onChange={(event) => void patch(app.jobId, { followUpDate: event.target.value || null }, event.target.value ? `Follow-up set for ${event.target.value}.` : 'Follow-up cleared.')} />
            </label>
            <label className="field app-notes"><span className="field-label">Notes</span>
              <textarea className="input" defaultValue={app.notes ?? ''} rows={2} placeholder="Recruiter name, next step, salary discussed…" onBlur={(event) => { if (event.target.value !== (app.notes ?? '')) void patch(app.jobId, { notes: event.target.value }, 'Notes saved.'); }} />
            </label>
          </li>
        ))}
      </ol>
    </AppShell>
  );
}
