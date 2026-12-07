# Upstream 동기화 및 npm 배포 워크플로 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** upstream `humanize-korean` 변경을 매일 PR로 올리고, `v*` 태그 푸시로 npm에 배포한다.

**Architecture:** 동기화 워크플로는 upstream HEAD를 기존 commit과 비교해 다를 때만 `scripts/update-upstream.sh`를 실행한다. 메타데이터 스크립트가 `package.json`·`package-lock.json`·`NOTICE`를 맞춘 뒤 전체 검증을 돌리고 고정 브랜치 PR을 생성·갱신한다. 배포 워크플로는 태그와 package version이 일치할 때만 OIDC Trusted Publishing으로 `npm publish --tag latest`를 실행한다.

**Tech Stack:** GitHub Actions, Node.js 24, npm, TypeScript (Node native type stripping), Bash.

**Spec:** `docs/superpowers/specs/2026-12-07-upstream-sync-and-publish-design.md`

## Global Constraints

- CI Node version: `24`. 로컬 테스트도 Node 24 기준이다.
- `upstream/`은 손으로 편집하지 않는다. 갱신은 `./scripts/update-upstream.sh <commit>`만 사용한다.
- 배포 인증은 OIDC Trusted Publishing이다. `NPM_TOKEN`을 추가하지 않는다.
- Action은 first-party만 사용하고 최신 메이저 버전을 쓴다: `actions/checkout@v7`, `actions/setup-node@v7`.
- 버전 형식은 `<upstream>-<port revision>`이다. 현재 `2.4.8-1`은 semver prerelease이므로 배포 시 `--tag latest`가 필수다.
- Trusted Publishing에 필요한 repository URL은 정확히 `git+https://github.com/ludens/opencode-humanize-korean.git`이다.
- 검증 명령: `npm test`, `npm run typecheck`, `npm run verify:upstream`, `npm run pack:check`.

## Review Focus

- upstream version은 같고 commit만 바뀐 경우 port revision이 증가해야 한다. `-1`로 되돌리면 이미 배포된 version과 충돌한다. (Task 1 test)
- `NOTICE`에 Version/Commit 줄이 없을 때 조용히 넘어가면 출처 표기가 틀어진다. 실패해야 한다. (Task 1 test)
- 태그와 `package.json` version이 다르면 배포를 중단해야 한다. (Task 3 workflow step)
- `GITHUB_TOKEN`으로 만든 PR은 다른 워크플로를 트리거하지 않는다. 동기화 job 안에서 전체 검증을 끝내야 한다. (Task 2)
- upstream이 도달 불가이거나 변경이 없을 때는 PR을 만들지 않아야 한다. (Task 2)

---

### Task 1: 메타데이터 동기화 스크립트와 단위 테스트

**Files:**
- Create: `scripts/sync-upstream-metadata.ts`
- Test: `tests/upstream-metadata.test.ts`

**Interfaces:**
- Consumes: `upstream/skills/humanize-korean/SKILL.md`, `upstream/UPSTREAM_COMMIT`, `package.json`, `package-lock.json`, `NOTICE`.
- Produces:
  - `nextPackageVersion(upstreamVersion: string, currentUpstreamVersion: string, currentPackageVersion: string): string`
  - `replaceNoticeMetadata(notice: string, version: string, commit: string): string`
  - CLI: `node scripts/sync-upstream-metadata.ts`

- [ ] **Step 1: Write the failing test**

```ts
import assert from "node:assert/strict"
import test from "node:test"
import { nextPackageVersion, replaceNoticeMetadata } from "../scripts/sync-upstream-metadata.ts"

test("new upstream version resets the port revision", () => {
  assert.equal(nextPackageVersion("2.4.9", "2.4.8", "2.4.8-3"), "2.4.9-1")
})

test("same upstream version bumps the port revision", () => {
  assert.equal(nextPackageVersion("2.4.8", "2.4.8", "2.4.8-1"), "2.4.8-2")
})

test("package version without a port revision is rejected", () => {
  assert.throws(() => nextPackageVersion("2.4.8", "2.4.8", "2.4.8"), /port revision/)
})

test("NOTICE version and commit lines are replaced", () => {
  const notice = "Upstream\n- Version: 2.4.8\n- Commit: old\n"
  assert.equal(
    replaceNoticeMetadata(notice, "2.4.9", "new"),
    "Upstream\n- Version: 2.4.9\n- Commit: new\n",
  )
})

test("missing NOTICE metadata fails loudly", () => {
  assert.throws(() => replaceNoticeMetadata("- Version: 2.4.8\n", "2.4.9", "new"), /Commit/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/upstream-metadata.test.ts`
