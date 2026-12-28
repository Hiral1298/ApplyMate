import { Controller, Get, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiUsageService } from './ai-usage.service.js';
import { MatchService } from './match.service.js';
import { runMode } from '../common/run-mode.js';
import { AiQueue } from './ai.queue.js';
import { type AuthUser, CurrentUser } from '../users/current-user.js';
import { authHeaders, chatProvider, embeddingProvider, fallbackChatProvider, type EmbeddingKind, type ProviderSettings } from './ai-provider.js';

/** Model names a provider has: Ollama /api/tags, or OpenAI-compatible /models. */
async function modelNames(provider: ProviderSettings<EmbeddingKind>): Promise<{ ok: true; names: string[] } | { ok: false; status: number | null }> {
  try {
    const url = provider.kind === 'ollama' ? `${provider.baseUrl}/api/tags` : `${provider.baseUrl}/models`;
    const response = await fetch(url, { headers: authHeaders(provider), signal: AbortSignal.timeout(3000) });
    if (!response.ok) return { ok: false, status: response.status };
    const payload = await response.json() as { models?: Array<{ name?: string }>; data?: Array<{ id?: string }> };
    const names = provider.kind === 'ollama' ? (payload.models ?? []).map((model) => model.name ?? '') : (payload.data ?? []).map((model) => model.id ?? '');
    return { ok: true, names };
  } catch {
    return { ok: false, status: null };
  }
}

const present = (names: string[], configured: string) => names.some((name) => name === configured || name.startsWith(`${configured}:`));

@Controller('ai')
export class AiController {
  constructor(
    private readonly queue: AiQueue,
    private readonly config: ConfigService,
    @Optional() private readonly usage?: AiUsageService,
    @Optional() private readonly matches?: MatchService,
  ) {}

  // `ollama` keeps its name for the frontend; it now describes whichever AI is in use.
  @Get('status')
  async status(@CurrentUser() user: AuthUser) {
    const chat = chatProvider(this.config);
    const embed = embeddingProvider(this.config);
    const llmModel = this.config.get<string>('LLM_MODEL') ?? '';
    const embeddingModel = this.config.get<string>('EMBEDDING_MODEL') ?? '';
    const backup = fallbackChatProvider(this.config);
    const usage = this.usage ? await this.usage.today(user.id) : { used: 0, limit: 0 };
    // Serverless: "Score top 20" is a saved plan the page works through (steps: true), D-043.
    const steps = runMode() === 'serverless';
    const plan = steps && this.matches ? await this.matches.planProgress(user.id) : null;
    const base = {
      ...(plan ?? this.queue.progress(user.id)), steps, llmModel, embeddingModel, provider: chat.label, embeddingProvider: embed.label,
      fallbackProvider: backup ? backup.label : null,
      // AI calls today and the daily limit (0 = no limit), D-042.
      aiCallsToday: usage.used, aiDailyLimit: usage.limit,
    };

    if (chat.kind === 'ollama' && embed.kind === 'ollama' && embed.baseUrl === chat.baseUrl) {
      const result = await modelNames(chat);
      if (!result.ok) return { ...base, ollama: result.status === null ? `Ollama is not running at ${chat.baseUrl}` : 'Ollama is running but returned an error.' };
      const missing = [llmModel, embeddingModel].filter((model) => model && !present(result.names, model));
      if (missing.length > 0) return { ...base, ollama: `Missing Ollama model(s): ${missing.join(', ')}` };
      return { ...base, ollama: 'Ollama is ready.' };
    }

    // Chat and embeddings on different servers (for example Groq + local Ollama).
    const problems: string[] = [];
    for (const [provider, models] of [[chat, [llmModel]], [embed, [embeddingModel]]] as const) {
      if (provider.kind !== 'ollama' && !provider.apiKey && provider.label !== 'Ollama') { problems.push(`${provider.label}: API key not set`); continue; }
      // Workers AI has no model list for an API token; its first embedding call shows a problem.
      if (provider.kind === 'cloudflare') continue;
      const result = await modelNames(provider);
      if (!result.ok) {
        problems.push(result.status === 401 || result.status === 403 ? `${provider.label} refused the API key` : `${provider.label} is not reachable at ${provider.baseUrl}`);
        continue;
      }
      const missing = models.filter((model) => model && !present(result.names, model));
      if (missing.length > 0) problems.push(`${provider.label} has no model ${missing.join(', ')}`);
    }
    if (problems.length > 0) return { ...base, ollama: `${problems.join(' · ')}.` };
    return { ...base, ollama: chat.label === embed.label ? `${chat.label} is ready.` : `${chat.label} (chat) and ${embed.label} (embeddings) are ready.` };
  }
}
