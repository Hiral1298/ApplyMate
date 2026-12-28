/** What these helpers need from ConfigService (a plain { get } works in tests). */
export interface ConfigReader { get(key: string): string | undefined }

/**
 * Where the AI runs (decision D-034, docs/groq-setup.md).
 *
 * - "ollama": local Ollama, its own /api/chat and /api/embed (the default).
 * - "openai": any server that speaks the OpenAI-compatible API, the common
 *   standard for hosted models: Groq (the default URL), OpenRouter, Together,
 *   or Ollama's own /v1. Needs an API key except for Ollama.
 *
 * Chat and embeddings are set apart, because the embedding model decides the
 * vector size stored in Postgres (768) and few hosts offer nomic-embed-text.
 */
export type ProviderKind = 'ollama' | 'openai';
/** Embeddings may also use Cloudflare Workers AI's own API (decision D-042). */
export type EmbeddingKind = ProviderKind | 'cloudflare';

export interface ProviderSettings<K extends string = ProviderKind> {
  kind: K;
  baseUrl: string;
  apiKey: string;
  /** A short name for messages: "Ollama", "Groq", "OpenRouter", "Cloud AI". */
  label: string;
}

const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';
const DEFAULT_OPENAI_URL = 'https://api.groq.com/openai/v1';
const DEFAULT_FALLBACK_URL = 'https://openrouter.ai/api/v1';

export class AiConfigError extends Error {}

function kindOf(value: string | undefined, name: string): ProviderKind {
  const kind = (value ?? 'ollama').trim().toLowerCase();
  if (kind !== 'ollama' && kind !== 'openai') throw new AiConfigError(`${name} must be "ollama" or "openai", not "${kind}".`);
  return kind;
}

export function providerLabel(kind: EmbeddingKind, baseUrl: string): string {
  if (kind === 'ollama') return 'Ollama';
  if (kind === 'cloudflare') return 'Cloudflare';
  let host = '';
  try { host = new URL(baseUrl).hostname; } catch { /* unknown */ }
  if (host.endsWith('groq.com')) return 'Groq';
  if (host.endsWith('openrouter.ai')) return 'OpenRouter';
  if (host.endsWith('openai.com')) return 'OpenAI';
  if (host.endsWith('cloudflare.com')) return 'Cloudflare';
  if (host === '127.0.0.1' || host === 'localhost' || host === 'ollama') return 'Ollama';
  return 'Cloud AI';
}

const trim = (url: string) => url.trim().replace(/\/+$/, '');

/** The chat model's server: LLM_PROVIDER, LLM_BASE_URL (or OLLAMA_URL), LLM_API_KEY. */
export function chatProvider(config: ConfigReader): ProviderSettings {
  const kind = kindOf(config.get('LLM_PROVIDER'), 'LLM_PROVIDER');
  const baseUrl = trim(kind === 'ollama'
    ? config.get('OLLAMA_URL') ?? DEFAULT_OLLAMA_URL
    : config.get('LLM_BASE_URL') ?? DEFAULT_OPENAI_URL);
  return { kind, baseUrl, apiKey: (config.get('LLM_API_KEY') ?? '').trim(), label: providerLabel(kind, baseUrl) };
}

/**
 * The backup chat server, tried once when the main one is at its limit or
 * down (D-042): LLM_FALLBACK_BASE_URL (default OpenRouter),
 * LLM_FALLBACK_API_KEY, LLM_FALLBACK_MODEL and LLM_FALLBACK_VISION_MODEL.
 * Null when no backup model is set.
 */
export function fallbackChatProvider(config: ConfigReader): (ProviderSettings & { model: string; visionModel: string }) | null {
  const model = (config.get('LLM_FALLBACK_MODEL') ?? '').trim();
  if (!model) return null;
  const baseUrl = trim(config.get('LLM_FALLBACK_BASE_URL') || DEFAULT_FALLBACK_URL);
  return {
    kind: 'openai',
    baseUrl,
    apiKey: (config.get('LLM_FALLBACK_API_KEY') ?? '').trim(),
    label: providerLabel('openai', baseUrl),
    model,
    visionModel: (config.get('LLM_FALLBACK_VISION_MODEL') ?? '').trim(),
  };
}

