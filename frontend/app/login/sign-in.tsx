'use client';

import Link from 'next/link';
import { ArrowRight, LogIn } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth, type AuthState } from '../lib/auth';

// The parts of the landing page that depend on the sign-in state and the URL
// (decision D-039). Signing in with Google for the first time creates the
// account, so "Log in" and "Sign up" start the same flow.

// Messages for the reasons the backend gives in /login?error=… (src/auth).
const ERRORS: Record<string, string> = {
  not_configured: 'Google sign-in is not set up on this server yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, and ALLOWED_EMAILS for an invite-only server (docs/google-login-setup.md).',
  not_allowed: 'This Google account is not allowed to use ApplyMate. Sign in with the account on the allow-list.',
  not_allowed_open: 'This Google account cannot use ApplyMate. Use a Google account with a verified email address.',
  expired: 'The sign-in took too long or was opened in another browser. Try again.',
  google_error: 'Google could not finish the sign-in. Try again in a minute.',
  too_many: 'Too many sign-in attempts. Wait 10 minutes, then try again.',
  failed: 'Sign-in failed. Try again.',
};

/** Only a path on this site, as the backend checks too. */
function safeNext(value: string | null): string {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !value.startsWith('/login') ? value : '/';
}

type Access = 'loading' | 'off' | 'not-configured' | 'open' | 'invite';

function accessOf(auth: AuthState | null): Access {
  if (auth === null) return 'loading';
  if (auth.mode === 'off') return 'off';
  if (!auth.configured) return 'not-configured';
  return auth.signupMode === 'open' ? 'open' : 'invite';
}

/** Log in and Sign up in the top bar. Both start Google sign-in, which creates the account the first time. */
function BarActionsView({ access, signInHref, next }: { access: Access; signInHref: string; next: string }) {
  if (access === 'loading') return null;
  if (access === 'off') return <Link className="btn btn-primary btn-sm" href={next}>Open ApplyMate</Link>;
  if (access === 'not-configured') return <button className="btn btn-secondary btn-sm" type="button" disabled>Log in</button>;
  return (
    <>
      <a className="btn btn-secondary btn-sm" href={signInHref}>Log in</a>
      {access === 'open' && <a className="btn btn-primary btn-sm" href={signInHref}>Sign up</a>}
    </>
  );
}

function SignInCardView({ access, auth, signInHref, next, error, signedOut, deleted }: { access: Access; auth: AuthState | null; signInHref: string; next: string; error: string | null; signedOut: boolean; deleted: boolean }) {
  const errorText = error ? (error === 'not_allowed' && access === 'open' ? ERRORS.not_allowed_open : ERRORS[error] ?? ERRORS.failed) : null;
  return (
    <section className="card login-card" id="sign-in" aria-labelledby="sign-in-title">
      <h2 className="card-title" id="sign-in-title">{access === 'open' ? 'Sign in or create your account' : 'Sign in'}</h2>
      {signedOut && <p className="notice ok mt-3" role="status">You are signed out.</p>}
      {deleted && <p className="notice ok mt-3" role="status">Your account and everything in it were deleted.</p>}
      {errorText && <p className="notice error mt-3" role="alert">{errorText}</p>}
      {auth === null && <p className="notice mt-3" role="status">Checking the server…</p>}
      {access === 'off' && (
        <p className="notice warn mt-3" role="status">Sign-in is off on this computer (AUTH_MODE=off), so no sign-in is needed. Turn it on before putting ApplyMate online.</p>
      )}
      {access === 'not-configured' && !error && <p className="notice warn mt-3" role="status">{ERRORS.not_configured}</p>}
      <div className="mt-4">
        {access === 'off' ? (
          <Link className="btn btn-primary" href={next}>Open ApplyMate <ArrowRight size={16} aria-hidden="true" /></Link>
        ) : access === 'not-configured' ? (
          <button className="btn btn-primary" type="button" disabled><LogIn size={16} aria-hidden="true" /> Sign in with Google</button>
        ) : (
          // A full page navigation: the backend answers with a redirect to Google.
          <a className="btn btn-primary" href={signInHref}><LogIn size={16} aria-hidden="true" /> Sign in with Google</a>
        )}
      </div>
      <p className="field-hint mt-3">
        {access === 'open'
          ? 'New here? Your first sign-in creates your ApplyMate account. ApplyMate only asks Google for your email address.'
          : access === 'invite'
            ? 'This server is invite-only: only accounts on its allow-list can sign in. ApplyMate only asks Google for your email address.'
            : 'ApplyMate only asks Google for your email address.'}
      </p>
    </section>
  );
}

/** What every piece needs: the page to return to, the error, and the server's sign-in setup. */
function useSignIn() {
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const auth = useAuth();
  return {
    next, auth, access: accessOf(auth),
    error: params.get('error'),
    signedOut: Boolean(params.get('signedOut')),
    deleted: Boolean(params.get('deleted')),
    signInHref: `/api/auth/google?next=${encodeURIComponent(next)}`,
  };
}

export function BarActions() {
  const { access, signInHref, next } = useSignIn();
  return <BarActionsView access={access} signInHref={signInHref} next={next} />;
}

export function SignInCard() {
  const { access, auth, signInHref, next, error, signedOut, deleted } = useSignIn();
  return <SignInCardView access={access} auth={auth} signInHref={signInHref} next={next} error={error} signedOut={signedOut} deleted={deleted} />;
}

/** A signed-in visitor goes straight on to the page they asked for. */
export function RedirectIfSignedIn() {
  const { auth, next } = useSignIn();
  const alreadyIn = auth !== null && auth.mode === 'google' && auth.authenticated && auth.email !== null;
  useEffect(() => {
    if (alreadyIn) window.location.replace(next);
  }, [alreadyIn, next]);
  return null;
}

export function CtaButton() {
  const { access, signInHref } = useSignIn();
  return access === 'open' || access === 'invite' ? (
    <a className="btn btn-primary" href={signInHref}><LogIn size={16} aria-hidden="true" /> {access === 'open' ? 'Sign up with Google' : 'Log in with Google'}</a>
  ) : (
    <a className="btn btn-primary" href="#sign-in">Go to sign-in <ArrowRight size={16} aria-hidden="true" /></a>
  );
}
