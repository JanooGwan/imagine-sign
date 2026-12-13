# INKY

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

## 검증

```sh
npm run typecheck
npm test
npx playwright install --with-deps chromium webkit
npx playwright test tests/editor.spec.ts
```

브라우저 검사는 Vite를 5197 포트에서 시작합니다. 첫 화면 이미지 비교는 Linux Chromium에서 실행합니다.

## 입력과 개인정보

한글 완성형과 영문 대소문자를 섞어 쓸 수 있습니다. 공백, 하이픈, 작은따옴표는 글자 사이에 하나씩 허용합니다. 앞뒤 공백을 지우고 연속 공백을 하나로 줄인 뒤 구분자를 포함해 1~24자여야 합니다.

M1에서는 AI와 광고를 제공하지 않습니다. 이름과 작품은 브라우저 메모리에서 처리하며 서버로 전송하거나 사이트에 영구 저장하지 않습니다. 새로고침하면 사라지므로 필요한 작품을 먼저 저장하세요. 글꼴은 [로컬 파일 목록](web/public/fonts/manifest.json)에서 확인할 수 있으며 각 글꼴 폴더에 라이선스가 있습니다.
