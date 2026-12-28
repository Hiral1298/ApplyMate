'use client';

import Link from 'next/link';
import { Briefcase, Compass, FileText, LogOut, MonitorPlay, Moon, Sparkles, SquarePlus, Sun, UserRound, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { fetchAuth, signOut, useAuth } from '../lib/auth';
import { useLocalValue } from '../lib/local-store';
import { Logo } from './logo';

export type NavKey = 'discover' | 'matches' | 'applications' | 'add-job' | 'video-qa' | 'resume' | 'profile';

const NAV: Array<{ key: NavKey; href: string; Icon: LucideIcon; label: string; short?: string }> = [
  { key: 'discover', href: '/', Icon: Compass, label: 'Discover' },
  { key: 'matches', href: '/?sort=match', Icon: Sparkles, label: 'Matches' },
  { key: 'applications', href: '/applications', Icon: Briefcase, label: 'Applications', short: 'Tracker' },
  { key: 'add-job', href: '/add-job', Icon: SquarePlus, label: 'Add job' },
  { key: 'video-qa', href: '/video-qa', Icon: MonitorPlay, label: 'Video Q&A' },
  { key: 'resume', href: '/resume', Icon: FileText, label: 'Resume' },
];

/**
 * The frame of every screen: sticky sidebar (a bottom tab bar on phones), light
 * or dark theme (remembered in localStorage), and the content column.
 * Rules: docs/design-system.md. `bare` (the public landing and sign-in page)
 * has a top bar instead of the sidebar: brand, theme and `barActions` (Log in,
 * Sign up), because nothing else opens before signing in.
 */
export function AppShell({ active, bare = false, barActions, children }: { active?: NavKey; bare?: boolean; barActions?: ReactNode; children: ReactNode }) {
  const [theme, setTheme] = useLocalValue('applymate-theme', 'light');
  const auth = useAuth();
  const signedIn = !bare && auth?.mode === 'google' && auth.authenticated;
  const dark = theme === 'dark';
  const ThemeIcon = dark ? Sun : Moon;
  const router = useRouter();
  // First sign-in: set up the profile before anything else (D-041). The path is
  // read in the effect, not with usePathname(), which would need a Suspense
  // boundary on every page (cacheComponents).
  const needsProfile = !bare && active !== 'profile' && auth !== null && auth.authenticated && auth.onboarded === false;
  useEffect(() => {
    if (!needsProfile) return;
    // Ask the shared cache again before redirecting: cacheComponents keeps a
    // page visited earlier alive (React Activity) with the auth it had then, so
    // after the profile is saved its state can still say "not set up" (I-047).
    let live = true;
    void fetchAuth().then((current) => {
      if (live && current?.authenticated && current.onboarded === false) {
        router.replace(`/profile?welcome=1&next=${encodeURIComponent(window.location.pathname)}`);
      }
    });
    return () => { live = false; };
  }, [needsProfile, router]);
  return (
    <main className={dark ? 'dark-shell' : 'light-shell'}>
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <div className={bare ? 'public-frame' : 'dashboard'}>
        {bare ? (
          <header className="public-bar">
            <Link href="/login" className="brand" aria-label="ApplyMate home">
              <Logo className="brand-logo" />
              <span>ApplyMate</span>
            </Link>
            <div className="public-bar-actions">
              <button className="theme-toggle" type="button" onClick={() => setTheme(dark ? 'light' : 'dark')} aria-label="Toggle dark mode">
                <ThemeIcon size={18} strokeWidth={2} aria-hidden="true" />
              </button>
              {barActions}
            </div>
          </header>
        ) : (
          <aside className="sidebar" aria-label="Primary navigation">
            <Link href="/" className="brand" aria-label="ApplyMate home">
              <Logo className="brand-logo" />
              <span>ApplyMate</span>
            </Link>
            <nav>
              {NAV.map(({ key, href, Icon, label, short }) => (
                <Link key={key} className={`nav-item${key === active ? ' active' : ''}`} href={href} aria-current={key === active ? 'page' : undefined} aria-label={label}>
                  <Icon className="nav-icon" size={19} strokeWidth={2} aria-hidden="true" /> <span className="nav-label">{label}</span>
                  {short && <span className="nav-short" aria-hidden="true">{short}</span>}
                </Link>
              ))}
            </nav>
            <div className="sidebar-foot">
              {signedIn && auth.email && <span className="account-email" title={auth.email}>{auth.email}</span>}
              <div className="sidebar-actions">
                <button className="theme-toggle" type="button" onClick={() => setTheme(dark ? 'light' : 'dark')} aria-label="Toggle dark mode">
                  <ThemeIcon size={18} strokeWidth={2} aria-hidden="true" /><span>{dark ? 'Light mode' : 'Dark mode'}</span>
                </button>
                <Link className={`account-signout${active === 'profile' ? ' active' : ''}`} href="/profile" aria-label="Profile" title="Profile" aria-current={active === 'profile' ? 'page' : undefined}>
                  <UserRound size={17} strokeWidth={2} aria-hidden="true" />
                </Link>
                {signedIn && (
                  <button className="account-signout" type="button" onClick={() => void signOut()} aria-label="Sign out" title={auth.email ? `Sign out (${auth.email})` : 'Sign out'}>
                    <LogOut size={17} strokeWidth={2} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </aside>
        )}
        <section className={bare ? 'content content-bare' : 'content'}>{children}</section>
      </div>
    </main>
  );
}
