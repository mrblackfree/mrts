/* The weekly automatic checks behind the trust score: law texts in force (law.go.kr), unchanged official files,
   Philippine FDA register records, DART company overviews and Maersk service pages. Offline: fixtures and a fake
   fetch. A check that cannot read its source must never pass, and an unreachable source is marked transient. */
import { done, ok } from './assert';

const laws = await import('../scripts/laws.mjs');
const reg = await import('../scripts/registers.mjs');
const sch = await import('../scripts/schedules.mjs');
const { autoCheckFresh, AUTO_CHECK_DAYS } = await import('@/data/official');

// ---- laws.mjs ------------------------------------------------------------------------------------------------------
ok('normalising ignores spacing, middle dots and curly quotes', laws.normalizeLawText('설치ㆍ운영자 “수입자등”') === laws.normalizeLawText('설치·운영자"수입자등"'));
ok('law URL: 법령 article', JSON.stringify(laws.parseLawUrl('https://www.law.go.kr/법령/수입식품안전관리특별법/제5조')) === JSON.stringify({ kind: 'law', name: '수입식품안전관리특별법', article: '제5조' }));
ok('law URL: 행정규칙 with article', laws.parseLawUrl('https://www.law.go.kr/행정규칙/어떤고시/제22조')?.kind === 'admrule');
ok('law URL: other hosts and plain http are not law.go.kr', laws.parseLawUrl('https://law.go.kr.example.com/법령/x/제1조') === null && laws.parseLawUrl('http://www.law.go.kr/법령/x/제1조') === null);
ok('law URL: a bad article label is refused', laws.parseLawUrl('https://www.law.go.kr/법령/x/부칙') === null);
ok('article label 제17조의2', JSON.stringify(laws.parseArticle('제17조의2')) === JSON.stringify({ jo: 17, br: 2 }));

const body =
  '수입식품안전관리 특별법 [시행 2026. 10. 8.] [법률 제21525호, 2026. 4. 7., 타법개정] ' +
  '제5조(해외제조업소 등록) ① 수입자등은 등록을 신청하여야 한다. ⑥ 유효기간은 2년으로 하며 ' +
  '제5조의2(우수수입업소) 다른 조문 ' +
  '제15조(영업등록) ① 영업등록을 하여야 한다. 제5조에 따라 … ' +
  '제16조(다음) 끝';
ok('version line is read', laws.parseVersionLine(body) === '[시행 2026. 10. 8.] [법률 제21525호, 2026. 4. 7., 타법개정]');
const a5 = laws.articleText(body, '제5조');
ok('article 5 stops at 제5조의2', a5.includes('유효기간은 2년') && !a5.includes('우수수입업소'));
ok('article 5 is not the tail of article 15', !laws.articleText(body, '제5조').includes('영업등록을 하여야'));
ok('article 15 ends at article 16', laws.articleText(body, '제15조').includes('영업등록을 하여야') && !laws.articleText(body, '제15조').includes('끝'));
ok('missing fragments are reported, present ones are not', JSON.stringify(laws.missingFragments(a5, ['유효기간은 2년으로', '유효기간은 3년으로'])) === JSON.stringify(['유효기간은 3년으로']));

