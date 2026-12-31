# opencode-humanize-korean

> **보관 안내:** 이 저장소는 더 이상 유지보수하지 않습니다. OpenCode에서는 [im-not-ai OCX](https://im-not-ai-ocx.illuwa.click)를 사용해 주세요.

[im-not-ai](https://github.com/epoko77-ai/im-not-ai)의 `humanize-korean` 스킬을 OpenCode V2 서버 플러그인으로 옮긴 **비공식 포트**다. 한글 AI 티(번역투·기계적 병렬·관용구·피동 남용 등)를 제거하고 문체와 리듬만 다듬는다.

> Upstream 공식 지원 런타임은 Claude Code, GitHub Copilot CLI, Codex CLI, Gemini CLI다. 이 프로젝트는 upstream 제작자와 무관하며 공식 지원으로 오인해서는 안 된다.

## 요구 사항

- OpenCode V2 (`@opencode/plugin` 2.4.x)
- Python 3.10+ (`python3`). upstream 스크립트는 표준 라이브러리만 쓴다.
- 별도 런타임 다운로드 없음. upstream은 패키지에 vendoring되어 있다.

## Install

npm에 공개된 패키지를 OpenCode CLI로 전역 설치한다.

```bash
opencode plugin add opencode-humanize-korean
```

업데이트를 따라가려면 `@latest`를 붙이고, 버전을 고정하려면 정확한 버전을 지정한다.

```bash
opencode plugin add opencode-humanize-korean@latest
opencode plugin add opencode-humanize-korean@2.4.8-2
```

`python`, `workspace`, `strict` 같은 옵션이 필요하면 CLI 대신 `opencode.jsonc`의 `plugins` 항목에 객체로 등록한다. 프로젝트에만 적용하려면 프로젝트 설정에, 모든 프로젝트에 적용하려면 전역 설정에 넣는다.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "opencode-humanize-korean",
      "options": {
        "python": "python3",
        "workspace": "_workspace",
        "strict": false
      }
    }
  ]
}
```

설치 상태 확인과 업데이트:

```bash
opencode plugin list
opencode plugin update opencode-humanize-korean
```

개발 중에는 로컬 경로를 쓸 수 있다.

```jsonc
{
  "plugins": [{ "package": "./opencode-humanize-korean", "options": {} }]
}
```

## 사용

```text
/humanize-korean <한글 텍스트>
```

옵션은 입력 끝에 붙인다.

```text
/humanize-korean ... --strict
/humanize-korean ... --genre column
/humanize-korean ... --strength 적극
```

- `--strict`: heavy 경로 강제 (진단 → 윤문 → finalize)
- `--genre`: `essay | column | report | blog | abstract`
- `--strength`: `보수 | 기본 | 적극`

경로는 upstream shim의 `route_hint`가 정한다: `light`(1콜), `standard`(2콜), `heavy`(3+콜).

## 도구

| 도구 | 역할 |
|------|------|
| `humanize_prepare` | run 디렉터리 생성, 입력 저장, metrics shim 실행. `run_id`, `route_hint`, 결합 입력 경로 반환 |
| `humanize_restore` | 서법 복원, 주입 쉼표 제거, 어휘 복원 |
| `humanize_gate` | 구조 게이트. exit code, 변경률, 축별 판정 반환. exit 2면 윤문본 채택 금지 |
| `humanize_reassemble` | heavy 청크 재조립 및 문자 수 대사 |
| `humanize_lexical` | 어휘 점검(`hints`) 또는 어휘 복원(`restore`) |

`/humanize-korean`은 `humanize-korean` 스킬을 따르는 메인 에이전트를 깨우고, 메인 에이전트가 `humanize-monolith`, `humanize-diagnostician`, `humanize-finalizer` 서브에이전트를 호출한다.

## 작업 공간

run 디렉터리는 `<project>/<workspace>/YYYY-MM-DD-NNN-TAG/` 형식이다.

- `TAG`: 4자리 hex 세션 구분자
- `NNN`: 같은 날짜의 시퀀스
- `mkdir` exclusive로 만들어 동시 세션이 같은 디렉터리를 덮어쓰지 않는다.
- `run_id`는 `^[A-Za-z0-9._-]+$`만 허용한다.

주요 산출물: `01_input.txt`, `00_metrics.json`, `01_input_with_metrics.txt`, `02_diagnosis.md`, `final.md`, `09_finalize.json`, `chunk_manifest.json`, `03_reassembled.md`.

## 옵션

| 옵션 | 기본값 | 설명 |
|------|--------|------|
| `python` | `python3` | 파이썬 실행 파일 |
| `workspace` | `_workspace` | run 디렉터리 루트. 상대 경로는 프로젝트 디렉터리 기준 |
| `model` | 상속 | 서브에이전트 모델 (`provider/model`) |
| `strict` | `false` | 모든 명령을 heavy 경로로 강제 |

## 개발

```bash
npm install
npm test                 # node:test 단위·통합 테스트
npm run typecheck        # tsc --noEmit
npm run verify:upstream  # vendored manifest + 버전 메타데이터 검증
npm run pack:check       # npm pack --dry-run
```

upstream 갱신은 동기화 스크립트로만 한다.

```bash
./scripts/update-upstream.sh <commit>
```

그다음 `package.json`의 `humanizeUpstream.version`/`commit`을 갱신하고 `verify:upstream`을 실행한다.

## 패키지 구조

```text
src/                  OpenCode 플러그인 (등록, 어댑터, 도구 래퍼)
upstream/             vendored im-not-ai (직접 수정 금지)
scripts/              update-upstream.sh, verify-upstream.sh
tests/                단위·통합 테스트
```

## 라이선스

MIT. upstream 저작권 고지는 `LICENSE`와 `upstream/LICENSE`에, 포트 변경 내역은 `NOTICE`에 있다.
