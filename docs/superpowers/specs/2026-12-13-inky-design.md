# INKY · 기술 설계

2026.12.13 · v1.0 제안 · [기능 명세](2026-12-13-inky-product.md) · [개발 계획](../plans/2026-12-13-inky.md)

**기본 두 방식은 브라우저에서 완결하고, AI 전송과 비용 통제만 별도 API에 맡긴다.** 기존 Azure 배포의 종류, 부하, 계약은 확인되지 않았다. 아래는 새 VM을 구매하거나 기존 서비스를 변경하지 않고 개발할 수 있는 제안이다. 시안과 제품 방향 외 기술 선택은 변경 가능하다.

## 01 접근 방식 비교

| 후보 | 이점 | 고려 사항 | 판단 |
|---|---|---|---|
| 기존 VM 또는 App Service Plan 공유 | 자원 여유 시 추가 고정비가 작다 | 배포 권한과 여유 자원 확인 필요. 자원 경합, 공동 장애 위험 | 현재 용량을 확인한 뒤 재평가 |
| 별도 VM | 실행 환경, 프로세스, 확장을 직접 통제 | 유휴 비용과 운영·패치 부담 | 자체 모델 상시 운영 시 재검토 |
| 정적 웹 + 별도 Functions | 기본 생성에 서버 연산이 없고 AI만 따로 제한 가능 | 초기 기동 지연, 외부 API 비용, 별도 도메인 운영 | **권장안** |

제품 선택은 세 방식의 혼합형이다. 필기체만으로는 독창적인 모양이 부족하고 전체 AI 방식은 모든 이름이 외부로 전송된다. 두 기본 방식은 무료로 반복하고 세 번째 방식에서만 외부 호출을 선택한다.

## 02 시스템 경계

~~~text
/ko/ 또는 /en/   Azure Static Web Apps  ── HTML, JS, 자체 호스팅 글꼴·종이·SVG
        ↓
브라우저  React + TypeScript + Vite
        ├─ 이름 정규화 → fontkit → 필기체 / 디자인 → SVG 경로 → PNG · SVG
        └─ AI 생성 버튼 → HTTPS → 별도 Azure Functions (Node.js 22, v4)
                                      ├─ Azure Table Storage · 한도와 중복만
                                      └─ OpenAI Images API → PNG → 잉크 분리
~~~

- 단일 npm 저장소에 web, api, shared를 둔다. 서버 렌더링과 회원 DB는 생략한다. 한글 폰트는 이름과 무관한 고정 파일로 자체 제공한다. 글자별 URL 조회, 외부 폰트 요청, 세션 녹화는 쓰지 않는다.
- 정적 앱과 독립된 Functions Flex Consumption HTTPS 주소를 브라우저에서 직접 호출한다. 이 구성은 정적 앱의 통합 API 프록시를 거치지 않는다. 공급자 90초, 함수 처리 목표 100초, 브라우저 110초. 독립 HTTP 함수 응답 상한 230초 안에 종료한다. 지연 목표를 못 맞추면 정식 공개 전 비동기 방식을 재설계한다.
- 운영에는 정적 앱 비용, 함수 실행·대기 설정, 저장소, 로그, 전송량, 도메인과 AI 요금이 포함된다. 무료 플랜은 개발 검증 후보이며 상용 운영 전 이용 조건, 할당량, SLA, 지역과 비용을 확인한다.

## 03 상태와 화면

공유 타입은 다음을 기준으로 한다. API의 JSON과 앱 내부 타입을 분리한다.

~~~ts
type Locale = 'ko' | 'en'
type Mode = 'script' | 'design' | 'ai'
type Style = 'neat' | 'bold' | 'cute'
type Index = 0 | 1 | 2
type Vector = { d: string[]; box: [number, number, number, number] }
type Trio = [Vector, Vector, Vector]
type Quota = { day: string; remaining: number; resetAt: string }
type AiInput = { name: string; style: Style; day: string; requestId: string }
~~~

