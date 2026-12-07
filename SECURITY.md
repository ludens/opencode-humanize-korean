# Security policy

## Supported versions

Only the latest published version of `opencode-humanize-korean` receives security fixes.

## Reporting a vulnerability

Report privately through GitHub's [private vulnerability reporting](https://github.com/ludens/opencode-humanize-korean/security/advisories/new).
Do not open a public issue for a security problem.

Include:

- affected version or commit
- reproduction steps or a minimal input that triggers the problem
- expected and actual behavior

You will get an initial response within 7 days.

## Scope

This package runs vendored Python scripts from the upstream `epoko77-ai/im-not-ai` repository.
Those scripts are verified against `upstream/MANIFEST.sha256` at install time and in CI.
Report problems in that code upstream as well; this repository will re-vendor the fix.
