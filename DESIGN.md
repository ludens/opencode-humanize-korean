# OpenCode Humanize Korean Plugin 설계 문서

- 상태: 초안
- 날짜: 2026-12-06
- 대상: OpenCode V2 서버 플러그인
- Upstream: [epoko77-ai/im-not-ai](https://github.com/epoko77-ai/im-not-ai) (MIT, v2.4.8 기준)

## 1. 목적

`humanize-korean` 스킬과 전체 윤문 파이프라인(light, standard, heavy)을 OpenCode 안에서 실행한다.

OpenCode 사용자는 별도 CLI 전환 없이 `/humanize-korean` 명령 하나로 한글 AI 티 제거를 돌릴 수 있어야 한다.

## 2. 배경

- `im-not-ai`의 공식 지원 런타임은 Claude Code, GitHub Copilot CLI, Codex CLI, Gemini CLI다.
- OpenCode는 공식 지원 대상이 아니다. 공식 README에는 커뮤니티 제작 OpenCode Web UI 포트(`im-not-ai-ocx`)만 안내된다.
- 2026-12-06 기준 npm과 GitHub에서 OpenCode **플러그인** 형태의 포트는 확인되지 않았다.
- upstream은 MIT 라이선스다. 재배포와 수정이 가능하다. LICENSE와 출처 표기는 유지해야 한다.
- 현재 이 프로젝트에 설치된 스킬은 `SKILL.md`와 `references/`만 있다. `scripts/`와 `agents/`가 없어 전체 파이프라인을 바로 실행할 수 없다.

## 3. 범위

### 포함

- OpenCode 서브에이전트 3종 등록
  - `humanize-monolith`
  - `humanize-diagnostician`
  - `humanize-finalizer`
- `humanize-korean` 스킬 등록
- `/humanize-korean` 커맨드
- 결정적 스크립트 실행 도구
- upstream 고정 버전 vendoring
- npm 배포 패키지 구조

### 제외

- upstream 분류 체계(taxonomy)와 룰북 재작성
- OpenCode Web UI
- 모델 자체의 학습이나 파인튜닝
- upstream 저장소에 대한 PR 강제
- 윤문 품질의 자동 A/B 평가

## 4. 핵심 설계 결정

### 4.1 Submodule 대신 Vendoring

Upstream 파일을 `upstream/`에 복사해 커밋한다.

이유:

- npm tarball은 publish 시점의 작업 트리를 담는다. submodule은 체크아웃되지 않으면 빈 디렉터리로 들어간다.
- 소비자는 `git submodule update`를 모른다. `npm install` 한 번으로 끝나야 한다.
- CI에서 submodule 초기화 단계가 하나 더 늘면 배포 파이프라인의 실패 지점이 늘어난다.

Upstream 커밋은 `upstream/UPSTREAM_COMMIT`에 기록한다. 갱신은 동기화 스크립트로만 한다.

### 4.2 오케스트레이션은 플러그인 코드가 아니라 프롬프트에 둔다

`route_hint` 판정, 진단, 윤문, finalize, 청킹 결정은 `SKILL.md`를 따르는 LLM 흐름이다.

플러그인은 다음만 담당한다.

- 에이전트·스킬·커맨드 등록
- 파이썬 스크립트 실행
- 경로와 환경변수 주입
- 입력 검증

이 경계를 넘으면 upstream과 동작이 갈라지고 유지보수 비용이 커진다.

### 4.3 Upstream 프롬프트는 얇게 어댑트한다

Upstream 에이전트 프롬프트는 Claude Code 도구 이름(`Agent`, `Bash`, `Read`, `Write`)을 전제로 한다.

원문을 재작성하지 않는다. 대신 다음을 한다.

- 프롬프트 앞에 OpenCode 도구 매핑 표를 붙인다.
- `${CLAUDE_SKILL_DIR}` 같은 경로 변수를 실제 설치 경로로 치환한다.
- 스크립트 직접 실행 지시는 `humanize_*` 도구 호출로 바꾸는 어댑터 문단을 추가한다.

Upstream 본문은 최대한 그대로 보존한다. 차이는 `upstream/` 밖의 어댑터 코드에만 둔다.

## 5. 아키텍처

```
사용자
  |
  v
/humanize-korean 커맨드
  |
  v
메인 에이전트 (SKILL.md 절차를 따름)
  |
  +--> humanize_prepare 도구 --> prepare_monolith_input.py
  |        |
  |        v
  |    route_hint (light | standard | heavy)
  |
  +--> humanize-monolith 서브에이전트
  +--> humanize-diagnostician 서브에이전트
  +--> humanize-finalizer 서브에이전트
  |
  +--> humanize_restore 도구 --> restore_modality.py, strip_injected_commas.py, lexical_layer.py
  +--> humanize_gate 도구 ----> verify_gates.py
  +--> humanize_reassemble 도구 --> reassemble_chunks.py (heavy)
```

### 5.1 OpenCode Plugin API 사용 지점

OpenCode V2 서버 플러그인은 다음 transform을 제공한다.

| API | 용도 |
|-----|------|
| `ctx.agent.transform` | 서브에이전트 3종 등록 |
| `ctx.skill.transform` | `humanize-korean` 스킬 등록 |
| `ctx.command.transform` | `/humanize-korean` 커맨드 등록 |
| `ctx.tool.transform` | `humanize_*` 도구 등록 |

### 5.2 패키지 구조

```
opencode-humanize-korean/
  package.json
  README.md
  LICENSE
  NOTICE
  src/
    index.ts              # Plugin.define, setup
    paths.ts              # 패키지 기준 경로 해석
    agents.ts             # 에이전트 등록 + 프롬프트 어댑터
    commands.ts           # /humanize-korean
    tools/
      prepare.ts
      restore.ts
      gate.ts
      reassemble.ts
      lexical.ts
    python.ts             # execFile 래퍼, 에러 정규화
    workspace.ts          # run_id 생성·검증
  upstream/
    UPSTREAM_COMMIT
    MANIFEST.sha256
    LICENSE
    skills/humanize-korean/
      SKILL.md
      references/
    agents/
      humanize-monolith.md
      humanize-diagnostician.md
      humanize-finalizer.md
    scripts/
      prepare_monolith_input.py
      verify_gates.py
      restore_modality.py
      strip_injected_commas.py
      reassemble_chunks.py
      lexical_layer.py
  scripts/
    update-upstream.sh
    verify-upstream.sh
```

`upstream/`는 동기화 스크립트가 만든다. 직접 수정하지 않는다.

## 6. 구성 요소 상세

### 6.1 경로 해석

플러그인은 사용자 프로젝트의 `node_modules`에서 로드될 수 있다. `process.cwd()`를 패키지 루트로 쓰면 안 된다.

```ts
import { fileURLToPath } from "node:url"

export const packageRoot = fileURLToPath(new URL("..", import.meta.url))
export const upstreamRoot = fileURLToPath(new URL("../upstream/", import.meta.url))
```

작업 공간(`_workspace`)은 upstream 동작과 맞추기 위해 기본값을 사용자 프로젝트의 cwd로 둔다. 설정으로 바꿀 수 있다.

### 6.2 에이전트 등록

```ts
await ctx.agent.transform((editor) => {
  for (const spec of agentSpecs) {
    editor.update(spec.id, (agent) => {
      agent.mode = "subagent"
      agent.description = spec.description
      agent.system = adaptAgentPrompt(readFileSync(spec.path, "utf8"))
    })
  }
})
```

- `description`은 라우팅에 쓰이므로 짧고 구체적으로 쓴다.
- 모델은 기본적으로 상속한다. 설정에서 `model`을 지정할 수 있게 한다.
- `humanize-diagnostician`과 `humanize-finalizer`는 heavy 경로에서만 호출된다.

### 6.3 스킬 등록

```ts
await ctx.skill.transform((editor) => {
  editor.add({
    id: Skill.ID.make("humanize-korean"),
    name: Skill.Name.make("humanize-korean"),
    description: "한글 AI 티를 제거하고 문체·리듬만 자연스럽게 윤문한다",
    path: Skill.Info.fields.path.make(join(upstreamSkillDir, "SKILL.md")),
    content: adaptedSkillContent,
  })
})
```

`adaptedSkillContent`는 upstream `SKILL.md`에 다음을 적용한 값이다.

- 경로 변수 치환
- OpenCode 도구 매핑 안내 추가
- `_workspace` 기준 안내

### 6.4 커맨드

```ts
await ctx.command.transform((editor) => {
  editor.add({
    name: "humanize-korean",
    description: "한글 AI 티 제거 (light/standard/heavy)",
    execute: async ({ sessionID, prompt, delivery }) => {
      await ctx.session.prompt({
        sessionID,
        delivery,
        text: buildHumanizePrompt(prompt.text),
      })
    },
  })
})
```

`buildHumanizePrompt`는 사용자 입력과 실행 옵션(장르, 강도, `--strict`)을 담는다. 스킬 본문 전문을 매번 넣지 않고, 스킬을 따르라는 지시와 입력만 넣는다.

### 6.5 도구

모든 도구는 `execFile`을 쓴다. 셸 문자열을 만들지 않는다.

```ts
execFile(python, [script, "--run-dir", runDir, "--genre", genre], {
  cwd: projectDir,
  env: { ...process.env, CLAUDE_SKILL_DIR: upstreamSkillDir },
  signal,
})
```

#### `humanize_prepare`

- 입력: `text`, `genre?`, `diagnosis?`, `chunk?`, `run_id?`
- 동작: run 디렉터리 생성, `01_input.txt` 저장, `prepare_monolith_input.py` 실행
- 출력: `run_id`, `route_hint`, `00_metrics.json` 요약, `01_input_with_metrics.txt` 경로

#### `humanize_restore`

- 입력: `run_id`
- 동작: `restore_modality.py`, `strip_injected_commas.py`, 필요 시 `lexical_layer.py restore`
- 출력: 복원 건수와 보류 건수

#### `humanize_gate`

- 입력: `run_id`, `genre?`
- 동작: `verify_gates.py --before ... --after ... --genre ...`
- 출력: exit code, 변경률, 등급, 축별 판정
- exit 2면 윤문본 채택 금지를 명시한다.

#### `humanize_reassemble`

- 입력: `run_id`
- 동작: `reassemble_chunks.py --run-dir ...`
- 출력: `03_reassembled.md` 경로와 문자 수 대사

#### `humanize_lexical`

- 입력: `run_id`, `mode` (`hints` | `restore`)
- 동작: `lexical_layer.py` 실행
- 출력: 어휘 점검 항목 또는 복원 결과

### 6.6 Run ID와 작업 공간

형식: `YYYY-MM-DD-NNN-TAG`

- `TAG`: 4자리 hex. 세션 구분자.
- `NNN`: 같은 날짜의 시퀀스. `_workspace/YYYY-MM-DD-*/01_input.txt`를 Glob해 최댓값 + 1.
- 디렉터리 생성은 `mkdir` exclusive로 한다. 경쟁 상태에서 덮어쓰지 않는다.
- `run_id`는 `^[A-Za-z0-9._-]+$`만 허용한다. 경로 탈출을 막는다.

## 7. Upstream 동기화

### 7.1 갱신 절차

`scripts/update-upstream.sh <commit>`:

1. 임시 디렉터리에 upstream을 clone한다.
2. 지정 커밋을 checkout한다.
3. 다음 경로만 복사한다.
   - `LICENSE`
   - `skills/humanize-korean/`
   - `agents/humanize-monolith.md`
   - `agents/humanize-diagnostician.md`
   - `agents/humanize-finalizer.md`
   - `scripts/` 중 런타임 스크립트와 의존 모듈
4. `UPSTREAM_COMMIT`을 기록한다.
5. `MANIFEST.sha256`을 생성한다.

### 7.2 검증

`scripts/verify-upstream.sh`:

- `UPSTREAM_COMMIT` 형식 확인
- `MANIFEST.sha256` 대조
- `SKILL.md`의 버전과 `package.json`의 `humanizeUpstream` 필드 일치 확인

CI에서는 다음도 실행한다.

```bash
npm pack --dry-run
```

`upstream/`, `NOTICE`, `LICENSE`가 tarball에 포함되는지 확인한다.

## 8. 버전 정책

- 패키지 버전: `<upstream>-<port revision>`. 예: `2.4.8-1`.
- `package.json`에 upstream 메타데이터를 기록한다.

```jsonc
{
  "name": "opencode-humanize-korean",
  "version": "2.4.8-1",
  "humanizeUpstream": {
    "repo": "epoko77-ai/im-not-ai",
    "version": "2.4.8",
    "commit": "<sha>"
  }
}
```

## 9. 라이선스와 출처

- Upstream은 MIT다. `LICENSE`를 포함한다.
- `NOTICE`에 원본 저장소, 커밋, 포트 이름, 변경 사항을 적는다.
- README에 "비공식 OpenCode 포트"임을 명시한다.
- Upstream 상표나 공식 지원으로 오인될 표기는 쓰지 않는다.

## 10. 설정

`opencode.jsonc`의 plugin options로 받는다.

```jsonc
{
  "plugins": [
    {
      "package": "opencode-humanize-korean",
      "options": {
        "python": "python3",
        "workspace": "_workspace",
        "model": "opencode-go/subq-savant-1.4-free",
        "strict": false
      }
    }
  ]
}
```

| 옵션 | 기본값 | 설명 |
|------|--------|------|
| `python` | `python3` | 파이썬 실행 파일 |
| `workspace` | `_workspace` | run 디렉터리 루트. 프로젝트 cwd 기준 |
| `model` | 상속 | 서브에이전트 모델. 비우면 부모 세션 모델 |
| `strict` | `false` | heavy 경로 강제 |

## 11. 에러 처리

- `python3` 없음: 플러그인 로드는 계속한다. 도구 호출 시 "python3를 찾을 수 없다"는 명확한 오류를 반환한다.
- 스크립트 실패: exit code, stderr 마지막 20줄, 실행 인자를 반환한다. 시크릿은 포함하지 않는다.
- upstream 파일 누락: setup에서 경고하고, 해당 도구만 비활성화한다.
- 게이트 exit 2: 윤문본 채택 금지와 롤백 필요성을 결과에 명시한다.
- run_id 충돌: 새 TAG로 재시도한다.

## 12. 보안

- 런타임에 upstream을 네트워크에서 내려받지 않는다.
- `postinstall` 다운로드를 쓰지 않는다.
- Vendored commit을 고정한다.
- 모든 외부 입력(run_id, genre, 경로)을 검증한다.
- `execFile`만 사용한다. 셸 보간을 피한다.
- 도구는 upstream 스크립트가 허용한 경로 안에서만 파일을 쓴다.
- 사용자 작업 공간에 생성한 파일 목록을 도구 결과에 남긴다.

## 13. 테스트

### 단위

- run_id 생성·검증
- 경로 해석 (개발 트리, npm 설치 트리)
- 프롬프트 어댑터의 경로 치환
- genre allowlist

### 통합

- 샘플 한글 글에 `humanize_prepare` 실행, `00_metrics.json`과 `route_hint` 생성 확인
- `humanize_gate` exit 0/1/2 분기 확인
- `humanize_restore` 재실행 멱등성 확인
- heavy 샘플에서 chunk manifest와 reassemble 문자 수 대사

### 패키징

- `npm pack --dry-run`에 `upstream/`, `LICENSE`, `NOTICE` 포함
- `.git`, `_workspace`, 테스트 산출물 제외
- 설치본에서 `import.meta.url` 기준 경로가 맞는지 확인

### OpenCode 스모크

1. 샘플 프로젝트에서 플러그인 로드
2. `/humanize-korean` 실행
3. `_workspace/.../final.md` 생성 확인
4. 게이트 결과 확인

## 14. 마일스톤

### M0: 골격

- `package.json`, `src/index.ts`
- 에이전트 3종 등록
- `/humanize-korean` 커맨드
- upstream 수동 배치

### M1: Light/Standard

- `humanize_prepare`, `humanize_gate`
- vendoring 스크립트
- 샘플 스모크 테스트

### M2: Heavy

- `humanize_reassemble`
- `humanize_restore`, `humanize_lexical`
- chunk 경로 검증
- finalize 서브에이전트 연결

### M3: 배포

- `npm pack` 검증
- `NOTICE`, README
- 버전 정책 확정
- 공개 또는 개인 배포

## 15. 대안 검토

| 대안 | 결정 | 이유 |
|------|------|------|
| git submodule | 거부 | npm 배포 시 체크아웃 의존, CI 복잡도 |
| 런타임 git clone | 거부 | 오프라인·공급망·재현성 문제 |
| Claude Code/Codex에서 실행 | 부분 채택 | 전체 파이프라인을 가장 빨리 쓰는 방법. OpenCode 통합이 필요 없을 때 |
| OpenCode Web UI 포트 사용 | 거부 | 에이전트 세션 통합이 아님 |
| 플러그인이 파이프라인 전체를 코드로 오케스트레이션 | 거부 | upstream 판단 흐름을 복제하게 됨 |
| 얇은 어댑터 플러그인 | 채택 | upstream 변경 비용이 가장 낮음 |

## 16. 열린 질문

- 서브에이전트 모델을 상속할지, upstream 권장처럼 고정할지.
- `_workspace`를 프로젝트 루트에 둘지, 세션 저장소에 둘지.
- heavy 청킹을 OpenCode 서브에이전트 병렬 호출로 돌릴지, 순차로 돌릴지.
- Upstream `scripts/`의 전체 런타임 의존성을 어디까지 vendoring할지.
- Agent 프롬프트의 도구 이름 어댑터를 어느 수준까지 손볼지.
- 공개 npm 배포 여부와 패키지 이름.

## 17. 완료 기준

- [ ] OpenCode에서 `/humanize-korean`으로 light 경로가 끝까지 실행된다.
- [ ] `--strict`로 heavy 경로가 실행되고 `final.md`가 생성된다.
- [ ] 게이트 결과가 사용자에게 exit code와 함께 표시된다.
- [ ] `npm pack --dry-run`에 upstream과 라이선스 파일이 포함된다.
- [ ] 기존 OpenCode 플러그인과 중복되지 않는다.
- [ ] Upstream 커밋과 버전이 메타데이터로 추적된다.
