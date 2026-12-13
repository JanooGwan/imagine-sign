# 모바일 웹 테스트

[워크플로](../.github/workflows/mobile-preview.yml)는 main 이외 브랜치에서 웹 관련 경로를 변경할 때 실행한다. main 병합 뒤에는 수동으로 실행한다. Chromium과 WebKit에서 브라우저 검사를 통과한 웹 빌드를 30일간 보관한다. Android와 iOS 네이티브 앱은 현재 제품 범위에 없다.

## 실행과 복구

GitHub CLI에서 대상 커밋의 실행과 결과를 먼저 확인한다. 원격 저장소에 워크플로가 올라가고 Actions 실행 권한이 있어야 한다.

```sh
gh run list --workflow mobile-preview.yml --branch main --json databaseId,headSha,status,conclusion,url
# 필요한 경우에만 새 실행을 요청한다.
gh workflow run mobile-preview.yml --ref main
```

목록에서 원하는 SHA의 실행 번호를 확인한 뒤 아래의 RUN_ID에 넣는다. 이전 실행도 같은 방법으로 받는다.

```sh
gh run view "$RUN_ID" --json headSha,conclusion,url
gh run download "$RUN_ID" -n signpen-mobile-preview -D "preview-$RUN_ID"
cd "preview-$RUN_ID"
sha256sum -c SHA256SUMS
unzip -tq signpen-web-*.zip
```

## 로컬에서 확인

빌드 후 `bash deploy/package-preview.sh`를 실행하면 저장소 루트의 새 `preview/` 폴더에 ZIP과 SHA-256 검사 파일이 생긴다. 기존 폴더가 있으면 이름을 바꿔 보관한다. 커밋에 대응하는 산출물이 필요하면 깨끗한 체크아웃을 사용한다.

ZIP을 빈 폴더에 풀고 그 폴더에서 `python3 -m http.server 4173 --bind 127.0.0.1`을 실행한다. 브라우저에서 `http://127.0.0.1:4173/ko/`와 `/en/`을 열어 좁은 화면, 스와이프, 뒤로 가기, 다운로드를 확인한다. 실기기에서는 접근이 허용된 테스트 서버를 사용한다.
