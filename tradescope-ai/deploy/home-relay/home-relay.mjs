#!/usr/bin/env node
/**
 * TradeScope AI — home relay for the 모두의 AI 실험실 gateway.
 *
 * gateway.aitestbed.kr answers only some networks: an ordinary Korean internet line does, the trade.한국 server
 * (Hostinger, Singapore) and cloud servers (even Vercel in Seoul) do not. This program runs on a PC on such a line:
 *
 *   trade.한국 app ──HTTP over a Unix socket──▶ ~/domains/trade.xn--3e0b707e/ai-relay/relay.sock (server)
 *        └─ reverse SSH tunnel (ssh -R, started and watched here) ─▶ 127.0.0.1:<port> on this PC
 *             └─ this relay ──HTTPS──▶ gateway.aitestbed.kr/v1/chat/completions (with the gateway key)
 *
 * The site uses it with AI_SOCKET_PATH=<that socket> and AI_API_KEY=<relaySecret> (see src/lib/ai-adapter.ts). When this
 * PC is off the socket is gone, the site's call fails at once and it answers with its built-in engine.
 *
 * Settings: %USERPROFILE%\.tradescope\home-relay.json (never in git), e.g.
 *   { "gatewayUrl": "https://gateway.aitestbed.kr/v1", "gatewayKey": "sk-…", "relaySecret": "<32+ chars>",
 *     "models": ["claude-opus-5-5", "gpt-6.1-sol"], "port": 8893,
 *     "ssh": { "host": "u922941321@189.49.97.130", "port": 65002, "key": "C:\\Users\\…\\.ssh\\hostinger",
 *              "socket": "/home/u922941321/domains/trade.xn--3e0b707e/ai-relay/relay.sock" } }
 * Log: %USERPROFILE%\.tradescope\home-relay.log
 *
 *   node deploy/home-relay/home-relay.mjs            # relay + tunnel (what the scheduled task runs)
 *   node deploy/home-relay/home-relay.mjs --no-tunnel # relay only, for a local test
 *
 * SSH retries back off (30 s doubling to 20 min, with jitter): quick reconnect loops once got this PC's address blocked
 * by the host's firewall. A tunnel that closes within a minute of starting counts as a failed connection.
 */
import { spawn } from 'node:child_process';
import { createHash, timingSafeEqual } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, statSync, renameSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BODY = 200_000;
const UPSTREAM_TIMEOUT_MS = 55_000;
const RETRY_FIRST_MS = 30_000;
const RETRY_MAX_MS = 20 * 60_000;
const TUNNEL_STABLE_MS = 60_000;

const digest = (s) => createHash('sha256').update(String(s), 'utf8').digest();

