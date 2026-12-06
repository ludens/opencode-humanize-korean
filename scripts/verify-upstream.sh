#!/usr/bin/env bash
# Verify the vendored upstream tree, its manifest, and the version metadata.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UPSTREAM="$ROOT/upstream"
fail() { echo "verify-upstream: $*" >&2; exit 1; }

[[ -f "$UPSTREAM/UPSTREAM_COMMIT" ]] || fail "missing upstream/UPSTREAM_COMMIT"
COMMIT="$(tr -d '[:space:]' < "$UPSTREAM/UPSTREAM_COMMIT")"
[[ "$COMMIT" =~ ^[0-9a-f]{40}$ ]] || fail "UPSTREAM_COMMIT is not a full 40-char sha: $COMMIT"

[[ -f "$UPSTREAM/MANIFEST.sha256" ]] || fail "missing upstream/MANIFEST.sha256"
if command -v sha256sum >/dev/null 2>&1; then
  (cd "$UPSTREAM" && sha256sum --check --quiet MANIFEST.sha256) || fail "MANIFEST.sha256 mismatch"
else
  (cd "$UPSTREAM" && shasum -a 256 --check --quiet MANIFEST.sha256) || fail "MANIFEST.sha256 mismatch"
fi

SKILL_VERSION="$(sed -n 's/^version:[[:space:]]*"\{0,1\}\([^"]*\)"\{0,1\}[[:space:]]*$/\1/p' "$UPSTREAM/skills/humanize-korean/SKILL.md" | head -n 1)"
[[ -n "$SKILL_VERSION" ]] || fail "could not read version from upstream SKILL.md"

PKG_VERSION="$(node -p "require('$ROOT/package.json').humanizeUpstream.version")"
PKG_COMMIT="$(node -p "require('$ROOT/package.json').humanizeUpstream.commit")"
[[ "$SKILL_VERSION" == "$PKG_VERSION" ]] || fail "SKILL.md version $SKILL_VERSION != package.json $PKG_VERSION"
[[ "$COMMIT" == "$PKG_COMMIT" ]] || fail "UPSTREAM_COMMIT $COMMIT != package.json $PKG_COMMIT"

echo "verify-upstream: OK (im-not-ai $SKILL_VERSION @ $COMMIT)"
