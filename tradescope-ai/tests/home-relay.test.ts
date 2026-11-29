/* Home relay (deploy/home-relay): settings are checked, the relay refuses callers without the secret and models
   outside its list, forwards only known fields with the gateway key, and the site reaches it over a Unix socket
   (AI_SOCKET_PATH). A missing socket — the relay PC is off — fails at once. SSH retries back off. */
import http from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { done, ok } from './assert';

const relay = await import('../deploy/home-relay/home-relay.mjs');
const adapter = await import('@/lib/ai-adapter');

const SECRET = 'home-relay-secret-0123456789-abcdefghij';
const tmp = mkdtempSync(path.join(os.tmpdir(), 'home-relay-'));

// ---- settings ----------------------------------------------------------------------------------------------------------
const cfgFile = path.join(tmp, 'home-relay.json');
writeFileSync(cfgFile, JSON.stringify({ gatewayUrl: 'http://not-https/v1', gatewayKey: '', relaySecret: 'short' }));
let threw = '';
try {
  relay.loadConfig(cfgFile);
} catch (e) {
  threw = String((e as Error).message);
}
ok('bad settings are refused with the reasons', /gatewayUrl/.test(threw) && /gatewayKey/.test(threw) && /relaySecret/.test(threw), threw);
writeFileSync(cfgFile, JSON.stringify({ gatewayUrl: 'https://gw.example/v1/', gatewayKey: 'sk-gw', relaySecret: SECRET }));
const loaded = relay.loadConfig(cfgFile);
ok('defaults: models and port', loaded.gatewayUrl === 'https://gw.example/v1' && loaded.models.join() === 'claude-opus-5-5,gpt-6.1-sol' && loaded.port === 8893);

// ---- a fake gateway ------------------------------------------------------------------------------------------------------
const seen: Array<{ auth?: string; body: Record<string, unknown> }> = [];
const gateway = http.createServer((req, res) => {
  let s = '';
  req.on('data', (c) => (s += c));
  req.on('end', () => {
    seen.push({ auth: req.headers.authorization, body: s ? JSON.parse(s) : {} });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ model: 'gpt-6.1-sol', choices: [{ message: { content: 'OK from gateway' } }] }));
  });
});
await new Promise<void>((r) => gateway.listen(0, '127.0.0.1', () => r()));
const gwPort = (gateway.address() as { port: number }).port;

// ---- the relay on a local socket (a named pipe on Windows) --------------------------------------------------------------
const sock = process.platform === 'win32' ? `\\\\.\\pipe\\tradescope-home-relay-test-${process.pid}` : path.join(tmp, 'relay.sock');
const server = relay.createRelay({ gatewayUrl: `http://127.0.0.1:${gwPort}/v1`, gatewayKey: 'sk-gw', relaySecret: SECRET, models: ['gpt-6.1-sol'], port: 0, ssh: null });
await new Promise<void>((r) => server.listen(sock, () => r()));

process.env.AI_SOCKET_PATH = sock;
process.env.AI_BASE_URL = 'http://relay/v1';
process.env.AI_API_KEY = SECRET;
process.env.AI_MODEL = 'gpt-6.1-sol';
let r = await adapter.chatCompletion([{ role: 'user', content: 'hi' }]);
ok('the site reaches the gateway through the socket relay', r.ok && r.content === 'OK from gateway', r);
ok('…with the gateway key, not the relay secret', seen.length === 1 && seen[0].auth === 'Bearer sk-gw');
ok('…and only the known fields', JSON.stringify(Object.keys(seen[0].body).sort()) === '["messages","model"]');
ok('status names the relay socket', /relay socket/.test(String(adapter.publicAiStatus().provider)));

process.env.AI_API_KEY = 'wrong-secret-wrong-secret-wrong-secret';
r = await adapter.chatCompletion([{ role: 'user', content: 'hi' }]);
ok('wrong relay secret → refused (401), gateway not called', !r.ok && r.reason === 'http-401' && seen.length === 1, r);
process.env.AI_API_KEY = SECRET;

r = await adapter.chatCompletion([{ role: 'user', content: 'hi' }], { model: 'claude-opus-5-5' });
ok('model outside the relay list → 400', !r.ok && r.reason === 'http-400', r);

const healthz = await new Promise<number>((resolve) => http.get({ socketPath: sock, path: '/healthz' }, (res) => (res.resume(), resolve(res.statusCode ?? 0))));
ok('tunnel probe /healthz answers without the secret', healthz === 200);

process.env.AI_SOCKET_PATH = process.platform === 'win32' ? '\\\\.\\pipe\\tradescope-no-such-pipe' : path.join(tmp, 'missing.sock');
const t0 = Date.now();
r = await adapter.chatCompletion([{ role: 'user', content: 'hi' }]);
ok('relay PC off (no socket) → fails at once', !r.ok && r.reason === 'network-error' && Date.now() - t0 < 2000, { r, ms: Date.now() - t0 });

// ---- SSH back-off ---------------------------------------------------------------------------------------------------------
ok('first retry after ~30 s', relay.retryDelay(1, () => 0.5) === 30_000);
ok('doubles', relay.retryDelay(3, () => 0.5) === 120_000);
ok('never more than 20 min (+ jitter)', relay.retryDelay(50, () => 1) <= 20 * 60_000 * 1.2 && relay.retryDelay(50, () => 0.5) === 20 * 60_000);

server.close();
gateway.close();
done('home relay');
