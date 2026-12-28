import type { ZodType } from 'zod';

/** Why an AI call produced no validated result. ai_unreachable and rate_limited come from a cloud provider. */
export type LlmErrorCode = 'daily_limit' | 'not_configured' | 'ollama_down' | 'ai_unreachable' | 'model_missing' | 'rate_limited' | 'timeout' | 'http_error' | 'invalid_json';

export interface LlmResponse<T> {
  status: 'ok' | 'unclear';
  value: T | null;
  durationMs: number;
  errorCode?: LlmErrorCode;
  /** Plain-language reason shown to the user when status is 'unclear'. */
  error?: string;
}

export interface LlmCallOptions {
  /** Model to use instead of LLM_MODEL (for example the vision model). */
  model?: string;
  /** Base64 images sent with the prompt (vision models only). */
  images?: string[];
  /** System message used instead of the default job-post one. */
  system?: string;
  /** Overrides LLM_TIMEOUT_MS for this call. */
  timeoutMs?: number;
  /** The user the call is for: counted against AI_DAILY_LIMIT (D-042). */
  userId?: string;
}

export interface LlmService {
  generateJson<T>(prompt: string, schema: ZodType<T>, options?: LlmCallOptions): Promise<LlmResponse<T>>;
}