- URL은 /ko/와 /en/ 두 개다. 루트는 브라우저 기본 언어에 따라 이동한다. 각각 정적 제목·설명·lang·canonical·hreflang, 사이트맵을 빌드한다. 언어 전환은 동일 문서 내 history 갱신과 번역 교체로 처리한다. 주소·history에는 이름을 넣지 않는다. 단계 이동은 pushState, 언어 변경은 replaceState로 처리한다. 단계 복원 시 현재 언어로 주소를 맞춘다.
- React reducer가 원문, 정규화된 이름, revision, locale, mode, 단계, 모드별 결과와 index, style, AI 상태를 소유한다. 입력 변경은 revision 증가와 기존 작품 폐기를 한 번에 처리한다. 요청 완료 시 revision과 requestId를 모두 대조한다. 늦은 응답은 폐기하고 이전 Blob URL은 해제한다. AI 옵션을 연 상태에서 다른 브라우저 탭에서 돌아올 때 잔여량을 다시 읽는다.
- 단계는 input → result 또는 input → aiOptions → aiResult다. AI는 idle → pending → ready 또는 error로 별도 관리한다. 제출 이벤트에서만 요청한다. PC와 모바일은 같은 상태 위에 놓인 레이아웃이다. 뒤로 가기 상태에는 단계와 언어만 보관하고 유효한 작품이 없으면 input으로 복귀한다.
- 960 CSS px 이상은 펼친 노트, 미만은 한 장. 높이가 짧으면 스크롤을 허용한다. PC 최대 폭 1320px, 모바일 종이 최대 폭 480px을 시작값으로 둔다. 장식 레이어는 포인터를 가로채지 않는다. 종이와 잉크는 CSS, 아이콘과 캐릭터는 직접 그린 SVG, 조작부는 HTML을 사용한다. 방향키는 결과에 포커스가 있을 때만 처리한다.

## 04 이름에서 저장 파일까지

**검증.** shared에서 NFC → U+2019를 ASCII 작은따옴표로 → 공백 정리 → 길이·허용 문자 검사 순으로 처리한다. 개행·제어 문자는 정리 전에 거절한다. 글자 범위는 가–힣 및 A–Z, a–z다. 구분자는 ASCII 공백, 하이픈, 작은따옴표다. IME 조합 중 검증·제출은 보류한다. 브라우저와 API에서 같은 함수를 실행한다.

**폰트와 기본 생성.** Google Fonts의 OFL 후보를 자체 호스팅하고 원본 버전과 라이선스 전문을 기록한다. fontkit의 layout 결과와 글리프 path를 사용한다. 한글과 라틴 문자 구간은 각각 줄 전체 단위로 조판해 합자와 영문 연결을 살린다. 기준선, unitsPerEm, advance와 offset을 반영한다. 세 한글 글꼴 모두 완성형 11,172자 전체, 세 영문 글꼴 모두 영문 대소문자와 구분자를 지원해야 한다. 글자 누락이나 로딩 실패 시 해당 변형의 저장을 차단하고 재시도를 제공한다. 동일 글꼴로 중복 대체하지 않는다.

| 번호 | 한글 후보 | 영문 후보 | 디자인 모드의 추가 규칙 |
|---|---|---|---|
| 1 | Nanum Pen Script | Allura | 첫 글자 확대 1.12배, 오른쪽 10도 기울임, 하단에 긴 곡선 |
| 2 | Nanum Brush Script | Dancing Script | 간격 12% 축소, 기준선이 끝으로 갈수록 0.14em 상승, 마지막에 고리 |
| 3 | Single Day | Caveat | 좌우 폭 92%, 오른쪽 6도 기울임, 끝획을 되돌려 짧은 이중 밑줄 |

세 디자인은 각 행의 조판 결과를 바탕으로 한다. 연결선은 글자 외곽과 간격에 맞춰 베지어 곡선으로 만든다. 단일 글자는 간격 보정과 글자 간 연결을 생략한다. 글리프와 장식 경로를 합친 실제 잉크 경계에서 여백 8%를 더해 box를 구한다. 변형별 시각 품질은 별도 검수한다. 동일 이름·동일 렌더러 버전은 같은 벡터를 반환한다.

