export type FetchLike = (
  input: string | URL | globalThis.Request,
  init?: globalThis.RequestInit,
) => Promise<globalThis.Response>;

export interface FetchJsonOptions {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  fetchImpl?: FetchLike;
  /** Extra request headers (e.g. Accept for RSS). */
  headers?: Record<string, string>;
}

/**
 * Sent with every request so API owners can see who calls them. Generic on
 * purpose: no personal details (CLAUDE.md privacy rule).
 */
export const USER_AGENT = 'ApplyMate/1.0 (personal job search tool; local use)';

export class HttpFetchError extends Error {
  constructor(message: string, readonly status: number | null) {
    super(message);
  }
}

export async function fetchJson<T>(
  url: string,
  options: FetchJsonOptions = {},
): Promise<T> {
  return fetchWithRetry(url, options, async (response) => (await response.json()) as T);
}

/** Same retries and limits as fetchJson, for RSS/XML feeds. */
export async function fetchText(url: string, options: FetchJsonOptions = {}): Promise<string> {
  return fetchWithRetry(url, options, (response) => response.text());
}

/** The body is read inside the timeout, so a stalled download also times out. */
async function fetchWithRetry<T>(
  url: string,
  options: FetchJsonOptions,
  read: (response: globalThis.Response) => Promise<T>,
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const retries = options.retries ?? 4;
  const retryDelayMs = options.retryDelayMs ?? 2_000;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(url, { signal: controller.signal, headers: { 'User-Agent': USER_AGENT, ...options.headers } });

      if (response.status === 429) {
        const retryAfter = response.headers.get('retry-after');
        const parsedSeconds = retryAfter ? Number(retryAfter) : Number.NaN;
        const waitMs = Number.isFinite(parsedSeconds)
          ? Math.min(Math.max(parsedSeconds, 0) * 1000, 60_000)
          : Math.min(retryDelayMs * 2 ** attempt, 60_000);

        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, waitMs));
          continue;
        }
        throw new HttpFetchError(`HTTP 429 for ${url}`, 429);
      }

      if (!response.ok) {
        throw new HttpFetchError(`HTTP ${response.status} for ${url}`, response.status);
      }

      return await read(response);
    } catch (error) {
      if (error instanceof HttpFetchError) {
        if (error.status === 429) throw error;
        if (attempt < retries && error.status !== null && error.status >= 500) {
          await new Promise((resolve) =>
            setTimeout(resolve, retryDelayMs * 2 ** attempt),
          );
          continue;
        }
        throw error;
      }

      if (attempt < retries) {
        await new Promise((resolve) =>
          setTimeout(resolve, retryDelayMs * 2 ** attempt),
        );
        continue;
      }
      throw new HttpFetchError(`Request failed or timed out for ${url}`, null);
    } finally {
      clearTimeout(timer);
    }
  }

  throw new HttpFetchError(`Request failed for ${url}`, null);
}
