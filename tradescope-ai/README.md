# TradeScope AI — 글로벌 올인원 AI 무역 인텔리전스 (Prototype MVP)

> 모두의 AI 실험실 선정 과제 **AI-2026-000083**
> 전 세계 무역을 질문 하나로 다루는 것을 목표로 하며, 초기 프로토타입은 **첫 번째 노선인 대한민국 ↔ 필리핀**에 집중합니다(다음 노선: 아세안·RCEP 국가 확장 예정).
> 로그인 없이 루트 URL(`/`)에 접속하는 즉시 검색창과 대시보드가 나타나는 **Zero-Login MVP**입니다.
>
> **메인 사이트: [https://trade.한국](https://trade.xn--3e0b707e)** (Hostinger 웹 호스팅, 배포 = `bash scripts/deploy-hostinger-web.sh`, [5. C-0](#c-0-hostinger-웹-호스팅--trade한국-메인-사이트)). 예전 Vercel 주소(`tradescope-ai-six.vercel.app`와 프로젝트 별칭)는 같은 경로·쿼리로 trade.한국에 301 리다이렉트하고, 배포별 미리보기 URL(`tradescope-<id>-….vercel.app`)은 그대로 열립니다.

질문 한 줄(예: *"필리핀 세부에서 생산한 바나나칩을 한국에 수입할 때 관세와 절차는?"*)로 실제 무역 순서를 따르는 **7단계 거래 진행 가이드**를 만들고, 직접 하기 어려운 서류는 **현지 전문가에게 맡기고**, 선적 후에는 **컨테이너·통관 추적**으로 인도까지 확인합니다.

### 7단계 거래 진행 가이드

한 번에 한 단계만 보여 주고, 단계마다 「이번 단계에서 할 일」 체크리스트와 담당(나·관세사·포워더·현지 전문가)을 표시합니다. 진행 상황은 이 브라우저에 품목별로 저장되어 다시 열면 마지막 단계에서 이어집니다(PDF 리포트에는 7단계가 모두 들어갑니다).

| 단계 | 하는 일 | 화면 |
|---|---|---|
| 1 품목 확인 | HS 코드 후보·요약 브리핑, 필요하면 시장 데이터 | 브리핑 · 시장(접기) |
| 2 관세·FTA | 협정별 세율 비교, 과세가격(CIF)으로 관세·부가세 계산 | 관세 시뮬레이터 |
| 3 인허가·서류 | 양국 필수 등록·인증, 오래 걸리는 것부터 | 체크리스트 + 「맡기기」 + 현지 전문가 서비스 |
| 4 거래처 찾기 | 적합도 순 바이어·셀러 | 파트너 카드 |
| 5 계약·PI | 조건 입력 → 국/영 제안 메일·Proforma Invoice | AI 무역 비서 |
| 6 선적·추적 | 운임·리드타임, 부킹 후 컨테이너 추적 | 물류 레인 + 컨테이너 추적 |
| 7 통관·인도 | 도착지 통관과 반출·인도 확인 | 관세사 연결 + 통관/반출 추적 |

### 현지 전문가 서비스 (전문가에게 맡기기)

한국 수출자는 필리핀 FDA·BAI·BOC에 **직접 신청할 수 없습니다** — 영업허가(LTO)와 제품 등록(CPR/CFPR), 수입자 등록은 필리핀 등록 법인 명의로만 받습니다. TradeScope는 요청을 받아 현지 파트너(면허 관세사, FDA/BAI 인허가 컨설턴트, 허가를 가진 수입·유통사)를 연결합니다.

- 서비스 카탈로그: [`src/data/experts.ts`](src/data/experts.ts) — 필리핀 현지 수입자(Importer of Record), FDA 식품(LTO·CPR), FDA 화장품(CPN), **BAI 펫푸드·사료(LTO·CFPR·SPSIC)**, BFAR/DA SPS, DTI/NTC 인증, 할랄, 필리핀·한국 관세사, 한국 수입식품 등록
- 서비스마다 대행 범위와 고객이 준비할 서류를 표시하고, 처리 기간과 근거가 확인된 서비스(현재 FDA 식품, BAI 펫푸드)에는 기관 민원 안내(Citizen's Charter) 기준 처리 기간과 근거 링크를 함께 표시합니다(보완 요청 기간 제외, 기관 공지로 바뀔 수 있음). 필리핀 통관(BOC 수입자 등록)은 CAO 01-2026의 법무법인 게시본을 근거로 표시하며 공식 출처는 확인 중입니다. 나머지는 확인되는 대로 추가합니다
- 체크리스트 항목의 「맡기기」, 인허가 단계의 서비스 카드, 데이터에 없는 품목(예: 펫푸드 → BAI)의 안내에서 요청 양식이 열립니다
- 요청은 `TRADESCOPE_DATA_DIR/consult-requests.jsonl`(0600)에, Redis를 연결한 환경(Vercel + Upstash)에서는 Redis 해시 `consult-requests`에 저장되고 `/admin → 전문가 서비스`에서 상태(new → contacted → in-progress → done, 또는 closed)를 관리합니다. 저장하려면 `ADMIN_SECRET`(또는 `ADMIN_PASSWORD`)이 설정되어 있고 읽기 전용(`SETTINGS_READONLY`)이 아니어야 합니다. `CONSULT_WEBHOOK_URL`을 넣으면 Slack 등으로 즉시 알림
- **webhook만 쓰는 경우:** 저장소가 없거나 Redis가 응답하지 않을 때 `CONSULT_WEBHOOK_URL`이 있으면 요청을 webhook으로만 전달합니다. 이 요청은 관리자 목록에 남지 않으므로 webhook을 받는 곳(Slack 등)에서 관리하세요. webhook 전달까지 실패하면 고객에게 오류와 연락처 이메일을 보여 줍니다. 저장소도 webhook도 없으면 양식이 요청을 받지 않습니다. Redis 장애에 대비한 webhook은 **환경변수 `CONSULT_WEBHOOK_URL`**로 넣으세요 — 관리자 화면에서 저장한 값은 Redis 안에 있어서, Redis가 멈춘 동안 새로 시작한 서버 인스턴스는 그 값을 알 수 없습니다. Redis에 저장했다는 응답만 끊긴 경우에도 webhook에는 같은 요청 번호가 가므로 한 건으로 맞춰 볼 수 있습니다
- 남용 방지: 시간당 전체 60건, 봇 차단용 숨은 필드, 요청 본문 32KB 제한. 클라이언트당 5건 한도는 클라이언트를 식별할 수 있을 때(`TRUST_PROXY` 또는 Vercel)만 적용되고, 한도는 서버 인스턴스(프로세스)마다 따로 셉니다 — 여러 인스턴스로 운영하면 인스턴스 수만큼 늘어납니다

### 컨테이너·통관 추적

| 순서 | 소스 | 비용 | 범위 | 설정 키 |
|---|---|---|---|---|
| 1 | Hapag-Lloyd DCSA Track & Trace | 무료(개발자 키) | 자사 컨테이너·B/L·부킹 | `TRACK_HLAG_CLIENT_ID` + `TRACK_HLAG_CLIENT_SECRET` |
| 1 | CMA CGM DCSA Track & Trace | 무료(개발자 키) | CMA CGM·APL·ANL | `TRACK_CMACGM_KEY` |
| 2 | ShipsGo Ocean API v2 | 유료(새 화물 1크레딧) | 대부분의 선사, 컨테이너·부킹/M B/L | `TRACK_SHIPSGO_TOKEN`, `TRACK_SHIPSGO_DAILY_NEW` |
| 통관 | 관세청 UNI-PASS 화물통관진행정보(API001) | 무료 | 한국으로 들어오는 화물: 입항·하선·반입·수입신고·수리·반출 | `UNIPASS_CARGO_KEY` |

- 선사 API는 번호 앞 4자리(또는 사용자가 고른 선사)가 그 선사일 때만 호출하고, 그 외에는 ShipsGo로 넘어갑니다. 결과는 하나의 타임라인(부킹 → 공컨테이너 반출 → 반입 → 선적 → 출항 → 환적 → 입항 → 양하 → 통관 → 반출 → 공컨테이너 반납)으로 정규화되고, 예정 이벤트는 「예정」으로 표시됩니다
- 필리핀 BOC는 공개 화물 조회 API가 없어, 필리핀 도착 화물의 통관 단계에서는 컨테이너를 반출까지 추적하고 통관 진행은 파트너 관세사가 알려 준다고 안내합니다
- 키가 하나도 없으면 「예시 데이터」 배지를 단 예시 타임라인을 보여 주고, 키가 있는데 해당 선사를 다루는 소스가 없으면 예시 대신 안내 문구를 보여 줍니다
- 비용 보호: 시간당 전체 300회(클라이언트를 식별할 수 있으면 클라이언트당 30회), 같은 번호는 10분 캐시. ShipsGo는 먼저 계정에 등록된 화물을 번호로 무료 검색하고, 검색으로 찾지 못하면(검색 자체가 실패한 경우 포함) 등록을 시도합니다. 이미 등록된 화물이면 ShipsGo가 409로 기존 화물을 돌려주므로 크레딧은 계정에 없는 새 화물에만 쓰이며, 새 등록 시도는 하루 상한(기본 30)을 넘지 않습니다. 이 한도들은 서버 인스턴스(프로세스)마다 메모리에서 따로 세므로, Vercel·다중 인스턴스에서는 인스턴스 수만큼 늘어날 수 있습니다
- 조회한 번호는 이 브라우저에 거래별로 저장되어 「다시 조회」로 이어서 확인합니다
- 어댑터는 공개 명세(DCSA 2.2, ShipsGo OpenAPI, UNI-PASS API001)에 맞춘 고정 응답과 가짜 `fetch`로 검증했습니다. **실제 키로 호출한 검증은 아직 없습니다** — 키를 넣은 뒤 `/admin → 컨테이너 추적 → 연결 테스트`(크레딧을 쓰지 않는 조회)로 먼저 확인하세요

### 가설 검증 측정 (`/admin → 가설 검증`)

[비즈니스 모델 캔버스](docs/business-model-canvas.html)의 가설 중 사이트 안에서 잴 수 있는 것을 익명 집계로 세고, 캔버스에 적힌 기준(통과·보류·중단, 최소 표본)으로 판정합니다. 비율 옆에는 95% 윌슨 신뢰구간을 함께 보여 줍니다.

| 가설 | 분자 / 분모 | 판정 기준 |
|---|---|---|
| H3 「맡기기」 요청 전환 | 인허가 단계(체크리스트·서비스 카드)에서 요청을 보낸 브라우저·품목 / 인허가 단계를 연 브라우저·품목 | 200건 이상에서 5% 이상 통과 · 1% 미만 중단, 그리고 연락한 인허가 단계 요청자 10명 이상 중 70% 이상이 응답(진행 중·완료, 이메일 기준) |
| H7 선적 후 재방문 | 저장한 번호를 실제 소스로 1시간 이상 간격을 두고 두 번 이상 다시 조회한 브라우저·품목 / 선적 단계를 연 브라우저·품목 | 20건 이상에서 50% 이상 통과 · 20% 미만 중단 |
| H8 추적 커버리지 | 결과(또는 등록 대기)를 받은 조회 / 실제 소스로 한 조회(못 찾음·미지원·오류 포함, 예시 제외) | 20건 이상에서 90% 이상 통과 · 75% 미만 중단 |
| H9 채널 | 채널별 방문 → 인허가 진입 → 맡기기 열기 → 요청 | 링크에 `?utm_source=kotra`처럼 채널 이름을 붙여 비교 |

- 파일에 저장하는 것은 **날짜별 합계뿐**입니다: 쿠키·IP·기기 ID·입력 내용·조회 번호를 남기지 않습니다. 신뢰 프록시(`TRUST_PROXY`·Vercel)가 있으면 남용 방지 한도를 위해 접속 IP를 1시간 동안 서버 메모리에서만 씁니다
- 「처음 연 단계」·첫 요청·재조회는 브라우저 저장소에서 **품목별로** 중복을 막으므로 단위는 브라우저·품목이고, 같은 사람이 다른 기기를 쓰면 따로 셉니다
- Do Not Track 또는 Global Privacy Control을 켠 브라우저는 아무것도 보내지 않고, 서버도 그 신호(`DNT: 1`·`Sec-GPC: 1`)가 붙은 요청 제출·추적 조회는 세지 않으며 요청에 채널도 남기지 않습니다
- 합계는 `TRADESCOPE_DATA_DIR/metrics.json`(0600)에 5초 단위로 모아 씁니다. 쓸 때마다 파일을 다시 읽어 이 프로세스의 새 숫자만 더하므로, 같은 데이터 폴더를 쓰는 여러 프로세스의 숫자가 서로 지워지지 않습니다(같은 순간에 두 프로세스가 쓰면 한쪽 묶음이 빠질 수 있음). 400일이 지난 날은 다음에 기록하거나 관리자 화면을 열 때 지웁니다. 알 수 없는 형식의 파일은 덮어쓰지 않고 옆으로 옮깁니다
- Redis를 연결하고 `ADMIN_SECRET`(또는 `ADMIN_PASSWORD`)이 설정되어 있으며 읽기 전용이 아닌 환경(Vercel + Upstash)에서는 요청마다 날짜별 해시(`metrics:<날짜>`, 채널 키는 `metrics:<날짜>:ch`)에 바로 더하고, 400일이 지나면 Redis가 자동으로 지웁니다. 하루 키 한도는 Redis 스크립트 한 번으로 확인과 증가를 함께 처리하므로 동시 요청에도 넘지 않습니다. 추적 조회와 전문가 요청의 숫자는 응답을 보낸 뒤 기록해 응답을 늦추지 않습니다. Redis가 응답하지 않으면 그 요청의 숫자만 빠지고 요청 자체는 실패하지 않으며, 관리자 화면은 0이 아니라 오류로 표시합니다
- 저장소가 없는 환경(Redis 없는 Vercel·읽기 전용)에서는 메모리에만 있어 재시작하면 사라집니다
- 브라우저 이벤트는 로그인 없이 받는 익명 카운터라 일부러 부풀릴 수 있습니다. 한 요청 안의 같은 일회성 이벤트는 한 번만 세고, 한도는 요청이 아니라 받아들인 이벤트 수로 셉니다(시간당 전체 30,000건, 프록시 설정 시 클라이언트당 300건). 채널 이름 키는 하루 1,000개까지 따로 세어 판정에 쓰는 숫자를 밀어내지 않습니다. H3의 요청 수는 실제 접수 건에서 세므로 요청 목록과 대조할 수 있고, 판정이 갑자기 바뀌면 일별 합계부터 확인하세요
- 요청 레코드에는 시작 위치(`source`: 체크리스트·서비스 카드·통관·미지원 품목·첫 화면)와 유입 채널(`channel`)이 함께 저장되어 관리자 요청 목록에 표시됩니다. H3의 응답률 조건은 인허가 단계(체크리스트·서비스 카드)에서 요청한 사람을 이메일 기준으로 한 번씩만 세어 계산합니다(여러 번 요청해도 한 명)
- 인터뷰·사전 판매·시범 운영으로 검증하는 나머지 가설(H1·H2·H4·H5·H6·H10, H9의 비용)은 캔버스의 「판정 계산기」에 결과를 넣어 같은 규칙으로 판정합니다

### 분석 모듈

아래 5개 모듈이 위 단계 안에 배치됩니다.

| # | 모듈 | 내용 |
|---|------|------|
| 1 | **AI 무역 요약 브리핑 & HS Code 추천** | 의도 분석(관점·거래규모·지역·인코텀즈), HS 10자리 후보 Top 3 + 적합도(%)·분류 근거·신뢰도 배지 |
| 2 | **관세·FTA 최적 절세 시뮬레이터 + 통관/인증 체크리스트** | MFN vs 한-아세안 FTA vs RCEP vs 한-필 FTA 세율 바 차트, 과세가격 입력 시 관세·부가세·절감액 실시간 계산, 원산지 결정기준, 양국 필수 서류·인증(세부 가이드 + 공식 기관 링크) |
| 3 | **한-필 시장 규모 & 물류 인텔리전스** | 최근 3개년 교역 추이(순수 SVG 차트), 경쟁국 점유율, 부산·인천 ↔ 마닐라·세부·다바오 컨테이너 운임·리드타임 |
| 4 | **AI 바이어·셀러 발굴 & 적합도 랭킹** | 적합도(% Match) 정렬 카드, 역할·업종·지역(세부/마닐라/민다나오/수도권) 필터, `[AI 기업 상세분석]` `[거래 제안 메일 생성]` |
| 5 | **AI 무역 비서 (슬라이드 패널)** | 기업 강점·어필 포인트 3개·적합도 분해, 인코텀즈/MOQ/샘플/결제 조건 체크 → 영문·국문 콜드메일 + Proforma Invoice 즉시 생성(복사·메일앱 열기·AI 다듬기) |
| + | **PDF 리포트 다운로드** | `window.print()` 최적화 스타일(A4, 라이트 팔레트 강제, 체크리스트 세부 가이드 자동 펼침) |

첫 화면은 검색(수입·수출 선택 + 질문 한 줄)과 예시 칩 4개(🍌 바나나칩 수입 · 🍙 조미김 수출 · 💄 K-뷰티 수출 · 🍜 즉석라면 수출)로 시작하고, 아래에 이용 방법(묻기 → 확인 → 맡기기 → 추적, 7단계 가이드), 지원 품목(수입·수출 필터, FTA 적용 관세), 현지 전문가 서비스, 교역 현황을 차례로 보여 줍니다. 분석을 시작하면 검색창이 한 줄로 줄어들고 리포트가 바로 위에서 열립니다. 예시 칩을 누르면 약 1초 만에 전체 리포트가 렌더링됩니다. 다크/라이트 테마, 한/영(KO/EN) 토글, 모바일 반응형, 딥링크(`/?q=...&dir=KR_TO_PH`)를 지원합니다.

---

## 1. 빠른 시작 (로컬)

```bash
cd tradescope-ai
npm ci                 # 의존성 설치
npm run dev            # http://localhost:3000 (개발 모드)

# 프로덕션
npm run build
npm start              # 또는: npm run start:standalone (아래 참고)
```

요구사항: Node.js 20.9 이상 (22 LTS 권장). 외부 DB·API 키 없이 바로 동작합니다.

---

## 2. AI API 어댑터 & 폴백(Fallback)

`.env.local`(또는 [관리자 페이지 `/admin`](#2-1-관리자-페이지-admin))에 아래 값을 넣으면 OpenAI 호환 `POST {AI_BASE_URL}/chat/completions` 엔드포인트와 통신합니다.

```bash
cp .env.example .env.local
```

| 변수 | 기본값 | 설명 |
|------|--------|------|
| `AI_API_KEY` | (없음) | 없으면 **내장 한-필 시뮬레이션 엔진**으로 100% 동작 |
| `AI_BASE_URL` | `https://api.openai.com/v1` | 모두의 AI 실험실 공유 엔드포인트, OpenAI, Anthropic(`https://api.anthropic.com/v1`), Ollama/vLLM 등 |
| `AI_MODEL` | `gpt-4o-mini` | 사용할 모델명. 쉼표로 여러 개(`claude-opus-5-5,gpt-6.1-sol`)를 적으면 **동시에** 요청해 먼저 검증(숫자 근거·형식)을 통과한 답을 쓰고 나머지 요청은 취소 |
| `AI_TIMEOUT_MS` | `15000` | 이 시간 내 응답이 없으면 시뮬레이션 결과로 즉시 폴백 (브라우저는 45초까지 기다림) |
| `AI_TEMPERATURE` / `AI_MAX_TOKENS` / `AI_JSON_MODE` | (미설정) | 공급자 호환성을 위해 기본은 전송하지 않음 |
| `AI_DISABLED` | `false` | `true`면 키가 있어도 시뮬레이션 엔진 강제 |

**폴백 보장 방식** — 사용자는 어떤 경우에도 에러 화면을 보지 않습니다.

```
브라우저 ──POST /api/analyze──▶ ① 로컬 RAG 검색 (kr-ph-trade-db.ts: 품목 별칭·HS 코드·방향·의도 파싱)
                               ② 시뮬레이션 엔진이 리포트·브리핑(국/영) 생성  ← 항상 먼저 완성
                               ③ AI_API_KEY 있으면 ②의 컨텍스트로 LLM 브리핑 생성 (숫자는 컨텍스트만 사용)
                                  └ 키 없음 / 401·403 / 타임아웃 / JSON 파싱 실패 / 근거 없는 수치 / 미지원 품목
                                    → ② 그대로 반환 (engine.fallbackReason 기록)
   └ /api 자체가 응답하지 않으면(정적 호스팅·오프라인) → 동일 엔진이 브라우저에서 실행
```

- 현재 엔진(LLM 모델명 또는 시뮬레이션 엔진)은 리포트의 AI 브리핑 배지와 헤더 `데이터 신뢰도` 버튼의 설명(툴팁)에 표시됩니다.
- 키는 서버에서만 읽으며 `/api/health` 등 어떤 응답에도 노출되지 않습니다.
- `AI_*` 값은 요청 시점에 읽으므로 **키 교체 시 재빌드는 불필요**합니다. 단 Docker는 `env_file`을 컨테이너 생성 시에만 읽으므로 `docker compose up -d`로 재생성해야 합니다(`restart`만으로는 반영되지 않음).
- **LLM 비용 보호:** LLM 호출은 POST 요청에서만 일어나며(GET `/api/analyze`는 항상 시뮬레이션), 클라이언트별 시간당 `AI_MAX_CALLS_PER_IP_PER_HOUR`(기본 30회), 인스턴스별 하루 `AI_DAILY_BUDGET`(기본 500회)로 제한됩니다. 한도를 넘으면 시뮬레이션 결과로 응답합니다. 제한은 서버 인스턴스 단위이므로, 엄격한 전역 한도가 필요하면 Upstash·Vercel KV 같은 공유 저장소를 붙이세요.
- LLM이 다듬은 메일은 단가·인코텀즈·HS·MOQ가 원본 초안과 그대로 일치할 때만 채택합니다(PI와 불일치 방지).

**정확도 장치**

- **수치 근거 검사(grounding):** LLM 브리핑의 %·달러 금액·HS 코드는 컨텍스트 값이거나 그 값으로 계산되는 값(세율 차이, 연도 간 증감률, 질의 금액 기준 관세)이어야 합니다. 관세·세율·FTA·MFN 문맥의 %는 실제 세율과 세율 차이만, 달러 금액은 가격·비용·시장 규모 같은 금액 값만 근거로 인정합니다. 하나라도 근거가 없으면 LLM 답변을 버리고 시뮬레이션 리포트를 씁니다(`fallbackReason: ungrounded:…`). 메일 다듬기에도 같은 검사를 적용해 초안에 없는 할인율·금액·HS가 추가되면 채택하지 않습니다.
  - 검사하는 표기: `12%`·`-3.4%`·`1,000%`·`5%p`·`12 percent`·`12퍼센트` / `$1,234`·`$1.2M`·`US$50k`·`USD 1.2 million`·`1.2 million dollars`·`50,000 USD`·`5만 달러`·`1억 2천만 달러`·`3천불` / `2008.99`·`2008.99.9000`(어디서나), `HS 200899`처럼 점 없는 코드(「HS」·「HSK」 바로 뒤)
  - 검사하지 않는 것: 연도, 일수, 수량, % 기호 없는 점수, 달러가 아닌 통화 금액. 모든 숫자가 자동 검증되는 것은 아니므로 중요한 수치는 원문으로 확인하세요.
- **미지원 품목:** 데이터베이스에 없는 품목(예: 커피, 참치캔, 소주)이나 같은 이름의 다른 형태(생바나나·코코넛워터·아이스크림 등)는 다른 품목의 데이터로 대신 답하지 않습니다. 화면에 「아직 데이터에 없는 품목」 안내와 지원 품목 목록을 보여 주고, 예시 리포트는 사용자가 펼칠 때만 「예시 데이터」 표시와 함께 보입니다. 이때 LLM은 호출하지 않습니다(`fallbackReason: unsupported-product`). HS 4단위 호만 대체 후보와 겹치는 경우(예: `1905`)도 미지원으로 봅니다.
- **과세가격 기준:** 한국(관세법 제30조)과 필리핀(CMTA 제701조) 모두 CIF 가격에 관세를 매깁니다. 질의 금액에 다른 인코텀즈가 붙어 있으면 CIF로 환산해 관세를 계산합니다 — FOB·EXW·FCA는 운임·보험료 추정분을 더하고, CFR·CPT는 보험료를 더하고, DAP·DPU는 도착지 운송분을, DDP는 관세·부가세·도착지 운송분을 뺍니다(모두 인코텀즈별 추정치). 화면에 환산 방법과 원래 금액을 표시합니다. CIF 금액은 그대로 쓰고, CIP(운송비·보험료 지급 인도) 금액은 CIF와 같은 기준으로 보고 그대로 쓰며 그렇게 표시합니다. 인코텀즈 없이 금액만 적으면 그 금액을 CIF로 **가정**하고 그렇게 표시합니다. 실제 운임 견적이 있으면 계산기의 과세가격을 바꿔 넣으세요.

### 2-1. 관리자 페이지 (`/admin`)

API 키와 운영 설정을 브라우저에서 넣고 바로 적용하는 설정 화면입니다.

**켜는 방법**

1. 서버 환경변수에 `ADMIN_PASSWORD`(10~1024자)를 설정합니다. 설정하지 않으면 페이지가 비활성화됩니다.
2. 선택으로 `ADMIN_SECRET`(32자 이상, `openssl rand -base64 32`)을 함께 둡니다. 이렇게 하면 비밀번호를 바꿔도 저장된 키가 유지됩니다. 32자보다 짧은 값은 거부되어 관리자 페이지가 꺼집니다.
3. 서버를 재시작한 뒤 `https://<도메인>/admin`에서 로그인합니다.

```bash
# .env.local
ADMIN_PASSWORD=<10자 이상>
ADMIN_SECRET=<openssl rand -base64 32 결과>
```

**설정 메뉴**

| 메뉴 | 항목 | 적용 시점 |
|------|------|-----------|
| 개요 | AI 엔진·공식 데이터·검증값·저장소 상태, 남은 설정 체크리스트 | — |
| AI 엔진 | `AI_API_KEY`·`AI_BASE_URL`·`AI_MODEL`·타임아웃·Temperature·최대 토큰·JSON 모드·일시 중지<br>빠른 설정(OpenAI·Anthropic·모두의 AI 실험실·Ollama), **연결 테스트** | 저장 즉시(다음 요청부터) |
| 공식 데이터 키 | `DATA_GO_KR_SERVICE_KEY`·`COMTRADE_API_KEY`, **키 테스트** | 다음 `npm run data:sync`부터 |
| 전문가 서비스 | 들어온 요청 목록·상태 변경, `CONSULT_WEBHOOK_URL`(새 요청 알림)·`CONSULT_CONTACT_EMAIL`(대체 연락처) | 저장 즉시 |
| 컨테이너 추적 | `TRACK_SHIPSGO_TOKEN`·`TRACK_SHIPSGO_DAILY_NEW`·`UNIPASS_CARGO_KEY`·`TRACK_HLAG_CLIENT_ID/SECRET`·`TRACK_CMACGM_KEY`, 소스별 **연결 테스트** | 저장 즉시 |
| 신뢰도 센터 링크 | `DATA_FEEDBACK_URL`(데이터 오류 제보)·`OVERRIDES_EDIT_URL`(검증값 편집) | 저장 즉시(재빌드 불필요) |
| 호출 한도·보안 | `AI_MAX_CALLS_PER_IP_PER_HOUR`·`AI_DAILY_BUDGET`·`TRUST_PROXY` | 저장 즉시 |
| 배포·환경 | 감지된 실행 환경, 저장 파일 위치, 항목별 출처, 환경변수 예시 | — |

**우선순위와 저장 방식**

- 값은 **환경변수 → 관리자 저장값 → 기본값** 순으로 적용됩니다.
- 환경변수로 설정된 항목은 관리자 화면에서 "환경변수 (잠김)"으로 표시되며 바꿀 수 없습니다.
- 관리자 저장값은 `.data/settings.json`(Docker는 `/app/.data` 볼륨)에 파일 권한 0600으로 저장됩니다. 키는 `ADMIN_SECRET`(없으면 `ADMIN_PASSWORD`)에서 파생한 키로 **AES-256-GCM 암호화**됩니다.
- 브라우저에는 마스킹된 값(`••••abcd`)만 전달되고, 키 원문은 어떤 응답에도 포함되지 않습니다.
- 설정 파일이 손상되었거나 읽을 수 없으면 덮어쓰지 않고 저장을 막습니다(기존 값과 암호화 salt 보호). 화면에 원인이 표시됩니다.
- Vercel·Netlify 서버리스는 파일이 유지되지 않습니다. Vercel에서는 **Storage → Upstash for Redis**를 연결하면(무료 플랜 있음) `KV_REST_API_URL`·`KV_REST_API_TOKEN`이 자동으로 들어가, 관리자 저장값·파트너·검증값·전문가 요청·로그아웃 기록·측정 합계가 모두 Redis에 저장됩니다(키 접두어 `KV_PREFIX`, 기본 `tradescope:`; Upstash에서 직접 만든 경우 `UPSTASH_REDIS_REST_URL`·`UPSTASH_REDIS_REST_TOKEN`도 인식). 연결하지 않으면 화면이 **읽기 전용**으로 열리므로, 같은 이름의 환경변수를 플랫폼 설정에 넣으세요.

**보안**

- 세션은 HttpOnly·SameSite=Strict 쿠키(HTTPS에서는 Secure)로 8시간 유지되며, 비밀번호나 `ADMIN_SECRET`을 바꾸면 모든 세션이 만료됩니다.
- 로그아웃하면 쿠키를 지우는 것과 함께 그 세션을 서버에서 무효로 만듭니다. 미리 복사해 둔 쿠키도 더 이상 쓸 수 없습니다. `/admin → 개요`의 **모든 기기에서 로그아웃**은 지금까지 발급된 모든 세션(다른 브라우저·기기 포함)을 끝냅니다.
- 로그아웃 기록은 `TRADESCOPE_DATA_DIR/admin-sessions.json`(0600)에 남고, 만료가 지난 항목은 지웁니다. 이 파일이 손상되면 옆으로 옮기고 기존 세션을 모두 끝냅니다(다시 로그인은 가능). Redis를 연결한 환경에서는 같은 내용을 Redis 키 `admin-sessions`에 compare-and-set으로 저장하고, 각 서버 인스턴스가 1초마다 새로 읽어 다른 인스턴스의 로그아웃도 반영합니다. Redis가 1분 넘게 응답하지 않으면 다른 곳의 로그아웃을 알 수 없으므로 세션을 받지 않습니다(fail closed). 저장소가 없는 환경에서는 서버 메모리에만 남으므로, 재시작 뒤에도 확실히 끝내려면 `ADMIN_SECRET`을 바꾸세요.
- 로그인 실패는 전체 15분 100회로 제한하고, 클라이언트를 식별할 수 있으면(`TRUST_PROXY` 설정 또는 Vercel) 클라이언트별 15분 8회로도 제한합니다. 식별할 수 없을 때 클라이언트별 제한을 걸면 한 사람의 오입력으로 모든 관리자가 잠기기 때문입니다. 차단된 요청은 본문을 읽기 전에 거절하고, 로그인 요청 본문 크기도 제한합니다.
- 저장·테스트 요청은 같은 출처(Origin)에서 온 것만 받습니다.
- `/admin`과 `/api/admin/*`에는 `no-store`·`noindex`·`X-Frame-Options: DENY` 헤더를 붙입니다.

---

## 3. 데이터 (`src/data/kr-ph-trade-db.ts`)

7개 대표 품목, 38개 기업, 양국 요건 60여 건을 내장한 RAG 시드 DB입니다.

| 방향 | 품목 | 1순위 HS (10단위) |
|------|------|------------------|
| 🇵🇭→🇰🇷 수입 | 🍌 바나나칩 (세부·민다나오) | 2008.99.9000 (대안 0803.90.0000, 2006.00.9000) |
| 🇵🇭→🇰🇷 수입 | 🥭 건조 망고 (세부) | 2008.99.9000 (대안 0804.50.2000) |
| 🇵🇭→🇰🇷 수입 | 🥥 코코넛 오일 (VCO·정제유) | 1513.19.0000 (대안 1513.11.0000) |
| 🇰🇷→🇵🇭 수출 | 🍙 조미김·김스낵 | 2008.99.5010 (대안 1212.21.1000) |
| 🇰🇷→🇵🇭 수출 | 💄 K-뷰티 기초화장품 | 3304.99.1000 (대안 3401.30.0000) |
| 🇰🇷→🇵🇭 수출 | 🍜 즉석 라면 | 1902.30.1010 |
| 🇰🇷→🇵🇭 수출 | 🏗️ 스마트 건자재 (도어락·바닥재) | 8301.40.1000 (대안 3918.10.1000) |

각 품목: HS 후보 3개(적합도·근거) · MFN/AKFTA/RCEP/한-필 FTA 세율과 원산지기준·증명서 · 최적 FTA 추천 근거 · 양국 수입요건(식약처 해외제조업소 등록, 한글표시, 식물방역법 가공품 기준, FDA PH LTO/CPR/CPN, 영문 영양성분표, 할랄 IDCP/HDIP, NTC 형식승인 등) · 3개년 통계·시장규모·경쟁국 · 물류 레인 · 바이어/공급사 4~6곳 · 단가/MOQ/인코텀즈.

### 출처·기준일 정책 (화면의 모든 수치 옆에 `[출처: … | 기준일]` + 검증 등급 표기)

| 구분 | 검증 등급 | 내용 |
|------|-----------|------|
| 무역통계 (3개년 추이·시장규모·경쟁국·양국 총교역) | **공식 API** | UN Comtrade API 스냅샷 (`npm run data:sync`, 주 1회 자동) |
| 기본세율 (MFN) | **공식 API / 교차검증** | World Bank WITS TRAINS로 HS6 검증 — 단일세율이면 자동 보정, 범위면 범위 내 여부 판정 |
| FTA 협정세율·원산지기준·HS 확정·규정 요약·운임·단가 | **시드 → 전문가 검증** | `src/data/verified-overrides.json`에 공식 문서 기반 검증값 입력 시 승격 |
| 기업 DB | **교차검증 → 전문가 검증** | 공개 웹페이지 응답 자동 점검 + 인허가(LTO 등) 확인 시 승격. 적합도 점수는 시뮬레이션 결과 |

---

## 3-1. 데이터 신뢰도 100% 로드맵 (신뢰도 센터)

헤더의 **`데이터 신뢰도`** 버튼을 누르면 품목별 신뢰도 점수, 데이터 원천 동기화 상태, 공식 데이터와의 불일치·보정 이력, 남은 간극과 해결 방법을 볼 수 있습니다.

**"100% 정보"의 정의**
1. 모든 값이 공식 출처로 추적 가능하다.
2. 기준일이 명시되어 있고 유효기간 안에 있다.
3. HS 분류·세율처럼 법적 효력이 필요한 항목은 사전심사 또는 관세사 검수로 확정되어 있다.

**점수** = 카테고리 10개(통계·시장·MFN·FTA·원산지·HS·요건·기업·운임·단가)별 평균 × 100. 카테고리 안에서는 공식 API·전문가 검증 = 1.0, 교차검증 = 0.5, 시드 = 0으로 계산합니다.

| 원천 | 상태 | 방법 |
|------|------|------|
| UN Comtrade | ✅ 자동 (키 불필요) | `npm run data:sync` · 주 1회 GitHub Actions가 변경 시 PR 생성 |
| World Bank WITS TRAINS (MFN) | ✅ 자동 (키 불필요) | MFN HS6 교차검증·자동 보정. 시드 오류 4건 보정(코코넛오일 8→3%, 조미김 15→10%, K-뷰티 10→7%, 도어락 10→1%) |
| World Bank WITS TRAINS (PREF) | ✅ 자동 (키 불필요) | 필리핀이 한국산에 실제 적용한 특혜세율(2021, 당시 유일 협정 AKFTA)로 AKFTA 검증 — 조미김·라면 5→0% 보정, 수출 4품목 AKFTA "공식 API" 등급 |
| 공식 통관 단가 | ✅ 자동 (키 불필요) | Comtrade 금액/순중량(USD/kg)으로 시드 단가 교차검증 (0.5~2배 범위면 교차검증 등급) |
| 필리핀 수출 단가 (PSA OpenSTAT) | ✅ 자동 (키 불필요) | 필리핀 통계청 PXWeb API의 대한(對韓) 수출 FOB 금액·총중량(전년)으로 AHTN 8단위 단가 계산 — 건조 망고(0804.50.22)·바나나칩 품목군(2008.99.40)·버진코코넛오일(1513.11.10). 물량이 5톤 미만이면 직전 값 유지 (`npm run data:sync -- --only=psa`) |
| HS6 코드 유효성 | ✅ 자동 | 공식 HS6 세번 존재 확인 → 교차검증(분류 판단 확정은 사전심사) |
| 운임 지수 (KOBC KCCI) | ✅ 자동 | 한국해양진흥공사 주간 컨테이너 운임지수 — 동남아 항로(부산→호찌민·자카르타·싱가포르)를 물류 카드에 참고값으로 표시. 필리핀 노선이 아니므로 점수에는 반영하지 않음 (`npm run data:sync -- --only=kcci`) |
| 링크 점검 | ✅ 자동 | 소스·근거 법령의 URL(79개)을 ok / protected(봇 차단) / unavailable / unreachable / broken으로 분류. 점검 위치의 네트워크에서 응답이 없을 뿐(unreachable)인 링크는 60일 안의 마지막 응답 결과를 유지합니다(GitHub 미국 러너에서 한국 정부 사이트가 막히는 경우 등) |
| 관세청 월별 수출입실적 | 🔑 키만 넣으면 자동 | data.go.kr 「관세청_품목별 국가별 수출입실적(GW)」 → `DATA_GO_KR_SERVICE_KEY` |
| 관세청 과세환율 | 🔑 키만 넣으면 자동 | data.go.kr 「관세청_관세환율정보(GW)」 → 원화 관세 표시 |
| 10단위 FTA 협정세율 | ✍️ 검증 입력 | UNI-PASS 「관세율(협정·탄력)」/ 관세청 FTA 포털 / 필리핀 Tariff Finder 조회 → overrides |
| HS 법적 확정 | ✍️ 검증 입력 | 관세청 품목분류 사전심사(관세법 제86조), 필리핀 BOC Advance Ruling → overrides(hs) |
| 근거 법령 현행 원문 대조 | ✅ 자동 (키 불필요) | 국가법령정보센터에서 지금 시행 중인 판(lsiSeq·시행일)을 받아 인용 문구가 해당 조문에 그대로 있는지 확인 — 일치하면 요건이 「공식 출처」, 사라지면 시드 + 충돌. 필리핀·아세안 PDF는 대조 당시 파일의 SHA-256과 비교(교차검증 유지) (`npm run data:sync -- --only=laws`) |
| 거래처 공식 명단 | ✅ 자동 (키 불필요) | 필리핀 FDA 조회 포털의 LTO·CPR(번호·유효기간·취소 여부, `registers.ts`의 등록 이름이 같을 때만), 한국은 DART 기업개황(사업자등록번호·법인등록번호·대표자·등록 홈페이지) — 유효하면 「공식 출처」 (`npm run data:sync -- --only=registers`) |
| 선사 서비스 페이지 | ✅ 자동 (키 불필요) | 머스크 PH3·IA5 페이지의 기항 순서·구간 일수로 운송 기간을 다시 계산해 기록값과 비교, 바뀌면 충돌 (`npm run data:sync -- --only=schedules`) |
| 기업 인허가 (명단에 없는 곳) | ✍️ 검증 입력 | FDA PH verification 포털·SEC·DTI BNRS / 국세청 사업자 상태조회 → overrides(partner) |
| 운임·단가 | ✍️ 검증 입력 | 포워더 견적서(유효기간 포함) → overrides(logistics, validUntil 지나면 자동으로 시드 복귀). 데이터 신뢰 센터의 「견적·확인 요청서」가 노선·품목·HS가 채워진 요청 메일을 만들어 줍니다 |

```bash
npm run data:sync        # 전체 동기화 (Comtrade · WITS · KCCI · PSA · 현행 법령 · 공식 명단 · 선사 스케줄 · 링크 · 키가 있으면 관세청)
npm run data:links       # 링크만 다시 점검
npm run data:validate    # verified-overrides.json 검증: 필수 필드·날짜(YYYY-MM-DD)·target 유형별 필드·수치 범위·ID 존재·placeholder 차단 (CI에서 실행)
```

**검증값 입력 예시** (`src/data/verified-overrides.json`의 `examples` 참고):

```json
{
  "productId": "banana-chips",
  "target": { "type": "tariff", "scheme": "KRPH", "rate": 0, "roo": "CC or RVC 40%" },
  "source": "UNI-PASS 세율정보 (관세율 협정·탄력)",
  "reference": "HSK 2008.99.9000 · 한-필리핀 FTA · 2026년 적용세율 조회 화면",
  "verifiedBy": "관세사 OOO",
  "verifiedAt": "2026-11-10",
  "validUntil": "2026-12-31"
}
```

`target.type`은 `tariff`, `hs`, `partner`, `requirement`, `logistics`, `pricing` 중 하나입니다. 공식 데이터가 시드와 다를 때의 보정 이력은 `src/data/official/changelog.json`에 남깁니다.

**`basis`(선택):** 전문가 의견 없이 공식 고시·관세표에서 직접 읽은 값에는 `"basis": "official"`을 붙입니다. 사이트에는 「공식」으로 표시되고 「전문가 검증」으로는 표시되지 않으며, 신뢰도 점수 반영은 같습니다(1.0). 생략하면 관세사·법무법인·포워더 등 전문가가 확인한 값(「전문가 검증」)으로 봅니다. `basis`는 세율(`tariff`) 항목에만 쓸 수 있습니다. 예: 2026-11-26 필리핀 Tariff Finder 2026년 세율 대조 15건(운영자 요청에 따른 1회 수동 조회이며, 자동 커넥터는 아닙니다).

**요건의 근거 법령(`src/data/official/legal-bases.ts`):** 인허가·통관 요건마다 근거 법령·조항, 공식 원문에서 읽은 조문 인용, 원문 링크, 대조일을 적습니다. 링크는 공식 호스트(국가법령정보센터·한국법제연구원·`.go.kr`·`.gov.ph`·아세안 사무국·WTO 등)만 허용하며 `tests/legal-bases.test.ts`가 형식과 호스트를 검사합니다. 근거가 대조된 요건은 「교차검증」(0.5)으로 점수에 반영됩니다. `LAW_CHECKS`에 적은 인용 문구(인용문 안의 그대로인 구간 — 테스트가 확인)를 주간 동기화가 국가법령정보센터의 현행 판에서 다시 찾아 모두 있으면 「공식 출처」(1.0)가 되고, 개정으로 문구가 사라지면 시드로 내려가 충돌로 표시됩니다. 자동 대조는 45일 동안만 유효해 동기화가 멈추면 교차검증으로 돌아갑니다. 파일(PDF)만 고정한 원문은 이후 개정을 알 수 없어 교차검증에 머뭅니다. 법무법인·관세사의 검토(`requirement` 검증값)는 여전히 「전문가 검증」입니다 — 조문이 지금 그대로 있다는 것과 특정 거래에 어떻게 적용되는지는 별개이기 때문입니다. 공식 원문을 열람하지 못한 요건은 항목을 두지 않아 시드로 남습니다. 한국 할랄 마케팅은 할랄 인증을 의무화한 법령이 없지만, 문구의 사실 주장(필리핀 인증기관 인정 주체 — RA 10817 제9조, 할랄 표시에는 실제 인증 필요 — 식품표시광고법 제8조 제1항 제4·5호)을 원문과 대조해 교차검증으로 둡니다. 근거 링크는 `npm run data:sync`의 링크 점검에도 포함됩니다.

**연도별 세율(`validFrom`):** 양허표처럼 연도마다 바뀌는 값은 다음 해 열을 미리 읽어 `validFrom`(예: `2027-01-01`)·`validUntil`(`2027-12-31`)과 함께 넣어 둡니다. 그날이 되면 자동으로 바뀌고, 그 전에는 적용되지 않습니다(`/api/health`의 `scheduledOverrides`에 따로 집계). 다음 해 값이 없으면 해가 바뀔 때 「공식」 표시가 꺼지므로, 매년 12월에 새 연차를 추가합니다.

**HS 공식 품목분류 사례와 공식 명단(`basis: "official"`):** 세관이 공개한 품목분류 결정(미국 CBP CROSS, 영국 HMRC 사전품목분류, EU EBTI 등)으로 HS 코드를 확인한 경우 `hs` 검증값에, 거래처 인허가를 공식 명단에서 읽은 경우 `partner` 검증값에 `basis: "official"`을 붙일 수 있습니다(「공식 품목분류 사례」·「공식 명단 확인」으로 표시). 결정이 서로 엇갈리면 공식값으로 올리지 않고 교차검증으로 둡니다. 예외는 수출입 양국의 공식 관세율표가 그 품목을 직접 명시한 경우입니다 — 라면은 EU(1902.30)와 미국(2104.10) 결정이 엇갈리지만, 한국 HSK 1902.30-1010 「라면」과 필리핀 AHTN 1902.30.40 「Other instant noodles」가 모두 1902.30에 있어 공식으로 기록합니다.

**운임·단가 교차검증(`src/data/official/public-checks.ts`):** 선사가 공개한 서비스 스케줄의 항구 간 운송 일수가 시드 범위 안이면 해당 FCL 노선을 「교차검증」으로 표시합니다(운임은 견적 전). 머스크 노선은 주간 동기화가 서비스 페이지를 다시 읽어 운송 일수를 재계산합니다(`scripts/schedules.mjs`). 단가는 같은 품목의 수출국 공식 통계 단가(필리핀 통계청 PSA FOB — 주간 동기화가 OpenSTAT API에서 갱신)와 비교하며, 없으면 HS6 Comtrade 통관 단가를 씁니다. 비교 가능한 품목은 수입국 통관 단가(CIF)를 두 번째 공식 기준으로 함께 표시합니다. 실제 포워더·공급사 견적이 들어와야 「전문가 검증」이 됩니다.

**거래처 공식 공시·명단(`registry`):** 거래처마다 회사가 실재함을 보여 주는 공식 페이지(필리핀 증권거래소 PSE EDGE 회사정보, 한국 DART 정기공시, 필리핀 정부 공고)를 적을 수 있습니다. 링크 점검에서 응답하면 회사 웹사이트가 내려가 있어도 「교차검증」이 되며, 거래처 카드에 「공식 공시·명단」 배지와 링크가 표시됩니다. DART 공시 페이지는 주간 동기화가 따라가 DART 기업개황(사업자등록번호·법인등록번호·대표자·설립일·등록 홈페이지)을 읽어 「공식 기업 등록 확인」(공식 출처)으로 올립니다. 필리핀 거래처는 `src/data/official/registers.ts`에 FDA 등록 이름을 적어 두면 FDA 조회 포털의 유효한 LTO·CPR로 「공식 명단 확인」이 됩니다(이름이 정확히 같을 때만, 브랜드·운영사가 다르면 근거 문장 `link`를 함께). 필리핀 상장사는 PSE EDGE 회사정보(등록명·설립일·주소·등록 웹사이트)를 매주 읽어, 등록 웹사이트나 이름이 거래처 자신일 때만 「공식」으로 올립니다(SMDC처럼 모회사 SM Prime의 기록이면 제외). 이 둘이 없는 인허가는 계속 「인허가 미검증」으로 남고, 직접 조회한 공식 명단(SEC 등)을 관리자 「검증값 입력」에 확인 방식 「공식 자료·기관 회신」으로 넣으면 됩니다. 계약 파트너는 필요 없습니다 — 요건은 기관의 서면 회신(FDA PH 답변·BOC 사전판정·식약처 질의 회신)을 같은 방식으로 넣으면 「공식」, 운임은 선사·디지털 포워더 온라인 견적, 단가는 공급사 견적서로 「전문가 검증」이 됩니다. 호스트는 `edge.pse.com.ph`·`dart.fss.or.kr`·`.gov.ph`·`.go.kr`만 허용합니다(`tests/public-evidence.test.ts`). 공개 운항 스케줄도 같은 테스트가 실제 노선과 운송 기간 범위에 맞는지 확인합니다.

**견적·확인 요청서(`src/lib/rfq.ts`):** 공개 자료로는 교차검증까지가 한계인 세 항목(운임, 단가·MOQ, 거래처 인허가)을 위해, 데이터 신뢰 센터에서 품목·노선·거래처를 고르면 영문 또는 국문 요청 메일을 만듭니다. 운임은 구간·화물·HS와 부대비용·운송 기간·프리타임을, 단가는 인코텀즈·MOQ·리드타임·결제 조건을, 인허가는 국가·품목에 맞는 자료(필리핀 FDA LTO·SEC/DTI·CPR/CPN, 한국 사업자등록번호·수입식품 영업등록증·화장품책임판매업 등록증)를 요청하고, 검증값 입력에 필요한 금액·유효기간·견적번호를 항상 함께 묻습니다. 받는 사람은 사용자가 메일 앱에서 고르며, 서버로 전송되는 데이터는 없습니다.

자동화하지 않은 것과 그 이유:
- **필리핀 Tariff Finder·FDA 인증 포털:** 공개 API가 없습니다. 내부 엔드포인트 스크래핑은 하지 않고, 공식 화면 조회 → 검증 입력 경로로 처리합니다.
- **UNI-PASS 관세율 Open API:** 회원가입·신청 후 받는 명세로만 확인할 수 있어, 명세 확인 전까지 커넥터를 추측해 구현하지 않았습니다.

---

## 4. API

| 메서드 | 경로 | 설명 |
|--------|------|------|
| `POST` | `/api/analyze` | `{ "query": string, "direction": "PH_TO_KR" \| "KR_TO_PH", "lang": "ko" \| "en" }` → `{ ok, report }` |
| `GET` | `/api/analyze?q=...&dir=KR_TO_PH&lang=en` | 위와 동일 (테스트·공유용) |
| `POST` | `/api/draft` | `{ productId, partnerId, lang, options?, polish? }` → 국/영 이메일 + Proforma Invoice (`polish: true`면 LLM 문장 다듬기) |
| `GET` | `/api/health` | 상태·AI 엔진 연결 여부(키 미노출)·데이터 기준일·신뢰도 센터 링크 — Docker HEALTHCHECK에 사용 |
| `GET` `POST` `DELETE` | `/api/admin/session` | 관리자 로그인 상태 / 로그인(`{ password }`) / 로그아웃(서버에서 세션 무효화, `?all=1`이면 모든 기기) |
| `GET` `PUT` | `/api/admin/settings` | 설정 조회(비밀값은 마스킹) / 저장(`{ values: { KEY: "값" \| null } }`) — 로그인 필요 |
| `POST` | `/api/admin/test` | `{ target: "ai" \| "dataGoKr" \| "comtrade" \| "shipsgo" \| "unipass" \| "hapag" \| "cmacgm" }` 저장된 키로 연결 테스트(추적 키는 크레딧을 쓰지 않는 조회) — 로그인 필요 |
| `GET` `POST` | `/api/consult` | 접수 가능 여부·대체 연락처 / 전문가 요청 접수(`{ name, email, serviceIds[], topic, message?, consent: true, … }`) → `{ ok, id }` (`id`는 고객이 문의 때 쓰는 접수번호, 예: `TS-7F3K9QW2` — 형식에 의존하지 마세요) |
| `GET` `PATCH` | `/api/admin/consult` | 요청 목록 / 상태 변경(`{ id, status }`) — 로그인 필요 |
| `POST` | `/api/metrics` | `{ events: [{ e: "visit" \| "report" \| "step_first" \| "expert_open" \| "track_recheck2", … }] (최대 10개), ch? }` → 204 — 익명 집계 카운터(알 수 없는 이벤트는 버림) |
| `GET` | `/api/admin/metrics?days=7\|28\|90\|400` | 기간 합계와 H3·H7·H8 판정, 채널별 깔때기 — 로그인 필요 |
| `POST` | `/api/track` | `{ reference, kind: "container" \| "bl" \| "booking", carrier?, productId?, mode: "shipping" \| "customs" }` → `{ ok, result, tried }` (`not-found` 404 · `not-covered` 422 · `failed` 502) |

```bash
curl -s -X POST http://localhost:3000/api/analyze \
  -H 'Content-Type: application/json' \
  -d '{"query":"필리핀 세부 바나나칩 한국 수입 관세와 절차, 5만 달러","direction":"PH_TO_KR","lang":"ko"}'
```

---

## 5. 배포 · 호스팅 이전 가이드

`next.config.mjs`에 `output: 'standalone'`이 설정되어 있어 빌드 결과물(`.next/standalone`)만으로 어떤 서버에서도 실행됩니다.

### A. Vercel (가장 빠름, 약 1분)
1. [vercel.com/new](https://vercel.com/new) → **Import Git Repository**에서 이 저장소 선택
2. **Root Directory → `tradescope-ai`** 로 지정 (Framework는 Next.js 자동 감지, 빌드 설정은 기본값 그대로)
3. **Deploy** → `https://<project>.vercel.app` 발급. 이후 PR마다 Preview URL이 자동 생성됨
4. (선택) Settings → Environment Variables에 `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL` 추가 → Redeploy
   - 관리자 화면을 쓰려면 `ADMIN_PASSWORD`와 `ADMIN_SECRET`(32자 이상)을 넣고, **Storage → Upstash for Redis**를 연결하세요. 연결해야 관리자 저장값·전문가 요청·로그아웃 기록·측정 합계가 배포와 재시작 뒤에도 남습니다
5. Settings → Domains에서 도메인 추가 → 안내되는 DNS 레코드(A `76.76.21.21` 또는 CNAME `cname.vercel-dns.com`)를 도메인 업체에 등록

`tradescope-ai/vercel.json`이 서버 함수를 서울 리전(`icn1`)으로 고정하고, 프로덕션 별칭(`tradescope-ai-six.vercel.app` 등 3개)을 메인 사이트 `https://trade.xn--3e0b707e`로 리다이렉트합니다(배포별 URL은 제외). 다른 프로젝트·도메인으로 옮길 때는 이 `redirects`를 지우거나 바꾸세요. 공식 데이터는 빌드에 포함된 스냅샷(`src/data/official/snapshot.json`)을 쓰므로, Vercel에는 데이터용 키가 필요 없습니다. 갱신은 주간 GitHub Actions PR → 머지 → 자동 재배포 순서로 이루어집니다.

CLI로 배포하려면: `npx vercel@latest --cwd tradescope-ai --prod` (Vercel 로그인 또는 `VERCEL_TOKEN` 필요)

### B. Netlify
1. New site from Git → Base directory `tradescope-ai`, Build command `npm run build` (Next.js 런타임 자동 감지)
2. 환경변수·도메인은 Site settings에서 동일하게 설정
3. LLM 키를 쓰면 `TRUST_PROXY=1`도 추가 — Netlify 엣지가 `X-Forwarded-For`에 접속 주소를 붙이므로 호출 제한이 방문자별로 동작합니다(Vercel은 자동 인식).

> **LLM 호출 제한 범위:** 신뢰할 프록시가 없는 구성(`TRUST_PROXY` 미설정·0)에서는 전달 헤더를 위조할 수 있으므로 쓰지 않고, **모든 방문자가 하나의 시간당 한도(`AI_MAX_CALLS_PER_IP_PER_HOUR`, 기본 30회)를 공유**합니다. 한도를 넘으면 해당 시간 동안 시뮬레이션 엔진으로 응답합니다. 방문자별 한도가 필요하면 Caddy/Nginx 같은 리버스 프록시 뒤에서 `TRUST_PROXY=1`로 운영하세요.

### C. Docker (클라우드 VM, vCPU 2 / RAM 4GB 기준) — 권장
```bash
git clone <repo> && cd <repo>/tradescope-ai
cp .env.example .env.local          # (선택) AI 키 입력
# 프록시 없이 직접 공개 → 전달 헤더 불신 (LLM 호출 한도는 전체 방문자 공유). 여러 번 실행해도 한 줄만 남습니다.
grep -q '^TRUST_PROXY=' .env.local && sed -i 's/^TRUST_PROXY=.*/TRUST_PROXY=0/' .env.local || echo "TRUST_PROXY=0" >> .env.local
APP_BIND=0.0.0.0 docker compose up -d --build     # http://SERVER_IP:3000 (프록시 없이 HTTP로 공개)
docker compose logs -f tradescope   # 로그
```
**도메인 + 자동 HTTPS (Caddy)**
1. 도메인 DNS에 `A 레코드 → 서버 공인 IP` 등록 (예: `trade.example.com`)
2. 방화벽/보안그룹에서 80, 443 포트 개방
3. 실행:
```bash
sed -i '/^TRUST_PROXY=0$/d' .env.local 2>/dev/null   # 앱 단독 공개 때 넣은 TRUST_PROXY=0이 있다면 제거 (프록시 기본값 1 사용)
DOMAIN=trade.example.com docker compose --profile https up -d --build
```
Caddy가 Let's Encrypt 인증서를 자동 발급·갱신합니다 (`deploy/Caddyfile`). 앱 포트 3000은 기본값 `APP_BIND=127.0.0.1`로 서버 내부에만 열리므로 HTTPS를 우회할 수 없습니다 — `--profile https`와 `APP_BIND=0.0.0.0`을 함께 쓰지 마세요. 프록시 뒤에서는 `TRUST_PROXY=1`(compose 기본값, `deploy/compose.env`)로 LLM 호출 제한이 클라이언트별로 동작하며, `.env.local`에 적은 값이 이 기본값보다 우선합니다.
공개 주소가 정해지면 빌드 전에 `NEXT_PUBLIC_SITE_URL`(예: `https://tradescope.example.com`)을 넣으세요. 링크를 공유할 때 미리보기 카드(`/opengraph-image`, 1200×630)와 주소가 절대 URL로 나갑니다. 앱 설치용 `manifest.webmanifest`도 함께 제공됩니다.

신뢰도 센터 링크는 `/admin` → 링크 메뉴나 런타임 환경변수(`DATA_FEEDBACK_URL`, `OVERRIDES_EDIT_URL`)로 재빌드 없이 바꿀 수 있습니다. 빌드 때 넣는 `NEXT_PUBLIC_*` 값은 그 기본값으로 남으며(`.env*`는 Docker 빌드 컨텍스트에서 제외되므로 `NEXT_PUBLIC_DATA_FEEDBACK_URL=... docker compose build`처럼 셸 환경변수로 넘김), 이 경우 `/admin`에서 값을 지우면 빌드 기본값으로 돌아갑니다. 이미 Nginx를 쓰는 서버라면 `deploy/nginx.conf.example` + `certbot --nginx`를 사용하세요.

Docker 없이 이미지만 옮길 때:
```bash
docker save tradescope-ai:latest | gzip > tradescope-ai.tar.gz     # 기존 서버
docker load < tradescope-ai.tar.gz && docker run -d -p 3000:3000 --env-file .env.local -v tradescope_data:/app/.data --restart unless-stopped tradescope-ai:latest   # 새 서버
```
`-v tradescope_data:/app/.data`(이름 있는 볼륨)를 빼면 `/admin`에서 저장한 값이 컨테이너를 교체할 때 사라집니다 — 이미지가 선언한 익명 볼륨은 새 컨테이너에 다시 연결되지 않습니다.

### C-0. Hostinger 웹 호스팅 — trade.한국 (메인 사이트)

`trade.한국`(ASCII: `trade.xn--3e0b707e`)은 Hostinger 웹 호스팅 계정의 웹사이트입니다. LiteSpeed가 Next.js standalone 서버를 Node 프로세스 하나로 실행합니다(lsnode, `public_html/.htaccess`의 `Passenger*` 줄). HTTPS 인증서와 http→https 전환은 Hostinger 앞단(hcdn)이 처리합니다. VPS·Docker가 필요 없습니다.

```bash
bash scripts/deploy-hostinger-web.sh              # 빌드 → SSH로 업로드 → 릴리스 교체 → /api/health 확인
SKIP_BUILD=1 bash scripts/deploy-hostinger-web.sh # 이미 만든 .next/standalone 그대로 올리기
ROLLBACK=1 bash scripts/deploy-hostinger-web.sh   # 직전 릴리스로 되돌리기
```

- **필요한 것:** 이 저장소, Node 22, Hostinger SSH 키(`~/.ssh/hostinger`, 포트 65002; `TRADESCOPE_SSH_*`로 바꿀 수 있음). 빌드는 실행한 컴퓨터에서 하고, `NEXT_PUBLIC_SITE_URL=https://trade.xn--3e0b707e`를 넣습니다.
- **서버 폴더 `~/domains/trade.xn--3e0b707e`:**
  - `tradescope/` — 실행 중인 릴리스(`server.js`, lsnode 진입점 `app.js` = `deploy/hostinger-web/app.js`, `DEPLOYED`에 커밋·시각). `stderr.log`에 서버 로그가 남습니다.
  - `tradescope.prev/` — 직전 릴리스(`ROLLBACK=1`이 둘을 맞바꿈).
  - `tradescope.env` — 설정(`KEY=VALUE`, 권한 600, git에 없음). 첫 배포 때 `ADMIN_PASSWORD`·`ADMIN_SECRET`을 무작위로 만들어 넣고, `TRADESCOPE_DATA_DIR`·`TRUST_PROXY=1`도 씁니다. 바꾼 뒤에는 다시 배포하거나 lsnode 프로세스를 끄면 다음 요청 때 새 값으로 시작합니다. AI 키 등은 `/admin`에서 넣어도 됩니다.
  - `tradescope-data/` — `TRADESCOPE_DATA_DIR`(권한 700): 관리자 설정(암호화)·전문가 요청·검증값 입력·측정 지표·세션. 배포가 건드리지 않습니다.
  - `public_html/.htaccess` — `deploy/hostinger-web/htaccess`에서 만듭니다(Node 22: `/opt/alt/alt-nodejs22`). 바뀔 때마다 이전 파일을 `private-backups/`에 남깁니다.
- **재시작:** 실행 중인 lsnode 프로세스를 끄면 LiteSpeed가 다음 요청 때 새 릴리스를 띄웁니다(첫 응답 1~2초).
- **캐시:** 홈(`/`)은 `Cache-Control: public, max-age=0, must-revalidate`로 내보내 앞단 CDN이 옛 HTML을 붙잡지 않게 하고, 배포 때 직전 릴리스의 해시 청크(`.next/static`)를 새 릴리스에 남겨 둡니다.
- **sharp:** 빌드한 컴퓨터용 sharp 바이너리는 업로드에서 뺍니다(서버는 linux-x64이고, 앱은 `next/image`를 쓰지 않음).
- **AI — 집 PC 중계(사용 중):** 모두의 AI 실험실 게이트웨이(`gateway.aitestbed.kr`)는 일반 국내 회선만 받고, 이 서버(싱가포르)와 클라우드(Vercel 서울 포함)는 연결이 막힙니다. 그래서 국내 회선 PC에서 `deploy/home-relay/home-relay.mjs`를 돌립니다: 그 PC의 `127.0.0.1:8893` 중계가 게이트웨이 키로 요청을 넘기고, 같은 프로그램이 역방향 SSH(`ssh -R`)로 서버의 `~/domains/trade.xn--3e0b707e/ai-relay/relay.sock`(권한 600)을 열어 둡니다(재시도 30초→최대 20분). 설정은 그 PC의 `%USERPROFILE%\.tradescope\home-relay.json`(게이트웨이 키·중계 비밀값·SSH, git에 없음), 로그는 `home-relay.log`, Windows 작업 「TradeScope AI home relay」(로그온 시 시작, 멈추면 1분 뒤 재시작). 서버 `tradescope.env`: `AI_SOCKET_PATH=<relay.sock>`, `AI_BASE_URL=http://home-relay/v1`, `AI_API_KEY=<relaySecret>`. 그 PC가 꺼지면 소켓이 없어 즉시 내장 엔진으로 답합니다. 운영 측이 서버 IP(189.49.97.130)를 허용하면 `AI_SOCKET_PATH`를 지우고 `AI_BASE_URL`을 게이트웨이로 바꾸면 됩니다.
- **Vercel 서울 중계(대기):** 같은 앱의 Vercel 배포(icn1)에 `/api/ai-relay/v1/chat/completions` 중계도 있지만, 게이트웨이가 Vercel 서울도 막아 쓰지 않습니다. Vercel 환경변수 `AI_RELAY_SECRET`(32자 이상)·`AI_RELAY_UPSTREAM_URL`·`AI_RELAY_UPSTREAM_KEY`·`AI_RELAY_MODELS`가 있어야 켜지며(지금은 없음), Vercel 리디렉트는 `/api/ai-relay/`만 빼고 trade.한국으로 보냅니다.
- **주간 자동 갱신:** 현행 법령·공식 명단·선사 스케줄 자동 확인은 45일 동안만 유효하고 스냅숏은 빌드에 들어가므로, `bash scripts/weekly-sync-deploy.sh`가 매주 `git pull --ff-only` → 전체 공식 데이터 동기화 → `snapshot.json`만 커밋·push → 배포를 차례로 합니다. 작업 중인 변경이 있거나 main이 아니면 손대지 않고 멈춥니다. 로그는 `~/.tradescope/weekly-sync.log`(각 실행이 `end ok` 또는 `end FAILED: 단계`로 끝남). 배포 PC에는 Windows 작업 스케줄러 「TradeScope weekly sync」(매주 월 06:00, 꺼져 있던 경우 켜진 뒤 실행)로 등록되어 있습니다.

### C-1. Hostinger VPS — trade.한국 (API로 DNS·배포 자동화)

> 현재 `trade.한국`은 위 C-0(웹 호스팅)으로 운영합니다. 이 VPS 키트는 Docker VPS로 옮길 때의 대안이며, `--dns`는 도메인을 VPS로 다시 연결하므로 옮길 때만 쓰세요.

`trade.한국`(ASCII: `trade.xn--3e0b707e`)은 Hostinger DNS에 있습니다. Hostinger API로 도메인을 VPS에 연결하고, Docker Manager에 앱을 배포합니다. 서버에 접속하거나 파일을 올릴 필요가 없습니다.

- **구성(`deploy/hostinger/compose.yml`, `scripts/hostinger.mjs`가 생성):**
  - 공개 GitHub 저장소의 지정 커밋을 VPS에서 바로 빌드합니다(git 빌드 컨텍스트, `pull_policy: build`).
  - Caddy가 `trade.한국` 인증서를 자동 발급하고, `www`는 apex로 리다이렉트합니다.
  - 앱 포트는 외부에 열지 않습니다.
- **데이터:**
  - 공식 데이터 스냅샷·검증값은 이미지에 포함됩니다. 주간 데이터 동기화 PR을 병합하면 자동 재배포됩니다.
  - DB(관리자 설정 — 암호화, 검증값 입력, 전문가 요청, 측정 지표, 세션)는 VPS의 `/opt/tradescope/data`에 저장됩니다.
  - 인증서는 `/opt/tradescope/caddy`에 저장됩니다.
  - 둘 다 Compose 볼륨이 아니라 호스트 폴더라서, 프로젝트를 다시 배포하거나 지워도 남고 Hostinger VPS 백업·스냅샷에 포함됩니다.
- **준비:**
  1. Docker를 쓸 수 있는 Hostinger VPS(KVM 1 이상, 빌드에 RAM 4GB 권장)를 준비하고, 방화벽에서 80·443 포트를 엽니다. 스크립트는 VPS를 구매·재설치하지 않습니다.
  2. hPanel → 계정 → API에서 토큰을 발급합니다.
- **자동 배포(권장):** GitHub 저장소 Secrets에 다음을 등록합니다.
  - `HOSTINGER_API_TOKEN`
  - `HOSTINGER_VM_ID`(VPS가 1대면 생략)
  - `ADMIN_PASSWORD`(10자 이상)
  - `ADMIN_SECRET`(32자 이상 무작위)
  - 필요한 API 키(선택)

  등록 후 Actions → **TradeScope · deploy to Hostinger** → Run workflow(첫 실행은 `dns` 체크)를 실행합니다. 이후에는 `main`에 병합될 때마다 그 커밋이 배포됩니다. 토큰이 없으면 워크플로는 건너뜁니다.
- **직접 실행:**
  ```bash
  export HOSTINGER_API_TOKEN=…  ADMIN_PASSWORD=…  ADMIN_SECRET=…
  node scripts/hostinger-deploy.mjs --list                    # VPS 목록
  node scripts/hostinger-deploy.mjs --dns --deploy --dry-run  # 바뀔 DNS·배포 내용 미리 보기
  node scripts/hostinger-deploy.mjs --dns --deploy            # DNS 연결 + 빌드·시작 → https://trade.한국/api/health 까지 대기
  ```
- **수동:** hPanel → VPS → Docker Manager에서 `deploy/hostinger/compose.yml`을 붙여넣고, 환경 변수 `ADMIN_PASSWORD`·`ADMIN_SECRET`를 넣은 뒤 DNS A 레코드를 VPS IP로 바꿉니다.

### D. 자체 Linux 서버 (Docker 없이, Node 22)
```bash
npm ci && npm run build
cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
sudo mkdir -p /opt/tradescope-ai && sudo cp -r .next/standalone/. /opt/tradescope-ai/
[ -f .env.local ] && sudo install -m 600 -o root -g root .env.local /opt/tradescope-ai/.env.local   # (선택) AI 키 — 소유자만 읽기
sudo cp deploy/tradescope.service.example /etc/systemd/system/tradescope.service
sudo systemctl daemon-reload && sudo systemctl enable --now tradescope   # 127.0.0.1:3000
```
`/admin` 저장 폴더 `/opt/tradescope-ai/.data`는 서비스가 시작할 때 `ExecStartPre`로 만들어집니다(실행 사용자 `www-data`, 권한 700). 다른 사용자로 실행하면 유닛 파일의 `User=`와 `ExecStartPre`의 `-o/-g`를 함께 바꾸세요. 이후 Nginx/Caddy로 도메인을 연결합니다.

### E. Windows 서버
```powershell
npm ci; npm run build
Copy-Item -Recurse public .next\standalone\ ; Copy-Item -Recurse .next\static .next\standalone\.next\
cd .next\standalone; $env:PORT=3000; node server.js
```
상시 구동은 NSSM(`nssm install TradeScope "C:\Program Files\nodejs\node.exe" server.js`) 또는 pm2를 사용하고, IIS ARR/URL Rewrite로 도메인을 리버스 프록시합니다.

### F. 정적 미리보기 (서버 없이 보여 주기)

```bash
npm run build:preview   # → preview-dist/ (index.html · app.js · app.css · fonts)
```

서버를 띄울 수 없는 곳(정적 호스팅, 사내 공유 페이지 등)에서 제품을 보여 줄 때 씁니다. 모든 경로가 상대 경로라 어느 하위 경로에 올려도 동작합니다. `NEXT_PUBLIC_STATIC_PREVIEW=1`로 빌드되어 화면 위에 미리보기 안내가 붙고, 분석·7단계 가이드는 브라우저 엔진으로 동작하며, 컨테이너 조회는 예시 타임라인을 보여 줍니다. 전문가 요청 전송·실제 추적·가설 측정·`/admin`은 꺼집니다(보낼 수 없다고 안내). 실제 운영은 A~E의 서버 배포를 사용하세요.

### 1분 이전 체크리스트
- [ ] 새 서버에 Docker(또는 Node 22) 설치
- [ ] 코드 clone 또는 이미지 `docker load`
- [ ] `.env.local` 복사 (AI 키는 선택)
- [ ] `docker compose up -d --build` → `curl http://localhost:3000/api/health` 가 `{"status":"ok"}` 인지 확인
- [ ] DNS A 레코드를 새 서버 IP로 변경 (TTL을 미리 300초로 낮춰두면 전환이 빠름)

---

## 6. 디렉터리 구조

```
tradescope-ai/
├─ Dockerfile · docker-compose.yml · .env.example · next.config.mjs (output: 'standalone')
├─ deploy/                    Caddyfile · nginx.conf.example · tradescope.service.example
├─ scripts/sync-official-data.mjs  공식 데이터 동기화 (Comtrade · WITS · 관세청 · KCCI · PSA · 현행 법령 · 공식 명단 · 선사 스케줄 · 링크 점검 · overrides 검증)
├─ scripts/laws.mjs · registers.mjs · schedules.mjs  현행 법령 원문 대조 · 필리핀 FDA·DART 조회 · 머스크 서비스 페이지
├─ public/
└─ src/
   ├─ app/
   │  ├─ page.tsx             Zero-Login 워크스페이스 (/)
   │  ├─ layout.tsx · globals.css (디자인 토큰 · 다크/라이트 · 인쇄 스타일)
   │  ├─ fonts/pretendard/    Pretendard 가변 폰트 dynamic subset (SIL OFL 1.1, 자체 호스팅)
   │  ├─ admin/page.tsx       관리자 설정 페이지 (/admin)
   │  └─ api/ analyze · draft · health · consult · track · admin/(session · settings · test · consult)
   ├─ components/             Header · HeroSearch · Overview · AssistantPanel · charts · ui(Button·Card·Segmented·Chip 등)
   │  ├─ modules/             Briefing · Tariff(+Checklist) · Market · Partners
   │  ├─ journey/TradeJourney.tsx  7단계 거래 진행 가이드 (단계별 할 일 · 진행 저장)
   │  ├─ expert/              전문가에게 맡기기 요청 양식
   │  └─ tracking/            컨테이너·통관 추적 패널
   ├─ data/kr-ph-trade-db.ts  한-필 RAG 시드 데이터베이스 (공식 레이어 병합 후 export)
   ├─ data/official/          snapshot.json(공식 API 스냅샷) · index.ts(병합·검증 등급) · roadmap.ts · changelog.json
   ├─ data/verified-overrides.json  전문가 검증값 입력 파일
   ├─ data/experts.ts         현지 전문가 서비스 카탈로그 (대행 범위 · 준비 서류 · 처리 기간 · 근거)
   └─ lib/
      ├─ ai-adapter.ts        OpenAI 호환 어댑터 (타임아웃·에러 → 폴백)
      ├─ engine/search.ts     로컬 검색·의도 파싱 (서버/브라우저 공용)
      ├─ engine/simulate.ts   관세 계산·브리핑·이메일·PI 시뮬레이션 엔진
      ├─ engine/llm.ts        RAG 프롬프트 (숫자는 컨텍스트만 사용하도록 제약)
      ├─ settings/            설정 스키마·암호화 저장소 (환경변수 → 관리자 저장값 → 기본값)
      ├─ admin/               관리자 인증(세션 쿠키·로그인 제한·Origin 검사)
      ├─ consult/store.ts     전문가 요청 저장소 (JSONL, 0600)
      ├─ tracking/            추적 소스 (DCSA · ShipsGo · UNI-PASS) → 하나의 타임라인으로 정규화
      ├─ http.ts · rate-limit.ts  크기 제한 본문 읽기 · 시간 창 호출 제한
      ├─ i18n.ts · format.ts · types.ts
```

### 디자인 시스템
- **토큰 (`globals.css` `@theme`)**
  - 브랜드 색 `brand-50…950`: 딥 블루-틸 "Harbor" 계열
  - 잉크 색 `ink-900`: 주 버튼·텍스트용
  - 그림자: `shadow-hairline` · `soft` · `elevated` · `float` · `brand` · `ink`
- **버튼 (`components/ui.tsx`)**
  - 액션 버튼(실행·열기·복사 등)은 `Button` 또는 `buttonClass()`(링크용)를 씁니다. 상태를 켜고 끄는 토글(`Segmented`, `Chip`, HS 탭, 방향 토글 등)은 `aria-pressed`를 쓰는 별도 토글 스타일이며, 새 버튼도 이 구분을 따릅니다.
  - variant 6종: `primary`(잉크) · `brand` · `ai` · `secondary` · `ghost` · `subtle`
  - size 4종: `xs` · `sm` · `md` · `lg`. `icon`은 정사각 버튼, `loading`은 스피너를 표시합니다.
  - 기본 스타일에 `display: inline-flex`가 들어 있으므로, 반응형으로 숨길 때는 래퍼 요소에 `hidden md:inline-flex`를 지정합니다.
- **선택 UI**
  - `Segmented`와 `Chip`은 `aria-pressed`로 상태를 알립니다.
  - `Chip`은 선택 시 체크 표시를 함께 보여 줘 색에만 의존하지 않습니다.
  - 키보드 포커스는 `:focus-visible` 외곽선으로 통일했습니다.
- **폰트**
  - Pretendard는 외부 CDN 없이 번들됩니다(dynamic subset이라 필요한 글리프 구간만 내려받음).
  - 라이선스는 `src/app/fonts/pretendard/OFL.txt`에 있습니다.

---

## 7. 검증

```bash
npm run typecheck      # tsc --noEmit — 0 errors
npm run build          # Next.js production build — 0 errors
npm run data:validate  # verified-overrides.json 형식 검증
npm test               # tests/*.test.ts — 품목 검색·수치 근거 검사·전문가 카탈로그·요청 저장소·추적 어댑터·가설 측정
```

`npm test`는 네트워크 없이 돕니다. 추적 어댑터는 공개 명세에 맞춘 고정 응답과 가짜 `fetch`로, 요청 저장소는 테스트마다 새로 만든 임시 데이터 폴더로 확인합니다.

GitHub Actions(저장소 루트): [`../.github/workflows/tradescope-ci.yml`](../.github/workflows/tradescope-ci.yml)은 PR마다 검증·타입체크·테스트·빌드를 실행하고, [`../.github/workflows/tradescope-data-sync.yml`](../.github/workflows/tradescope-data-sync.yml)은 매주 월요일 공식 데이터를 동기화해 데이터가 바뀌면 PR을 생성합니다. 원천 동기화가 실패하면 PR을 만들지 않으며, 실패한 원천은 이전 값을 유지합니다. PR을 만들려면 저장소 *Settings → Actions → General → Workflow permissions*에서 「Allow GitHub Actions to create and approve pull requests」를 켜야 합니다. 꺼져 있으면 동기화 브랜치만 푸시하고, 작업 요약(Job summary)에 변경 내역과 PR 생성 링크를 남긴 뒤 실패로 표시합니다.

Docker Compose는 v2.24 이상이 필요합니다(선택형 `env_file`).

검증 범위 — 저장소의 `npm test`: 품목 검색 46개 질의(지원·미지원·다른 형태·HS 코드), 7개 품목 시뮬레이션 브리핑의 수치 근거 자기검사와 지어낸 수치 검출, 전문가 카탈로그(품목별 서비스·질의 힌트·약어 단어 단위 일치), 요청 저장소(끊긴 줄 뒤 기록·상태 변경 시 손상 줄 보존·접수번호), 추적 어댑터(DCSA·ShipsGo·UNI-PASS 매핑, 선사 판별, ShipsGo 무료 검색·하루 상한·타임아웃 시 슬롯 유지·402, UNI-PASS M/B/L→H/B/L·다건, 206 부분 응답, 키 없을 때만 예시), 가설 측정(이벤트 검증·채널 이름 규칙, 윌슨 구간·경계값 판정·두 번째 조건, 400일 보관·하루 키 상한·손상 파일 보존, 1시간 간격 재조회 규칙, 수집·요청 라우트 집계). 개발 중 브라우저 검사(Playwright, 저장소 미포함): 7단계 가이드(단계 전환·진행 저장·이어 보기·인쇄), 전문가 요청(접수·관리자 상태 변경), 추적 화면, 시뮬레이션 모드와 OpenAI 호환 목(mock) 서버 기반 LLM 모드, 401/403/타임아웃 시 폴백, 4개 원클릭 데모, 모바일(390px)·태블릿(640~1023px) 가로 스크롤 없음, 콘솔 에러 0건, `docker build` 및 컨테이너 헬스체크.

## 8. 한계와 다음 단계

- 추적 어댑터(ShipsGo·UNI-PASS·Hapag-Lloyd·CMA CGM)는 명세 기반 고정 응답으로만 검증했습니다 → 실제 키로 연결 테스트 후 운영. 다른 선사(HMM·ONE·Evergreen·Maersk 등)는 ShipsGo로 조회되며, 선사별 공식 API는 순차 추가
- 전문가 서비스의 처리 기간은 기관 민원 안내 기준이며 보완 요청 기간은 포함하지 않습니다. BAI 공장 인정(DA AO 3 s.2003)의 현재 적용 여부와 수산물 원료 펫푸드의 BFAR 관여 여부는 확인 중입니다

- FTA 협정세율·원산지기준은 아직 시드 참고값입니다 → 3-1의 검증 입력 경로로 전문가 검증, UNI-PASS Open API 명세 확보 시 커넥터 추가
- WITS MFN은 HS6·통보 연도(현재 2023) 기준입니다 → 10단위·당해연도 세율은 UNI-PASS 조회로 확정
- 기업 DB는 공개 정보 기반 소규모 표본입니다 → KOTRA buyKOREA·TriBIG, 선적(B/L) 데이터 연동
- 한국 HSK 10단위는 후보 제시용입니다 → 최종 분류는 관세사 검토 또는 UNI-PASS 품목분류 사전심사로 확정
