/* Legal bases: every entry names a real requirement and cites an official text. Matched by hand it is a cross-check;
   re-read automatically in the law in force (law.go.kr) with every quoted fragment found it is official; a lawyer's
   review alone makes it verified. Every automatic check quotes the entry's own text. */
import { done, ok } from './assert';

const { PRODUCTS, applyRuntimeOverrides, getProduct } = await import('@/data/kr-ph-trade-db');
const { LAW_CHECKS, LEGAL_BASES, isOfficialLawUrl, lawCheckProblems, legalBasisFor, legalBasisProblems } = await import('@/data/official/legal-bases');
const { todayIso } = await import('@/lib/format');

const today = todayIso();
const reqIds = new Set(PRODUCTS.flatMap((p) => p.requirements.map((r) => r.id)));

ok('there are legal bases to check', Object.keys(LEGAL_BASES).length > 0);
for (const [id, e] of Object.entries(LEGAL_BASES)) {
  ok(`${id}: names a requirement of some product`, reqIds.has(id));
  const problems = legalBasisProblems(e, today);
  ok(`${id}: entry is complete and cites an official text`, problems.length === 0, problems);
  for (const pid of e.products ?? []) ok(`${id}: product ${pid} has this requirement`, !!getProduct(pid)?.requirements.some((r) => r.id === id));
}

for (const [id, specs] of Object.entries(LAW_CHECKS)) {
  ok(`${id}: automatic check belongs to a legal basis`, !!LEGAL_BASES[id]);
  const problems = LEGAL_BASES[id] ? lawCheckProblems(id, specs, LEGAL_BASES[id].quote) : [];
  ok(`${id}: fragments are verbatim spans of the quote, hosts official`, problems.length === 0, problems);
}
ok(
  'every Korean legal basis on law.go.kr is re-read automatically',
  Object.entries(LEGAL_BASES)
    .filter(([, e]) => e.url.includes('law.go.kr'))
    .every(([id]) => LAW_CHECKS[id]?.some((s) => s.url.includes('law.go.kr'))),
);
ok('a fragment not in the quote is reported', lawCheckProblems('x', [{ url: 'https://www.law.go.kr/법령/관세법/제1조', fragments: ['이 문장은 인용문에 없다'] }], '전혀 다른 인용문입니다').length === 1);

ok('law.go.kr deep link is official', isOfficialLawUrl('https://www.law.go.kr/법령/수입식품안전관리특별법/제5조'));
ok('KLRI English text is official', isOfficialLawUrl('https://elaw.klri.re.kr/eng_service/lawView.do?hseq=1'));
ok('a .gov.ph page is official', isOfficialLawUrl('https://www.fda.gov.ph/some-circular/'));
ok('a private reference site is not official', !isOfficialLawUrl('https://lawphil.net/statutes/repacts/ra2009/ra_9711_2009.html'));
ok('a look-alike host is not official', !isOfficialLawUrl('https://evilgov.ph/law') && !isOfficialLawUrl('https://law.go.kr.example.com/x'));
ok('plain http is not accepted', !isOfficialLawUrl('http://www.law.go.kr/법령/관세법'));
ok('garbage is not a URL', !isOfficialLawUrl('not a url'));

// scoring: matched by hand → cross-check; in force as quoted (automatic) → official; quote gone → seed; review → verified
const withBasis = PRODUCTS.flatMap((p) => p.requirements.filter((r) => r.legalBasis).map((r) => ({ p, r })));
const expected = (r: (typeof withBasis)[number]['r']) => {
  const lc = r.legalBasis!.lawCheck;
  return r.reviewed ? 'verified' : lc?.ok && lc.inForce ? 'official' : lc && !lc.ok ? 'seed' : 'crosscheck';
};
ok('legal bases reach the products', withBasis.length > 0);
ok(
  'a requirement scores by its legal basis and its latest automatic check',
  withBasis.every(({ p, r }) => p.verification!.items.find((i) => i.key === `req:${r.id}`)!.level === expected(r)),
);
ok('the snapshot re-read Korean laws in force (some requirement is official)', withBasis.some(({ r }) => expected(r) === 'official'));
ok(
  'only law.go.kr checks make a requirement official — an unchanged PDF stays a cross-check',
  withBasis.every(({ r }) => expected(r) !== 'official' || r.legalBasis!.lawCheck!.versions.length > 0),
);
const offItem = withBasis.find(({ r }) => expected(r) === 'official');
if (offItem) {
  const it = offItem.p.verification!.items.find((i) => i.key === `req:${offItem.r.id}`)!;
  ok('official item names the version in force and keeps the expert caveat', /\[시행 /.test(it.source ?? '') && /변호사·관세사 검토 전/.test(it.detail!.ko) && /not yet reviewed/.test(it.detail!.en), it);
}
ok(
  'a requirement without one stays at the seed level',
  PRODUCTS.every((p) => p.requirements.filter((r) => !r.legalBasis && !r.reviewed).every((r) => p.verification!.items.find((i) => i.key === `req:${r.id}`)!.level === 'seed')),
);
const { p: p0, r: r0 } = withBasis[0];
applyRuntimeOverrides([{ productId: p0.id, target: { type: 'requirement', id: r0.id }, source: 'Law firm memo', reference: 'Memo 1', verifiedBy: 'Counsel', verifiedAt: today }]);
ok("a lawyer's review raises it to verified", getProduct(p0.id)!.verification!.items.find((i) => i.key === `req:${r0.id}`)!.level === 'verified');
// an agency's written reply on how the rule applies is official (not "expert-verified")
applyRuntimeOverrides([{ productId: p0.id, target: { type: 'requirement', id: r0.id }, source: 'PH FDA written reply', reference: 'FDA-REPLY-2026-1130', verifiedBy: 'FDA Center for Food Regulation', verifiedAt: today, basis: 'official' }]);
ok("an agency's written reply raises it to official", getProduct(p0.id)!.verification!.items.find((i) => i.key === `req:${r0.id}`)!.level === 'official');
const { validateEntry } = await import('@/data/official/validate-entry');
const base = { productId: p0.id, source: 'Agency reply', reference: 'R-1', verifiedBy: 'Agency', verifiedAt: today, basis: 'official' };
ok('requirement entries accept basis "official"', validateEntry({ ...base, target: { type: 'requirement', id: r0.id } }, PRODUCTS).ok);
ok('freight quotes do not (a quote is an offer, not an official record)', !validateEntry({ ...base, target: { type: 'logistics', index: 0, cost: [500, 900] } }, PRODUCTS).ok);
applyRuntimeOverrides([]);
ok('back to its automatic level once the review is gone', getProduct(p0.id)!.verification!.items.find((i) => i.key === `req:${r0.id}`)!.level === expected(r0));

// a product-limited entry only reaches those products
const limited = Object.entries(LEGAL_BASES).find(([, e]) => e.products?.length);
if (limited) {
  const [id, e] = limited;
  const other = PRODUCTS.find((p) => !e.products!.includes(p.id) && p.requirements.some((r) => r.id === id));
  if (other) ok(`${id}: not attached outside its products`, legalBasisFor(id, other.id) === undefined);
}

done('legal bases');