/**
 * The embedding model's server: EMBEDDING_PROVIDER (default ollama),
 * EMBEDDING_BASE_URL, EMBEDDING_API_KEY. "cloudflare" uses Workers AI's own
 * API with CLOUDFLARE_ACCOUNT_ID (docs/cloudflare-embeddings.md).
 */
export function embeddingProvider(config: ConfigReader): ProviderSettings<EmbeddingKind> {
  const raw = (config.get('EMBEDDING_PROVIDER') ?? 'ollama').trim().toLowerCase();
  const apiKey = (config.get('EMBEDDING_API_KEY') ?? config.get('LLM_API_KEY') ?? '').trim();
  if (raw === 'cloudflare') {
    const account = (config.get('CLOUDFLARE_ACCOUNT_ID') ?? '').trim();
    if (!account && !config.get('EMBEDDING_BASE_URL')) throw new AiConfigError('EMBEDDING_PROVIDER=cloudflare needs CLOUDFLARE_ACCOUNT_ID.');
    const baseUrl = trim(config.get('EMBEDDING_BASE_URL') || `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai`);
    return { kind: 'cloudflare', baseUrl, apiKey: (config.get('EMBEDDING_API_KEY') ?? '').trim(), label: 'Cloudflare' };
  }
  const kind = kindOf(raw, 'EMBEDDING_PROVIDER');
  const baseUrl = trim(kind === 'ollama'
    ? config.get('OLLAMA_URL') ?? DEFAULT_OLLAMA_URL
    : config.get('EMBEDDING_BASE_URL') ?? config.get('LLM_BASE_URL') ?? DEFAULT_OPENAI_URL);
  return { kind, baseUrl, apiKey, label: providerLabel(kind, baseUrl) };
}

export function authHeaders(provider: ProviderSettings<EmbeddingKind>): Record<string, string> {
  return provider.apiKey ? { Authorization: `Bearer ${provider.apiKey}` } : {};
}

/** Seconds to wait from a 429 answer (Retry-After), capped; null when not given. */
export function retryAfterSeconds(response: Response, capSec = 30): number | null {
  const raw = response.headers.get('retry-after');
  if (!raw) return null;
  const seconds = Number(raw);
  const value = Number.isFinite(seconds) ? seconds : (Date.parse(raw) - Date.now()) / 1000;
  return Number.isFinite(value) ? Math.min(Math.max(value, 0), capSec) : null;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * One embedding vector for `text`, or null. Ollama: POST /api/embed.
 * OpenAI-compatible: POST /embeddings. Cloudflare: POST /run/<model>. Vectors of another size are refused
 * by the caller (the Postgres column is vector(768)).
 */
export async function embedOne(provider: ProviderSettings<EmbeddingKind>, model: string, text: string, timeoutMs: number, fetchImpl: FetchLike = fetch): Promise<number[] | null> {
  try {
    if (provider.kind === 'ollama') {
      const response = await fetchImpl(`${provider.baseUrl}/api/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, input: text, truncate: true }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) return null;
      const payload = await response.json() as { embeddings?: number[][] };
      return payload.embeddings?.[0] ?? null;
    }
    if (provider.kind === 'cloudflare') {
      // Workers AI's own API: POST /run/<model> {text: [...]} -> {result: {data: [[...]]}}.
      const response = await fetchImpl(`${provider.baseUrl}/run/${model}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders(provider) },
        body: JSON.stringify({ text: [text] }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) return null;
      const payload = await response.json() as { result?: { data?: number[][] } };
      return payload.result?.data?.[0] ?? null;
    }
    const response = await fetchImpl(`${provider.baseUrl}/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(provider) },
      body: JSON.stringify({ model, input: text }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    const payload = await response.json() as { data?: Array<{ embedding?: number[] }> };
    return payload.data?.[0]?.embedding ?? null;
  } catch {
    return null;
  }
}
