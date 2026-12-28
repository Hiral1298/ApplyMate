/**
 * How the frontend reaches the backend (decision D-031).
 *
 * The browser always calls its own address under /api, so the session cookie
 * is first-party and no backend address is built into the JavaScript. Without
 * Docker, the route handler app/api/[...path]/route.ts streams /api/* to
 * BACKEND_URL; in Docker, Caddy sends /api/* to the backend. Both remove /api.
 */
export const API_URL = '/api';

/** Where server components reach the backend directly (no proxy in between). */
export function backendUrl(): string {
  return (process.env.BACKEND_INTERNAL_URL ?? process.env.BACKEND_URL ?? 'http://localhost:3004').replace(/\/+$/, '');
}

/** Sends the user to the sign-in page, then back to where they were. */
export function goToLogin(): void {
  if (typeof window === 'undefined' || window.location.pathname === '/login') return;
  const next = `${window.location.pathname}${window.location.search}`;
  // A full page load on purpose: nothing from the old session stays in memory.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/login?next=${encodeURIComponent(next)}`);
}

/**
 * fetch() for backend calls from the browser: path is the backend path
 * ("/jobs?page=1"). A 401 means the session ended, so it opens the sign-in page.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${API_URL}${path}`, { credentials: 'same-origin', ...init });
  if (response.status === 401) goToLogin();
  return response;
}

/** Reads a NestJS error body ({ message: string | string[] }) as one line. */
export async function errorMessage(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  if (Array.isArray(body.message)) return body.message.join(' · ');
  if (response.status === 401) return 'Your session ended. Sign in again.';
  // The /api proxy answers 500/502/504 with no JSON when the backend is down.
  if (!body.message && response.status >= 500) return `The backend is not reachable. Start it, then retry. (${response.status})`;
  return body.message ?? `${fallback} (${response.status})`;
}
