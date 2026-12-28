import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { FetchLike } from '../sources/http-fetch.js';
import { AiConfigError, embeddingProvider, embedOne, fallbackChatProvider } from './ai-provider.js';
import { AiUsageService, dailyLimit, kolkataDay, type Take } from './ai-usage.service.js';
import { embeddingRecipe, MatchService } from './match.service.js';
import { OllamaLlmService } from './ollama.service.js';

// Part 4 (D-042): backup chat server, Cloudflare embeddings, a daily AI limit.
// No real keys or network: fetch is a fake.
const schema = z.object({ score: z.number() });
const settings = (values: Record<string, string | undefined> = {}) => new ConfigService({
  LLM_PROVIDER: 'openai', LLM_API_KEY: 'test-groq-key', LLM_MODEL: 'groq-model',
  LLM_FALLBACK_MODEL: 'free-model:free', LLM_FALLBACK_API_KEY: 'test-openrouter-key', ...values,
});
const completion = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
const limited = () => new Response('{"error":{"code":"rate_limit_exceeded"}}', { status: 429, headers: { 'retry-after': '25' } });
const urls = (fetchImpl: ReturnType<typeof vi.fn>) => fetchImpl.mock.calls.map((args) => (args as unknown as [string])[0]);
const bodyOf = (fetchImpl: ReturnType<typeof vi.fn>, index: number) => JSON.parse((fetchImpl.mock.calls[index] as unknown as [string, RequestInit])[1].body as string);
const usage = (result: Take) => {
  const take = vi.fn(async (_userId: string) => result);
  return { take, service: { take } as unknown as AiUsageService };
};

