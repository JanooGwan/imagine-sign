# 현재 기술 구성

- [공용 코드](../shared/src)에서 이름을 정규화하고 타입을 정의한다.
- [React 편집기](../web/src/studio)는 언어, 입력과 탐색 상태를 관리한다. [생성 코드](../web/src/ink)는 로컬 글꼴에서 획을 만들고 PNG·SVG로 내보낸다.
- Vite가 만든 `web/dist`를 정적 호스팅하거나 [Nginx 컨테이너](../Dockerfile)로 실행한다. 컨테이너에는 웹 산출물과 서버 설정만 포함한다. M1에는 애플리케이션 서버와 데이터베이스가 없다.
- [기술 설계](superpowers/specs/2026-12-13-inky-design.md)의 AI API와 비용 제어는 후속 제안이다. 운영 인프라를 선택하기 전에 [결정 기록](decisions.md)을 확인한다.
