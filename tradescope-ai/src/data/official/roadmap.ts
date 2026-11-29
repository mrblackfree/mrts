/**
 * "100% 정보" roadmap — what is already automated, what needs a key, and what needs a person.
 * Shown in the Data Trust Center. "100%" here means every value is (1) traceable to an official source,
 * (2) dated and within its validity window, and (3) — for legally binding items (HS, duty) — confirmed by an
 * advance ruling or a licensed customs broker.
 */
import type { Bilingual, VerificationCategory } from '@/lib/types';

const b = (ko: string, en: string): Bilingual => ({ ko, en });

/** live: automated · key: automatic once a key is set · checked: checked against official texts (refreshed periodically) · manual: needs a partner's input */
export type RoadmapStatus = 'live' | 'key' | 'checked' | 'manual';

export interface RoadmapItem {
  id: string;
  status: RoadmapStatus;
  categories: VerificationCategory[];
  title: Bilingual;
  now: Bilingual;
  steps: Bilingual[];
  links: Array<{ label: string; url: string }>;
  env?: string;
}

export const ROADMAP: RoadmapItem[] = [
  {
    id: 'comtrade',
    status: 'live',
    categories: ['stats', 'market'],
    title: b('교역 통계·시장 점유율 자동 동기화', 'Automatic trade statistics & market shares'),
    now: b('UN Comtrade 공개 API → 스냅샷(주 1회 GitHub Actions)', 'UN Comtrade public API → snapshot (weekly GitHub Actions)'),
    steps: [
      b('npm run data:sync 로 즉시 갱신 (키 불필요)', 'Run npm run data:sync any time (no key needed)'),
      b('COMTRADE_API_KEY 등록 시 정식 API로 전환 — 호출 한도 상향', 'Add COMTRADE_API_KEY to switch to the full API with higher limits'),
    ],
    links: [{ label: 'UN Comtrade Developer Portal', url: 'https://comtradedeveloper.un.org' }],
    env: 'COMTRADE_API_KEY (optional)',
  },
  {
    id: 'wits',
    status: 'live',
    categories: ['mfn'],
    title: b('MFN·AKFTA 공식 교차검증·자동 보정', 'Official MFN & AKFTA cross-check & auto-correction'),
    now: b(
      'World Bank WITS TRAINS(각국 정부 통보 세율)로 HS6 단위 검증 — MFN(2023년 통보분)과, 필리핀이 한국산에 2021년 실제 적용한 특혜세율(RCEP·한-필 FTA 발효 전이라 AKFTA)을 자동 보정. 현재 연도 협정세율은 아님. 통관 단가(Comtrade)로 시드 단가도 교차검증',
      'World Bank WITS TRAINS (government-notified tariffs) checks each HS6 — auto-corrects MFN (2023 notification) and the preferential rate the Philippines applied to Korean goods in 2021 (AKFTA, before RCEP and the KR-PH FTA took effect). These are not current-year agreement rates. Seed prices are cross-checked with Comtrade unit values',
    ),
    steps: [
      b('한계: HS6 단위·통보 연도 지연(MFN 2023, 특혜 2021) — 10단위·당해연도 확정은 아래 "10단위 세율" 항목으로', 'Limits: HS6 level and reporting lag (MFN 2023, preferential 2021) — confirm 10-digit current-year rates below'),
      b('한국 측 특혜세율(PH→KR)은 WITS에 없음 — FTA 관세특례법 시행령 별표로 대조(아래 「10단위 세율」)', 'Korea-side preferential rates (PH→KR) are not in WITS — checked against the FTA decree annexes (see “10-digit rates”)'),
    ],
    links: [{ label: 'WITS API', url: 'https://wits.worldbank.org/witsapiintro.aspx' }],
  },
  {
    id: 'kcs-trade',
    status: 'key',
    categories: ['stats'],
    title: b('관세청 월별 수출입실적 (올해 누적)', 'Korea Customs monthly trade (year-to-date)'),
    now: b('커넥터 구현 완료 — 공공데이터포털 서비스키만 넣으면 자동 수집 (UN Comtrade 월별 2026년분은 아직 미공개라 키 경로가 유일)', 'Connector built — add a data.go.kr service key (UN Comtrade has not published 2026 monthly data yet, so this is the only path)'),
    steps: [
      b('공공데이터포털 회원가입 → 「관세청_품목별 국가별 수출입실적(GW)」 활용신청 (자동승인·무료)', 'Sign up at data.go.kr → apply for “관세청_품목별 국가별 수출입실적(GW)” (auto-approved, free)'),
      b('GitHub 저장소 Secrets 또는 .env.local 에 DATA_GO_KR_SERVICE_KEY 등록', 'Store DATA_GO_KR_SERVICE_KEY in GitHub Secrets or .env.local'),
      b('npm run data:sync → 시장 모듈에 "관세청 월별 누적" KPI 자동 표시', 'npm run data:sync → the market module shows the KCS YTD KPI'),
    ],
    links: [{ label: 'data.go.kr 15100475', url: 'https://www.data.go.kr/data/15100475/openapi.do' }],
    env: 'DATA_GO_KR_SERVICE_KEY',
  },
  {
    id: 'kcs-fx',
    status: 'key',
    categories: ['mfn'],
    title: b('관세청 과세환율 (원화 관세 계산)', 'Korea Customs duty exchange rate (KRW duty)'),
    now: b('커넥터 구현 완료 — 같은 서비스키로 「관세청_관세환율정보(GW)」 활용신청 시 원화 관세 표시', 'Connector built — apply for “관세청_관세환율정보(GW)” with the same key to show KRW duty'),
    steps: [b('한국 수입 관세는 관세청 고시 주간 과세환율로 원화 환산해 부과됨', 'Korean import duty is assessed in KRW at the KCS weekly customs rate')],
    links: [{ label: 'data.go.kr 15101230', url: 'https://www.data.go.kr/data/15101230/openapi.do' }],
    env: 'DATA_GO_KR_SERVICE_KEY',
  },
  {
    id: 'tariff-10',
    status: 'checked',
    categories: ['fta', 'roo', 'mfn'],
    title: b('10단위 기본·FTA 협정세율 확정', 'Confirm 10-digit MFN & FTA rates'),
    now: b(
      '공식 원문 대조 반영 — 한국: FTA 관세특례법 시행령 별표(한-필 17의8·RCEP 17의6·한-아세안 4·5)와 관세법 별표, 기획재정부 상호대응세율 고시 / 필리핀: Tariff Commission Tariff Finder. 7개 품목의 기본·FTA 세율과 최적 협정 원산지기준이 모두 「공식 출처」이며, 2027년 세율도 같은 양허표의 다음 연차로 미리 입력해 1월 1일 자동 전환',
      'Checked against official texts — Korea: the FTA Customs Act decree annexes (KR-PH 17-8, RCEP 17-6, AKFTA 4–5), the Customs Act tariff schedule and the MOEF reciprocal-rate notice / Philippines: the Tariff Commission Tariff Finder. Every MFN and FTA rate and the best agreement’s rule of origin for all 7 products is “official”, and 2027 rates are pre-loaded from the next column of the same schedules so they switch on 1 January',
    ),
    steps: [
      b('매년 12월: 다음 해 연차 세율을 같은 원문에서 읽어 validFrom(1월 1일)과 함께 verified-overrides.json에 추가 — 없으면 해가 바뀔 때 공식 표시가 자동으로 꺼짐', 'Each December: read next year’s column from the same texts and add it with validFrom (1 January) — without it the official label lapses at the turn of the year'),
      b('한국 세율 변경 고시(시행령 별표 개정·상호대응세율 고시)는 국가법령정보센터·기획재정부 고시 게시판에서 확인', 'Watch for decree-annex amendments and reciprocal-rate notices on law.go.kr and the ministry notice board'),
      b('UNI-PASS 관세율 Open API는 회원가입·신청 후 명세를 받으면 커넥터로 자동화', 'Automate with the UNI-PASS tariff Open API once registered and its spec is issued'),
    ],
    links: [
      { label: '국가법령정보센터 FTA 관세특례법 시행령', url: 'https://www.law.go.kr/법령/자유무역협정의이행을위한관세법의특례에관한법률시행령' },
      { label: 'UNI-PASS 관세율(협정·탄력)', url: 'https://unipass.customs.go.kr/csp/index.do?tgMenuId=MYC_MNU_00000337' },
      { label: 'PH Tariff Finder (PH-KR FTA)', url: 'https://finder.tariffcommission.gov.ph/phkrfta' },
    ],
  },
  {
    id: 'hs-ruling',
    status: 'checked',
    categories: ['hs'],
    title: b('HS 품목분류 확정', 'HS classification'),
    now: b(
      '세관 공식 품목분류 결정(미국 CBP·영국 HMRC·EU EBTI)과 대조 — 6개 품목 「공식 품목분류 사례」. 라면은 결정이 엇갈리지만(EU 1902.30, 미국 2104.10) 수출입 양국 관세율표가 모두 1902.30에 즉석면 세번을 둬(한국 1902.30-1010 「라면」, 필리핀 AHTN 1902.30.40) 공식으로 반영 — 7개 품목 모두 공식. 이 대조로 버진코코넛오일이 조유(1513.11)임을 확인',
      'Checked against customs authorities’ published rulings (US CBP, UK HMRC, EU EBTI) — 6 products shown as “official classification ruling”. Rulings on ramen disagree (EU 1902.30, US 2104.10), but both countries’ tariff schedules carry an instant-noodle line in 1902.30 (Korea 1902.30-1010 “ramen”, Philippine AHTN 1902.30.40), so it is recorded as official too — all 7 products. The same check showed virgin coconut oil is crude oil (1513.11)',
    ),
    steps: [
      b('법적 구속력이 필요하면: 한국 관세청 품목분류 사전심사(관세법 제86조) 또는 필리핀 BOC 사전판정(Advance Ruling) → 결정번호를 overrides(hs)에 입력하면 「품목분류 확정」', 'For a binding decision: a Korea Customs advance ruling (Customs Act art. 86) or a BOC advance ruling → enter its number in overrides (hs)'),
      b('우선순위: 라면(국가별 분류 상이)과 버진코코넛오일(한국 결정례 없음)', 'Priorities: ramen (classified differently by country) and virgin coconut oil (no Korean ruling found)'),
    ],
    links: [
      { label: 'US CBP CROSS', url: 'https://rulings.cbp.gov' },
      { label: 'EU EBTI', url: 'https://ec.europa.eu/taxation_customs/dds2/ebti/ebti_consultation.jsp' },
      { label: 'UNI-PASS 품목분류', url: 'https://unipass.customs.go.kr/csp/index.do?tgMenuId=MYC_MNU_00000148' },
    ],
  },
  {
    id: 'regulation',
    status: 'live',
    categories: ['requirements'],
    title: b('통관·인증 요건 근거 법령 — 현행 원문 자동 대조', 'Legal basis of permits & customs requirements — automatic check against the law in force'),
    now: b(
      '요건마다 근거 법령·조항을 공식 원문에서 인용하고, 주간 데이터 동기화가 국가법령정보센터에서 「지금 시행 중인」 판을 받아 인용 문구가 해당 조문에 그대로 있는지 대조(한국 법령·고시 15개 조문, 2026-11-29 전부 일치 — 11-27 개정 식품표시광고법 포함). 일치하면 「공식 출처」, 개정으로 문구가 사라지면 자동으로 시드로 내려가고 충돌로 표시. 필리핀·아세안 원문(PDF)은 대조 당시 파일의 SHA-256과 같은지 매주 확인 — 파일만으로는 이후 개정 여부를 알 수 없어 「교차검증」 유지',
      'Each requirement quotes its law from an official text, and the weekly data sync fetches the version in force from law.go.kr and checks that every quoted fragment is still in that article (15 Korean articles and notices, all matching on 2026-11-29 — including the Food Labeling Act amended on 11-27). A match shows as “official”; a fragment that disappears after an amendment drops the item to the seed level with a conflict. Philippine and ASEAN texts (PDFs) are checked weekly against the SHA-256 of the file the quote was matched in — a file alone cannot show later amendments, so they stay cross-checks',
    ),
    steps: [
      b('「전문가 검증」은 법무법인·관세사가 특정 거래에 어떻게 적용되는지 검토한 뒤 overrides(requirement)에 기록', 'Expert-verified needs a law firm or broker to review how each rule applies to the shipment, recorded in overrides (requirement)'),
      b('자동 대조 결과는 45일 동안만 유효 — 동기화가 멈추면 「교차검증」으로 되돌아감 (npm run data:sync 또는 --only=laws)', 'An automatic match counts for 45 days — if the sync stops, items fall back to cross-checks (npm run data:sync or --only=laws)'),
      b('인용을 바꾸면 legal-bases.ts의 LAW_CHECKS 문구도 함께 — 테스트가 문구가 인용문 안에 그대로 있는지 확인', 'When a quote changes, update its LAW_CHECKS fragments in legal-bases.ts too — tests check every fragment is a verbatim span of the quote'),
    ],
    links: [
      { label: '국가법령정보센터', url: 'https://www.law.go.kr' },
      { label: 'FDA Philippines', url: 'https://www.fda.gov.ph' },
    ],
  },
  {
    id: 'partners',
    status: 'live',
    categories: ['partners'],
    title: b('거래처 실재·인허가 — 공식 명단 자동 조회', 'Partner existence & licences — official registers looked up automatically'),
    now: b(
      '주간 데이터 동기화가 공식 명단을 직접 조회 — 필리핀 FDA 조회 포털에서 영업허가(LTO)·제품등록(CPR)의 번호·유효기간·취소 여부(필리핀 거래처 19곳: 바나나칩 공급사 4곳 모두 LTO와 바나나칩 CPR 유효), 한국 거래처는 DART 기업개황에서 사업자등록번호·법인등록번호·대표자·등록 홈페이지(8개사). 이름이 등록된 이름과 같을 때만 인정하고(registers.ts), 브랜드·운영사가 다르면 근거를 함께 표시(예: Freshco = Beeggymen). 유효한 기록이 있으면 「공식 출처」, 만료·취소되거나 45일 넘게 조회되지 않으면 자동으로 이전 단계로',
      'The weekly data sync reads the official registers itself — the Philippine FDA verification portal for licences to operate (LTO) and product registrations (CPR) with number, validity and cancellation (19 Philippine partners: all 4 banana-chip suppliers hold a valid LTO and banana-chip CPRs), and DART’s company overview for Korean partners (business and corporate registration numbers, CEO, registered homepage — 8 companies). A record counts only under the registered name listed in registers.ts, with the link shown when a brand or operator differs (e.g. Freshco = Beeggymen). A valid record shows as “official”; an expired or cancelled one, or a lookup older than 45 days, falls back automatically',
    ),
    steps: [
      b('새 필리핀 거래처: registers.ts PH_FDA에 등록 이름을 추가 → 다음 동기화부터 자동 조회 (npm run data:sync -- --only=registers)', 'New Philippine partner: add its registered name to PH_FDA in registers.ts → looked up from the next sync (npm run data:sync -- --only=registers)'),
      b('필리핀: FDA 명단에 없는 곳(예: Landers)은 포털에서 조회한 LTO를 overrides(partner)에 basis "official"로 입력', 'Philippines: for companies not found in the FDA register (e.g. Landers), enter the LTO looked up on the portal in overrides (partner) with basis "official"'),
      b('한국: 회사 실재·등록번호는 DART 기업개황으로 자동 확인 — 직접 수입하는 바이어는 수입식품정보마루에서 수입식품 영업등록을 추가로 조회', 'Korea: existence and registration numbers come from the DART company overview automatically — for a buyer that imports itself, also look up its imported-food business registration (impfood)'),
      b('거래처에 직접 요청: 「견적·확인 요청서」가 국가·품목에 맞는 자료(필리핀 FDA LTO·CPR/CPN, 한국 영업등록증 등)를 요청하는 메일을 생성', 'Ask the partner directly: the request builder drafts an email asking for the right documents for the country and product (PH FDA LTO and CPR/CPN, Korean business registration…)'),
    ],
    links: [
      { label: 'FDA PH verification', url: 'https://verification.fda.gov.ph' },
      { label: '수입식품정보마루', url: 'https://impfood.mfds.go.kr' },
      { label: 'DART', url: 'https://dart.fss.or.kr' },
      { label: 'PSE EDGE', url: 'https://edge.pse.com.ph/' },
    ],
  },
  {
    id: 'freight',
    status: 'manual',
    categories: ['logistics'],
    title: b('운임·운송 기간', 'Freight & transit'),
    now: b(
      '운송 기간은 선사 공개 스케줄과 대조 — ONE JPH 부산→마닐라 4일·마닐라→부산 3일, 머스크 PH3 인천→마닐라 10일·마닐라→인천 9~11일, 머스크 IA5 다바오→부산 9일(교차검증). 인천↔마닐라는 직항이 없어(인천항만공사 정기서비스 목록) 시드 운송 기간을 공개 스케줄에 맞게 정정. 운임 수준은 KCCI 동남아 지수를 주간 자동 수집(참고). 실제 운임은 포워더 견적이 필요',
      'Transit is checked against carriers’ published schedules — ONE JPH Busan→Manila 4 days and Manila→Busan 3, Maersk PH3 Incheon→Manila 10 and Manila→Incheon 9–11, Maersk IA5 Davao→Busan 9 (cross-check). Incheon–Manila has no direct service (Incheon Port Authority list), so the seed transit was corrected to the published schedules. The KCCI Southeast Asia index is collected weekly as a reference. Actual freight needs a forwarder’s quote',
    ),
    steps: [
      b('머스크 노선(PH3·IA5)은 주간 동기화가 선사 서비스 페이지를 다시 읽어 기항 순서·구간 일수로 운송 기간을 재계산 — 바뀌면 충돌로 표시', 'Maersk lanes (PH3, IA5): the weekly sync re-reads the service pages and recomputes transit from the port calls and leg days — a change shows as a conflict'),
      b('포워더 견적을 overrides(logistics)에 validUntil과 함께 입력 → 만료일까지 「전문가 검증」, 만료 시 자동 복귀', 'Enter forwarder quotes in overrides (logistics) with validUntil → verified until they expire'),
      b('세부↔한국은 공개 스케줄을 찾지 못함(인천항만공사 목록에도 세부 기항 서비스 없음 — 환적) — 견적으로 운송 기간까지 확인', 'No published Cebu–Korea schedule was found (no Incheon service calls Cebu — transhipment) — confirm transit with the quote'),
      b('데이터 신뢰 센터의 「견적·확인 요청서」로 노선·화물·HS가 채워진 운임 견적 요청 메일(영문·국문)을 바로 생성', 'The Data Trust Center’s request builder drafts a freight RFQ (English or Korean) with lane, cargo and HS filled in'),
    ],
    links: [
      { label: 'KOBC KCCI', url: 'https://www.kobc.or.kr/ebz/shippinginfo/kcci/gridList.do?mId=0304000000' },
      { label: 'ONE service maps', url: 'https://www.one-line.com/en/service-maps' },
      { label: 'Maersk Intra-Asia routes', url: 'https://www.maersk.com/local-information/intra-asia-pacific-shipping-routes' },
      { label: '인천항만공사 정기서비스', url: 'https://www.icpa.or.kr/content/view.do?menuKey=1942&contentKey=203' },
    ],
  },
  {
    id: 'pricing',
    status: 'manual',
    categories: ['pricing'],
    title: b('기준 단가·MOQ', 'Reference price & MOQ'),
    now: b(
      '같은 품목의 공식 수출 단가와 비교(필리핀 통계청 PSA FOB — 건조 망고·바나나칩 품목군·버진코코넛오일, 주간 자동 갱신 / 그 밖은 UN Comtrade 통관 단가) — 교차검증. 비교 가능한 품목은 수입국 통관 단가(CIF)도 함께 보여 양쪽 공식 통계로 범위를 확인(바나나칩: 수출 FOB $2.41 · 수입 CIF $2.53). 공식 통계는 평균값이라 실제 단가·MOQ는 견적으로만 확정',
      'Compared with the official export unit value of the same line (PSA FOB for dried mango, the banana-chip line and virgin coconut oil; UN Comtrade unit values otherwise) — cross-check. Where comparable, the importer’s customs unit value (CIF) is shown as well, so both sides’ official statistics bound the price (banana chips: export FOB $2.41, import CIF $2.53). Official statistics are averages — actual price and MOQ are fixed only by a quotation',
    ),
    steps: [
      b('바이어·공급사 견적서를 overrides(pricing)에 입력 → 「전문가 검증」', 'Enter buyer / supplier quotations in overrides (pricing) → verified'),
      b('PSA 단가는 주간 데이터 동기화가 OpenSTAT API에서 자동 갱신(키 불필요, 전년 확정치 기준)', 'The weekly data sync refreshes the PSA unit values from the OpenSTAT API (no key; last full year)'),
      b('데이터 신뢰 센터의 「견적·확인 요청서」로 품목·조건이 채워진 단가·MOQ 견적 요청 메일을 바로 만들 수 있음', 'The Data Trust Center’s request builder drafts a price & MOQ request with the product and terms filled in'),
    ],
    links: [{ label: 'PSA OpenSTAT', url: 'https://openstat.psa.gov.ph' }],
  },
];
