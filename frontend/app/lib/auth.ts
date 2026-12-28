'use client';

import { useEffect, useState } from 'react';
import { API_URL } from './api';

export interface AuthState { mode: 'google' | 'off'; configured: boolean; /** open: anyone can sign up; allowlist: invited emails only (older backends: missing). */ signupMode?: 'open' | 'allowlist'; authenticated: boolean; email: string | null; /** The profile is set up (D-041); false sends the user to /profile first. */ onboarded?: boolean; /** This account is the built-in local user (sign-in off, or LOCAL_OWNER_EMAIL, D-047): it cannot be deleted. */ localOwner?: boolean }

let cached: Promise<AuthState | null> | null = null;

/** Who is signed in, asked once per page load (GET /api/auth/me never answers 401). */
export function fetchAuth(): Promise<AuthState | null> {
  cached ??= fetch(`${API_URL}/auth/me`, { cache: 'no-store', credentials: 'same-origin' })
    .then((response) => (response.ok ? response.json() as Promise<AuthState> : null))
    .catch(() => null);
  return cached;
}

/** After the profile is saved: pages opened from now on must not send the user back to set it up. */
export function markOnboarded(): void {
  cached = (cached ?? fetchAuth()).then((auth) => (auth ? { ...auth, onboarded: true } : auth));
}

export function useAuth(): AuthState | null {
  const [auth, setAuth] = useState<AuthState | null>(null);
  useEffect(() => { void fetchAuth().then(setAuth); }, []);
  return auth;
}

export async function signOut(): Promise<void> {
  await fetch(`${API_URL}/auth/logout`, { method: 'POST', credentials: 'same-origin' }).catch(() => null);
  cached = null;
  // A full page load on purpose: nothing from the old session stays in memory.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign('/login?signedOut=1');
}