const lawPage = '<input type="hidden" id="frm_lsiSeq" name="lsiSeq" value="285337" /><input type="hidden" id="frm_efYd" name="efYd" value="20261008" />';
const lawBody = `<div class="ct_sub"><span> [시행 2026. 10. 8.] [법률 제21525호, 2026. 4. 7., 타법개정] </span></div><p><span class="bl"><label>제5조(해외제조업소 등록)</label></span> ① 수입자등은 <a>총리령</a>으로 정하는 사항을 등록을 신청하여야 한다.</p><p>제6조(다음)</p>`;
const fake = (routes: Record<string, { status: number; text?: string; buf?: Buffer }>) => async (url: string) => {
  const hit = Object.entries(routes).find(([k]) => url.includes(k));
  return hit ? hit[1] : { status: 0, text: '', error: 'ENOTFOUND' };
};
const spec = { url: 'https://www.law.go.kr/법령/수입식품안전관리특별법/제5조', fragments: ['총리령으로 정하는 사항을 등록을 신청하여야 한다.'] };
let r = await laws.checkLawSpec(spec, fake({ '/법령/': { status: 200, text: lawPage }, lsInfoR: { status: 200, text: lawBody } }));
ok('law in force, fragment found → ok, with version and date', r.ok && r.version?.startsWith('[시행 2026. 10. 8.]') && r.effective === '2026-10-08' && r.found === 1, r);
r = await laws.checkLawSpec({ ...spec, fragments: ['총리령으로 정하는 사항을 신고하여야 한다.'] }, fake({ '/법령/': { status: 200, text: lawPage }, lsInfoR: { status: 200, text: lawBody } }));
ok('amended wording → not ok, fragment listed, not transient', !r.ok && r.missing?.length === 1 && !r.transient, r);
r = await laws.checkLawSpec({ ...spec, url: 'https://www.law.go.kr/법령/수입식품안전관리특별법/제9조' }, fake({ '/법령/': { status: 200, text: lawPage }, lsInfoR: { status: 200, text: lawBody } }));
ok('article missing from the text → not ok', !r.ok && /제9조 not found/.test(r.error ?? ''), r);
r = await laws.checkLawSpec(spec, fake({}));
ok('no answer → not ok and transient (the sync keeps the last answered check)', !r.ok && r.transient === true, r);
r = await laws.checkLawSpec(spec, fake({ '/법령/': { status: 503, text: '' } }));
ok('server error → transient', !r.ok && r.transient === true);
r = await laws.checkLawSpec({ url: spec.url, fragments: [] }, fake({ '/법령/': { status: 200, text: lawPage }, lsInfoR: { status: 200, text: lawBody } }));
ok('a law check without fragments never passes', !r.ok);

const pdf = Buffer.from('%PDF-1.4 official text');
const hash = laws.sha256(pdf);
r = await laws.checkLawSpec({ url: 'https://www.fda.gov.ph/x.pdf', sha256: hash }, fake({ 'x.pdf': { status: 200, buf: pdf } }));
ok('file unchanged → ok', r.ok && r.kind === 'file');
r = await laws.checkLawSpec({ url: 'https://www.fda.gov.ph/x.pdf', sha256: hash }, fake({ 'x.pdf': { status: 200, buf: Buffer.from('%PDF-1.4 revised') } }));
ok('file changed → not ok, not transient', !r.ok && !r.transient && /changed/.test(r.error ?? ''));
r = await laws.checkLawSpec({ url: 'https://bps.dti.gov.ph/page', fragments: ['are not allowed to be distributed'] }, fake({ '/page': { status: 200, text: '<p>Products … are not allowed to be <b>distributed</b></p>' } }));
ok('official HTML page still carries the quote → ok', r.ok && r.kind === 'page', r);

