/**
 * Official-data layer.
 *
 * Seed data (kr-ph-trade-db.ts)  ──▶  + official snapshot (scripts/sync-official-data.mjs → snapshot.json)
 *                                ──▶  + human-verified overrides (../verified-overrides.json)
 *                                ──▶  product with per-datum verification levels and a trust score.
 *
 * Rules
 *  - Statistics come from the UN Comtrade snapshot (level: official).
 *  - MFN is cross-checked against World Bank WITS TRAINS (HS6). When every national line in the HS6 has the
 *    same rate, that rate is authoritative and replaces the seed (level: official, conflict noted).
 *  - AKFTA is cross-checked against the preferential rate the importer actually applied to the counterpart
 *    (WITS TARIFFTYPE=PREF). Before June 2023 AKFTA was the only agreement in force between KR and PH, so a
 *    single-rate PREF observation from those years is the official AKFTA rate.
 *  - Seed prices are compared with the official customs unit value (UN Comtrade value / net weight).
 *  - Preferential (FTA) rates can never exceed MFN — values above MFN are capped.
 *  - Overrides raise a datum to 'verified' until their validUntil date passes.
 */
import overridesJson from '../verified-overrides.json';
import snapshotJson from './snapshot.json';
import { legalBasisFor } from './legal-bases';
import { laneSchedule, PRICE_BENCHMARKS } from './public-checks';
import { PH_FDA } from './registers';
import { todayIso } from '@/lib/format';
import type {
  Bilingual,
  CompetitorShare,
  LawCheckResult,
  Partner,
  LinkCheck,
  MfnCheck,
  PrefCheck,
  ProductVerification,
  TariffRate,
  TradeProduct,
  VerificationCategory,
  VerificationItem,
  VerificationLevel,
  YearValue,
} from '@/lib/types';

const b = (ko: string, en: string): Bilingual => ({ ko, en });

// ---------------------------------------------------------------------------
// Snapshot & override shapes
// ---------------------------------------------------------------------------

interface SnapPartner {
  code: number;
  iso2: string;
  flag: string;
  ko: string;
  en: string;
  value: number;
  share: number;
}

interface SnapProduct {
  hsBasis: string;
  series: YearValue[];
  seriesSource: string;
  /** when the series was last fetched successfully (kept when a later run had to retain it) */
  fetchedAt?: string;
  unitValue?: { year: number; usdPerKg: number; netWgtKg: number; basis: 'CIF' | 'FOB' } | null;
  ytd?: { from: string; to: string; value: number; source: string };
  market: null | { year: number; reporter: number; world: number; competitors: SnapPartner[]; counterpart: SnapPartner; source: string; fetchedAt?: string };
}

interface WitsEntry {
  reporter: number;
  year: number;
  avg: number;
  min: number;
  max: number;
  lines: number;
  url: string;
}

export interface SourceStatus {
  status: 'ok' | 'partial' | 'error' | 'not-configured';
  fetchedAt?: string;
  endpoint?: string;
  errors?: string[];
  counts?: Record<string, number>;
  note?: string;
  entries?: number;
}

interface Snapshot {
  generatedAt?: string;
  sources?: Partial<Record<'comtrade' | 'wits' | 'kcs' | 'kcci' | 'psa' | 'links' | 'overrides' | 'laws' | 'registers', SourceStatus>>;
  comtrade?: { products?: Record<string, SnapProduct>; overview?: { krExportsToPh: YearValue[]; krImportsFromPh: YearValue[] } };
  wits?: Record<string, Record<string, WitsEntry>>;
  witsPref?: Record<string, PrefEntry>;
  /** preferential rates for alternative HS tables, keyed by product then HS6 */
  witsPrefByHs?: Record<string, Record<string, PrefEntry>>;
  kcs?: { ytd?: Record<string, { from: string; to: string; expUsd: number; impUsd: number; source: string }>; fx?: { usdKrw: number; appliedFrom: string; source: string } | null };
  links?: Record<string, LinkCheck>;
  /** PSA export unit values by product (price benchmark, refreshed by the sync) */
  psa?: { year: number; updated: string | null; url: string; products: Record<string, { year: number; usdPerKg: number; tonnes: number; basis: 'FOB'; line: string }> };
  /** weekly freight index (reference only — never verifies a lane) */
  freightIndex?: { kcci?: FreightIndex };
  /** legal bases re-read in their current official text (scripts/laws.mjs), by requirement id */
  laws?: Record<string, { ok: boolean; checkedAt: string; kept?: boolean; checks: LawCheckRaw[] }>;
  /** official registers (scripts/registers.mjs): Philippine FDA by partner id, DART by filing URL */
  registers?: { fda?: Record<string, FdaRaw>; dart?: Record<string, DartRaw>; pse?: Record<string, PseRaw> };
  /** carrier service pages re-read (scripts/schedules.mjs), by "from→to" */
  schedules?: Record<string, { checkedAt: string; url: string; transits: number[]; ok: boolean }>;
}

interface LawCheckRaw {
  url: string;
  kind: 'law' | 'file' | 'page' | 'none';
  ok: boolean;
  transient?: boolean;
  version?: string;
  effective?: string;
  found?: number;
  total?: number;
  missing?: string[];
  error?: string;
}

interface FdaRecord {
  id: string;
  kind: 'food' | 'cosmetics';
  name?: string;
  activity?: string;
  product?: string;
  brand?: string;
  company?: string;
  validUntil?: string;
  cancelled?: boolean;
}

interface FdaRaw {
  checkedAt: string;
  lto: FdaRecord[];
  ltoTotal?: number;
  cpr: FdaRecord[];
  cprTotal: number;
}

interface PseRaw {
  checkedAt: string;
  name: string;
  sector?: string;
  subsector?: string;
  incorporated?: string;
  address?: string;
  website?: string;
}

interface DartRaw {
  checkedAt: string;
  corpCode: string;
  filing?: string;
  name: string;
  nameEn?: string;
  ceo?: string;
  corpNo?: string;
  bizNo?: string;
  address?: string;
  homepage?: string;
  founded?: string;
}

export interface FreightIndex {
  date: string;
  prevDate: string;
  unit: string;
  url: string;
  routes: Record<string, { route: string; weight: string; value: number; prev: number }>;
}

type PrefEntry = WitsEntry & { partner: number; hs6: string; prefLines: number };

