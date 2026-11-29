/**
 * Re-reads the law behind each requirement in its current official text (see src/data/official/legal-bases.ts,
 * `verify`), so a legal basis is checked against the version in force, not only once by hand.
 *
 *  - law.go.kr (국가법령정보센터): the article page names the version in force (lsiSeq, 시행일). The full text of that
 *    version comes from the same viewer endpoint the site's own page loads (LSW/lsInfoR.do, administrative rules
 *    LSW/admRulInfoR.do; robots.txt allows everything). Every quoted fragment must appear in the cited article.
 *  - any other official file (a PDF on fda.gov.ph, asean.org, …): its SHA-256 must equal the one recorded when the
 *    quote was matched by hand — the published file has not changed since.
 *
 * Pure helpers are exported for tests; `checkLawSpec` does the network part.
 */
import { createHash } from 'node:crypto';

/** Same text, whatever the spacing, middle dots or quote marks (law.go.kr uses ㆍ and “ ”). */
export function normalizeLawText(s) {
  return String(s)
    .normalize('NFC')
    .replace(/[ㆍ·・‧∙•]/g, '·')
    .replace(/[“”″„]/g, '"')
    .replace(/[‘’′]/g, "'")
    .replace(/[\s ​]+/g, '');
}

const decodeEntities = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');

/** Visible text of an HTML document (scripts and styles dropped). */
export function htmlText(html) {
  return decodeEntities(
    String(html)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

/** "제17조의2" → { jo: 17, br: 2 }; null for anything else. */
export function parseArticle(label) {
  const m = /^제(\d+)조(?:의(\d+))?$/.exec(String(label ?? '').trim());
  return m ? { jo: Number(m[1]), br: m[2] ? Number(m[2]) : 0 } : null;
}

/**
 * A law.go.kr URL as written in legal-bases.ts: /법령/<name>[/제N조] or /행정규칙/<name>[/제N조].
 * Returns null for anything else (another host, another kind of page).
 */
export function parseLawUrl(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || !/^(www\.)?law\.go\.kr$/.test(u.hostname)) return null;
  const parts = decodeURIComponent(u.pathname).split('/').filter(Boolean);
  if (parts.length < 2 || (parts[0] !== '법령' && parts[0] !== '행정규칙')) return null;
  const article = parts[2] && parseArticle(parts[2]) ? parts[2] : undefined;
  if (parts[2] && !article) return null;
  return { kind: parts[0] === '법령' ? 'law' : 'admrule', name: parts[1], article };
}

const hidden = (html, name) => new RegExp(`<input[^>]*\\bname="${name}"[^>]*\\bvalue="([^"]*)"`, 'i').exec(html)?.[1] ?? new RegExp(`<input[^>]*\\bvalue="([^"]*)"[^>]*\\bname="${name}"`, 'i').exec(html)?.[1];

/** The version a law.go.kr page shows (its viewer form's hidden fields). */
export function parseLawPage(html, kind) {
  if (kind === 'admrule') {
    const seq = hidden(html, 'admRulSeq');
    return seq ? { seq, efYd: hidden(html, 'efYd') || undefined, notice: hidden(html, 'prmlNo') || undefined, title: hidden(html, 'admNm') || undefined } : null;
  }
  const seq = hidden(html, 'lsiSeq');
  return seq ? { seq, efYd: hidden(html, 'efYd') || undefined } : null;
}

/** "[시행 2026. 10. 8.] [법률 제21525호, 2026. 4. 7., 타법개정]" from a law body, when present. */
export function parseVersionLine(bodyText) {
  const m = /\[시행\s*[\d.\s]+\]\s*\[[^\]]{4,80}\]/.exec(bodyText);
  return m ? m[0].replace(/\s+/g, ' ').trim() : undefined;
}

/**
 * The text of one article (all of its headings, in case the body repeats one) — from the heading "제N조(" or
 * "제N조의M(" to the next article heading.
 */
