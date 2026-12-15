# imagine-sign · SignPen

이름을 입력하고 **만들기** 또는 Enter를 누르면 필기체와 디자인 싸인을 각각 세 장씩 비교할 수 있습니다. 화살표, 방향키 또는 스와이프로 넘기고 **저장하기**에서 투명 PNG(긴 변 2048px)나 윤곽선 SVG를 선택하세요. 다운로드가 차단되면 **이미지 열기**를 사용하세요.

## 로컬 실행

Node.js 22 LTS 최신 패치와 npm을 사용합니다. 저장소 루트에서 실행하세요.

```sh
npm ci
npm run dev -w web
```

Vite가 표시한 주소에서 열면 브라우저 언어를 따릅니다. 한국어는 `/ko/`, 영어는 `/en/`으로 직접 열 수 있습니다.

```sh
npm run build -w web
npm run preview -w web
```

## 선택형 AI 생성

운영 VM에서는 [AI 설정](deploy/azure-vm.md#ai-설정)을 따르세요. 로컬에서 시험하려면 Go 1.26과 빌드된 웹 파일이 필요합니다. 루트에 `.env`가 없을 때만 [예시](.env.example)를 복사하고 `OPENAI_API_KEY`를 설정하세요. `OPENAI_IMAGE_MODEL`을 생략하거나 비우면 `gpt-image-2.6-flare`를 사용합니다. `gpt-image-2.6-sunburst` 등 지원 모델을 지정하면 다음 요청부터 반영됩니다. Vite와 정적 배포는 기본 생성만 지원합니다.

```sh
npm run build -w web
(cd api && go run .)
```

[로컬 편집기](http://localhost:8787/ko/)에서 AI 탭을 열고 스타일을 선택하세요. **AI로 만들기**를 누르면 유료 API를 호출합니다. 생성 결과는 투명 PNG로 저장할 수 있습니다. AI는 이름을 흘려 쓸 때 남는 획을 연결해 싸인을 만듭니다. 글자가 생략되거나 다르게 보일 수 있습니다. 이름 전체가 읽히는 결과를 원하면 필기체를 선택하세요.

## 검증

```sh
npm run typecheck
npm test
(cd api && go test ./...)
npx playwright install --with-deps chromium webkit
npx playwright test tests/editor.spec.ts
```

브라우저 검사는 Vite를 5197 포트에서 시작합니다. 첫 화면 이미지 비교는 Linux Chromium에서 실행합니다.

## 입력과 개인정보

한글 완성형과 영문 대소문자를 섞어 쓸 수 있습니다. 공백, 하이픈, 작은따옴표는 글자 사이에 하나씩 허용합니다. 앞뒤 공백을 지우고 연속 공백을 하나로 줄인 뒤 구분자를 포함해 1~24자여야 합니다.

필기체와 디자인은 브라우저에서 처리합니다. AI 탭을 열면 무작위 브라우저 ID로 잔여 횟수를 조회합니다. AI 생성을 확인하면 SignPen 서버가 이름과 스타일을 받습니다. 기본 방식에서 서버는 OpenAI에 초성이나 이니셜, 글자의 획을 설명한 문구와 스타일을 보냅니다. 이 단서로 이름을 짐작할 수 있습니다. SignPen은 이름과 작품을 저장하지 않습니다. 새로고침하면 사라지므로 필요한 작품을 먼저 저장하세요. 글꼴은 [로컬 파일 목록](web/public/fonts/manifest.json)에서 확인할 수 있으며 각 글꼴 폴더에 라이선스가 있습니다.

### 한글 밑그림 실험

AI 탭에서 공백 없는 한글 1~4자를 입력하고 스타일 선택 창에서 **한글 밑그림으로 획 살리기**를 켭니다. 매번 직접 선택해야 합니다. 최종 확인 시 서버가 그린 밑그림 PNG와 스타일 지시를 OpenAI에 보냅니다. **이미지에서 이름을 읽을 수 있습니다.** 사용자가 파일을 올리는 기능은 없습니다.

기존 `OPENAI_IMAGE_MODEL`을 사용하며 키에 이미지 편집 요청 권한이 필요합니다. 입력 이미지에 대한 비용이 추가될 수 있습니다. 생성 시도는 1회로 계산합니다. 보정한 그림이 밑그림과 크게 다르면 원래 밑그림을 표시하고 그 사실을 안내합니다. 자동 재시도는 없습니다. 획 검사로 철자나 미적 품질을 보장할 수는 없습니다.

## GitHub와 배포

[작업 규칙](GITHUB.md)에 따라 커밋하고 PR을 만든다. [CI](.github/workflows/ci.yml)는 `main` 대상 PR과 `main` 푸시에서 Node.js 24로 타입, 단위 테스트, 빌드, Chromium·WebKit 동작과 컨테이너 기동을 검사한다.

- PR에서는 배포 권한을 사용하지 않는다. `main` 푸시가 검증을 통과하면 같은 이미지를 `ghcr.io/janoogwan/imagine-sign:<전체 커밋 SHA>`로 게시한다. 게시 작업에서만 GitHub가 발급한 임시 토큰에 패키지 쓰기를 허용한다.
- [Render Blueprint](render.yaml)를 별도로 연결하면 `main` 검사가 통과했을 때 정적 사이트를 자동 배포한다. 데이터베이스나 별도 API 서버는 필요하지 않다.
- Azure VM에서 [공용 Caddy 전환](deploy/shared-caddy.md) 후 [서버 자동 배포·모니터링·복구](deploy/azure-vm.md)를 설치한다. 아래 예시는 로컬 확인용이다.

```sh
npm ci
npm run build -w web
docker build -t inky:ci .
bash deploy/check-image.sh
docker run --rm -p 127.0.0.1:3100:8080 inky:ci
```

컨테이너는 `/health`에서 `ok`를 반환한다. 최종 이미지에는 정적 파일과 Go 서버를 포함한다. 키는 이미지에 넣지 않는다.

## 개발 방식

[제품 문서](docs/product.md)와 [결정 기록](docs/decisions.md)에서 구현 범위와 미정 사항을 확인한다. [Codex·Claude Code 지침](AGENTS.md)과 [스킬 목록 및 설치 방법](SKILLS.md)을 공유한다. 새 기획은 `grill-me`로 시작하고 이미 정한 구현은 바로 진행한다. [개인정보 점검](docs/privacy-review.md)은 외부 연동과 배포 전에 확인한다.

## 테스트 배포와 상태 확인

- [모바일 웹 미리보기](docs/mobile-preview.md)는 Chromium과 WebKit 검사 후 커밋별 ZIP을 만든다. main은 수동 실행한다.
- [상태 확인](.github/workflows/uptime.yml)은 매시 7분, 22분, 37분, 52분에 Meetly와 SignPen을 검사한다. INKY_PUBLIC_URL 변수로 SignPen HTTPS 주소를 바꾸거나 INKY_UPTIME_ENABLED를 false로 설정해 예약 검사를 끌 수 있다.
