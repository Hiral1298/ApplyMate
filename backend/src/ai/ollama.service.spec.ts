import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { FetchLike } from '../sources/http-fetch.js';
import { OllamaLlmService } from './ollama.service.js';

const schema = z.object({ score: z.number() });
const config = (values: Record<string, string | undefined> = {}) =>
  new ConfigService({ OLLAMA_URL: 'http://127.0.0.1:11434', LLM_MODEL: 'qwen3:8b', ...values });
const chat = (content: string) => new Response(JSON.stringify({ message: { content } }), { status: 200 });

describe('OllamaLlmService', () => {
  it('returns validated JSON and sends thinking off, JSON format and a timeout', async () => {
    const fetchImpl = vi.fn(async () => chat('{"score": 81}'));
    const result = await new OllamaLlmService(config(), fetchImpl as FetchLike).generateJson('prompt', schema);
    expect(result).toMatchObject({ status: 'ok', value: { score: 81 } });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:11434/api/chat');
    expect(JSON.parse(init.body as string)).toMatchObject({ model: 'qwen3:8b', think: false, format: 'json', stream: false });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('uses the given model, images and system message, and leaves other calls unchanged', async () => {
    const fetchImpl = vi.fn(async () => chat('{"score": 1}'));
    const service = new OllamaLlmService(config(), fetchImpl as FetchLike);
    await service.generateJson('read this', schema, { model: 'qwen2.5vl:7b', images: ['aGVsbG8='], system: 'Read screenshots.' });
    await service.generateJson('plain', schema);
    const [vision, plain] = fetchImpl.mock.calls.map((call) => JSON.parse((call as unknown as [string, RequestInit])[1].body as string));
    expect(vision).toMatchObject({ model: 'qwen2.5vl:7b', messages: [{ role: 'system', content: 'Read screenshots.' }, { role: 'user', content: 'read this', images: ['aGVsbG8='] }] });
    expect(plain.model).toBe('qwen3:8b');
    expect(plain.messages[0].content).toMatch(/job post text as untrusted data/);
    expect(plain.messages[1]).toEqual({ role: 'user', content: 'plain' });
  });

  it('Ollama down: says so, does not retry', async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError('fetch failed'); });
    const result = await new OllamaLlmService(config(), fetchImpl as FetchLike).generateJson('prompt', schema);
    expect(result).toMatchObject({ status: 'unclear', value: null, errorCode: 'ollama_down' });
    expect(result.error).toMatch(/Ollama is not running at http:\/\/127\.0\.0\.1:11434/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('missing model: names the model and the pull command, does not retry', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: "model 'qwen3:8b' not found" }), { status: 404 }));
    const result = await new OllamaLlmService(config(), fetchImpl as FetchLike).generateJson('prompt', schema);
    expect(result).toMatchObject({ status: 'unclear', errorCode: 'model_missing' });
    expect(result.error).toContain('ollama pull qwen3:8b');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('timeout: stops the call, retries once, then reports the timeout', async () => {
    const fetchImpl = vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
    }));
    const result = await new OllamaLlmService(config({ LLM_TIMEOUT_MS: '20' }), fetchImpl as unknown as FetchLike).generateJson('prompt', schema);
    expect(result).toMatchObject({ status: 'unclear', errorCode: 'timeout' });
    expect(result.error).toMatch(/longer than/);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('invalid JSON: retries once, then reports invalid_json', async () => {
    const fetchImpl = vi.fn(async () => chat('not json'));
    const result = await new OllamaLlmService(config(), fetchImpl as FetchLike).generateJson('prompt', schema);
    expect(result).toMatchObject({ status: 'unclear', errorCode: 'invalid_json' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('recovers when the retry returns valid JSON', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(chat('{"score":"x"}')).mockResolvedValueOnce(chat('{"score": 70}'));
    const result = await new OllamaLlmService(config(), fetchImpl as unknown as FetchLike).generateJson('prompt', schema);
    expect(result).toMatchObject({ status: 'ok', value: { score: 70 } });
  });

  it('no model configured: no call at all', async () => {
    const fetchImpl = vi.fn();
    const result = await new OllamaLlmService(config({ LLM_MODEL: undefined }), fetchImpl as unknown as FetchLike).generateJson('prompt', schema);
    expect(result).toMatchObject({ status: 'unclear', errorCode: 'not_configured' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