export type OverrideTarget =
  | { type: 'tariff'; scheme: string; rate: number; roo?: string; hs?: string }
  | { type: 'hs'; code: string; ruling: string }
  | { type: 'partner'; id: string; license: string; licenseValidUntil?: string }
  | { type: 'requirement'; id: string }
  | { type: 'logistics'; index: number; cost?: [number, number]; transitDays?: [number, number] }
  | { type: 'pricing'; unitPrice?: number; moq?: number };

export interface OverrideEntry {
  productId: string;
  target: OverrideTarget;
  source: string;
  reference: string;
  verifiedBy: string;
  verifiedAt: string;
  /** first day the value applies (e.g. next year's scheduled rate, read ahead from the same schedule) */
  validFrom?: string;
  validUntil?: string;
  /**
   * What the check was. Left out: confirmed by an expert or partner (customs broker, law firm, forwarder…) — shown
   * as "expert-verified". 'official': read from an official published schedule or register without a professional
   * opinion, or (requirements) an agency's written reply on how the rule applies — shown as "official", never as
   * expert-verified. Both count fully in the trust score. Tariff, HS, partner and requirement entries only: the
   * validators reject it on freight and price quotes.
   */
  basis?: 'official';
}

const SNAP = snapshotJson as unknown as Snapshot;
const OVERRIDES = ((overridesJson as unknown as { entries?: OverrideEntry[] }).entries ?? []).filter(Boolean);

/**
 * Verified values saved on the admin page (validated server-side), applied after the shipped ones so a newer
 * verification of the same datum wins. Set through setRuntimeOverrides(); see lib/verifications.
 */
let RUNTIME: OverrideEntry[] = [];
export function setRuntimeOverrides(entries: OverrideEntry[]): void {
  RUNTIME = entries.filter(Boolean);
}
const allOverrides = () => (RUNTIME.length ? [...OVERRIDES, ...RUNTIME] : OVERRIDES);

export const OFFICIAL = {
  generatedAt: SNAP.generatedAt,
  sources: SNAP.sources ?? {},
  overview: SNAP.comtrade?.overview,
  fx: SNAP.kcs?.fx ?? null,
  kcci: SNAP.freightIndex?.kcci ?? null,
  links: SNAP.links ?? {},
  /** entries in force today (a value scheduled for next year is not counted until it applies) */
  get overrideCount() {
    return allOverrides().filter(isActive).length;
  },
  get scheduledCount() {
    return allOverrides().filter((e) => !!e.validFrom && e.validFrom > today()).length;
  },
  /** overrides that are currently applied (entry not expired; partner licence not expired) */
  activeOverrideCount: () => allOverrides().filter((e) => isActive(e) && licenceActive(e)).length,
};

const ymd = (iso?: string) => (iso ? iso.slice(0, 10).replace(/-/g, '.') : undefined);
const today = () => todayIso();

/**
 * An automatic check (law text, register record) counts only while it is recent: the weekly sync renews it, and a
 * check older than this falls back to the level the data had without it.
 */
export const AUTO_CHECK_DAYS = 45;
export function autoCheckFresh(checkedAt: string | undefined, now = today()): boolean {
  if (!checkedAt) return false;
  const age = (Date.parse(`${now}T00:00:00Z`) - Date.parse(checkedAt)) / 86_400_000;
  return Number.isFinite(age) && age <= AUTO_CHECK_DAYS;
}

/** The latest re-reading of a requirement's legal basis, when it is recent. */
export function lawCheckFor(requirementId: string): LawCheckResult | undefined {
  const r = SNAP.laws?.[requirementId];
  if (!r || !autoCheckFresh(r.checkedAt)) return undefined;
  const law = r.checks.filter((c) => c.kind === 'law');
  return {
    ok: r.ok,
    checkedAt: r.checkedAt,
    versions: [...new Set(law.map((c) => c.version).filter((v): v is string => !!v))],
    found: law.reduce((n, c) => n + (c.found ?? 0), 0),
    total: law.reduce((n, c) => n + (c.total ?? 0), 0),
    files: r.checks.filter((c) => (c.kind === 'file' || c.kind === 'page') && c.ok).length,
    inForce: law.length > 0,
    problems: r.checks.filter((c) => !c.ok).map((c) => c.error ?? `${(c.missing ?? []).length}/${c.total ?? 0} quoted fragments not found in ${c.url}`),
  };
}

/** Licences that let the holder import come first (CFRR-…-FI/W-…: importer / wholesaler; or the listed activity). */
const importsFirst = (r: FdaRecord) => (/-F[A-Z/]*I|import/i.test(`${r.id} ${r.activity ?? ''}`) ? 0 : 1);

/** Valid licences and product registrations the Philippine FDA lists for a partner (recent sync only). */
function fdaLicence(partnerId: string): Partner['license'] | undefined {
  const r = SNAP.registers?.fda?.[partnerId];
  if (!r || !autoCheckFresh(r.checkedAt)) return undefined;
  const d = today();
  const valid = (x: FdaRecord) => !x.cancelled && !!x.validUntil && x.validUntil >= d;
  const lto = r.lto.filter(valid).sort((a, b) => importsFirst(a) - importsFirst(b) || String(b.validUntil).localeCompare(String(a.validUntil)));
  const cpr = r.cpr.filter(valid);
  if (!lto.length && !cpr.length) return undefined;
  const parts: string[] = [];
  if (lto.length) {
    const l = lto[0];
    const more = Math.max(lto.length, r.ltoTotal ?? 0) - 1;
    parts.push(`FDA ${l.id.startsWith('LTO') ? '' : 'LTO '}${l.id} — ${l.name ?? ''}${l.activity ? ` (${l.activity})` : ''}${more > 0 ? ` +${more} LTO` : ''}`);
  }
  if (cpr.length) {
    const c = cpr[0];
    // food products carry a Certificate of Product Registration, cosmetics a product notification (CPN)
    parts.push(`${c.kind === 'cosmetics' ? 'CPN' : 'CPR'} ${c.id} ${c.product ?? ''}${c.brand && c.brand !== '--' ? ` (${c.brand})` : ''}${r.cprTotal > 1 ? ` +${r.cprTotal - 1}` : ''}`);
  }
  return {
    text: parts.join(' · ').replace(/\s+/g, ' '),
    validUntil: (lto[0] ?? cpr[0]).validUntil,
    source: 'Philippine FDA verification portal (verification.fda.gov.ph)',
    verifiedBy: 'weekly automatic lookup',
    verifiedAt: r.checkedAt.slice(0, 10),
    basis: 'official',
    auto: true,
    link: PH_FDA[partnerId]?.link,
  };
}