export function articleText(bodyText, label) {
  const a = parseArticle(label);
  if (!a) return '';
  const head = a.br ? `제${a.jo}조의${a.br}(` : `제${a.jo}조(`;
  const next = /제\d+조(?:의\d+)?\(/g;
  const out = [];
  let from = 0;
  for (;;) {
    const i = bodyText.indexOf(head, from);
    if (i < 0) break;
    // "제5조(" must not be the tail of "제15조(" or "제5조의2("
    const prev = bodyText[i - 1];
    if (prev && /\d/.test(prev)) {
      from = i + head.length;
      continue;
    }
    next.lastIndex = i + head.length;
    const n = next.exec(bodyText);
    out.push(bodyText.slice(i, n ? n.index : undefined));
    from = i + head.length;
  }
  return out.join('\n');
}

/** Fragments (normalised) that the text does not contain. */
export function missingFragments(text, fragments) {
  const t = normalizeLawText(text);
  return fragments.filter((f) => !t.includes(normalizeLawText(f)));
}

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** No answer, or a server error: says nothing about the text (the sync keeps the last answered check). */
const transient = (res) => !(res.status >= 200 && res.status < 500);

const ymd = (d8) => (d8 && /^\d{8}$/.test(d8) ? `${d8.slice(0, 4)}-${d8.slice(4, 6)}-${d8.slice(6, 8)}` : undefined);

/**
 * Checks one `verify` spec. `get(url, opts)` → { status, text } (text) or { status, buf } (opts.binary).
 * Result: { url, kind, ok, … } — never throws.
 */
export async function checkLawSpec(spec, get, cache = new Map()) {
  const base = { url: spec.url };
  const law = parseLawUrl(spec.url);
  if (law) {
    try {
      // an administrative rule's page is the whole rule; its article is cut from the text below
      const pageUrl = law.kind === 'admrule' && law.article ? spec.url.slice(0, spec.url.lastIndexOf('/')) : spec.url;
      const pageRes = await get(pageUrl, {});
      const page = pageRes.status === 200 ? parseLawPage(pageRes.text, law.kind) : null;
      if (!page) return { ...base, kind: 'law', ok: false, transient: transient(pageRes), error: `law page: HTTP ${pageRes.status || pageRes.error || '?'}${pageRes.status === 200 ? ' (version not found)' : ''}` };
      const key = `${law.kind}:${page.seq}:${page.efYd ?? ''}`;
      let body = cache.get(key);
      if (!body) {
        const bodyUrl =
          law.kind === 'law'
            ? `https://www.law.go.kr/LSW/lsInfoR.do?lsiSeq=${page.seq}&efYd=${page.efYd ?? ''}&chrClsCd=010202&urlMode=lsInfoP&ancYnChk=0`
            : `https://www.law.go.kr/LSW/admRulInfoR.do?admRulSeq=${page.seq}&chrClsCd=010202`;
        const bodyRes = await get(bodyUrl, {});
        if (bodyRes.status !== 200 || !bodyRes.text) return { ...base, kind: 'law', ok: false, transient: transient(bodyRes), error: `law text: HTTP ${bodyRes.status || bodyRes.error || '?'}` };
        body = htmlText(bodyRes.text);
        cache.set(key, body);
      }
      const version =
        law.kind === 'law'
          ? parseVersionLine(body)
          : [page.title, page.notice ? `고시 제${page.notice}호` : '', page.efYd ? `시행 ${ymd(page.efYd)}` : ''].filter(Boolean).join(' · ') || undefined;
      const scope = law.article ? articleText(body, law.article) : body;
      if (law.article && !scope) return { ...base, kind: 'law', ok: false, seq: page.seq, effective: ymd(page.efYd), version, error: `${law.article} not found in the current text` };
      const fragments = spec.fragments ?? [];
      const missing = missingFragments(scope, fragments);
      return { ...base, kind: 'law', ok: fragments.length > 0 && missing.length === 0, seq: page.seq, effective: ymd(page.efYd), version, found: fragments.length - missing.length, total: fragments.length, ...(missing.length ? { missing } : {}) };
    } catch (e) {
      return { ...base, kind: 'law', ok: false, transient: true, error: String(e?.message ?? e) };
    }
  }
  if (spec.fragments?.length && !spec.sha256) {
    // an official HTML page (not law.go.kr): the quoted fragments must still be on it
    try {
      const res = await get(spec.url, {});
      if (res.status !== 200 || !res.text) return { ...base, kind: 'page', ok: false, transient: transient(res), error: `HTTP ${res.status || res.error || '?'}` };
      const missing = missingFragments(htmlText(res.text), spec.fragments);
      return { ...base, kind: 'page', ok: missing.length === 0, found: spec.fragments.length - missing.length, total: spec.fragments.length, ...(missing.length ? { missing } : {}) };
    } catch (e) {
      return { ...base, kind: 'page', ok: false, transient: true, error: String(e?.message ?? e) };
    }
  }
  if (spec.sha256) {
    try {
      const res = await get(spec.url, { binary: true });
      if (res.status !== 200 || !res.buf) return { ...base, kind: 'file', ok: false, transient: transient(res), error: `HTTP ${res.status || res.error || '?'}` };
      const hash = sha256(res.buf);
      return { ...base, kind: 'file', ok: hash === spec.sha256, sha256: hash, bytes: res.buf.length, ...(hash === spec.sha256 ? {} : { error: 'the published file changed since the quote was matched' }) };
    } catch (e) {
      return { ...base, kind: 'file', ok: false, transient: true, error: String(e?.message ?? e) };
    }
  }
  return { ...base, kind: 'none', ok: false, error: 'nothing to check (no law.go.kr URL, no sha256)' };
}
