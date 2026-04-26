#!/usr/bin/env bash
# scripts/sync-commit-sha.sh
#
# Update .initia/submission.json's `commit_sha` field with the current
# `git rev-parse HEAD`. Run this manually before submitting, or wire it
# into a pre-push hook so the file is always in sync with the latest commit.
#
# Usage:
#   bash scripts/sync-commit-sha.sh
#
# Optional pre-push hook (runs automatically on `git push`):
#   ln -sf ../../scripts/sync-commit-sha.sh .git/hooks/pre-push
#   chmod +x .git/hooks/pre-push

set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
FILE="$ROOT/.initia/submission.json"

if [ ! -f "$FILE" ]; then
  echo "✗ $FILE not found" >&2
  exit 1
fi

SHA="$(git rev-parse HEAD)"

if [ "${#SHA}" -ne 40 ]; then
  echo "✗ git rev-parse HEAD returned non-40-char value: $SHA" >&2
  exit 1
fi

# Portable in-place sed (works on macOS + GNU).
TMP="$(mktemp)"
sed -E "s/(\"commit_sha\"[[:space:]]*:[[:space:]]*\")[0-9a-fA-F]+(\")/\1${SHA}\2/" "$FILE" > "$TMP"
mv "$TMP" "$FILE"

echo "✓ commit_sha → ${SHA}"
echo "  $FILE"
