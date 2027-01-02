---
name: pr-to-release
description: opencode-humanize-korean의 PR 검증과 squash 병합부터 버전 태그 푸시, 게시 워크플로 확인까지 진행한다. 이 저장소의 PR 병합이나 npm 릴리스를 요청받았을 때 요청 범위까지 사용한다.
---

# PR 병합과 npm 릴리스

`AGENTS.md`, `.github/workflows/ci.yml`, `.github/workflows/publish.yml`을 확인한다. 새 변경이 필요하면 저장소의 이슈·브랜치·worktree 규칙을 따른다. 사용자가 승인한 범위에서 PR 생성·병합, 태그 푸시, 필요한 이슈 갱신을 수행한다. 병합까지만 요청받았다면 병합 커밋 확인에서 끝낸다. 이미 병합된 PR의 릴리스는 3단계부터 시작한다.

1. 대상 PR의 `base`가 `main`인지 확인한다. npm 게시가 범위에 있으면 `package.json`의 `<upstream>-<port revision>`을 확인한다. 같은 upstream 버전에서 새 릴리스는 포트 리비전을 올리고, upstream 버전이 바뀌면 `-1`로 시작한다. `package-lock.json`의 최상위 `version`과 `packages[""].version`도 맞춘다. upstream 동기화 PR이 이미 버전을 올렸다면 그대로 사용한다. 버전 변경이 필요하면 승인된 PR에 포함하거나 별도의 릴리스 PR로 병합한다.
2. 변경이 있다면 Node 24와 `python3`로 `pnpm run typecheck`, `pnpm test`, `pnpm run verify:upstream`, `pnpm run pack:check`를 실행한다. 패키지 검사에서 `upstream/skills/humanize-korean/SKILL.md`, `upstream/UPSTREAM_COMMIT`, `LICENSE`, `NOTICE`가 포함됐는지 확인한다. `gh pr checks <PR> --watch`로 현재 PR의 필수 검사를 기다리고 `gh pr merge <PR> --squash`로 병합한다. 필수 검사가 실패하거나 누락되면 원인을 확인한다. 특히 자동 upstream 동기화 PR의 검사가 누락됐으면 로컬 검증만으로 병합을 강행하지 않는다.
3. `gh pr view <PR> --json baseRefName,state,mergeCommit`으로 `main`에 병합된 커밋 SHA를 확인한다. `git fetch origin main` 후 해당 SHA가 `origin/main`의 조상인지 확인하고 `git show <SHA>:package.json`에서 버전을 읽는다. `git ls-remote --tags origin "refs/tags/v<VERSION>" "refs/tags/v<VERSION>^{}"`으로 원격 태그를 확인한다. 조회가 실패하면 원인을 확인한 뒤 진행한다. 태그가 이미 있으면 `^{}` 행의 커밋 SHA를 대조한다. lightweight tag에는 `^{}` 행이 없으므로 태그 ref의 SHA를 사용한다. 태그가 다른 커밋을 가리키면 중단하고 보고한다. 같은 커밋의 원격 태그는 5단계에서 게시 실행을 확인한다.
4. 신규 릴리스라면 `git tag -a v<VERSION> <SHA> -m "Release <VERSION>"`과 `git push origin refs/tags/v<VERSION>`을 실행한다. 같은 이름의 로컬 태그가 있다면 `git rev-parse "refs/tags/v<VERSION>^{commit}"`으로 대상 커밋 SHA를 대조한 뒤 일치할 때 푸시한다. `Publish` 워크플로는 `v*` 태그 푸시로 시작하며 태그와 `package.json` 버전을 대조한 뒤 `npm publish --tag latest --provenance`를 실행한다. 게시에는 이 워크플로를 사용한다.
5. `gh run list --workflow publish.yml --commit <SHA> --event push`에서 해당 태그의 실행을 찾아 `gh run watch <RUN_ID> --exit-status`로 결과를 확인한다. 실행이 실패하면 로그를 확인하고 게시 여부가 불확실하면 재시도하지 말고 보고한다. 실행이 성공하면 완료로 보고하고 PR, 태그, 워크플로 실행과 버전을 결과에 남긴다.