// ---- registers.mjs: Philippine FDA ----------------------------------------------------------------------------------
ok('company names compare without punctuation', reg.normName('FPD Food International, Inc.') === reg.normName('FPD FOOD INTERNATIONAL INC'));
ok('FDA dates', reg.fdaDate('24 August 2037') === '2037-08-24' && reg.fdaDate('2029-09-01') === '2029-09-01' && reg.fdaDate('soon') === undefined);
const fda = {
  lto_food: [
    { LTO_NUMBER: 'LTO-1', ESTABLISHMENT_NAME: 'Four Seasons Fruits Corporation', PRIMARY_ACTIVITY: 'Manufacturer', LTO_VALIDITY: '13 May 2037' },
    { LTO_NUMBER: 'LTO-9', ESTABLISHMENT_NAME: 'Four Seasons Fruits Trading', PRIMARY_ACTIVITY: 'Distributor', LTO_VALIDITY: '13 May 2037' },
  ],
  otherEST: [{ LTO_NUMBER: 'LTO-1', ESTABLISHMENT_NAME: 'Four Seasons Fruits Corporation', LTO_VALIDITY: '13 May 2037', IS_CANCELED: 'N' }],
  lto_cosmetics: [{ LTO_NUMBER: 'LTO-C', ESTABLISHMENT_NAME: 'FOUR SEASONS FRUITS CORPORATION', LTO_VALIDITY: '01 June 2030' }],
  fdafoodproducts: {
    a: { ACCOUNTCODE: 'FR-1', PRODUCT_NAME: 'BANANA CHIPS', COMPANY_NAME: 'FOUR SEASONS FRUITS CORPORATION', DATE_VALIDITY: '29 August 2031', IS_CANCELED: 'N' },
    b: { ACCOUNTCODE: 'FR-2', PRODUCT_NAME: 'DRIED MANGO', COMPANY_NAME: 'FOUR SEASONS FRUITS CORPORATION', DATE_VALIDITY: '29 August 2031' },
    c: { ACCOUNTCODE: 'FR-3', PRODUCT_NAME: 'BANANA CHIPS', COMPANY_NAME: 'OTHER CO', DATE_VALIDITY: '29 August 2031' },
    d: { ACCOUNTCODE: 'FR-4', PRODUCT_NAME: 'BANANA CHIPS', COMPANY_NAME: 'FOUR SEASONS FRUITS CORPORATION', DATE_VALIDITY: '01 January 2027', IS_CANCELED: 'Y' },
  },
};
const picked = reg.pickFdaRecords(fda, { query: 'Four Seasons', names: ['FOUR SEASONS FRUITS CORPORATION'], products: 'BANANA' });
ok('only the listed company’s licences (a similar name does not count)', picked.lto.length === 1 && picked.lto[0].id === 'LTO-1' && picked.lto[0].activity === 'Manufacturer', picked.lto);
ok('a food partner does not pick up a cosmetics licence', !picked.lto.some((l: { id: string }) => l.id === 'LTO-C'));
ok('product registrations: own company and product only, cancelled kept but flagged', picked.cprTotal === 2 && picked.cpr.some((c: { id: string; cancelled: boolean }) => c.id === 'FR-4' && c.cancelled) && !picked.cpr.some((c: { id: string }) => c.id === 'FR-2' || c.id === 'FR-3'));
const dba = reg.pickFdaRecords({ lto_food: [{ LTO_NUMBER: 'X', ESTABLISHMENT_NAME: "ROBINSON'S SUPERMARKET CORPORATION doing business under the name and style of …", LTO_VALIDITY: '10 February 2027' }] }, { query: 'r', names: ["ROBINSON'S SUPERMARKET CORPORATION"] });
ok('a longer registered name that starts with the listed one counts', dba.lto.length === 1);
const notPrefix = reg.pickFdaRecords({ lto_food: [{ LTO_NUMBER: 'Y', ESTABLISHMENT_NAME: 'PUREGOLD PRICE CLUBHOUSE', LTO_VALIDITY: '10 February 2027' }] }, { query: 'p', names: ['PUREGOLD PRICE CLUB INC'] });
ok('…but only on a word boundary of the full listed name', notPrefix.lto.length === 0);
let fr = await reg.checkFda({ query: 'x', names: ['A'] }, fake({}));
ok('FDA search unreachable → error, no records', !!fr.error && !fr.lto);

