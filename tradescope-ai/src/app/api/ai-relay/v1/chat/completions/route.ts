/**
 * AI relay — forwards OpenAI-compatible chat requests to the 모두의 AI 실험실 gateway (gateway.aitestbed.kr).
 *
 * The gateway accepts connections from Korean IP addresses only, and trade.한국 runs in Singapore. This route runs on
 * the Vercel deployment of the same app (region icn1, Seoul) and is the address trade.한국 uses as AI_BASE_URL
 * (…/api/ai-relay/v1). It is off unless all three settings are present in that deployment's environment:
 *   AI_RELAY_SECRET        ≥ 32 characters; callers send it as `Authorization: Bearer <secret>` (trade.한국's AI_API_KEY)
 *   AI_RELAY_UPSTREAM_URL  e.g. https://gateway.aitestbed.kr/v1
 *   AI_RELAY_UPSTREAM_KEY  the gateway key (never leaves the relay)
 * Only allowed models pass (AI_RELAY_MODELS, comma-separated; default claude-opus-5-5,gpt-6.1-sol), only known body
 * fields are forwarded, bodies are size-limited, and a caller that goes away cancels the upstream request.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_BODY = 200_000;
const UPSTREAM_TIMEOUT_MS = 55_000;
const DEFAULT_MODELS = ['claude-opus-5-5', 'gpt-6.1-sol'];

function relayConfig() {
  const secret = process.env.AI_RELAY_SECRET?.trim() ?? '';
  const upstream = (process.env.AI_RELAY_UPSTREAM_URL?.trim() ?? '').replace(/\/+$/, '');
  const key = process.env.AI_RELAY_UPSTREAM_KEY?.trim() ?? '';
  const models = (process.env.AI_RELAY_MODELS?.trim() || DEFAULT_MODELS.join(','))
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  if (secret.length < 32 || !/^https:\/\//.test(upstream) || !key) return null;
  return { secret, upstream, key, models };
}

const digest = (s: string) => createHash('sha256').update(s, 'utf8').digest();
function authorised(req: Request, secret: string): boolean {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '');
  return !!m && timingSafeEqual(digest(m[1].trim()), digest(secret));
}

const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** Pass-through of the fields an OpenAI-compatible chat request uses; anything else is dropped. */
function cleanBody(x: Record<string, unknown>) {
  const out: Record<string, unknown> = { model: x.model, messages: x.messages };
  for (const k of ['temperature', 'max_tokens', 'response_format', 'top_p']) if (x[k] !== undefined) out[k] = x[k];
  return out;
}

export async function POST(req: Request) {
  const cfg = relayConfig();
  if (!cfg) return json({ error: { message: 'not found' } }, 404);
  if (!authorised(req, cfg.secret)) return json({ error: { message: 'unauthorized' } }, 401);
  const text = await req.text();
  if (text.length > MAX_BODY) return json({ error: { message: 'request too large' } }, 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: { message: 'invalid JSON' } }, 400);
  }
  if (!body || typeof body !== 'object' || typeof body.model !== 'string' || !cfg.models.includes(body.model)) return json({ error: { message: 'model not allowed' } }, 400);
  if (!Array.isArray(body.messages) || !body.messages.length) return json({ error: { message: 'messages required' } }, 400);
  try {
    const res = await fetch(`${cfg.upstream}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify(cleanBody(body)),
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)]),
      cache: 'no-store',
    });
    return new Response(await res.text(), { status: res.status, headers: { 'content-type': res.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' } });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return json({ error: { message: timeout ? 'upstream timeout' : 'upstream unreachable' } }, timeout ? 504 : 502);
  }
}

/** Authorised reachability check: can this deployment reach the gateway? (GET /models upstream) */
export async function GET(req: Request) {
  const cfg = relayConfig();
  if (!cfg) return json({ error: { message: 'not found' } }, 404);
  if (!authorised(req, cfg.secret)) return json({ error: { message: 'unauthorized' } }, 401);
  const started = Date.now();
  try {
    const res = await fetch(`${cfg.upstream}/models`, { headers: { authorization: `Bearer ${cfg.key}` }, signal: AbortSignal.timeout(15_000), cache: 'no-store' });
    await res.body?.cancel().catch(() => undefined);
    return json({ ok: res.ok, upstreamStatus: res.status, ms: Date.now() - started, region: process.env.VERCEL_REGION ?? null, models: cfg.models }, 200);
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.name : 'error', ms: Date.now() - started, region: process.env.VERCEL_REGION ?? null }, 200);
  }
}