describe('Backup chat server (OpenRouter)', () => {
  it('is off without LLM_FALLBACK_MODEL and defaults to OpenRouter with it', () => {
    expect(fallbackChatProvider(new ConfigService({}))).toBeNull();
    expect(fallbackChatProvider(settings())).toMatchObject({ kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', label: 'OpenRouter', model: 'free-model:free', visionModel: '' });
  });

  it('goes to the backup at once on a 429, without waiting for Retry-After', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(limited()).mockResolvedValueOnce(completion('{"score": 61}'));
    const started = Date.now();
    const result = await new OllamaLlmService(settings(), fetchImpl as FetchLike).generateJson('Score as JSON.', schema);
    expect(result).toMatchObject({ status: 'ok', value: { score: 61 } });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(urls(fetchImpl)).toEqual(['https://api.groq.com/openai/v1/chat/completions', 'https://openrouter.ai/api/v1/chat/completions']);
    expect(bodyOf(fetchImpl, 1).model).toBe('free-model:free');
    const headers = (fetchImpl.mock.calls[1] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer test-openrouter-key');
  });

  it('uses the backup vision model for images, and skips the backup when it has none', async () => {
    const both = vi.fn().mockResolvedValueOnce(limited()).mockResolvedValueOnce(completion('{"score": 1}'));
    await new OllamaLlmService(settings({ LLM_FALLBACK_VISION_MODEL: 'free-vision:free' }), both as FetchLike).generateJson('Read as JSON.', schema, { model: 'groq-vision', images: ['aGk='] });
    expect(bodyOf(both, 1).model).toBe('free-vision:free');

    const onlyMain = vi.fn().mockResolvedValue(limited());
    const result = await new OllamaLlmService(settings(), onlyMain as FetchLike).generateJson('Read as JSON.', schema, { model: 'groq-vision', images: ['aGk='] });
    expect(result.errorCode).toBe('rate_limited');
    expect(urls(onlyMain).every((url) => url.startsWith('https://api.groq.com'))).toBe(true);
  }, 70_000);

  it('does not use the backup for a wrong model name, and names both failures', async () => {
    const missing = vi.fn().mockResolvedValue(new Response('{"error":{"code":"model_not_found"}}', { status: 404 }));
    const result = await new OllamaLlmService(settings(), missing as FetchLike).generateJson('Score as JSON.', schema);
    expect(result.errorCode).toBe('model_missing');
    expect(missing).toHaveBeenCalledTimes(1);

    const down = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    const both = await new OllamaLlmService(settings(), down as FetchLike).generateJson('Score as JSON.', schema);
    expect(both.status).toBe('unclear');
    expect(both.error).toMatch(/Groq is not reachable.*Backup \(OpenRouter\): OpenRouter is not reachable/);
  });
});

describe('Daily AI limit', () => {
  it('reads AI_DAILY_LIMIT: a positive whole number, otherwise no limit', () => {
    expect([dailyLimit('50'), dailyLimit('0'), dailyLimit(''), dailyLimit(undefined), dailyLimit('-3'), dailyLimit('2.5'), dailyLimit('lots')]).toEqual([50, 0, 0, 0, 0, 0, 0]);
  });

  it('counts the day in India time', () => {
    expect(kolkataDay(new Date('2026-12-28T18:29:00Z'))).toBe('2026-12-28');
    expect(kolkataDay(new Date('2026-12-28T18:31:00Z'))).toBe('2026-12-29');
  });

  it('a user at the limit gets a clear message and no AI call is made', async () => {
    const fetchImpl = vi.fn();
    const result = await new OllamaLlmService(settings(), fetchImpl as FetchLike, usage({ ok: false, limit: 40 }).service).generateJson('Score as JSON.', schema, { userId: 'user-a' });
    expect(result).toMatchObject({ status: 'unclear', errorCode: 'daily_limit', error: "You have used today's 40 AI requests. More after midnight, India time." });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('counts calls made for a user, not calls made for no one (Hacker News)', async () => {
    const counter = usage({ ok: true });
    const fetchImpl = vi.fn(async () => completion('{"score": 5}'));
    const llm = new OllamaLlmService(settings(), fetchImpl as FetchLike, counter.service);
    await llm.generateJson('Score as JSON.', schema, { userId: 'user-a' });
    await llm.generateJson('Score as JSON.', schema);
    expect(counter.take).toHaveBeenCalledTimes(1);
    expect(counter.take).toHaveBeenCalledWith('user-a');
  });

  it('limits other users in one statement, never the local user, and never blocks AI when counting fails', async () => {
    const queryRawUnsafe = vi.fn(async () => [] as Array<{ calls: number }>);
    const prisma = { $queryRawUnsafe: queryRawUnsafe } as never;
    const service = new AiUsageService(prisma, new ConfigService({ AI_DAILY_LIMIT: '40' }));
    await expect(service.take('user-a', new Date('2026-12-28T10:00:00Z'))).resolves.toEqual({ ok: false, limit: 40 });
    const [sql, ...params] = queryRawUnsafe.mock.calls[0] as unknown as [string, ...unknown[]];
    expect(sql).toMatch(/ON CONFLICT .* DO UPDATE SET "calls" = "ai_usage"."calls" \+ 1\s+WHERE "ai_usage"."calls" < \$3/s);
    expect(params).toEqual(['user-a', '2026-12-28', 40]);

    queryRawUnsafe.mockResolvedValueOnce([]);
    await expect(service.take('local')).resolves.toEqual({ ok: true });
    expect((queryRawUnsafe.mock.calls[1] as unknown as [string])[0]).not.toMatch(/WHERE/);

    queryRawUnsafe.mockRejectedValueOnce(new Error('database down'));
    await expect(service.take('user-a')).resolves.toEqual({ ok: true });
  });
});

describe('Cloudflare embeddings', () => {
  it('uses Workers AI /run/<model> with the account id and token', async () => {
    const provider = embeddingProvider(new ConfigService({ EMBEDDING_PROVIDER: 'cloudflare', CLOUDFLARE_ACCOUNT_ID: 'acc123', EMBEDDING_API_KEY: 'test-cf-token' }));
    expect(provider).toMatchObject({ kind: 'cloudflare', baseUrl: 'https://api.cloudflare.com/client/v4/accounts/acc123/ai', label: 'Cloudflare' });
    const vector = Array.from({ length: 768 }, (_, index) => index / 768);
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ success: true, result: { shape: [1, 768], data: [vector] } }), { status: 200 }));
    await expect(embedOne(provider, '@cf/baai/bge-base-en-v1.5', 'Senior Node.js engineer', 1000, fetchImpl as FetchLike)).resolves.toEqual(vector);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.cloudflare.com/client/v4/accounts/acc123/ai/run/@cf/baai/bge-base-en-v1.5');
    expect(JSON.parse(init.body as string)).toEqual({ text: ['Senior Node.js engineer'] });
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-cf-token');
  });

  it('needs an account id, and gives null on a refused call', async () => {
    expect(() => embeddingProvider(new ConfigService({ EMBEDDING_PROVIDER: 'cloudflare' }))).toThrow(AiConfigError);
    const provider = embeddingProvider(new ConfigService({ EMBEDDING_PROVIDER: 'cloudflare', CLOUDFLARE_ACCOUNT_ID: 'acc123' }));
    const fetchImpl = vi.fn(async () => new Response('{"success":false}', { status: 401 }));
    await expect(embedOne(provider, '@cf/baai/bge-base-en-v1.5', 'x', 1000, fetchImpl as FetchLike)).resolves.toBeNull();
  });
});

describe('Embedding recipe per model', () => {
  const job = { title: 'Senior Backend Engineer', company: 'Acme', description: `<p>${'Node.js and NestJS. '.repeat(500)}</p>` };

  it('keeps the nomic text exactly as before Part 4, so local vectors stay valid', () => {
    expect(embeddingRecipe('nomic-embed-text').version).toBe('nomic-v2-prefixed');
    expect(embeddingRecipe('').version).toBe('nomic-v2-prefixed');
    const text = MatchService.jobEmbeddingText(job, 'nomic-embed-text');
    expect(text.startsWith('search_document: Senior Backend Engineer\nAcme\nNode.js')).toBe(true);
    expect(text).toHaveLength(6000);
    expect(MatchService.resumeEmbeddingText('Node.js engineer')).toBe('search_query: Node.js engineer');
  });

  it('BGE gets plain text within its 512 tokens, and a model change changes the version', () => {
    const recipe = embeddingRecipe('@cf/baai/bge-base-en-v1.5');
    expect(recipe).toMatchObject({ query: '', document: '', maxChars: 1800 });
    expect(MatchService.jobEmbeddingText(job, '@cf/baai/bge-base-en-v1.5')).toHaveLength(1800);
    expect(MatchService.resumeEmbeddingText('Node.js engineer', '@cf/baai/bge-base-en-v1.5')).toBe('Node.js engineer');
    expect(new Set([recipe.version, embeddingRecipe('nomic-embed-text').version, embeddingRecipe('text-embedding-3-small').version]).size).toBe(3);
  });
});