Expected: FAIL — `Cannot find module '../scripts/sync-upstream-metadata.ts'`.

- [ ] **Step 3: Implement the pure helpers and CLI**

`nextPackageVersion`: upstream version이 현재 값과 다르면 `` `${upstreamVersion}-1` ``. 같으면 `currentPackageVersion`을 `/^\d+\.\d+\.\d+-(\d+)$/`로 검사하고 `Number(match[1]) + 1`을 붙인다. 불일치 시 `port revision`을 포함한 오류를 던진다.

`replaceNoticeMetadata`: `- Version: ...`와 `- Commit: ...` 줄을 각각 교체하고, 둘 중 하나라도 원문에 없으면 해당 이름을 포함한 오류를 던진다.

CLI는 `fileURLToPath(import.meta.url)` 기준 repo root에서 파일을 읽고 다음을 수행한다.

1. `SKILL.md`의 `version:` frontmatter 값과 `UPSTREAM_COMMIT`(40자 hex 검증)을 읽는다.
2. `nextPackageVersion`으로 package version을 계산한다.
3. `package.json`의 `version`, `humanizeUpstream.version`, `humanizeUpstream.commit`을 갱신한다.
4. `package-lock.json`의 root `version`과 `packages[""].version`을 갱신한다.
5. `NOTICE`를 `replaceNoticeMetadata`로 갱신한다.
6. 세 JSON/텍스트 파일을 2-space JSON과 trailing newline으로 저장하고, 새 version/commit을 stdout에 출력한다.

`import.meta.url`이 실행 진입점일 때만 CLI를 실행한다. 테스트 import 시 파일을 쓰면 안 된다.

- [ ] **Step 4: Run tests and typecheck**

Run: `node --test tests/upstream-metadata.test.ts && npm run typecheck`
Expected: PASS 5 tests, typecheck exit 0.

- [ ] **Step 5: Commit**

```bash
git add scripts/sync-upstream-metadata.ts tests/upstream-metadata.test.ts
git commit -m "feat: sync upstream metadata automatically"
```

---

### Task 2: Upstream 동기화 워크플로

**Files:**
- Create: `.github/workflows/upstream-sync.yml`

**Interfaces:**
- Consumes: Task 1의 `scripts/sync-upstream-metadata.ts`, 기존 `scripts/update-upstream.sh`, `scripts/verify-upstream.sh`.
- Produces: `chore/upstream-sync` 브랜치의 PR. 브랜치가 이미 열린 PR을 가지면 force-push 후 본문을 갱신한다.

- [ ] **Step 1: Create the workflow**

정확한 값:

```yaml
name: Upstream sync

on:
  schedule:
    - cron: "0 0 * * *" # 09:00 KST
  workflow_dispatch:

permissions:
  contents: write
  pull-requests: write

concurrency:
  group: upstream-sync
  cancel-in-progress: true

env:
  UPSTREAM_REPO: https://github.com/epoko77-ai/im-not-ai
  SYNC_BRANCH: chore/upstream-sync
```

Job은 `ubuntu-latest` 하나다. 단계 순서:

1. `actions/checkout@v7` (`ref: main`).
2. `actions/setup-node@v7` (`node-version: 24`, `cache: npm`).
3. `npm ci`.
4. upstream commit 감지. `git ls-remote "$UPSTREAM_REPO" HEAD | cut -f1`와 `node -p "require('./package.json').humanizeUpstream.commit"`를 비교한다. 같으면 `changed=false`, 다르면 `changed=true`와 `commit=<sha>`를 `$GITHUB_OUTPUT`에 쓴다.
5. `changed == 'true'`일 때 `./scripts/update-upstream.sh "$UPSTREAM_COMMIT"`. SHA는 `env`로 넘기고 `run` 문자열에 직접 보간하지 않는다.
6. `changed == 'true'`일 때 `node scripts/sync-upstream-metadata.ts`.
7. `changed == 'true'`일 때 순서대로 `npm test`, `npm run typecheck`, `npm run verify:upstream`, `npm run pack:check`.
8. `changed == 'true'`일 때 PR 생성 또는 갱신. `GH_TOKEN: ${{ github.token }}`을 `env`로 준다.

PR 단계의 핵심 로직:

