import DOMPurify from 'isomorphic-dompurify';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { MatchPanel } from './match-panel';
import { ApplyButtons } from './apply-buttons';
import { EmailDraftPanel } from './email-draft-panel';
import { STATUS_LABELS, type ApplicationStatus } from '../../lib/applications';
import { AppShell } from '../../components/app-shell';
import { sourceLabel } from '../../lib/sources';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { backendUrl } from '../../lib/api';

interface Job {
  id: string;
  title: string;
  company: string;
  location: string | null;
  locationRestrictions: string[];
  isRemote: boolean;
  description: string;
  applyUrl: string;
  sourceUrl: string;
  source: string;
  postedAt: string;
  matchScore?: number | null;
  matchReason?: string | null;
  matchedSkills?: string[];
  missingSkills?: string[];
  eligibilityLabel?: string;
  trustLabel?: string;
  trustReasons?: string[];
  applicationStatus?: ApplicationStatus | null;
  recruiterEmail?: string | null;
  contactEmail?: string | null;
}

/** Server-side call to the backend, sending the visitor's session cookie along. */
async function fetchJob(id: string): Promise<Response> {
  const cookie = (await headers()).get('cookie');
  return fetch(`${backendUrl()}/jobs/${encodeURIComponent(id)}`, { cache: 'no-store', headers: cookie ? { cookie } : {} });
}

function locationLabel(job: Job) {
  return job.isRemote ? 'Remote' : (job.locationRestrictions.length === 0 ? 'Worldwide' : job.location ?? 'Location unspecified');
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  try {
    const response = await fetchJob(id);
    if (response.status === 401) return { title: 'Sign in' };
    if (!response.ok) return { title: 'Job not found' };
    const job: Job = await response.json();
    const title = `${job.title} at ${job.company}`;
    const description = [job.company, locationLabel(job), job.eligibilityLabel].filter(Boolean).join(' · ');
    return { title, description, alternates: { canonical: `/jobs/${encodeURIComponent(id)}` } };
  } catch {
    return { title: 'Job details' };
  }
}

async function JobDetails({ id }: { id: string }) {
  let response: Response;
  try {
    response = await fetchJob(id);
  } catch {
    return <NotFound />;
  }
  if (response.status === 401) redirect(`/login?next=${encodeURIComponent(`/jobs/${id}`)}`);
  if (!response.ok) return <NotFound />;

  const job: Job = await response.json();

  const label = locationLabel(job);
  const safeDescription = DOMPurify.sanitize(job.description || '<p>No description provided.</p>');
  const posted = new Date(job.postedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });

  return (
    <>
      <Link href="/" className="back-link"><ArrowLeft size={16} aria-hidden="true" /> Back to jobs</Link>
      <header className="detail-hero">
        <div className="detail-pills">
          <span className="source-pill" title={job.source}>{sourceLabel(job.source)}</span>
          {job.applicationStatus && <span className="app-status-pill">{STATUS_LABELS[job.applicationStatus]}</span>}
        </div>
        <h1>{job.title}</h1>
        <p className="detail-sub">{job.company} · {label}</p>
        <div className="trust-row">
          <span className="trust trust-amber" title={`Rule result: ${job.eligibilityLabel ?? 'unclear'}`}><ShieldCheck size={13} strokeWidth={2.4} aria-hidden="true" /> {job.eligibilityLabel ?? 'unclear'}</span>
          <span className="trust trust-blue" title={job.trustReasons?.join(' · ') ?? 'Trust could not be confirmed'}>{job.trustLabel ?? 'Check carefully'}</span>
        </div>
        <p className="detail-meta">Posted {posted} IST · from {sourceLabel(job.source)}</p>
      </header>

      <div className="detail-grid">
        <article className="detail-card" aria-label="Job description">
          <h2 className="detail-card-title">About the role</h2>
          <div className="prose job-description" dangerouslySetInnerHTML={{ __html: safeDescription }} />
        </article>

        <aside className="detail-side" aria-label="Actions">
          <section className="detail-card" aria-label="Apply">
            <h2 className="detail-card-title">Ready to apply?</h2>
            <p className="detail-hint">Opens the employer’s page in a new tab. When you come back, ApplyMate asks whether you applied and tracks it.</p>
            <ApplyButtons job={{ id: job.id, title: job.title, company: job.company, applyUrl: job.applyUrl, sourceUrl: job.sourceUrl, source: job.source }} initialStatus={job.applicationStatus ?? null} />
          </section>
          <MatchPanel jobId={job.id} initial={{ score: job.matchScore, reason: job.matchReason, matchedSkills: job.matchedSkills, missingSkills: job.missingSkills }} />
          {job.trustReasons && job.trustReasons.length > 0 && (
            <section className="detail-card" aria-label="Trust reasons">
              <h2 className="detail-card-title">Why “{job.trustLabel ?? 'Check carefully'}”</h2>
              <ul className="detail-list">{job.trustReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
            </section>
          )}
          {job.contactEmail && <EmailDraftPanel jobId={job.id} contactEmail={job.contactEmail} slug={`${job.company}-${job.title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)} />}
        </aside>
      </div>
    </>
  );
}

function NotFound() {
  return (
    <>
      <Link href="/" className="back-link"><ArrowLeft size={16} aria-hidden="true" /> Back to jobs</Link>
      <div className="state-card error" role="alert">
        <strong>Job not found or backend unavailable.</strong>
        <p>It may have been removed, or the backend is not running.</p>
      </div>
    </>
  );
}

async function JobDetailsFromParams({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <JobDetails id={id} />;
}

export default function JobDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <AppShell active="discover">
      <Suspense fallback={<div className="state-card" role="status"><span className="spinner" /> Loading job…</div>}>
        <JobDetailsFromParams params={params} />
      </Suspense>
    </AppShell>
  );
}