/** Settings from the JSON file; throws with a plain message when something required is missing. */
export function loadConfig(file) {
  const c = JSON.parse(readFileSync(file, 'utf8'));
  const problems = [];
  if (!/^https:\/\//.test(c.gatewayUrl ?? '')) problems.push('gatewayUrl (https://…)');
  if (!c.gatewayKey) problems.push('gatewayKey');
  if (!c.relaySecret || String(c.relaySecret).length < 32) problems.push('relaySecret (32+ characters)');
  if (problems.length) throw new Error(`home-relay.json: missing or invalid ${problems.join(', ')}`);
  return {
    gatewayUrl: String(c.gatewayUrl).replace(/\/+$/, ''),
    gatewayKey: String(c.gatewayKey),
    relaySecret: String(c.relaySecret),
    models: Array.isArray(c.models) && c.models.length ? c.models.map(String) : ['claude-opus-5-5', 'gpt-6.1-sol'],
    port: Number(c.port) || 8893,
    ssh: c.ssh ?? null,
  };
}

const sendJson = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

/**
 * The relay: POST /v1/chat/completions (secret, allowed model, known fields only, size limit) → gateway; GET /healthz
 * → {"ok":true} without details (the tunnel probe); GET /v1/health with the secret → can the gateway be reached?
 */
export function createRelay(cfg, { log = () => {} } = {}) {
  const authorised = (req) => {
    const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '');
    return !!m && timingSafeEqual(digest(m[1].trim()), digest(cfg.relaySecret));
  };
  return http.createServer(async (req, res) => {
    const url = (req.url ?? '/').split('?')[0];
    try {
      if (req.method === 'GET' && url === '/healthz') return sendJson(res, 200, { ok: true });
      if (!authorised(req)) return sendJson(res, 401, { error: { message: 'unauthorized' } });
      if (req.method === 'GET' && url === '/v1/health') {
        const started = Date.now();
        try {
          const r = await fetch(`${cfg.gatewayUrl}/models`, { headers: { authorization: `Bearer ${cfg.gatewayKey}` }, signal: AbortSignal.timeout(15_000) });
          await r.body?.cancel().catch(() => undefined);
          return sendJson(res, 200, { ok: r.ok, upstreamStatus: r.status, ms: Date.now() - started, models: cfg.models });
        } catch (e) {
          return sendJson(res, 200, { ok: false, error: e?.name ?? 'error', ms: Date.now() - started });
        }
      }
      if (req.method !== 'POST' || url !== '/v1/chat/completions') return sendJson(res, 404, { error: { message: 'not found' } });
      const chunks = [];
      let size = 0;
      for await (const c of req) {
        size += c.length;
        if (size > MAX_BODY) return sendJson(res, 413, { error: { message: 'request too large' } });
        chunks.push(c);
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return sendJson(res, 400, { error: { message: 'invalid JSON' } });
      }
      if (!body || typeof body.model !== 'string' || !cfg.models.includes(body.model)) return sendJson(res, 400, { error: { message: 'model not allowed' } });
      if (!Array.isArray(body.messages) || !body.messages.length) return sendJson(res, 400, { error: { message: 'messages required' } });
      const clean = { model: body.model, messages: body.messages };
      for (const k of ['temperature', 'max_tokens', 'response_format', 'top_p']) if (body[k] !== undefined) clean[k] = body[k];
      // the caller going away (the site picked another model's answer) cancels the gateway request
      const gone = new AbortController();
      res.on('close', () => {
        if (!res.writableFinished) gone.abort();
      });
      const started = Date.now();
      try {
        const r = await fetch(`${cfg.gatewayUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.gatewayKey}` },
          body: JSON.stringify(clean),
          signal: AbortSignal.any([gone.signal, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)]),
        });
        const text = await r.text();
        res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' });
        res.end(text);
        log(`chat ${body.model} → ${r.status} in ${Date.now() - started} ms`);
      } catch (e) {
        if (gone.signal.aborted) return log(`chat ${body.model} cancelled by the caller after ${Date.now() - started} ms`);
        const timeout = e?.name === 'TimeoutError';
        log(`chat ${body.model} → ${timeout ? 'timeout' : 'gateway unreachable'} after ${Date.now() - started} ms`);
        sendJson(res, timeout ? 504 : 502, { error: { message: timeout ? 'upstream timeout' : 'upstream unreachable' } });
      }
    } catch (e) {
      if (!res.headersSent) sendJson(res, 500, { error: { message: 'relay error' } });
      log(`relay error: ${e?.message ?? e}`);
    }
  });
}

/** Delay before the n-th consecutive failed SSH try (30 s doubling to 20 min, ±20 % jitter). */
export function retryDelay(failures, random = Math.random) {
  const base = Math.min(RETRY_MAX_MS, RETRY_FIRST_MS * 2 ** Math.min(Math.max(failures, 1) - 1, 10));
  return Math.round(base * (0.8 + 0.4 * random()));
}