```bash
VERSION="$(node -p "require('./package.json').humanizeUpstream.version")"
COMMIT="$(node -p "require('./package.json').humanizeUpstream.commit")"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git checkout -B "$SYNC_BRANCH"
git add upstream package.json package-lock.json NOTICE
git commit -m "chore: sync upstream humanize-korean $VERSION"
git push --force origin "$SYNC_BRANCH"

PR_NUMBER="$(gh pr list --head "$SYNC_BRANCH" --state open --json number --jq '.[0].number')"
TITLE="chore: sync upstream humanize-korean $VERSION"
BODY="Upstream humanize-korean $VERSION ($COMMIT). Full test, typecheck, upstream verification, and pack check passed in this run."
if [ -n "$PR_NUMBER" ]; then
  gh pr edit "$PR_NUMBER" --title "$TITLE" --body "$BODY"
else
  gh pr create --base main --head "$SYNC_BRANCH" --title "$TITLE" --body "$BODY"
fi
```

- [ ] **Step 2: Validate YAML syntax**

Run: `ruby -e 'require "yaml"; YAML.load_file(".github/workflows/upstream-sync.yml"); puts "yaml ok"'`
Expected: `yaml ok`.

- [ ] **Step 3: Check the no-change path logic locally**

Run the same `ls-remote`/`node -p` comparison in `shell` against the current checkout.
Expected: 둘 다 현재 commit(`e9793d75a584169108906ee5f7332b27898efef4`)이면 변경 없음으로 판정된다. upstream이 이미 앞서 있으면 변경 있음이 정상이다.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/upstream-sync.yml
git commit -m "ci: sync vendored upstream daily via pull request"
```

---

### Task 3: npm 배포 워크플로와 repository 메타데이터

**Files:**
- Modify: `package.json`
- Create: `.github/workflows/publish.yml`

**Interfaces:**
- Consumes: `package.json`의 `version`, `humanizeUpstream`, `repository`.
- Produces: `v*` 태그 푸시 시 npm 배포.

- [ ] **Step 1: Add repository metadata**

`package.json`의 `license` 뒤에 추가:

```json
"repository": {
  "type": "git",
  "url": "git+https://github.com/ludens/opencode-humanize-korean.git"
},
```

- [ ] **Step 2: Create the publish workflow**

```yaml
name: Publish

on:
  push:
    tags:
      - "v*"

permissions:
  contents: read
  id-token: write

concurrency:
  group: publish-${{ github.ref }}
  cancel-in-progress: false
```

Job은 `ubuntu-latest` 하나다. 단계 순서:

1. `actions/checkout@v7`.
2. `actions/setup-node@v7` with `node-version: 24`, `registry-url: https://registry.npmjs.org`, `package-manager-cache: false`.
3. `npm ci`.
4. 태그 검사:
   ```bash
   TAG="${GITHUB_REF_NAME#v}"
   VERSION="$(node -p "require('./package.json').version")"
   if [ "$TAG" != "$VERSION" ]; then
     echo "tag $GITHUB_REF_NAME does not match package version $VERSION" >&2
     exit 1
   fi
   ```
5. `npm test`.
6. `npm run typecheck`.
7. `npm run verify:upstream`.
8. `npm run pack:check`.
9. `npm publish --tag latest` (`NPM_TOKEN` 없음, OIDC 사용).

- [ ] **Step 3: Validate locally**

Run:
`ruby -e 'require "yaml"; YAML.load_file(".github/workflows/publish.yml"); puts "yaml ok"' && npm run pack:check && npm publish --dry-run --tag latest`
Expected: `yaml ok`, pack check 성공, dry-run이 `2.4.8-1` tarball 내용을 보여주고 실제 배포는 하지 않는다.

- [ ] **Step 4: Commit**

```bash
git add package.json .github/workflows/publish.yml
git commit -m "ci: publish npm package from version tags"
```

---

## Self-Review

- Spec §4 (동기화): Task 2. Spec §5 (메타데이터): Task 1. Spec §6 (배포): Task 3. Spec §7 (사전 준비): repository 필드는 Task 3, npmjs.com Trusted Publisher 등록은 저장소 밖 수동 설정이라 README 작업 없음. Spec §8 (검증): 각 Task의 검증 단계와 Global Constraints.
- Spec §9 (위험): 태그/버전 불일치와 port revision 충돌은 각각 Task 3 step 4, Task 1 test로 고정했다. Trusted Publisher 설정 불일치는 코드로 검증할 수 없어 배포 시 확인한다.
- 실행 순서는 Task 1 → 2 → 3이다. Task 2는 Task 1 스크립트에 의존한다.
