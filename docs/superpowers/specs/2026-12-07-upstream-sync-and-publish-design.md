# Upstream 자동 동기화 및 npm 배포 설계

- 상태: 승인 대기
- 날짜: 2026-12-07
- 대상: `.github/workflows/upstream-sync.yml`, `.github/workflows/publish.yml`, `scripts/sync-upstream-metadata.mjs`
- 관련: `scripts/update-upstream.sh`, `scripts/verify-upstream.sh`, `package.json`, `NOTICE`

## 1. 목적

upstream `epoko77-ai/im-not-ai`의 변경을 수동으로 추적하지 않고 PR로 검토하며 받아들이고, 명시적인 태그 푸시로 npm에 배포한다.

## 2. 결정

- **동기화**: 예약 실행 → vendoring → 전체 검증 → PR 생성. 자동 머지는 하지 않는다.
- **배포**: `v*` 태그 푸시 → 검증 → `npm publish`.
- **배포 인증**: npm Trusted Publishing(OIDC). 장기 `NPM_TOKEN`을 쓰지 않는다.
- **근거**: upstream은 프롬프트와 스크립트 동작을 바꿀 수 있어 머지 전 리뷰가 필요하다. 배포는 태그로만 일어나야 하고, OIDC는 시크릿 회전과 유출 위험을 없앤다.

## 3. 범위

### 포함

- upstream 변경 감지 및 PR 생성 워크플로
- 태그 기반 npm 배포 워크플로
- upstream 메타데이터(`package.json`, `package-lock.json`, `NOTICE`) 동기화 스크립트와 단위 테스트
- Trusted Publishing에 필요한 `repository` 필드

### 제외

- 자동 머지, 자동 태그 생성
- upstream 저장소로의 PR
- GitHub Release 생성
- 모든 PR에 대한 별도 CI 워크플로

## 4. Upstream 동기화

파일: `.github/workflows/upstream-sync.yml`

- 트리거: 매일 00:00 UTC(09:00 KST) 스케줄 + `workflow_dispatch`.
- 권한: `contents: write`, `pull-requests: write`.
- 동시성: `upstream-sync` 그룹, 진행 중 실행 취소.
- 단계:
  1. `main` 체크아웃, Node 24 설치, `npm ci`.
  2. `git ls-remote https://github.com/epoko77-ai/im-not-ai HEAD`로 최신 commit 확인.
  3. `package.json`의 `humanizeUpstream.commit`과 같으면 종료.
  4. `./scripts/update-upstream.sh <commit>` 실행.
  5. `node scripts/sync-upstream-metadata.mjs` 실행.
  6. `npm test`, `npm run typecheck`, `npm run verify:upstream`, `npm run pack:check`.
  7. 고정 브랜치 `chore/upstream-sync`에 force-push.
  8. 열린 PR이 있으면 수정, 없으면 새로 생성. PR 본문에 이전/새 version·commit과 검증 결과를 기록.

GitHub 기본 토큰으로 만든 PR은 다른 워크플로를 트리거하지 않는다. 그래서 테스트는 PR 생성 전에 같은 job에서 모두 실행한다. 저장소에서 head 브랜치 자동 삭제를 켜 두는 것을 전제로 한다.

## 5. 메타데이터 동기화

파일: `scripts/sync-upstream-metadata.mjs`

- 입력: `upstream/skills/humanize-korean/SKILL.md`의 version, `upstream/UPSTREAM_COMMIT`, 현재 `package.json`.
- 버전 규칙:
  - upstream version이 바뀌면: `<upstream>-1`
  - upstream version은 같고 commit만 바뀌면: 기존 port revision + 1
- 갱신 대상: `package.json`(`version`, `humanizeUpstream.version`, `humanizeUpstream.commit`), `package-lock.json`의 root version 2곳, `NOTICE`의 Version/Commit 줄.
- NOTICE에서 해당 줄을 찾지 못하면 조용히 넘어가지 않고 실패한다.
- 순수 버전 계산 함수는 `tests/upstream-metadata.test.ts`에서 검증한다.

## 6. npm 배포

파일: `.github/workflows/publish.yml`

- 트리거: `v*` 태그 푸시.
- 권한: `contents: read`, `id-token: write`.
- 동시성: 같은 태그에 대해 직렬 실행.
- 단계:
  1. 체크아웃, Node 24 + `registry-url: https://registry.npmjs.org` 설정, `npm ci`.
  2. 태그와 `package.json` version 일치 확인(`v2.4.8-1` ↔ `2.4.8-1`).
  3. `npm test`, `npm run typecheck`, `npm run verify:upstream`, `npm run pack:check`.
  4. `npm publish --tag latest`.

현재 버전 형식(`2.4.8-1`)은 semver prerelease다. 명시적인 `--tag latest`가 없으면 npm이 거부하거나 `next`로 배포될 수 있으므로 `latest`를 고정한다. Trusted Publishing은 GitHub 공개 저장소에서 provenance를 자동 생성한다.

## 7. 사전 준비

- npm 계정과 패키지 소유권.
- `package.json`에 `repository` 추가:
  `"repository": { "type": "git", "url": "git+https://github.com/ludens/opencode-humanize-korean.git" }`
- npmjs.com 패키지 설정에서 Trusted Publisher 등록:
  - Organization or user: `ludens`
  - Repository: `opencode-humanize-korean`
  - Workflow filename: `publish.yml`
- 첫 배포: 패키지가 아직 npm에 없으면 Trusted Publisher를 미리 등록하지 못할 수 있다. 그 경우 첫 버전은 수동으로 배포하고, 패키지 생성 후 Trusted Publisher를 등록한다.
- 태그 보호 규칙으로 `v*` 태그 생성 권한을 제한한다.

## 8. 검증

- `npm test`, `npm run typecheck`, `npm run verify:upstream`, `npm run pack:check`.
- `workflow_dispatch`로 동기화 워크플로를 한 번 실행해 변경 없음 경로를 확인한다.
- upstream commit을 일부러 다르게 둔 임시 브랜치에서 PR 생성 경로를 확인한다.
- 배포는 `npm publish --dry-run --tag latest` 후, 첫 실제 태그로 확인한다.

## 9. 위험과 한계

- upstream 회귀는 PR 리뷰와 테스트로만 막을 수 있다.
- Trusted Publisher 설정이 워크플로 파일명과 정확히 일치하지 않으면 배포가 `ENEEDAUTH`로 실패한다.
- npm에 이미 존재하는 version은 다시 배포할 수 없다. port revision 규칙이 이를 줄이지만, PR 리뷰에서 최종 확인한다.
- 고정 동기화 브랜치는 머지 후 삭제되어야 한다. 자동 삭제가 꺼져 있으면 다음 실행이 기존 브랜치를 재사용한다.