const siteHost = (s?: string) => {
  const t = (s ?? '').trim();
  if (!t) return undefined;
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return undefined;
  }
};

/** "Wilcon Depot, Inc." → "WILCON DEPOT" (legal-form words and punctuation dropped) */
const coreName = (s: string) =>
  s
    .toUpperCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[.,'’]/g, ' ')
    .replace(/\b(INC|INCORPORATED|CORPORATION|CORP|CO|COMPANY|LTD|HOLDINGS)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * A listed Philippine partner as PSE EDGE's company information records it (recent sync only). It counts only when
 * the record is the partner itself — its registered website is the partner's, or its name is — so a parent company's
 * record (SM Prime for SMDC) does not.
 */
function pseCompany(pt: Partner): Partner['company'] | undefined {
  const r = pt.registry ? SNAP.registers?.pse?.[pt.registry.url] : undefined;
  if (!r || !autoCheckFresh(r.checkedAt)) return undefined;
  const web = siteHost(pt.website);
  const home = siteHost(r.website);
  const hostMatch = !!web && !!home && (web === home || web.endsWith(`.${home}`) || home.endsWith(`.${web}`));
  const core = coreName(r.name);
  const nameMatch = core.length >= 4 && coreName(pt.name).includes(core);
  if (!hostMatch && !nameMatch) return undefined;
  return {
    text: [r.name, r.incorporated && `incorporated ${r.incorporated}`, r.address].filter(Boolean).join(' · '),
    source: 'PSE EDGE company information (Philippine Stock Exchange disclosures)',
    url: pt.registry!.url,
    checkedAt: r.checkedAt,
    ...(web && home ? { homepageMatches: hostMatch } : {}),
  };
}

/** The company as DART's company overview records it (recent sync only). */
function dartCompany(pt: Partner): Partner['company'] | undefined {
  const r = pt.registry ? SNAP.registers?.dart?.[pt.registry.url] : undefined;
  if (!r || !autoCheckFresh(r.checkedAt)) return pseCompany(pt);
  const web = siteHost(pt.website);
  const home = siteHost(r.homepage);
  const fields = [r.name, r.bizNo && `사업자등록번호 ${r.bizNo}`, r.corpNo && `법인등록번호 ${r.corpNo}`, r.ceo && `대표 ${r.ceo}`, r.founded && `설립 ${r.founded}`].filter(Boolean);
  return {
    text: fields.join(' · '),
    source: 'DART 기업개황 (금융감독원 전자공시시스템)',
    url: pt.registry!.url,
    checkedAt: r.checkedAt,
    ...(web && home ? { homepageMatches: web === home || web.endsWith(`.${home}`) || home.endsWith(`.${web}`) } : {}),
  };
}
function isActive(e: OverrideEntry) {
  const d = today();
  return (!e.validFrom || e.validFrom <= d) && (!e.validUntil || e.validUntil >= d);
}
function licenceActive(e: OverrideEntry) {
  return e.target.type !== 'partner' || !e.target.licenseValidUntil || e.target.licenseValidUntil >= today();
}

interface TableCheck {
  mfnLevel: VerificationLevel;
  mfnConflict?: Bilingual;
  akftaConflict?: Bilingual;
  mfnCheck?: MfnCheck;
  prefCheck?: PrefCheck;
}

/**
 * Official checks for one tariff table: MFN vs WITS TRAINS (HS6) and AKFTA vs the preferential rate the
 * importer applied to the counterpart. Mutates rates / levels in place and returns what it found.
 */
function checkTariffTable(tariffs: TariffRate[], hs6: string, w?: WitsEntry, pref?: PrefEntry): TableCheck {
  const out: TableCheck = { mfnLevel: 'seed' };
  const mfn = tariffs.find((t) => t.scheme === 'MFN');
  if (w && mfn) {
    const seedRate = mfn.rate;
    let status: MfnCheck['status'];
    if (w.min === w.max) {
      if (seedRate === w.min) status = 'exact-match';
      else {
        status = 'corrected';
        mfn.rate = w.min;
        out.mfnConflict = b(`시드 ${seedRate}% → WITS ${w.year} 공식 ${w.min}%로 자동 보정`, `Seed ${seedRate}% auto-corrected to official ${w.min}% (WITS ${w.year})`);
      }
      out.mfnLevel = 'official';
    } else if (seedRate >= w.min && seedRate <= w.max) {
      status = 'within-range';
      out.mfnLevel = 'crosscheck';
    } else {
      status = 'out-of-range';
      out.mfnConflict = b(`시드 ${seedRate}%가 공식 HS6 범위(${w.min}~${w.max}%) 밖 — 확인 필요`, `Seed ${seedRate}% is outside the official HS6 range (${w.min}–${w.max}%) — review`);
    }
    out.mfnCheck = { hs6, year: w.year, avg: w.avg, min: w.min, max: w.max, lines: w.lines, seedRate, appliedRate: mfn.rate, status, url: w.url };
    mfn.level = out.mfnLevel;
  }

  const akfta = tariffs.find((t) => t.scheme === 'AKFTA');
  if (pref && akfta) {
    // Before June 2023 AKFTA was the only KR-PH agreement in force (RCEP PH: 2023-06, KR-PH FTA: 2024-12).
    const onlyAkfta = pref.year < 2023;
    const seedRate = akfta.rate;
    let status: PrefCheck['status'];
    if (!onlyAkfta) {
      // best-of-agreements observation: informative only, never verifies AKFTA
      status = 'info';
    } else if (pref.min === pref.max) {
      if (seedRate === pref.min) status = 'exact-match';
      else {
        status = 'corrected';
        akfta.rate = pref.min;
        out.akftaConflict = b(`시드 ${seedRate}% → WITS ${pref.year} 공식 특혜세율 ${pref.min}%로 자동 보정`, `Seed ${seedRate}% auto-corrected to the official preferential ${pref.min}% (WITS ${pref.year})`);
      }
      akfta.level = 'official';
      akfta.verifiedNote = `World Bank WITS TRAINS · PREF ${pref.year} · HS ${pref.hs6}`;
    } else if (seedRate >= pref.min && seedRate <= pref.max) {
      status = 'within-range';
      akfta.level = 'crosscheck';
      akfta.verifiedNote = `World Bank WITS TRAINS · PREF ${pref.year} · HS ${pref.hs6} (${pref.min}–${pref.max}%)`;
    } else {
      status = 'out-of-range';
      out.akftaConflict = b(`시드 ${seedRate}%가 공식 특혜세율 범위(${pref.min}~${pref.max}%) 밖 — 확인 필요`, `Seed ${seedRate}% is outside the official preferential range (${pref.min}–${pref.max}%) — review`);
    }
    out.prefCheck = { hs6: pref.hs6, year: pref.year, min: pref.min, max: pref.max, lines: pref.lines, scheme: onlyAkfta ? 'AKFTA' : 'BEST', seedRate, status, url: pref.url };
  }
  return out;
}

/** Preferential rates can never exceed MFN. Returns conflicts for verified values that had to be capped. */
function capAtMfn(tariffs: TariffRate[]): Bilingual[] {
  const conflicts: Bilingual[] = [];
  const mfn = tariffs.find((t) => t.scheme === 'MFN');
  if (!mfn) return conflicts;
  for (const t of tariffs) {
    if (t.scheme === 'MFN' || t.rate <= mfn.rate) continue;
    if (t.level === 'verified') {
      conflicts.push(b(`${t.scheme} 검증값 ${t.rate}%가 MFN ${mfn.rate}%보다 높아 상한 적용 — 검증값 재확인 필요`, `Verified ${t.scheme} ${t.rate}% exceeded MFN ${mfn.rate}% and was capped — re-check the verified value`));
      t.level = 'seed';
    }
    t.rate = mfn.rate;
    t.verifiedNote = 'capped-at-mfn';
  }
  return conflicts;
}
const dotted = (hs6: string) => `${hs6.slice(0, 4)}.${hs6.slice(4, 6)}`;

export const LEVEL_VALUE: Record<VerificationLevel, number> = { official: 1, verified: 1, crosscheck: 0.5, seed: 0 };

export const CATEGORY_LABEL: Record<VerificationCategory, Bilingual> = {
  stats: b('교역 통계', 'Trade statistics'),
  market: b('시장규모·점유율', 'Market size & shares'),
  mfn: b('기본세율 (MFN)', 'MFN rate'),
  fta: b('FTA 협정세율', 'FTA preferential rates'),
  roo: b('원산지 결정기준', 'Rules of origin'),
  hs: b('HS 품목분류', 'HS classification'),
  requirements: b('통관·인증 요건', 'Customs & certification'),
  partners: b('바이어·공급사', 'Buyers & suppliers'),
  logistics: b('물류 운임', 'Freight'),
  pricing: b('단가', 'Pricing'),
};

// ---------------------------------------------------------------------------
// Merge
// ---------------------------------------------------------------------------

export function applyOfficialLayer(seed: TradeProduct): TradeProduct {
  const p: TradeProduct = structuredClone(seed);
  const items: VerificationItem[] = [];
  const syncAt = SNAP.sources?.comtrade?.fetchedAt;
  const importerKo = p.direction === 'PH_TO_KR' ? '한국' : '필리핀';
  const importerEn = p.direction === 'PH_TO_KR' ? 'Korea' : 'PH';
  const verification: ProductVerification = { items, score: 0, counts: { official: 0, verified: 0, crosscheck: 0, seed: 0 } };

  // 1) statistics ------------------------------------------------------------
  const snapP = SNAP.comtrade?.products?.[p.id];
  const statsApplied = !!snapP && snapP.series.length >= 2;
  if (statsApplied) p.market.series = snapP.series;
  items.push({
    key: 'stats',
    category: 'stats',
    label: b('3개년 교역 통계', '3-year trade series'),
    // Without a snapshot the embedded series is a copy of earlier Comtrade values, not a live sync.
    level: statsApplied ? 'official' : 'seed',
    source: statsApplied ? snapP.seriesSource : undefined,
    checkedAt: statsApplied ? (snapP.fetchedAt ?? syncAt) : undefined,
  });

  if (snapP?.market) {
    const m = snapP.market;
    const ph = p.direction === 'KR_TO_PH';
    p.market.marketSize = {
      year: m.year,
      value: m.world,
      label: b(`${importerKo} HS ${dotted(snapP.hsBasis)} 총수입 (${m.year}${ph ? ', 필리핀 신고' : ''})`, `${importerEn} total HS ${dotted(snapP.hsBasis)} imports (${m.year}${ph ? ', PH-reported' : ''})`),
    };
    const toShare = (x: SnapPartner): CompetitorShare => ({ country: b(x.ko, x.en), flag: x.flag, share: x.share, highlight: x.code === m.counterpart.code });
    const comps = m.competitors.slice(0, 5).map(toShare);
    if (!comps.some((c) => c.highlight)) comps.push(toShare(m.counterpart));
    p.market.competitors = comps;
    p.market.meta = {
      sources: ['UN Comtrade API', ...p.market.meta.sources.filter((s) => s !== 'UN Comtrade')],
      asOf: ymd(m.fetchedAt ?? syncAt) ?? p.market.meta.asOf,
      status: 'official',
      note: p.market.meta.note,
    };
    verification.insightStale = p.market.insightYear !== undefined && p.market.insightYear !== m.year;
    // Mirror statistics: what Korea reports exporting vs what the Philippines reports importing from Korea.
    if (p.direction === 'KR_TO_PH') {
      const kr = p.market.series.find((x) => x.year === m.year)?.value;
      if (kr && m.counterpart.value > 0) p.market.mirror = { year: m.year, krReported: kr, phReported: m.counterpart.value, ratio: Math.round((kr / m.counterpart.value) * 10) / 10 };
    }
  }
  items.push({
    key: 'market',
    category: 'market',
    label: b('수입시장 규모·경쟁국 점유율', 'Import market size & competitor shares'),
    level: snapP?.market ? 'official' : 'seed',
    source: snapP?.market?.source,
    checkedAt: snapP?.market ? (snapP.market.fetchedAt ?? syncAt) : undefined,
  });

  const ytd = SNAP.kcs?.ytd?.[p.id];
  if (ytd) p.market.latestMonthly = { from: ytd.from, to: ytd.to, value: p.direction === 'PH_TO_KR' ? ytd.impUsd : ytd.expUsd, source: ytd.source };
  else if (snapP?.ytd) p.market.latestMonthly = snapP.ytd;
  if (snapP?.unitValue) p.market.unitValue = snapP.unitValue;

  // 2) official tariff checks (WITS MFN + PREF) for the primary and every HS-specific table ---------
  const primary6 = p.hs[0].code.replace(/\./g, '').slice(0, 6);
  const wits = SNAP.wits?.[p.id] ?? {};
  const chk = checkTariffTable(p.tariffs, primary6, wits[primary6], SNAP.witsPref?.[p.id]);
  let mfnLevel = chk.mfnLevel;
  const mfnConflict = chk.mfnConflict;
  const akftaConflict = chk.akftaConflict;
  verification.mfnCheck = chk.mfnCheck;
  verification.prefCheck = chk.prefCheck;
  verification.altMfn = Object.fromEntries(
    Object.entries(wits)
      .filter(([hs6]) => hs6 !== primary6)
      .map(([hs6, v]) => [hs6, { year: v.year, min: v.min, max: v.max, lines: v.lines }]),
  );
  // conflicts of HS-specific tables are reported like the primary table's (Trust Center conflict list)
  const altConflicts: VerificationItem[] = [];
  for (const [code, table] of Object.entries(p.tariffsByHs ?? {})) {
    const hs6 = code.replace(/\./g, '').slice(0, 6);
    const alt = checkTariffTable(table.tariffs, hs6, wits[hs6], SNAP.witsPrefByHs?.[p.id]?.[hs6]);
    table.mfnCheck = alt.mfnCheck;
    table.prefCheck = alt.prefCheck;
    const hsLabel = `HS ${code.slice(0, 7)}`;
    if (alt.mfnConflict) altConflicts.push({ key: `tariff:MFN:${code}`, category: 'mfn', label: b(`기본세율 (MFN) · ${hsLabel}`, `MFN rate · ${hsLabel}`), level: alt.mfnLevel, conflict: alt.mfnConflict });
    if (alt.akftaConflict) {
      const ak = table.tariffs.find((x) => x.scheme === 'AKFTA');
      altConflicts.push({ key: `tariff:AKFTA:${code}`, category: 'fta', label: b(`AKFTA 협정세율 · ${hsLabel}`, `AKFTA preferential rate · ${hsLabel}`), level: ak?.level ?? 'seed', conflict: alt.akftaConflict });
    }
  }

  // Seed price vs an official unit value (USD/kg): the product's own export line when one was read (like for like),
  // else the HS6 customs unit value from Comtrade
  // the synced PSA value wins over the one read by hand (src/data/official/public-checks)
  const psa = SNAP.psa?.products?.[p.id];
  const bench = psa
    ? { year: psa.year, usdPerKg: psa.usdPerKg, basis: psa.basis, line: psa.line, source: `Philippine Statistics Authority (PSA) OpenSTAT — FOB value and weight of exports, ${psa.year} (synced)` }
    : PRICE_BENCHMARKS[p.id];
  const uv = bench ?? snapP?.unitValue;
  if (uv && p.pricing.unitKg) {
    const seedPerKg = Math.round((p.pricing.unitPrice / p.pricing.unitKg) * 100) / 100;
    const ratio = Math.round((seedPerKg / uv.usdPerKg) * 100) / 100;
    const comparable = bench ? true : p.pricing.priceComparable !== false;
    const status = !comparable ? 'not-comparable' : ratio >= 0.5 && ratio <= 2 ? 'consistent' : 'outlier';
    // with a product-level benchmark (exporter FOB), the importer's customs unit value (CIF, Comtrade HS6) is a second,
    // independent official figure when the HS6 is comparable with the item
    const m = bench && snapP?.unitValue && snapP.unitValue.basis !== bench.basis && p.pricing.priceComparable !== false ? snapP.unitValue : undefined;
    const mirror = m ? { year: m.year, usdPerKg: m.usdPerKg, basis: m.basis, ratio: Math.round((seedPerKg / m.usdPerKg) * 100) / 100, hs: dotted(snapP!.hsBasis) } : undefined;
    verification.priceCheck = { year: uv.year, usdPerKg: uv.usdPerKg, basis: uv.basis, seedPerKg, ratio, status, ...(bench ? { source: bench.source, line: bench.line } : {}), ...(mirror ? { mirror } : {}) };
  }

  // 2b) official registers (weekly sync) — before the overrides, so a value entered by hand still wins ----------
  for (const pt of p.partners) {
    const lic = fdaLicence(pt.id);
    if (lic) pt.license = lic;
    const co = dartCompany(pt);
    if (co) pt.company = co;
  }

  // 3) human-verified overrides ------------------------------------------------
  let rooVerified: string | undefined;
  let rooLevel: VerificationLevel = 'seed';
  for (const e of allOverrides().filter((o) => o.productId === p.id && isActive(o))) {
    const lvl: VerificationLevel = e.basis === 'official' ? 'official' : 'verified';
    const stamp = `${e.source} · ${e.verifiedBy} · ${e.verifiedAt}`;
    const tg = e.target;
    if (tg.type === 'tariff') {
      // an HS-specific override applies only to that table — never fall back to the primary rates
      const table = tg.hs ? p.tariffsByHs?.[tg.hs]?.tariffs : p.tariffs;
      if (!table) continue;
      const t = table.find((x) => x.scheme === tg.scheme);
      if (t) {
        t.rate = tg.rate;
        if (tg.roo) {
          t.roo = tg.roo;
          if (t.scheme === p.bestFta.scheme && table === p.tariffs) {
            rooVerified = stamp;
            rooLevel = lvl;
          }
        }
        t.level = lvl;
        t.verifiedNote = stamp;
        t.overrideBasis = e.basis === 'official' ? 'official' : 'expert';
        t.overrideCheckedAt = e.verifiedAt;
        if (t.scheme === 'MFN' && table === p.tariffs) mfnLevel = lvl;
      }
    } else if (tg.type === 'hs') {
      const h = p.hs.find((x) => x.code === tg.code);
      if (h) h.ruling = { text: tg.ruling, verifiedBy: e.verifiedBy, verifiedAt: e.verifiedAt, basis: e.basis === 'official' ? 'official' : 'expert' };
    } else if (tg.type === 'partner') {
      const pt = p.partners.find((x) => x.id === tg.id);
      // An expired licence is not a verification.
      if (pt && licenceActive(e))
        pt.license = { text: tg.license, validUntil: tg.licenseValidUntil, source: e.source, verifiedBy: e.verifiedBy, verifiedAt: e.verifiedAt, basis: e.basis === 'official' ? 'official' : 'expert' };
    } else if (tg.type === 'requirement') {
      const r = p.requirements.find((x) => x.id === tg.id);
      if (r) r.reviewed = { source: e.source, reference: e.reference, verifiedBy: e.verifiedBy, verifiedAt: e.verifiedAt, basis: e.basis === 'official' ? 'official' : 'expert' };
    } else if (tg.type === 'logistics') {
      const l = p.logistics[tg.index];
      if (l) {
        if (tg.cost) l.cost = tg.cost;
        if (tg.transitDays) l.transitDays = tg.transitDays;
        l.quote = { reference: e.reference, verifiedBy: e.verifiedBy, verifiedAt: e.verifiedAt, validUntil: e.validUntil };
      }
    } else if (tg.type === 'pricing') {
      if (tg.unitPrice !== undefined) p.pricing.unitPrice = tg.unitPrice;
      if (tg.moq !== undefined) p.pricing.moq = tg.moq;
      p.pricing.verified = { reference: e.reference, verifiedBy: e.verifiedBy, verifiedAt: e.verifiedAt };
    }
  }

  // Preferential rates can never exceed MFN — applied after overrides so a verified MFN is respected too.
  const capConflicts = capAtMfn(p.tariffs);
  for (const table of Object.values(p.tariffsByHs ?? {})) capConflicts.push(...capAtMfn(table.tariffs));

  // The official checks ran before overrides; note when a verified value now replaces the checked rate.
  const noteOverride = (tariffs: TariffRate[], mfnCheck?: MfnCheck, prefCheck?: PrefCheck) => {
    const mfn = tariffs.find((x) => x.scheme === 'MFN');
    if (mfnCheck && mfn?.overrideBasis && mfn.rate !== mfnCheck.appliedRate) mfnCheck.override = { rate: mfn.rate, source: mfn.verifiedNote ?? '', basis: mfn.overrideBasis };
    const ak = tariffs.find((x) => x.scheme === 'AKFTA');
    if (prefCheck && ak?.overrideBasis) prefCheck.override = { rate: ak.rate, source: ak.verifiedNote ?? '', basis: ak.overrideBasis };
  };
  noteOverride(p.tariffs, verification.mfnCheck, verification.prefCheck);
  for (const table of Object.values(p.tariffsByHs ?? {})) noteOverride(table.tariffs, table.mfnCheck, table.prefCheck);

  // 4) link checks ---------------------------------------------------------------
  const links = SNAP.links ?? {};
  for (const r of p.requirements) {
    r.linkCheck = links[r.url];
    const lb = legalBasisFor(r.id, p.id);
    if (lb) {
      const lc = lawCheckFor(r.id);
      r.legalBasis = lc ? { ...lb, lawCheck: lc } : lb;
    }
  }
  for (const pt of p.partners) {
    pt.linkCheck = links[pt.website];
    if (pt.registry) pt.registryCheck = links[pt.registry.url];
  }
  for (const l of p.logistics) {
    const sc = laneSchedule(l.from, l.to, l.mode);
    if (!sc) continue;
    l.scheduleCheck = { carrier: sc.carrier, service: sc.service, transitDays: sc.transitDays, source: sc.source, url: sc.url, checkedAt: sc.checkedAt };
    // the weekly sync re-read the carrier's page: same figure → renewed; another figure → the page now says that
    const re = SNAP.schedules?.[`${l.from}→${l.to}`];
    if (re && autoCheckFresh(re.checkedAt)) {
      l.scheduleCheck.checkedAt = re.checkedAt;
      l.scheduleCheck.auto = true;
      if (!re.ok && re.transits.length) {
        l.scheduleCheck.changed = { recorded: sc.transitDays, now: re.transits };
        l.scheduleCheck.transitDays = re.transits[0];
      }
    }
  }

  // 5) verification items -------------------------------------------------------
  const mc = verification.mfnCheck;
  items.push({
    key: 'tariff:MFN',
    category: 'mfn',
    label: b('기본세율 (MFN)', 'MFN rate'),
    level: mfnLevel,
    source: mc ? `World Bank WITS TRAINS · HS ${mc.hs6} · ${mc.year}` : undefined,
    checkedAt: SNAP.sources?.wits?.fetchedAt,
    detail: mc ? b(`공식 HS6 MFN ${mc.min === mc.max ? `${mc.min}%` : `${mc.min}~${mc.max}%`} (${mc.lines}개 세번)`, `Official HS6 MFN ${mc.min === mc.max ? `${mc.min}%` : `${mc.min}–${mc.max}%`} (${mc.lines} lines)`) : undefined,
    conflict: mfnConflict,
  });
  for (const t of p.tariffs.filter((x) => x.scheme !== 'MFN')) {
    items.push({
      key: `tariff:${t.scheme}`,
      category: 'fta',
      label: b(`${t.scheme} 협정세율`, `${t.scheme} preferential rate`),
      level: t.level ?? 'seed',
      source: t.level && t.verifiedNote !== 'capped-at-mfn' ? t.verifiedNote : undefined,
      checkedAt: t.overrideCheckedAt ?? (t.level === 'official' || t.level === 'crosscheck' ? SNAP.sources?.wits?.fetchedAt : undefined),
      conflict:
        t.verifiedNote === 'capped-at-mfn' ? b('MFN보다 높아 MFN으로 상한 적용', 'Exceeded MFN — capped at MFN') : t.scheme === 'AKFTA' ? akftaConflict : undefined,
    });
  }
  capConflicts.forEach((c, i) => items.push({ key: `cap:${i}`, category: 'fta', label: b('검증값 상한 충돌', 'Verified value capped'), level: 'seed', conflict: c }));
  items.push(...altConflicts);
  items.push({ key: 'roo', category: 'roo', label: b('최적 협정 원산지기준', 'Rule of origin (best FTA)'), level: rooVerified ? rooLevel : 'seed', source: rooVerified });
  items.push({
    key: 'hs',
    category: 'hs',
    label: b(`HS ${p.hs[0].code} 품목분류`, `HS ${p.hs[0].code} classification`),
    // An official HS6 with national tariff lines proves the code is valid; the classification itself needs a ruling.
    // an official ruling read from a customs authority's published decisions is official; a broker's opinion is verified
    level: p.hs[0].ruling ? (p.hs[0].ruling.basis === 'official' ? 'official' : 'verified') : mc && mc.lines > 0 ? 'crosscheck' : 'seed',
    source: p.hs[0].ruling?.text ?? (mc ? `World Bank WITS TRAINS · HS ${mc.hs6} · ${mc.year}` : undefined),
    detail: p.hs[0].ruling
      ? undefined
      : mc
        ? b(`HS6 코드 유효성 확인(공식 세번 ${mc.lines}개) — 분류 판단 확정은 사전심사 필요`, `HS6 validity confirmed (${mc.lines} official lines) — the classification itself needs an advance ruling`)
        : undefined,
  });
  for (const r of p.requirements) {
    const lb = r.legalBasis;
    const lc = lb?.lawCheck;
    // A law matched by hand in an official text is a cross-check. Re-read automatically in the version in force
    // (law.go.kr) with every quoted fragment found, it is official — the law is in force as quoted. A quote that is no
    // longer in the text drops the item to the seed level until it is matched again. A lawyer's review stays "verified".
    const inForce = !!lc && lc.ok && lc.inForce;
    const broken = !!lc && !lc.ok;
    const files = lc?.files ? { ko: ` · 원문 파일 ${lc.files}건 대조 당시와 동일(SHA-256)`, en: ` · ${lc.files} official file(s) unchanged since matched (SHA-256)` } : { ko: '', en: '' };
    let detail: Bilingual | undefined;
    if (!r.reviewed && lb) {
      if (inForce)
        detail = b(
          `현행 법령 원문 자동 대조: ${lb.citation.ko} — 인용 문구 ${lc!.found}/${lc!.total}개가 지금 시행 중인 원문과 그대로 일치${files.ko} · 매주 다시 대조 · 적용 여부는 변호사·관세사 검토 전`,
          `Matched automatically against the law in force: ${lb.citation.en} — all ${lc!.total} quoted fragments appear verbatim in the current text${files.en} · re-checked weekly · how it applies is not yet reviewed by a lawyer or broker`,
        );
      else if (lc?.ok)
        detail = b(
          `근거 법령 원문 대조: ${lb.citation.ko}${files.ko}, 매주 확인 · 이후 개정 여부와 적용 여부는 전문가 검토 전`,
          `Legal basis matched in the official text: ${lb.citation.en}${files.en}, checked weekly · later amendments and how it applies are not yet reviewed by an expert`,
        );
      else detail = b(`근거 법령 원문 대조: ${lb.citation.ko} · 적용 여부는 변호사·관세사 검토 전`, `Legal basis matched in the official text: ${lb.citation.en} · how it applies is not yet reviewed by a lawyer or broker`);
    }
    items.push({
      key: `req:${r.id}`,
      category: 'requirements',
      label: r.title,
      // an agency's written reply on how the rule applies is official; a lawyer's or broker's review is verified
      level: r.reviewed ? (r.reviewed.basis === 'official' ? 'official' : 'verified') : inForce ? 'official' : lb && !broken ? 'crosscheck' : 'seed',
      source: r.reviewed ? `${r.reviewed.source} · ${r.reviewed.verifiedBy}` : inForce ? `국가법령정보센터 현행 법령 자동 대조 · ${lc!.versions.join(' · ')}` : lb ? lb.source : undefined,
      checkedAt: r.reviewed?.verifiedAt ?? lc?.checkedAt ?? lb?.checkedAt ?? r.linkCheck?.checkedAt,
      detail,
      conflict:
        broken && !r.reviewed
          ? b(`현행 원문 재대조 실패 — ${lc!.problems.join(' / ')} · 법령 개정 여부를 다시 대조하세요`, `Re-check against the current text failed — ${lc!.problems.join(' / ')} · match the law again`)
          : undefined,
    });
  }
  for (const pt of p.partners) {
    const answered = (c?: LinkCheck) => !!c && (c.state === 'ok' || c.state === 'protected');
    const webOk = answered(pt.linkCheck);
    // an official filing or register page shows the company exists (cross-check); licences still need the LTO etc.
    const regOk = !!pt.registry && answered(pt.registryCheck);
    const lic = pt.license;
    const co = pt.company;
    const home =
      co?.homepageMatches === undefined
        ? { ko: '', en: '' }
        : co.homepageMatches
          ? { ko: ' · 등록 홈페이지 = 거래처 웹사이트', en: ' · registered homepage = partner website' }
          : { ko: ' · 등록 홈페이지가 거래처 웹사이트와 다름', en: ' · registered homepage differs from the partner website' };
    items.push({
      key: `partner:${pt.id}`,
      category: 'partners',
      label: b(pt.name, pt.name),
      // a licence read from an official register (automatically or by hand) is official, a broker's or partner's
      // confirmation verified; a company found in an official register (DART company overview) is official too
      level: lic ? (lic.basis === 'official' ? 'official' : 'verified') : co ? 'official' : regOk || webOk ? 'crosscheck' : 'seed',
      source: lic ? `${lic.source} · ${lic.verifiedBy}` : co ? co.source : regOk ? pt.registry!.label : undefined,
      checkedAt: lic?.verifiedAt ?? co?.checkedAt ?? (regOk ? pt.registryCheck?.checkedAt : pt.linkCheck?.checkedAt),
      detail: lic?.auto
        ? b(
            `필리핀 FDA 공식 명단에서 유효한 인허가 확인(매주 자동 조회): ${lic.text}${lic.validUntil ? ` · ~${lic.validUntil}` : ''}${lic.link ? ` · 연결 근거: ${lic.link}` : ''}`,
            `Valid licence found in the Philippine FDA register (looked up weekly): ${lic.text}${lic.validUntil ? ` · to ${lic.validUntil}` : ''}${lic.link ? ` · link: ${lic.link}` : ''}`,
          )
        : lic
        ? b(lic.text, lic.text)
        : co
          ? b(
              co.source.startsWith('DART')
                ? `DART 기업개황(공식 등록 정보, 매주 자동 조회): ${co.text}${home.ko} · 식품을 직접 수입하면 수입식품 영업등록은 별도 확인`
                : `PSE EDGE 회사정보(필리핀 증권거래소 공시, 매주 자동 조회): ${co.text}${home.ko} · 품목별 인허가는 별도 확인`,
              co.source.startsWith('DART')
                ? `DART company overview (official registration, looked up weekly): ${co.text}${home.en} · if the company imports food itself, its import business registration is a separate check`
                : `PSE EDGE company information (Philippine Stock Exchange disclosures, looked up weekly): ${co.text}${home.en} · product licences are a separate check`,
            )
        : regOk
          ? b(
              `공식 공시·명단에서 회사 확인 (${pt.registry!.label})${webOk ? '' : ' · 회사 웹사이트 응답 없음'} · 인허가(LTO 등)는 미검증`,
              `Company found in an official filing or register (${pt.registry!.label})${webOk ? '' : ' · company website did not respond'} · licences (e.g. LTO) not yet verified`,
            )
          : webOk
            ? b('공개 웹페이지 응답 확인 · 인허가(LTO 등)는 미검증', 'Public web page responded · licences (e.g. LTO) not yet verified')
            : b('인허가(LTO 등)는 미검증', 'Licences (e.g. LTO) not yet verified'),
    });
  }
  p.logistics.forEach((l, i) => {
    const sc = l.scheduleCheck;
    // a carrier's published transit inside our range cross-checks the lane; only a forwarder's quote verifies the cost
    const scheduleOk = !!sc && sc.transitDays >= l.transitDays[0] && sc.transitDays <= l.transitDays[1];
    items.push({
      key: `lane:${i}`,
      category: 'logistics',
      label: b(`${l.from}→${l.to} ${l.mode}`, `${l.from}→${l.to} ${l.mode}`),
      level: l.quote ? 'verified' : scheduleOk ? 'crosscheck' : 'seed',
      source: l.quote?.reference ?? (sc ? `${sc.carrier} ${sc.service} · ${sc.source}` : undefined),
      checkedAt: l.quote?.verifiedAt ?? sc?.checkedAt,
      detail:
        !l.quote && sc
          ? b(
              `선사 공개 스케줄 ${sc.carrier} ${sc.service}: ${sc.transitDays}일${sc.auto ? ' (선사 페이지 매주 자동 재확인)' : ''}${scheduleOk ? '' : ' — 범위 밖, 확인 필요'} · 운임은 견적 전`,
              `Published ${sc.carrier} ${sc.service} transit: ${sc.transitDays} days${sc.auto ? ' (carrier page re-read weekly)' : ''}${scheduleOk ? '' : ' — outside the range, review'} · freight not yet quoted`,
            )
          : !l.quote
            ? b(
                l.mode === 'LCL' ? '혼재(LCL)는 CFS 집하·대기 기간이 선사 스케줄에 없어 포워더 견적으로만 확인' : '이 구간을 직접 잇는 선사 공개 스케줄 없음(환적) — 운송 기간·운임 모두 포워더 견적으로만 확인',
                l.mode === 'LCL' ? 'LCL adds consolidation time no carrier schedule shows — only a forwarder quote confirms it' : 'No carrier publishes a schedule for this lane (transhipment) — transit and freight are confirmed only by a forwarder quote',
              )
            : undefined,
      conflict:
        !l.quote && sc?.changed
          ? b(`선사 페이지가 바뀜: 기록 ${sc.changed.recorded}일 → 현재 ${sc.changed.now.join('/')}일 — 스케줄 다시 대조 필요`, `Carrier page changed: recorded ${sc.changed.recorded} days, now ${sc.changed.now.join('/')} — re-check the schedule`)
          : !l.quote && sc && !scheduleOk
            ? b(`공개 스케줄 ${sc.transitDays}일이 시드 범위(${l.transitDays[0]}~${l.transitDays[1]}일) 밖`, `Published ${sc.transitDays} days is outside the seed range (${l.transitDays[0]}–${l.transitDays[1]} days)`)
            : undefined,
    });
  });
  const pc = verification.priceCheck;
  items.push({
    key: 'pricing',
    category: 'pricing',
    label: b('기준 단가·MOQ', 'Reference price & MOQ'),
    level: p.pricing.verified ? 'verified' : pc?.status === 'consistent' ? 'crosscheck' : 'seed',
    source: p.pricing.verified?.reference ?? (pc ? (pc.source ? `${pc.source} · ${pc.line}` : `UN Comtrade unit value · ${pc.year} · ${pc.basis}`) : undefined),
    checkedAt: pc ? syncAt : undefined,
    detail: pc
      ? b(
          `시드 $${pc.seedPerKg}/kg vs ${pc.line ? `공식 수출 단가(${pc.line}, ${pc.year} ${pc.basis})` : '공식 통관 단가'} $${pc.usdPerKg}/kg (${pc.ratio}배)${pc.mirror ? ` · 수입국 통관 단가(HS ${pc.mirror.hs}, ${pc.mirror.year} ${pc.mirror.basis}) $${pc.mirror.usdPerKg}/kg (${pc.mirror.ratio}배)` : ''}${pc.status === 'not-comparable' ? ' — HS 기준 상이로 비교 불가' : ''} · 공식 통계는 평균 단가라 실제 거래가는 견적으로만 확정`,
          `Seed $${pc.seedPerKg}/kg vs ${pc.line ? `official export unit value (${pc.line}, ${pc.year} ${pc.basis})` : 'official unit value'} $${pc.usdPerKg}/kg (${pc.ratio}×)${pc.mirror ? ` · importer's customs unit value (HS ${pc.mirror.hs}, ${pc.mirror.year} ${pc.mirror.basis}) $${pc.mirror.usdPerKg}/kg (${pc.mirror.ratio}×)` : ''}${pc.status === 'not-comparable' ? ' — HS basis not comparable' : ''} · official statistics are averages; only a quotation fixes the actual price`,
        )
      : undefined,
    conflict: pc?.status === 'outlier' ? b(`시드 단가가 공식 통관 단가의 ${pc.ratio}배 — 견적으로 재확인 필요`, `Seed price is ${pc.ratio}× the official unit value — confirm with a quotation`) : undefined,
  });

  // 6) score
  for (const it of items) verification.counts[it.level] += 1;
  verification.score = scoreOf(items);
  p.verification = verification;
  return p;
}

/** Trust score 0–100: every category weighs the same; inside a category items are averaged. */
export function scoreOf(items: Pick<VerificationItem, 'category' | 'level'>[]): number {
  const byCat = new Map<VerificationCategory, number[]>();
  for (const it of items) byCat.set(it.category, [...(byCat.get(it.category) ?? []), LEVEL_VALUE[it.level]]);
  const catScores = [...byCat.values()].map((v) => v.reduce((s, x) => s + x, 0) / v.length);
  return catScores.length ? Math.round((catScores.reduce((s, x) => s + x, 0) / catScores.length) * 100) : 0;
}

/** Per-category breakdown used by the trust center. */
export function categoryBreakdown(p: TradeProduct): Array<{ category: VerificationCategory; value: number; items: VerificationItem[] }> {
  const items = p.verification?.items ?? [];
  const cats = Object.keys(CATEGORY_LABEL) as VerificationCategory[];
  return cats
    .map((category) => {
      const its = items.filter((i) => i.category === category);
      const value = its.length ? its.reduce((s, i) => s + LEVEL_VALUE[i.level], 0) / its.length : 0;
      return { category, value, items: its };
    })
    .filter((c) => c.items.length);
}
