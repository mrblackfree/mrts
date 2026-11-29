/* Public evidence for partners and lanes: registry pages are official hosts, an answered registry page cross-checks a
   partner (and only that), published transit sits inside the lane range it cross-checks. */
import { done, ok } from './assert';

const { PRODUCTS } = await import('@/data/kr-ph-trade-db');
const { applyOfficialLayer } = await import('@/data/official');
const { LANE_SCHEDULES, laneSchedule } = await import('@/data/official/public-checks');
const { PH_FDA } = await import('@/data/official/registers');

const OFFICIAL_REGISTRY_HOSTS = ['edge.pse.com.ph', 'dart.fss.or.kr'];
const officialHost = (u: string) => {
  const h = new URL(u).hostname;
  return OFFICIAL_REGISTRY_HOSTS.includes(h) || h.endsWith('.gov.ph') || h.endsWith('.go.kr');
};

const partners = PRODUCTS.flatMap((p) => p.partners);
const withRegistry = partners.filter((x) => x.registry);
ok('some partners carry a registry page', withRegistry.length >= 20, withRegistry.length);
ok('registry pages are https on an official host (stock exchange, DART, government)', withRegistry.every((x) => x.registry!.url.startsWith('https://') && officialHost(x.registry!.url)), withRegistry.map((x) => x.registry!.url).filter((u) => !officialHost(u)));
ok('registry labels name the source', withRegistry.every((x) => /^(PSE EDGE|DART|Bureau of Plant Industry \(DA\)) · /.test(x.registry!.label)));
ok('Korean partners point to DART, Philippine partners to a Philippine source', withRegistry.every((x) => (x.country === 'KR') === x.registry!.url.includes('dart.fss.or.kr')));

// an answered registry page makes a partner a cross-check even when the company site gives no answer (a partner with
// no register record behind it: no DART filing, no FDA entry)
const answeredRegistry = withRegistry.find(
  (x) => x.registryCheck && (x.registryCheck.state === 'ok' || x.registryCheck.state === 'protected') && !x.registry!.url.includes('dart.fss.or.kr') && !PH_FDA[x.id],
);
ok('at least one registry page answered in the snapshot', !!answeredRegistry);
if (answeredRegistry) {
  const base = PRODUCTS.find((p) => p.partners.some((x) => x.id === answeredRegistry.id))!;
  const probe = structuredClone(base);
  const pt = probe.partners.find((x) => x.id === answeredRegistry.id)!;
  pt.website = 'https://no-answer.invalid/';
  // a name the PSE / DART record does not carry, so only the page answering is left as evidence
  pt.name = 'Probe Trading';
  delete pt.company;
  delete pt.license;
  const item = applyOfficialLayer(probe).verification!.items.find((i) => i.key === `partner:${pt.id}`)!;
  ok('registry answered, site silent → cross-check', item.level === 'crosscheck', item);
  ok('…sourced to the registry page', item.source === pt.registry!.label);
  ok('…and says licences are still unverified', /not yet verified/.test(item.detail!.en) && /did not respond/.test(item.detail!.en));

  pt.registry = { label: 'PSE EDGE · never checked', url: 'https://edge.pse.com.ph/companyInformation/form.do?cmpy_id=0' };
  const seed = applyOfficialLayer(probe).verification!.items.find((i) => i.key === `partner:${pt.id}`)!;
  ok('registry never answered and site silent → stays seed', seed.level === 'seed', seed);
}

// published transit: every schedule matches a lane we show, and sits inside its range
const fcl = PRODUCTS.flatMap((p) => p.logistics.filter((l) => l.mode !== 'LCL'));
for (const [key, sc] of Object.entries(LANE_SCHEDULES)) {
  const [from, to] = key.split('→');
  const lanes = fcl.filter((l) => l.from === from && l.to === to);
  ok(`${key}: a product shows this FCL lane`, lanes.length > 0);
  ok(`${key}: published ${sc.transitDays} days inside every matching lane range`, lanes.every((l) => sc.transitDays >= l.transitDays[0] && sc.transitDays <= l.transitDays[1]), lanes.map((l) => l.transitDays));
  ok(`${key}: https source, dated check`, sc.url.startsWith('https://') && /^\d{4}-\d{2}-\d{2}$/.test(sc.checkedAt));
}
// DART: the filing page leads to the company overview — a Korean partner is official with its registration numbers
const dartPartner = partners.find((x) => x.registry?.url.includes('dart.fss.or.kr'));
if (dartPartner) {
  const base = PRODUCTS.find((p) => p.partners.some((x) => x.id === dartPartner.id))!;
  const item = base.verification!.items.find((i) => i.key === `partner:${dartPartner.id}`)!;
  ok('DART company overview → official, with business registration number', item.level === 'official' && /사업자등록번호 \d{3}-\d{2}-\d{5}/.test(item.detail!.ko) && /DART/.test(item.source ?? ''), item);
  const probe = structuredClone(base);
  const pt = probe.partners.find((x) => x.id === dartPartner.id)!;
  pt.registry = { label: 'DART · never read', url: 'https://dart.fss.or.kr/dsaf001/main.do?rcpNo=0' };
  delete pt.license;
  delete pt.company;
  const lvl = applyOfficialLayer(probe).verification!.items.find((i) => i.key === `partner:${pt.id}`)!.level;
  ok('no company overview for that filing → not official', lvl !== 'official', lvl);
}

// PSE EDGE: a listed Philippine partner whose record is the partner itself (website or name) is official; a parent
// company's record (SM Prime for SMDC) is not
const pseOwn = partners.find((x) => x.registry?.url.includes('edge.pse.com.ph') && x.company);
ok('a listed Philippine partner is confirmed on PSE EDGE', !!pseOwn && /PSE EDGE/.test(pseOwn.company!.source), pseOwn?.company);
const smdc = partners.find((x) => x.id === 'smdc');
if (smdc) ok("SMDC is not confirmed by its parent company's PSE record", !smdc.company);

// Philippine FDA: a partner listed with a valid licence is official, with the licence number
const fdaPartner = partners.find((x) => PH_FDA[x.id] && x.license?.auto);
ok('some Philippine partners carry an FDA licence read from the register', !!fdaPartner);
if (fdaPartner) ok('…shown as an official licence with its number', fdaPartner.license!.basis === 'official' && /(LTO|CFRR|CPR)/.test(fdaPartner.license!.text), fdaPartner.license);

// carrier pages re-read: the cross-checked lanes carry the weekly re-check
ok(
  'Maersk lanes are re-read automatically',
  PRODUCTS.some((p) => p.logistics.some((l) => l.scheduleCheck?.auto)),
);

ok('LCL lanes never borrow a published FCL transit', laneSchedule('Incheon', 'Manila', 'LCL') === undefined);
ok('Davao→Busan is cross-checked by a published schedule', PRODUCTS.some((p) => p.verification!.items.some((i) => i.category === 'logistics' && i.label.en.startsWith('Davao→Busan') && i.level === 'crosscheck')));

done('public evidence');
