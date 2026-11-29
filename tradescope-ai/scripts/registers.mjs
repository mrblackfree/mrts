/**
 * Official registers behind the partner list (see src/data/official/registers.ts), re-read by the weekly data sync:
 *
 *  - Philippine FDA verification portal (verification.fda.gov.ph): the JSON search its public page uses
 *    (/api/search?q=…, no key, no captcha). Records are kept only when the establishment / company name is one of
 *    the names listed for the partner — a search hit alone never counts. Licences to operate (LTO) and product
 *    registrations (CPR) with their validity and cancellation flag.
 *  - DART (금융감독원 전자공시): the partner's filing page names the company's DART code; the company overview
 *    (기업개황, /dsae001/selectPopup.ax) gives the registered name, business and corporate registration numbers,
 *    CEO, address, homepage and founding date.
 *
 * Pure parsers are exported for tests; network functions take a `get(url, opts)` → { status, text }.
 */
import { htmlText } from './laws.mjs';

export const FDA_SEARCH = 'https://verification.fda.gov.ph/api/search?q=';

/** "FPD Food International, Inc." and "FPD FOOD INTERNATIONAL INC." are the same name. */
export const normName = (s) =>
  String(s ?? '')
    .toUpperCase()
    .replace(/[’`]/g, "'")
    .replace(/[.,']/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
/** "24 August 2037" or "2029-09-01" → "2037-08-24"; undefined otherwise. */
export function fdaDate(s) {
  const t = String(s ?? '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return t;
  m = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(t);
  const mo = m && MONTHS[m[2].toLowerCase()];
  return mo ? `${m[3]}-${String(mo).padStart(2, '0')}-${m[1].padStart(2, '0')}` : undefined;
}

const LTO_GROUPS = { food: ['lto_food', 'otherEST'], cosmetics: ['lto_cosmetics'] };
const PRODUCT_GROUPS = { food: ['fdafoodproducts'], cosmetics: ['cosmetic_NN'] };
const asRows = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim() || undefined;

/**
 * The records of one search that belong to the partner (`spec`: names, licences, products). Names match exactly or
 * as the start of a longer registered name ("… doing business under the name and style of …").
 */
export function pickFdaRecords(json, spec) {
  const names = spec.names.map(normName);
  const ours = (name) => {
    const n = normName(name);
    return names.some((x) => n === x || n.startsWith(`${x} `));
  };
  const productRe = spec.products ? new RegExp(spec.products, 'i') : null;
  const lto = new Map();
  const cpr = [];
  let cprTotal = 0;
  for (const kind of spec.licences ?? ['food']) {
    for (const group of LTO_GROUPS[kind] ?? []) {
      for (const r of asRows(json?.[group])) {
        const id = clean(r.LTO_NUMBER);
        if (!id || !ours(r.ESTABLISHMENT_NAME)) continue;
        const prev = lto.get(id);
        if (prev && prev.activity) continue; // lto_food (with the activity) wins over the generic list
        lto.set(id, {
          id,
          kind,
          name: clean(r.ESTABLISHMENT_NAME),
          activity: clean(r.PRIMARY_ACTIVITY ?? r.LTO_ACTIVITY_LABEL),
          validUntil: fdaDate(r.LTO_VALIDITY),
          cancelled: r.IS_CANCELED === 'Y',
        });
      }
    }
    if (!productRe) continue;
    for (const group of PRODUCT_GROUPS[kind] ?? []) {
      for (const r of asRows(json?.[group])) {
        if (!ours(r.COMPANY_NAME) || !productRe.test(String(r.PRODUCT_NAME ?? ''))) continue;
        cprTotal++;
        cpr.push({
          id: clean(r.ACCOUNTCODE),
          kind,
          product: clean(r.PRODUCT_NAME),
          brand: clean(r.BRAND_NAME),
          company: clean(r.COMPANY_NAME),
          validUntil: fdaDate(r.DATE_VALIDITY ?? r.NOTIFICATION_VALIDITY),
          cancelled: r.IS_CANCELED === 'Y',
        });
      }
    }
  }
  // licences that let the holder import first (CFRR-…-FI/W-…, or the listed activity), then newest validity; keep a
  // handful (the snapshot ships with the page) — the totals say how many there were
  const byValidity = (a, b) => String(b.validUntil ?? '').localeCompare(String(a.validUntil ?? ''));
  const imports = (r) => (/-F[A-Z/]*I|import/i.test(`${r.id} ${r.activity ?? ''}`) ? 0 : 1);
  const ltos = [...lto.values()].sort((a, b) => imports(a) - imports(b) || byValidity(a, b));
  return { lto: ltos.slice(0, 5), ltoTotal: ltos.length, cpr: cpr.filter((c) => c.id).sort(byValidity).slice(0, 5), cprTotal };
}

/** DART filing page (/dsaf001/main.do?rcpNo=…): the company's DART code and the page title ("컬리/분기보고서/2026.11.10"). */
export function parseDartFiling(html) {
  const code = /openCorpInfoNew\('(\d{8})'/.exec(html)?.[1];
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.trim();
  return code ? { corpCode: code, title } : null;
}

const DART_FIELDS = {
  회사이름: 'name',
  영문명: 'nameEn',
  공시회사명: 'shortName',
  대표자명: 'ceo',
  법인구분: 'corpClass',
  법인등록번호: 'corpNo',
  사업자등록번호: 'bizNo',
  주소: 'address',
  홈페이지: 'homepage',
  업종명: 'industry',
  설립일: 'founded',
};

/** DART company overview (기업개황) → the registered fields; null when the page is not one. */
export function parseDartCompany(html) {
  const out = {};
  for (const m of String(html).matchAll(/<tr>\s*<th[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/g)) {
    const key = DART_FIELDS[htmlText(m[1])];
    if (!key) continue;
    const value = htmlText(m[2].replace(/<button[\s\S]*?<\/button>/gi, ''));
    if (value) out[key] = value;
  }
  return out.name && (out.bizNo || out.corpNo) ? out : null;
}

/**
 * PSE EDGE company information (/companyInformation/form.do?cmpy_id=…), the Philippine Stock Exchange's disclosure
 * system: registered name, sector, incorporation date, address, website. null when the page is not one.
 */
export function parsePseCompany(html) {
  const name = htmlText(/<div class="compInfo">\s*<p[^>]*>([\s\S]*?)<\/p>/i.exec(String(html))?.[1] ?? '');
  const out = { name };
  const fields = { Sector: 'sector', Subsector: 'subsector', 'Incorporation Date': 'incorporated', 'Business Address': 'address', Website: 'website' };
  for (const m of String(html).matchAll(/<th[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/g)) {
    const key = fields[htmlText(m[1])];
    const value = htmlText(m[2]);
    if (key && value) out[key] = value;
  }
  if (out.incorporated) {
    const d = new Date(`${out.incorporated} UTC`);
    if (!Number.isNaN(d.getTime())) out.incorporated = d.toISOString().slice(0, 10);
  }
  return name && (out.incorporated || out.address) ? out : null;
}

export async function checkPse(url, get) {
  const page = await get(url, {});
  const company = page.status === 200 ? parsePseCompany(page.text) : null;
  return company ?? { error: `HTTP ${page.status || page.error || '?'}${page.status === 200 ? ' (not a company page)' : ''}` };
}

/** Bare host of a website or DART homepage ("http://www.kurly.com" and "www.kurly.com" → "kurly.com"). */
export function siteHost(s) {
  const t = String(s ?? '').trim();
  if (!t) return undefined;
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

export async function checkFda(spec, get) {
  const res = await get(FDA_SEARCH + encodeURIComponent(spec.query), { accept: 'application/json', timeoutMs: 90_000 });
  if (res.status !== 200) return { error: `HTTP ${res.status || res.error || '?'}` };
  let json;
  try {
    json = JSON.parse(res.text);
  } catch {
    return { error: 'not JSON' };
  }
  return pickFdaRecords(json, spec);
}

export async function checkDart(filingUrl, get) {
  const page = await get(filingUrl, {});
  const filing = page.status === 200 ? parseDartFiling(page.text) : null;
  if (!filing) return { error: `filing page: HTTP ${page.status || page.error || '?'}${page.status === 200 ? ' (company code not found)' : ''}` };
  const co = await get(`https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=${filing.corpCode}`, {});
  const company = co.status === 200 ? parseDartCompany(co.text) : null;
  if (!company) return { corpCode: filing.corpCode, filing: filing.title, error: `company overview: HTTP ${co.status || co.error || '?'}` };
  return { corpCode: filing.corpCode, filing: filing.title, ...company };
}
