/**
 * OpenAI-compatible chat adapter (server-side only).
 *
 * Works with any endpoint that implements `POST {AI_BASE_URL}/chat/completions`:
 * the shared "모두의 AI 실험실" key, OpenAI, Anthropic's OpenAI-compatible endpoint, Azure-style proxies,
 * vLLM / Ollama / LM Studio, etc. Every failure is converted into a typed result so callers can fall back
 * to the simulation engine instead of surfacing an error to the user.
 */

import { getSetting } from '@/lib/settings';

export interface AiConfig {
  enabled: boolean;
  apiKey?: string;
  baseUrl: string;
  /** the first of `models` */
  model: string;
  /** AI_MODEL may list several, comma-separated: they are asked at the same time (see raceModels) */
  models: string[];
  timeoutMs: number;
  temperature?: number;
  maxTokens?: number;
  jsonMode: boolean;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type ChatResult =
  | { ok: true; content: string; model: string; latencyMs: number }
  | { ok: false; reason: string; latencyMs: number };

const numberEnv = (v: string | undefined): number | undefined => {
  if (!v || !v.trim()) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

/** Read on every call: environment variable → value saved on /admin → default (see lib/settings). */
export function getAiConfig(): AiConfig {
  const apiKey = getSetting('AI_API_KEY') || undefined;
  const baseUrl = (getSetting('AI_BASE_URL') || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const timeout = numberEnv(getSetting('AI_TIMEOUT_MS'));
  const models = [
    ...new Set(
      (getSetting('AI_MODEL') || 'gpt-4o-mini')
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean),
    ),
  ];
  if (!models.length) models.push('gpt-4o-mini');
  return {
    enabled: !!apiKey && getSetting('AI_DISABLED') !== 'true',
    apiKey,
    baseUrl,
    model: models[0],
    models,
    // non-positive values would make every call time out immediately
    timeoutMs: timeout !== undefined && timeout > 0 ? timeout : 15_000,
    temperature: numberEnv(getSetting('AI_TEMPERATURE')),
    maxTokens: numberEnv(getSetting('AI_MAX_TOKENS')),
    jsonMode: getSetting('AI_JSON_MODE') === 'true',
  };
}

/** Safe-to-expose status (never includes the key). */
export function publicAiStatus() {
  const cfg = getAiConfig();
  let host = '';
  try {
    host = new URL(cfg.baseUrl).host;
  } catch {
    host = 'invalid-url';
  }
  return { enabled: cfg.enabled, model: cfg.enabled ? cfg.models.join(', ') : null, provider: cfg.enabled ? host : null };
}

/**
 * `model` picks one of the configured models (default: the first); `signal` cancels the request from outside (a
 * faster model already answered — reported as 'cancelled').
 */
export async function chatCompletion(messages: ChatMessage[], overrides: { timeoutMs?: number; model?: string; signal?: AbortSignal } = {}): Promise<ChatResult> {
  const cfg = getAiConfig();
  const started = Date.now();
  if (!cfg.enabled || !cfg.apiKey) return { ok: false, reason: 'no-api-key', latencyMs: 0 };
  if (overrides.signal?.aborted) return { ok: false, reason: 'cancelled', latencyMs: 0 };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), overrides.timeoutMs ?? cfg.timeoutMs);
  const onCancel = () => controller.abort();
  overrides.signal?.addEventListener('abort', onCancel, { once: true });
  try {
    // Keep the body minimal for maximum compatibility across OpenAI-compatible providers.
    const body: Record<string, unknown> = { model: overrides.model ?? cfg.model, messages };
    if (cfg.temperature !== undefined) body.temperature = cfg.temperature;
    if (cfg.maxTokens !== undefined) body.max_tokens = cfg.maxTokens;
    if (cfg.jsonMode) body.response_format = { type: 'json_object' };

    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return { ok: false, reason: `http-${res.status}`, latencyMs: Date.now() - started };
    }
    const json = (await res.json()) as { model?: string; choices?: Array<{ message?: { content?: unknown } }> };
    const raw = json.choices?.[0]?.message?.content;
    const content = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.map((p) => (typeof p === 'object' && p && 'text' in p ? String((p as { text: unknown }).text) : '')).join('') : '';
    if (!content.trim()) return { ok: false, reason: 'empty-response', latencyMs: Date.now() - started };
    return { ok: true, content, model: json.model || overrides.model || cfg.model, latencyMs: Date.now() - started };
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError';
    const reason = aborted ? (overrides.signal?.aborted ? 'cancelled' : 'timeout') : err instanceof SyntaxError ? 'invalid-response' : 'network-error';
    return { ok: false, reason, latencyMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
    overrides.signal?.removeEventListener('abort', onCancel);
  }
}

export type ModelFailure = { error: string; latencyMs: number };

/**
 * Asks every configured model at the same time (AI_MODEL lists them, comma-separated). The first result that is not a
 * failure wins and the other requests are cancelled — `attempt` decides what counts, so an answer that fails the
 * grounding check does not win over a slower accepted one. When every model fails, one error names each model's
 * reason. With a single model this is just one call.
 */
export async function raceModels<T extends object>(attempt: (model: string, signal: AbortSignal) => Promise<T | ModelFailure>, models = getAiConfig().models): Promise<T | ModelFailure> {
  if (models.length <= 1) return attempt(models[0] ?? getAiConfig().model, new AbortController().signal);
  const started = Date.now();
  const controllers = models.map(() => new AbortController());
  return new Promise((resolve) => {
    const reasons: string[] = [];
    let left = models.length;
    let settled = false;
    const fail = (i: number, why: string) => {
      reasons[i] = `${models[i]}:${why}`;
      if (--left === 0 && !settled) {
        settled = true;
        resolve({ error: reasons.join(' | ').slice(0, 240), latencyMs: Date.now() - started });
      }
    };
    models.forEach((model, i) => {
      attempt(model, controllers[i].signal).then(
        (r) => {
          if ('error' in r && typeof r.error === 'string') return fail(i, r.error);
          if (settled) return;
          settled = true;
          controllers.forEach((c, j) => j !== i && c.abort());
          resolve(r);
        },
        (e) => fail(i, e instanceof Error ? e.message.slice(0, 60) : 'error'),
      );
    });
  });
}

/** Extract the first JSON object from a model response (handles ```json fences and chatter). */
export function extractJson<T>(text: string): T | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
