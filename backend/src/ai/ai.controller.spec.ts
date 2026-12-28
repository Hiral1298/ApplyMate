import { ConfigService } from '@nestjs/config';
import { AiController } from './ai.controller.js';
import { AiQueue } from './ai.queue.js';

const config = new ConfigService({ OLLAMA_URL: 'http://127.0.0.1:11434', LLM_MODEL: 'qwen3:8b', EMBEDDING_MODEL: 'nomic-embed-text' });
const tags = (names: string[]) => new Response(JSON.stringify({ models: names.map((name) => ({ name })) }), { status: 200 });

describe('GET /ai/status', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reports ready when both models are installed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => tags(['qwen3:8b', 'nomic-embed-text:latest'])));
    await expect(new AiController(new AiQueue(), config).status({ id: 'local', email: 'local@applymate.local' })).resolves.toMatchObject({ ollama: 'Ollama is ready.', running: false });
  });

  it('names a missing model', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => tags(['nomic-embed-text:latest'])));
    await expect(new AiController(new AiQueue(), config).status({ id: 'local', email: 'local@applymate.local' })).resolves.toMatchObject({ ollama: 'Missing Ollama model(s): qwen3:8b' });
  });

  it('says Ollama is not running when it cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
    await expect(new AiController(new AiQueue(), config).status({ id: 'local', email: 'local@applymate.local' })).resolves.toMatchObject({ ollama: 'Ollama is not running at http://127.0.0.1:11434' });
  });
});
