/**
 * Re-reads carriers' published service pages for the lanes in src/data/official/public-checks.ts (LANE_SCHEDULES
 * entries with `stops`), so a cross-checked transit time stays the one the carrier publishes today.
 *
 * Maersk service pages (maersk.com/local-information/…/<service>) list the loop's port calls in order, each with the
 * days to the next call; the last call repeats the first. A lane's transit is the sum from a call of the origin to
 * the next call of the destination — one figure per origin call (a loop can call a port twice).
 */
import https from 'node:https';
import { htmlText } from './laws.mjs';

/**
 * GET with a large header limit: maersk.com answers with more header bytes than fetch() accepts
 * (UND_ERR_HEADERS_OVERFLOW). Follows up to 3 redirects. → { status, text } or { status: 0, error }.
 */
export function getLargeHeaders(url, { userAgent, timeoutMs = 45_000, redirects = 3 } = {}) {
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': userAgent ?? 'TradeScopeAI-DataSync/1.0', Accept: 'text/html,*/*' }, maxHeaderSize: 256 * 1024, timeout: timeoutMs }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume();
        resolve(getLargeHeaders(new URL(res.headers.location, url).toString(), { userAgent, timeoutMs, redirects: redirects - 1 }));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', (e) => resolve({ status: 0, text: '', error: e.code ?? e.message }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => resolve({ status: 0, text: '', error: e.code ?? e.message }));
  });
}

/** Port calls of a Maersk service page: [{ port, days }] (days to the next call; 0 for the last). */
export function parseMaerskStops(html) {
  const out = [];
  const re = /title="([^"]+)" class="p-section__route-detail__stop__name">[\s\S]*?<\/a>\s*(?:<div class="p-section__route-detail__stop__duration">([\s\S]*?)<\/div>)?/g;
  for (const m of String(html).matchAll(re)) {
    const d = /(\d+)\s*day/.exec(htmlText(m[2] ?? ''));
    out.push({ port: htmlText(m[1]), days: d ? Number(d[1]) : 0 });
  }
  return out;
}

const same = (a, b) => a.toLowerCase().replace(/[^a-z]/g, '').startsWith(b.toLowerCase().replace(/[^a-z]/g, ''));

/** Transit days from each call of `from` to the next call of `to` (the loop wraps once). */
export function loopTransits(stops, from, to) {
  const n = stops.length;
  if (n < 2) return [];
  // the last call closes the loop (same port as the first): walk the n-1 legs cyclically
  const legs = same(stops[n - 1].port, stops[0].port) ? stops.slice(0, -1) : stops;
  const out = [];
  legs.forEach((s, i) => {
    if (!same(s.port, from)) return;
    let days = 0;
    for (let k = 0; k < legs.length; k++) {
      const cur = legs[(i + k) % legs.length];
      days += cur.days;
      const next = legs[(i + k + 1) % legs.length];
      if (same(next.port, to)) {
        out.push(days);
        return;
      }
    }
  });
  return out;
}

export async function checkSchedule(lane, get) {
  const res = await get(lane.url, {});
  if (res.status !== 200) return { error: `HTTP ${res.status || res.error || '?'}`, transient: !(res.status >= 200 && res.status < 500) };
  const stops = parseMaerskStops(res.text);
  if (stops.length < 2) return { error: 'no port calls found on the page' };
  const transits = loopTransits(stops, lane.stops[0], lane.stops[1]);
  return { transits, ports: stops.map((s) => s.port), ok: transits.includes(lane.transitDays) };
}
