'use client';

import { Trash2 } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { AppShell } from '../components/app-shell';
import { PageHeader } from '../components/page-header';
import { apiFetch, errorMessage } from '../lib/api';
import { markOnboarded, useAuth } from '../lib/auth';

// The user's profile (decision D-041) and "Delete my account" (D-040).
interface Option { value: string; label: string; hint?: string }
interface Profile {
  roles: string[];
  seniority: string;
  workModes: string[];
  country: string;
  onboarded: boolean;
  options: { roles: Option[]; seniority: Option[]; workModes: Option[]; country: { value: string; label: string; note: string } };
}
type Notice = { kind: 'ok' | 'error' | 'busy'; text: string } | null;

/** Only a path on this site. */
function safeNext(value: string | null): string | null {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !value.startsWith('/profile') ? value : null;
}

function Choices({ legend, hint, name, type, options, selected, onChange }: {
  legend: string; hint: string; name: string; type: 'checkbox' | 'radio'; options: Option[]; selected: string[]; onChange: (next: string[]) => void;
}) {
  return (
    <fieldset className="choice-set">
      <legend className="field-label">{legend}</legend>
      <p className="field-hint">{hint}</p>
      <div className={`choice-grid${options.length === 3 ? ' three' : ''}`}>
        {options.map((option) => {
          const checked = selected.includes(option.value);
          return (
            <label key={option.value} className={`choice${checked ? ' checked' : ''}`}>
              <input
                type={type}
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => onChange(type === 'radio' ? [option.value] : checked ? selected.filter((value) => value !== option.value) : [...selected, option.value])}
              />
              <span className="choice-text">
                <span className="choice-label">{option.label}</span>
                {option.hint && <span className="choice-hint">{option.hint}</span>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function DeleteAccount({ email }: { email: string }) {
  const [confirm, setConfirm] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const matches = confirm.trim().toLowerCase() === email.toLowerCase();

  async function remove(event: FormEvent) {
    event.preventDefault();
    if (!matches) return;
    setNotice({ kind: 'busy', text: 'Deleting your account…' });
    const response = await apiFetch('/account', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm }) }).catch(() => null);
    if (!response) return setNotice({ kind: 'error', text: 'The server is not reachable. Try again.' });
    if (!response.ok) return setNotice({ kind: 'error', text: await errorMessage(response, 'Your account could not be deleted. Try again.') });
    // A full page load: nothing from the old account stays in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/login?deleted=1');
  }

  return (
    <section className="card danger-zone" aria-labelledby="delete-title">
      <h2 className="card-title" id="delete-title">Delete my account</h2>
      <p className="card-sub">Deletes your resume, scores, applications and pasted jobs, and signs you out. This cannot be undone.</p>
      <form onSubmit={(event) => void remove(event)} className="mt-4">
        <label className="field">
          <span className="field-label">Type your email to confirm</span>
          <span className="field-hint">{email}</span>
          <input className="input" type="email" autoComplete="off" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
        </label>
        <div className="card-foot">
          <button type="submit" className="btn btn-danger" disabled={!matches || notice?.kind === 'busy'}>
            <Trash2 size={16} aria-hidden="true" /> Delete my account
          </button>
          {notice && <p className={`notice ${notice.kind === 'busy' ? '' : notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</p>}
        </div>
      </form>
    </section>
  );
}

function ProfileContent() {
  const params = useSearchParams();
  const router = useRouter();
  const welcome = params.get('welcome') === '1';
  const next = safeNext(params.get('next'));
  const auth = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [form, setForm] = useState<{ roles: string[]; seniority: string[]; workModes: string[] }>({ roles: [], seniority: [], workModes: [] });
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    const controller = new AbortController();
    void apiFetch('/profile', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(await errorMessage(response, 'Your profile could not be loaded.'));
        const value = await response.json() as Profile;
        setProfile(value);
        setForm({ roles: value.roles, seniority: [value.seniority], workModes: value.workModes });
      })
      .catch((error: unknown) => { if (!controller.signal.aborted) setLoadError(error instanceof Error && error.message ? error.message : 'The server is not reachable. Reload the page.'); });
    return () => controller.abort();
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    setNotice({ kind: 'busy', text: 'Saving…' });
    const response = await apiFetch('/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roles: form.roles, seniority: form.seniority[0], workModes: form.workModes }),
    }).catch(() => null);
    if (!response) return setNotice({ kind: 'error', text: 'The server is not reachable. Try again.' });
    if (!response.ok) return setNotice({ kind: 'error', text: await errorMessage(response, 'Your profile could not be saved.') });
    setProfile(await response.json() as Profile);
    markOnboarded();
    if (welcome) {
      // First run: next comes the resume (step 2 on the landing page), unless they were going somewhere specific.
      router.push(next && next !== '/' ? next : '/resume');
      return;
    }
    setNotice({ kind: 'ok', text: 'Saved. Your job list and matches now use this profile.' });
  }

  const signedInEmail = auth?.mode === 'google' && auth.authenticated ? auth.email : null;

  return (
    <>
      <PageHeader
        eyebrow="Account"
        title={welcome ? 'Set up your profile' : 'Your profile'}
        lede={welcome ? 'Tell ApplyMate what you are looking for. You can change it any time.' : 'The roles, level and places ApplyMate looks for. Your job list and AI matches follow it.'}
      />
      {loadError && <p className="notice error" role="alert">{loadError}</p>}
      {!profile && !loadError && <p className="notice" role="status"><span className="spinner small" /> Loading your profile…</p>}
      {profile && (
        <div className="layout-split">
          <form className="card" onSubmit={(event) => void save(event)} aria-label="Profile">
            <Choices legend="Roles" hint="Pick every kind of role you would take." name="roles" type="checkbox" options={profile.options.roles} selected={form.roles} onChange={(roles) => setForm({ ...form, roles })} />
            <Choices legend="Experience" hint="Senior and mid-level people never see junior roles." name="seniority" type="radio" options={profile.options.seniority} selected={form.seniority} onChange={(seniority) => setForm({ ...form, seniority })} />
            <Choices legend="Where you can work" hint="Jobs whose place is unclear are always shown." name="workModes" type="checkbox" options={profile.options.workModes} selected={form.workModes} onChange={(workModes) => setForm({ ...form, workModes })} />
            <div className="card-foot">
              <button type="submit" className="btn btn-primary" disabled={notice?.kind === 'busy'}>{welcome ? 'Save and continue' : 'Save profile'}</button>
              {notice && <p className={`notice ${notice.kind === 'busy' ? '' : notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</p>}
            </div>
          </form>
          <aside className="stack" aria-label="About your profile">
            <section className="card">
              <h2 className="card-title">Where you live</h2>
              <p className="mt-3"><strong>{profile.options.country.label}</strong></p>
              <p className="card-sub">{profile.options.country.note} The labels (India OK, visa by employer and so on) are written for people living in India.</p>
            </section>
            {signedInEmail && !auth?.localOwner ? <DeleteAccount email={signedInEmail} /> : (auth?.mode === 'off' || auth?.localOwner) && (
              <section className="card">
                <h2 className="card-title">This computer</h2>
                <p className="card-sub">{auth.mode === 'off'
                  ? 'Sign-in is off here, so everything belongs to the built-in local user. It cannot be deleted.'
                  : 'Your account owns this computer\'s data (the built-in local user, set by LOCAL_OWNER_EMAIL), so it is the same with sign-in on or off. It cannot be deleted.'}</p>
              </section>
            )}
          </aside>
        </div>
      )}
    </>
  );
}

export default function ProfilePage() {
  return (
    <AppShell active="profile">
      <Suspense fallback={<p className="notice" role="status">Loading…</p>}>
        <ProfileContent />
      </Suspense>
    </AppShell>
  );
}