// ---- registers.mjs: DART ------------------------------------------------------------------------------------------
const filing = `<title>컬리/분기보고서/2026.11.10</title><span onclick="openCorpInfoNew('01153956', 'winCorpInfo', '/dsae001/selectPopup.ax');">컬리</span>`;
ok('DART filing page names the company code', JSON.stringify(reg.parseDartFiling(filing)) === JSON.stringify({ corpCode: '01153956', title: '컬리/분기보고서/2026.11.10' }));
const overview = `<table><tbody>
<tr><th scope="row"><label>회사이름</label></th><td> 주식회사 컬리 <button onClick="x">정보 더보기</button></td></tr>
<tr><th scope="row"><label>법인등록번호</label></th><td>110111-5603504</td></tr>
<tr><th scope="row"><label>사업자등록번호</label></th><td>261-81-23567</td></tr>
<tr><th scope="row"><label>홈페이지</label></th><td><a href="http://www.kurly.com">www.kurly.com</a></td></tr>
<tr><th scope="row"><label>설립일</label></th><td>2014-12-31</td></tr></tbody></table>`;
const co = reg.parseDartCompany(overview);
ok('DART overview fields', co?.name === '주식회사 컬리' && co.bizNo === '261-81-23567' && co.corpNo === '110111-5603504' && co.homepage === 'www.kurly.com' && co.founded === '2014-12-31', co);
ok('a page without registration numbers is not an overview', reg.parseDartCompany('<tr><th>회사이름</th><td>X</td></tr>') === null);
ok('site hosts compare without scheme and www', reg.siteHost('https://www.kurly.com/shop') === reg.siteHost('www.kurly.com'));
const d = await reg.checkDart('https://dart.fss.or.kr/dsaf001/main.do?rcpNo=1', fake({ main: { status: 200, text: filing }, selectPopup: { status: 200, text: overview } }));
ok('DART: filing → company overview', d.corpCode === '01153956' && d.bizNo === '261-81-23567' && !d.error, d);

// ---- schedules.mjs: Maersk service pages ---------------------------------------------------------------------------
const stop = (port: string, days?: number) =>
  `<div class="p-section__route-detail__stop"><a href="#" title="${port}" class="p-section__route-detail__stop__name"> ${port} </a>${days === undefined ? '' : `<div class="p-section__route-detail__stop__duration"> ${days} ${days === 1 ? 'day' : 'days'} </div>`}</div>`;
const ph3 = [stop('Manila', 2), stop('Manila', 7), stop('Qingdao', 2), stop('Inchon', 2), stop('Shanghai', 2), stop('Ningbo', 6), stop('Manila')].join('');
const stops = sch.parseMaerskStops(ph3);
ok('port calls and leg days', stops.length === 7 && stops[0].port === 'Manila' && stops[1].days === 7 && stops[6].days === 0, stops);
ok('Manila → Inchon from each Manila call: 11 and 9 days', JSON.stringify(sch.loopTransits(stops, 'Manila', 'Inchon')) === '[11,9]');
ok('Inchon → Manila wraps the loop: 10 days', JSON.stringify(sch.loopTransits(stops, 'Inchon', 'Manila')) === '[10]');
ok('a port the loop does not call → no transit', sch.loopTransits(stops, 'Cebu', 'Inchon').length === 0);
let s = await sch.checkSchedule({ url: 'https://www.maersk.com/x', stops: ['Manila', 'Inchon'], transitDays: 11 }, fake({ maersk: { status: 200, text: ph3 } }));
ok('recorded figure still published → ok', s.ok === true && s.transits.includes(11));
s = await sch.checkSchedule({ url: 'https://www.maersk.com/x', stops: ['Manila', 'Inchon'], transitDays: 12 }, fake({ maersk: { status: 200, text: ph3 } }));
ok('recorded figure no longer published → not ok, current figures returned', s.ok === false && s.transits.length === 2);
s = await sch.checkSchedule({ url: 'https://www.maersk.com/x', stops: ['Manila', 'Inchon'], transitDays: 11 }, fake({}));
ok('page unreachable → transient error', !!s.error && s.transient === true);

// ---- freshness: an automatic check counts only while recent -----------------------------------------------------------
ok('a check from today is fresh', autoCheckFresh(new Date().toISOString()));
ok(`a check older than ${AUTO_CHECK_DAYS} days is not`, !autoCheckFresh('2026-01-01T00:00:00Z', '2026-11-29'));
ok('no date is not fresh', !autoCheckFresh(undefined));

done('official checks');
