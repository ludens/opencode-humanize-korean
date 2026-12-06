#!/usr/bin/env bash
# Re-vendor upstream im-not-ai at a pinned commit. Run from anywhere.
set -euo pipefail

REPO_URL="${HUMANIZE_UPSTREAM_REPO:-https://github.com/epoko77-ai/im-not-ai}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UPSTREAM="$ROOT/upstream"

if [[ $# -ne 1 ]]; then
  echo "usage: $0 <upstream-commit>" >&2
  exit 1
fi
COMMIT="$1"
if [[ ! "$COMMIT" =~ ^[0-9a-f]{7,40}$ ]]; then
  echo "invalid commit: $COMMIT (expected a hex git sha)" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git clone --filter=blob:none --no-checkout "$REPO_URL" "$TMP/repo"
git -C "$TMP/repo" checkout --detach "$COMMIT"
FULL_COMMIT="$(git -C "$TMP/repo" rev-parse HEAD)"

rm -rf "$UPSTREAM"
mkdir -p "$UPSTREAM/agents" "$UPSTREAM/scripts" "$UPSTREAM/skills"

cp "$TMP/repo/LICENSE" "$UPSTREAM/LICENSE"
cp -R "$TMP/repo/skills/humanize-korean" "$UPSTREAM/skills/"
for agent in humanize-monolith humanize-diagnostician humanize-finalizer; do
  cp "$TMP/repo/agents/$agent.md" "$UPSTREAM/agents/"
done
for script in \
  prepare_monolith_input.py \
  sanitize_text.py \
  verify_gates.py \
  restore_modality.py \
  strip_injected_commas.py \
  reassemble_chunks.py \
  lexical_layer.py \
  checks.py \
  console.py; do
  cp "$TMP/repo/scripts/$script" "$UPSTREAM/scripts/"
done

printf '%s\n' "$FULL_COMMIT" > "$UPSTREAM/UPSTREAM_COMMIT"
find "$UPSTREAM" -type d -name __pycache__ -prune -exec rm -rf {} +

if command -v sha256sum >/dev/null 2>&1; then
  HASH=(sha256sum)
else
  HASH=(shasum -a 256)
fi
(
  cd "$UPSTREAM"
  find . -type f ! -name MANIFEST.sha256 ! -name UPSTREAM_COMMIT ! -name '*.pyc' \
    | sed 's|^\./||' | sort | xargs "${HASH[@]}" > MANIFEST.sha256
)

echo "vendored im-not-ai $FULL_COMMIT into $UPSTREAM"
