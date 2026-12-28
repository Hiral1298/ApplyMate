import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { FetchLike } from '../sources/http-fetch.js';
import { AiController } from './ai.controller.js';
import { AiQueue } from './ai.queue.js';
import { chatProvider, embeddingProvider, embedOne, providerLabel, retryAfterSeconds } from './ai-provider.js';
import { OllamaLlmService } from './ollama.service.js';

// The OpenAI-compatible path (Groq). No real key or network: fetch is a fake.
const schema = z.object({ score: z.number() });
const groq = (values: Record<string, string | undefined> = {}) => new ConfigService({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'test-key-not-real', LLM_MODEL: 'qwen/qwen3-32b', ...values });
const completion = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
const call = (fetchImpl: ReturnType<typeof vi.fn>, index = 0) => {
  const [url, init] = fetchImpl.mock.calls[index] as unknown as [string, RequestInit];
  return { url, init, body: JSON.parse(init.body as string), headers: init.headers as Record<string, string> };
};

describe('OpenAI-compatible chat (Groq)', () => {
  it('calls /chat/completions with the key, JSON mode and temperature 0', async () => {
    const fetchImpl = vi.fn(async () => completion('{"score": 70}'));
    const result = await new OllamaLlmService(groq(), fetchImpl as FetchLike).generateJson('Score this job as JSON.', schema);
    expect(result).toMatchObject({ status: 'ok', value: { score: 70 } });
    const { url, body, headers, init } = call(fetchImpl);
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(headers.Authorization).toBe('Bearer test-key-not-real');
    expect(body).toMatchObject({ model: 'qwen/qwen3-32b', temperature: 0, stream: false, response_format: { type: 'json_object' } });
    expect(body).not.toHaveProperty('think');
    expect(body).not.toHaveProperty('reasoning_effort');
    expect(body.messages[0]).toMatchObject({ role: 'system', content: expect.stringMatching(/untrusted data/) });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends images as data URLs, adds the word JSON when a prompt lacks it, and passes LLM_REASONING_EFFORT', async () => {
    const fetchImpl = vi.fn(async () => completion('{"score": 1}'));
    await new OllamaLlmService(groq({ LLM_REASONING_EFFORT: 'none' }), fetchImpl as FetchLike).generateJson('Read the questions.', schema, { model: 'vision-model', images: ['aGVsbG8='], system: 'Read screenshots.' });
    const { body } = call(fetchImpl);
    expect(body.model).toBe('vision-model');
    expect(body.reasoning_effort).toBe('none');
    expect(body.messages[0].content).toBe('Read screenshots. Reply with one JSON object.');
    expect(body.messages[1].content).toEqual([{ type: 'text', text: 'Read the questions.' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,aGVsbG8=' } }]);
  });

  it('does not call out without a key, and reports a refused key without retrying', async () => {
    const none = vi.fn();
    expect(await new OllamaLlmService(groq({ LLM_API_KEY: '' }), none as FetchLike).generateJson('x', schema)).toMatchObject({ status: 'unclear', errorCode: 'not_configured', error: expect.stringMatching(/LLM_API_KEY is not set/) });
    expect(none).not.toHaveBeenCalled();
    const refused = vi.fn(async () => new Response('{"error":{"message":"Invalid API Key","code":"invalid_api_key"}}', { status: 401 }));
    const result = await new OllamaLlmService(groq(), refused as FetchLike).generateJson('x', schema);
    expect(result).toMatchObject({ errorCode: 'not_configured', error: expect.stringMatching(/Groq refused the API key/) });
    expect(refused).toHaveBeenCalledTimes(1);
    expect(result.error).not.toContain('test-key-not-real');
  });

  it('names a model the provider does not have', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"error":{"code":"model_not_found"}}', { status: 404 }));
    expect(await new OllamaLlmService(groq(), fetchImpl as FetchLike).generateJson('x', schema)).toMatchObject({ errorCode: 'model_missing', error: "Groq has no model 'qwen/qwen3-32b'. Pick one from its model list (docs/groq-setup.md)." });
  });

  it('waits for Retry-After on a free-tier 429, then retries', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response('{"error":{"code":"rate_limit_exceeded"}}', { status: 429, headers: { 'retry-after': '0' } }))
      .mockResolvedValueOnce(completion('{"score": 5}'));
    expect(await new OllamaLlmService(groq(), fetchImpl as FetchLike).generateJson('x', schema)).toMatchObject({ status: 'ok', value: { score: 5 } });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const noHint = vi.fn(async () => new Response('{}', { status: 429 }));
    expect(await new OllamaLlmService(groq(), noHint as FetchLike).generateJson('x', schema)).toMatchObject({ errorCode: 'rate_limited', error: 'Groq free-tier limit reached.' });
    expect(noHint).toHaveBeenCalledTimes(1);
  });

  it('retries once when the provider cannot be reached', async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError('fetch failed'); });
    expect(await new OllamaLlmService(groq(), fetchImpl as FetchLike).generateJson('x', schema)).toMatchObject({ errorCode: 'ai_unreachable', error: expect.stringMatching(/^Groq is not reachable at https:\/\/api\.groq\.com\/openai\/v1/) });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('provider settings', () => {
  it('defaults to local Ollama for chat and embeddings', () => {
    const config = new ConfigService({});
    expect(chatProvider(config)).toMatchObject({ kind: 'ollama', baseUrl: 'http://127.0.0.1:11434', label: 'Ollama' });
    expect(embeddingProvider(config)).toMatchObject({ kind: 'ollama', label: 'Ollama' });
  });
  it('keeps embeddings on Ollama when only chat moves to Groq', () => {
    const config = groq({ OLLAMA_URL: 'http://ollama:11434/' });
    expect(chatProvider(config)).toMatchObject({ kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', label: 'Groq' });
    expect(embeddingProvider(config)).toMatchObject({ kind: 'ollama', baseUrl: 'http://ollama:11434' });
  });
  it('names common hosts and refuses unknown provider names', () => {
    expect(providerLabel('openai', 'https://openrouter.ai/api/v1')).toBe('OpenRouter');
    expect(providerLabel('openai', 'http://127.0.0.1:11434/v1')).toBe('Ollama');
    expect(providerLabel('openai', 'https://example.com/v1')).toBe('Cloud AI');
    expect(() => chatProvider(new ConfigService({ LLM_PROVIDER: 'gemini' }))).toThrow('LLM_PROVIDER must be "ollama" or "openai"');
  });
  it('reads Retry-After in seconds and caps it', () => {
    expect(retryAfterSeconds(new Response('', { headers: { 'retry-after': '7' } }))).toBe(7);
    expect(retryAfterSeconds(new Response('', { headers: { 'retry-after': '600' } }))).toBe(30);
    expect(retryAfterSeconds(new Response(''))).toBeNull();
  });
  it('gets embeddings from an OpenAI-compatible /embeddings endpoint', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ data: [{ embedding: [0.1, 0.2] }] }), { status: 200 }));
    const provider = embeddingProvider(new ConfigService({ EMBEDDING_PROVIDER: 'openai', EMBEDDING_BASE_URL: 'https://api.example.com/v1', EMBEDDING_API_KEY: 'k' }));
    expect(await embedOne(provider, 'nomic-embed-text-v1_5', 'hello', 1000, fetchImpl)).toEqual([0.1, 0.2]);
    const { url, headers, body } = call(fetchImpl);
    expect([url, headers.Authorization, body]).toEqual(['https://api.example.com/v1/embeddings', 'Bearer k', { model: 'nomic-embed-text-v1_5', input: 'hello' }]);
  });
});

describe('GET /ai/status with Groq', () => {
  afterEach(() => vi.unstubAllGlobals());
  const models = (ids: string[]) => new Response(JSON.stringify({ data: ids.map((id) => ({ id })) }), { status: 200 });
  const tags = (names: string[]) => new Response(JSON.stringify({ models: names.map((name) => ({ name })) }), { status: 200 });
  const config = groq({ EMBEDDING_MODEL: 'nomic-embed-text' });

  it('is ready when Groq has the chat model and Ollama has the embedding model', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('/models') ? models(['qwen/qwen3-32b']) : tags(['nomic-embed-text:latest']))));
    await expect(new AiController(new AiQueue(), config).status({ id: 'local', email: 'local@applymate.local' })).resolves.toMatchObject({ ollama: 'Groq (chat) and Ollama (embeddings) are ready.', provider: 'Groq', embeddingProvider: 'Ollama' });
  });
  it('names a refused key and a missing model', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('/models') ? new Response('{}', { status: 401 }) : tags([]))));
    await expect(new AiController(new AiQueue(), config).status({ id: 'local', email: 'local@applymate.local' })).resolves.toMatchObject({ ollama: 'Groq refused the API key · Ollama has no model nomic-embed-text.' });
  });
});