/** Keeps `ssh -N -R <socket>:127.0.0.1:<port>` running, backing off after failed connections. */
function superviseTunnel(cfg, log) {
  const s = cfg.ssh;
  const args = [
    '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15',
    '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3', '-o', 'ExitOnForwardFailure=yes', '-o', 'StreamLocalBindUnlink=yes',
    '-i', s.key, '-p', String(s.port ?? 22), '-N', '-T', '-R', `${s.socket}:127.0.0.1:${cfg.port}`, s.host,
  ];
  const sshExe = process.platform === 'win32' ? 'C:\\Windows\\System32\\OpenSSH\\ssh.exe' : 'ssh';
  let failures = 0;
  let downSince = 0;
  let staleCleared = false;
  const start = () => {
    const began = Date.now();
    const child = spawn(sshExe, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-300)));
    log(failures ? `tunnel: retry ${failures}` : 'tunnel: connecting');
    const stableTimer = setTimeout(() => {
      if (failures) log(`tunnel: up again after ${failures} failed tries over ${Math.round((Date.now() - downSince) / 60_000)} min`);
      else log('tunnel: up');
      failures = 0;
      staleCleared = false;
    }, TUNNEL_STABLE_MS);
    child.on('exit', (code) => {
      clearTimeout(stableTimer);
      const lived = Date.now() - began;
      // first line of ssh's complaint only, never anything else it printed
      const why = (stderr.split(/\r?\n/).find((l) => l.trim()) ?? `exit ${code}`).slice(0, 120);
      if (lived >= TUNNEL_STABLE_MS) {
        log(`tunnel: closed after ${Math.round(lived / 60_000)} min (${why}); reconnecting`);
        setTimeout(start, 5_000);
        return;
      }
      if (!failures) downSince = Date.now();
      failures += 1;
      // A tunnel that died without a clean close leaves its socket file on the server, and sshd
      // will not bind over it (StreamLocalBindUnlink is a server-side setting). Remove it once
      // per failure streak and try again shortly instead of backing off for hours.
      if (/remote port forwarding failed/i.test(why) && !staleCleared) {
        staleCleared = true;
        log('tunnel: removing stale socket on the server');
        const rm = spawn(sshExe, [
          '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15',
          '-i', s.key, '-p', String(s.port ?? 22), s.host, `rm -f -- '${s.socket.replace(/'/g, '')}'`,
        ], { stdio: 'ignore', windowsHide: true });
        rm.on('exit', () => setTimeout(start, 5_000));
        rm.on('error', () => setTimeout(start, retryDelay(failures)));
        return;
      }
      const delay = retryDelay(failures);
      log(`tunnel: failed (${why}); next try in ${Math.round(delay / 1000)} s`);
      setTimeout(start, delay);
    });
  };
  start();
}

function main() {
  const home = os.homedir();
  const dir = path.join(home, '.tradescope');
  mkdirSync(dir, { recursive: true });
  const logFile = path.join(dir, 'home-relay.log');
  const log = (line) => {
    try {
      if (statSync(logFile, { throwIfNoEntry: false })?.size > 2_000_000) renameSync(logFile, `${logFile}.1`);
    } catch {
      /* ignore */
    }
    appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`);
  };
  let cfg;
  try {
    cfg = loadConfig(process.env.TRADESCOPE_HOME_RELAY_CONFIG || path.join(dir, 'home-relay.json'));
  } catch (e) {
    log(`not started: ${e.message}`);
    console.error(e.message);
    process.exit(1);
  }
  const server = createRelay(cfg, { log });
  server.on('error', (e) => {
    // another copy already listens: leave it running
    log(e.code === 'EADDRINUSE' ? `not started: port ${cfg.port} is in use (another relay is running)` : `server error: ${e.message}`);
    process.exit(e.code === 'EADDRINUSE' ? 0 : 1);
  });
  server.listen(cfg.port, '127.0.0.1', () => {
    log(`relay listening on 127.0.0.1:${cfg.port} → ${cfg.gatewayUrl} (${cfg.models.join(', ')})`);
    if (process.argv.includes('--no-tunnel')) return;
    if (!cfg.ssh?.host || !cfg.ssh?.socket || !cfg.ssh?.key) return log('tunnel: not configured (ssh.host / ssh.socket / ssh.key)');
    superviseTunnel(cfg, log);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