**폰트 실측.** 2026.12.13 Google Fonts 원본 TTF를 fontTools로 검사했다. [Nanum Pen Script](https://github.com/google/fonts/tree/main/ofl/nanumpenscript), [Nanum Brush Script](https://github.com/google/fonts/tree/main/ofl/nanumbrushscript), [Single Day](https://github.com/google/fonts/tree/main/ofl/singleday)는 각각 U+AC00~U+D7A3 전체가 서로 다른 글리프 11,172개에 연결되고 윤곽이 비어 있는 항목은 0개였다. Gaegu는 2,350개로 제외했다. 선택한 한글 원본 3종은 총 7,582,992바이트다. 실제 배포 파일도 동일 검사를 통과해야 한다. 문자 매핑만으로 손글씨의 미적 품질을 보장할 수 없으므로 T03에서 육안 비교한다.

**파일.** 미리보기와 SVG는 같은 수치 경로를 사용한다. SVG는 루트, viewBox, path, 고정 잉크색만 허용한다. 외부 참조·원문·스크립트를 넣지 않는다. PNG는 투명 Canvas에 가로세로 비율과 여백을 유지하며 긴 변이 2048px이 되도록 그린다. AI는 업스케일 없이 원본 비율을 유지한다. 파일명은 inky-design-02.svg, inky-ai.png처럼 이름을 제외한다. 작품 생성 실패, 빈 경로, toBlob 실패 시 성공 메시지를 띄우지 않는다.

## 05 AI 계약과 비용

**개발 기본값은 꺼짐이다.** 테스트용 가짜 응답은 테스트와 로컬 개발에서만 쓴다. 아래 HTTP 경로는 별도 함수 앱 기준이다. 두 요청에 브라우저가 생성한 무작위 UUID v4를 X-Inky-Client로 전달한다. AI 화면 최초 진입 시에만 생성하고 로컬에 보관한다. 저장소를 쓸 수 없다면 탭 메모리에만 둔다. 인증 수단은 아니다.

| 요청 | 처리와 응답 |
|---|---|
| GET /api/quota | 이름 없이 조회. 200 JSON으로 day(한국 날짜 YYYY-MM-DD), remaining(개인·전체 잔여의 최솟값), resetAt(다음 한국 자정의 ISO UTC)을 반환 |
| POST /api/signatures | application/json, 최대 2KiB, AiInput만 허용. requestId는 클릭마다 새 UUID v4. day는 최근 조회값. 유효성·활성화·한도 확인 후 한 번만 전송 |
| 성공 | 200 image/png, X-Inky-Remaining에 잔여 횟수. 브라우저는 Blob으로만 보유. 모든 응답은 Cache-Control no-store, CORS에 잔여량 헤더 노출 |
| 실패 | JSON으로 code, 선택적 resetAt 반환. 400 INVALID, 403 ORIGIN, 409 DUPLICATE 또는 DAY_CHANGED, 413 TOO_LARGE, 429 LIMIT, 502 PROVIDER, 503 UNAVAILABLE, 504 TIMEOUT |

- 브라우저는 409·429·5xx·연결 중단 시 잔여량을 재조회하고 자동 재호출하지 않는다. 날짜가 바뀌면 새 day로 명시적 재시도만 허용한다. AI 옵션은 유지하고 기본 모드 전환을 제공한다.
- 테이블 한 파티션(day)에 global, client-HMAC(day + UUID), request-UUID 행을 둔다. global과 client를 읽고 두 카운터 증가와 request 행 신규 삽입을 같은 트랜잭션으로 수행한다. 기존 행은 ETag 조건 갱신, 없으면 삽입한다. 충돌 시 중복 여부를 먼저 보고 최신 값으로 최대 3번 다시 평가한다. 저장소 장애·경합 초과 시 호출을 막는다. 동일 day와 requestId는 재처리하지 않는다. 만료 날짜 파티션은 매일 삭제해 48시간 이내 보관을 목표로 한다.
- 실운영의 개인 한도 제안은 2회/한국 날짜다. 브라우저 ID는 초기화할 수 있어 사람별 보장은 없다. 전체 일 한도는 기본 0이다. 운영자가 허용한 일 예산을 입력·출력·환율 여유를 포함한 검증된 건당 상한으로 나눈 뒤 내림해 설정한다. 검증 불가 시 비활성 유지. 사용량 알림과 차단을 구분하고 비정상 호출에는 AI만 즉시 끈다. 전체 한도는 함수·대역폭 비용까지 막지 못한다.
- API 키와 HMAC 키는 함수의 비밀 설정에만 둔다. 테이블 접근은 관리 ID로 제한한다. 허용한 정확한 출처에 대해서만 OPTIONS·GET·POST와 지정 헤더를 허용한다. CORS 자체는 악용 방지 수단이 아니다. 공개 전 호출 폭주 시험과 필요 시 게이트웨이 요청 제한을 검토한다.
- 후보 공급자는 OpenAI Images API다. POST /v1/images/generations, 서버 지정 모델, n=1, 1536x1024, medium, PNG로 시험한다. 이름과 세 가지 고정 스타일 설명만 템플릿에 넣고 흰 바탕에 검은 잉크 한 줄을 요청한다. 공급자 재시도는 0이다. 응답 b64_json을 디코딩하고 PNG 헤더·크기(최대 8MiB)·치수를 검증한다. sharp로 흰 바탕의 명도에서 알파를 계산해 검은 잉크로 변환한다. 빈 이미지나 가장자리 잘림은 오류로 처리한다.
- 생성 모델은 철자를 바꿀 수 있다. 유료 시험 전에 제공자, 모델 접근권, 보관·국외 이전 고지, 비용 한도를 확정한다. 개발 후보는 gpt-image-2.5-flare이며 배포 시 지원 여부를 재검증한다. 실명 대신 합성 이름 10개씩 두 언어와 3개 스타일로 60장을 평가한다. 두 검토자가 합성 이름의 글자 누락·치환·순서를 독립 확인하고 의견이 갈리면 오답으로 센다. 언어별 30장 중 27장 이상 철자 일치, 잘림 0장, 전체 95백분위 응답 90초 이내를 초기 목표로 둔다. 미달 시 AI 공개를 보류하고 기본 두 모드는 유지한다.

## 06 운영과 공개

| 항목 | 제안 |
|---|---|
| 설정 | 공개 변수 VITE_AI_ORIGIN, VITE_AI_ENABLED. 함수 전용 AI_ENABLED, AI_MODEL, OPENAI_API_KEY, HMAC_SECRET, TABLE_URL, CLIENT_DAILY_LIMIT, GLOBAL_DAILY_LIMIT, ALLOWED_ORIGINS. 누락·오류 시 외부 전송 차단 |
| 개인정보 | 입력과 작품은 앱 메모리에만 둔다. 함수·분석·오류 추적에서 본문, 원문, 이미지, 사용자 헤더, 공급자 응답 로깅 금지. 표준 진단에는 상태 코드, 소요 시간, 오류 분류만 남긴다. 플랫폼의 IP 등 기본 로그와 제공자 보관은 별도 점검·고지한다 |
| 보안 | HTTPS, 콘텐츠 보안 정책으로 기본 출처 self, 이미지 blob 허용, connect는 지정 API만 추가, 외부 프레임·플러그인 차단. 운영과 미리보기 설정 분리 |
| M3 배포 | 정적 빌드와 API를 독립 배포한다. 비공개 검증 → API 비활성 배포 → 웹 배포 → 제한된 실제 호출 검증 → AI 활성화. 실패 시 함수 AI_ENABLED부터 끄고 직전 산출물을 재배포한다 |
| 수익화 | 첫 광고 실험은 편집기에서 연결한 별도 출처의 KO/EN 사용법 페이지 하단 한 자리로 제안한다. 에디터에는 광고 SDK가 없다. 승인·지역별 동의·정책 검토 후에만 로드한다. 광고가 없으면 빈 공간도 접는다 |
| 측정 | 기본 분석 비활성. 동의와 집계 정책 확정 뒤 생성·저장 시도 건수만 취합한다. 첫 실험은 광고망 집계와 공급자 청구서로 광고 수익에서 AI·호스팅 변동비를 뺀 값을 비교한다 |

**개발자가 결정할 부분**은 실제 폰트 파일 버전, 경로 최적화, 장식 효과의 길이와 브라우저별 저장 대체 동작이다. **운영자 결정 사항**은 상표·도메인, Azure 구독과 지역, AI 제공자와 허용 예산, 개인정보 처리 고지, 광고 계약이다. 이 결정은 로컬 개발을 막지 않는다.

## 07 확인 자료

2026.12.13 작성 시 참고한 공식 문서다. 가격과 지원 모델은 공개 시점에 다시 확인한다.

- [Azure Static Web Apps API](https://learn.microsoft.com/en-us/azure/static-web-apps/apis) · [플랜](https://learn.microsoft.com/en-us/azure/static-web-apps/plans) · [Functions 실행 시간](https://learn.microsoft.com/en-us/azure/azure-functions/functions-scale)
- [Azure Table 동일 파티션 트랜잭션](https://learn.microsoft.com/en-us/rest/api/storageservices/performing-entity-group-transactions) · [OpenAI 이미지 생성](https://developers.openai.com/api/docs/guides/image-generation/)
- [Google Fonts OFL 원본](https://github.com/google/fonts/tree/main/ofl) · [fontkit](https://github.com/foliojs/fontkit)
