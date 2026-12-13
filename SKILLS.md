# INKY 개발 도구

[작업 지침](AGENTS.md)을 Codex와 Claude Code가 공유한다. Claude Code는 [CLAUDE.md](CLAUDE.md)에서 지침을 불러온다. 작업 전에 [결정 기록](docs/decisions.md)과 해당 문서를 읽는다.

| 작업 | 기본 절차 |
| --- | --- |
| 새 기능 및 변경 기획 | [grill-me](.agents/skills/grill-me/SKILL.md)가 [grilling](.agents/skills/grilling/SKILL.md)을 사용한다. 확인 가능한 사실은 먼저 조사하고 합의한 사항은 다시 묻지 않는다. 결정할 질문에 추천안과 이유를 붙인다. |
| 범위가 정해진 구현과 수정 | 바로 진행한다. 새 기획에 gstack과 Superpowers를 추가하는 경우는 사용자가 요청했을 때다. |
| 화면 설계와 구현 | [inky-design](.claude/skills/inky-design/SKILL.md)을 읽고 확정 시안을 유지한다. 새 시각 방향을 탐색할 때 [frontend-design](.agents/skills/frontend-design/SKILL.md)을 참고한다. |
| 계획·구현 검증 | 요청에 따라 Superpowers 플러그인의 계획, 테스트, 디버깅, 완료 전 검증 절차를 활용한다. |
| 검토와 품질 확인 | gstack Core의 review, QA 등을 선택한다. 브라우저가 필요한 작업은 해당 환경을 먼저 확인한다. |
| 한국어 문구 | humanize-korean으로 사용자에게 보이는 문구를 다듬는다. 실제 이름이나 작품은 입력하지 않는다. |
| 모바일 미리보기 | [inky-preview](.agents/skills/inky-preview/SKILL.md)로 테스트용 웹 ZIP을 생성하고 검증한다. |
| 커밋·PR | [GitHub 규칙](GITHUB.md)에 따라 작은 단위로 검증하고 커밋·푸시한다. [Copilot](.github/copilot-instructions.md)과 [CodeRabbit](.coderabbit.yaml)은 각각 앱 접근 권한이 필요하다. |

## 새 환경에서 로컬 스킬 복원

기획·디자인 스킬과 라이선스는 Git에 포함된다. 아래 두 도구는 프로젝트 단위로 설치하고 Git에서 제외한다. Superpowers는 Codex 플러그인으로 별도 제공된다.

### gstack Core 1.109.2.0

Git과 Bun을 준비하고 저장소 루트에서 실행한다. 이 구성은 gstack용 Chromium을 설치하지 않는다. 프로젝트 브라우저 검사에는 [Playwright 설정](README.md#검증)을 사용한다.

```sh
git clone https://github.com/garrytan/gstack.git .agents/skills/gstack &&
  git -C .agents/skills/gstack checkout --detach 70deca5ff5929ec98c04794db74eb90eb9566621 &&
  .agents/skills/gstack/setup --host codex --pack core --no-browser --no-harness-auto --yes
.agents/skills/gstack/setup --status
```

### humanize-korean

```sh
(
  set -e
  src=$(mktemp -d)
  git clone --filter=blob:none https://github.com/epoko77-ai/im-not-ai.git "$src"
  git -C "$src" checkout --detach 06e8c3d63007343b04bc2640420b551dce3d27c0
  CODEX_HOME="$PWD/.agents" bash "$src/install.sh" --codex-only --copy
)
```
