/* AI relay (Vercel, Seoul) and several models: the relay is off without its settings, refuses callers without the
   secret and models outside the list, forwards only known fields with the gateway key, and passes the gateway's
   answer back. With several models the adapter asks them all at once and keeps the first accepted answer. */
import { done, ok } from './assert';

const SECRET = 'relay-secret-0123456789-abcdefghijklmnop';
const route = await import('@/app/api/ai-relay/v1/chat/completions/route');
const adapter = await import('@/lib/ai-adapter');

const req = (body: unknown, auth = `Bearer ${SECRET}`, method = 'POST') =>
  new Request('https://relay.example/api/ai-relay/v1/chat/completions', { method, headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) }, body: method === 'POST' ? JSON.stringify(body) : undefined });
const chat = { model: 'gpt-6.1-sol', messages: [{ role: 'user', content: 'hi' }], evil: 'drop me' };

// ---- off until configured -------------------------------------------------------------------------------------------
let res = await route.POST(req(chat));
ok('relay is off without its settings (404)', res.status === 404);

process.env.AI_RELAY_SECRET = SECRET;
process.env.AI_RELAY_UPSTREAM_URL = 'https://gateway.example/v1/';
process.env.AI_RELAY_UPSTREAM_KEY = 'sk-upstream';
const calls: Array<{ url: string; auth: string | null; body: Record<string, unknown> }> = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith('https://gateway.example/')) {
    calls.push({ url, auth: new Headers(init?.headers).get('authorization'), body: init?.body ? JSON.parse(String(init.body)) : {} });
    if (url.endsWith('/models')) return new Response('{"data":[]}', { status: 200 });
    return new Response(JSON.stringify({ model: 'gpt-6.1-sol', choices: [{ message: { content: 'OK' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return realFetch(input, init);
}) as typeof fetch;

res = await route.POST(req(chat, ''));
ok('no secret → 401', res.status === 401 && calls.length === 0);
res = await route.POST(req(chat, 'Bearer wrong-secret'));
ok('wrong secret → 401', res.status === 401 && calls.length === 0);
res = await route.POST(req({ ...chat, model: 'some-expensive-model' }));
ok('model outside the list → 400, nothing forwarded', res.status === 400 && calls.length === 0);
res = await route.POST(req({ model: 'gpt-6.1-sol', messages: [] }));
ok('no messages → 400', res.status === 400);
const big = { ...chat, messages: [{ role: 'user', content: 'x'.repeat(250_000) }] };
res = await route.POST(req(big));
ok('oversized body → 413', res.status === 413 && calls.length === 0);

res = await route.POST(req(chat));
const out = (await res.json()) as { choices: Array<{ message: { content: string } }> };
ok('forwarded to the gateway with the gateway key', calls.length === 1 && calls[0].url === 'https://gateway.example/v1/chat/completions' && calls[0].auth === 'Bearer sk-upstream');
ok('only known fields forwarded', !('evil' in calls[0].body) && calls[0].body.model === 'gpt-6.1-sol');
ok("the gateway's answer comes back", res.status === 200 && out.choices[0].message.content === 'OK');

res = await route.GET(req(undefined, `Bearer ${SECRET}`, 'GET'));
const health = (await res.json()) as { ok: boolean; upstreamStatus: number };
ok('authorised reachability check', health.ok && health.upstreamStatus === 200);
res = await route.GET(req(undefined, '', 'GET'));
ok('reachability check needs the secret too', res.status === 401);
globalThis.fetch = realFetch;

// ---- several models: all at once, first accepted wins, the others are cancelled ---------------------------------------
process.env.AI_API_KEY = 'k';
process.env.AI_MODEL = ' claude-opus-5-5 , gpt-6.1-sol ,claude-opus-5-5';
const cfg = adapter.getAiConfig();
ok('AI_MODEL lists several models (trimmed, no repeats)', JSON.stringify(cfg.models) === '["claude-opus-5-5","gpt-6.1-sol"]' && cfg.model === 'claude-opus-5-5');
ok('status shows every model', adapter.publicAiStatus().model === 'claude-opus-5-5, gpt-6.1-sol');

const sleep = (ms: number, signal: AbortSignal) => new Promise<boolean>((r) => {
  const t = setTimeout(() => r(true), ms);
  signal.addEventListener('abort', () => (clearTimeout(t), r(false)));
});
const cancelled: string[] = [];
let r = await adapter.raceModels<{ value: string; latencyMs: number }>(async (model, signal) => {
  const finished = await sleep(model === 'gpt-6.1-sol' ? 20 : 200, signal);
  if (!finished) cancelled.push(model);
  return { value: model, latencyMs: 1 };
});
ok('the faster accepted answer wins', 'value' in r && r.value === 'gpt-6.1-sol');
await new Promise((x) => setTimeout(x, 10));
ok('…and the slower request is cancelled', cancelled.includes('claude-opus-5-5'));

r = await adapter.raceModels<{ value: string; latencyMs: number }>(async (model, signal) => {
  await sleep(model === 'gpt-6.1-sol' ? 10 : 40, signal);
  return model === 'gpt-6.1-sol' ? { error: 'ungrounded:12%', latencyMs: 1 } : { value: model, latencyMs: 1 };
});
ok('a rejected fast answer does not win — the slower accepted one does', 'value' in r && r.value === 'claude-opus-5-5');

r = await adapter.raceModels<{ value: string; latencyMs: number }>(async (model) => ({ error: `${model === 'gpt-6.1-sol' ? 'timeout' : 'http-500'}`, latencyMs: 1 }));
ok('all failed → one error naming each model', 'error' in r && r.error.includes('claude-opus-5-5:http-500') && r.error.includes('gpt-6.1-sol:timeout'), r);

process.env.AI_MODEL = 'gpt-6.1-sol';
let seen: string[] = [];
r = await adapter.raceModels<{ value: string; latencyMs: number }>(async (model) => (seen.push(model), { value: model, latencyMs: 1 }));
ok('one model → one request', seen.length === 1 && seen[0] === 'gpt-6.1-sol');

done('ai relay');
