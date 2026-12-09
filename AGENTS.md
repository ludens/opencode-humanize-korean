# AGENTS.md

OpenCode V2 server plugin that ports im-not-ai's `humanize-korean` skill. TypeScript is loaded directly by OpenCode (Bun): there is no build step and `package.json` exports `./src/index.ts`. `DESIGN.md` is the design source.

## Commands

- `npm test` — all tests (`node --test tests/*.test.ts`, Node 24 native TS).
- `node --test tests/tools.integration.test.ts` — one test file.
- `node --test --test-name-pattern="restore" tests/tools.integration.test.ts` — one test.
- `npm run typecheck` — `tsc --noEmit`. When touching imports also run `npx tsc --noEmit --noUnusedLocals --noUnusedParameters`.
- `npm run verify:upstream` — manifest plus version/commit metadata.
- `npm run pack:check` — `npm pack --dry-run`; the tarball must contain `upstream/`, `LICENSE`, and `NOTICE`.

Integration tests require `python3`. They execute the real vendored Python scripts, not mocks.

## Hard rules

- `upstream/` is vendored. Never edit it by hand. Update with `./scripts/update-upstream.sh <commit>`, then update `humanizeUpstream.version` and `humanizeUpstream.commit` in `package.json`, then run `npm run verify:upstream`.
- Keep upstream prompts and files unmodified. OpenCode changes live in `src/prompt.ts` and are applied at runtime (path substitution, tool mapping).
- Do not move vendored directories. Upstream scripts compute `PROJECT_ROOT = scripts/..` and import metrics from `skills/humanize-korean/references`; changing the layout breaks them.
- Use `execFile` through `runPython` for Python. Never build shell strings or run upstream scripts through the `shell` tool.
- No runtime downloads, `postinstall`, or `git clone` during plugin load. The upstream commit is pinned in the package.
- All file writes stay inside a run directory. Validate `run_id` (`^[A-Za-z0-9._-]+$`) and paths; `src/workspace.ts` and `src/tools/common.ts` own this.
- Use explicit `.ts` extensions in relative imports. Tests run on Node, the plugin runs on Bun.
- Do not commit `__pycache__`, `*.pyc`, `_workspace/`, or `*.tgz`. Tool execution sets `PYTHONDONTWRITEBYTECODE=1`.
- Direct pushes to `main` are rejected by a repository ruleset (verified 2026-12: push declined due to repository rule violations). Land every change via a branch + PR (squash merge).

## Architecture

- `src/index.ts` — `Plugin.define` setup. Registers agents, skill, command, and tools using `ctx.location.directory` as the project directory.
- `src/agents.ts`, `src/commands.ts`, `src/prompt.ts` — registration and prompt adaptation.
- `src/tools/*.ts` — thin wrappers over upstream scripts. `src/python.ts` normalizes exit codes and stderr.
- `src/paths.ts` resolves the package and upstream roots from `import.meta.url`, never `process.cwd()` (the plugin may load from `node_modules`).
- `upstream/skills/humanize-korean/` holds `SKILL.md` and references. `upstream/scripts/` holds only runtime scripts and their local modules.
- Workspace defaults to `<project>/_workspace`. Run ids are `YYYY-MM-DD-NNN-TAG`, allocated with exclusive `mkdir`.
- Plugin options are `python`, `workspace`, `model`, and `strict` (`src/options.ts`).

## Testing quirks

- Integration tests create temp projects and real run directories; they use no network.
- Gate tests cover exit 0, 1, and 2. Exit 2 means the rewrite must not be adopted.
- The heavy chunk test feeds long input, writes rewritten chunks from source slices, and asserts lossless reassembly.
- `tests/paths.test.ts` guards `import.meta.url` path resolution. Do not replace it with cwd-based logic.

## OpenCode smoke

Use a temp project whose `opencode.jsonc` points `plugins[].package` at this repository, then:

- `opencode debug agents --standalone` should list the three `humanize-*` agents.
- Run `/humanize-korean <text>` in a session; `--strict` forces the heavy path.
- Check `_workspace/<run_id>/final.md`, `09_finalize.json` for heavy runs, and the gate exit code.

## Packaging and versioning

- Version is `<upstream>-<port revision>` (currently `2.4.8-1`).
- The `files` whitelist controls the tarball; tests and `.github` are not published.
- Keep `NOTICE` updated with the upstream repo, commit, and port changes. `LICENSE` is upstream MIT.
