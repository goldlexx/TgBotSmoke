#!/usr/bin/env bash
set -euo pipefail
control=29df388a4a234142648fa6a076c015a0f46c2671
git merge-base --is-ancestor "$control" HEAD
while IFS= read -r path; do
  case "$path" in
    .github/workflows/ru-baseline.yml|cloudflare/tests/capture-ru.mjs|tools/ru-baseline/*) ;;
    *) printf 'Unexpected changed path: %s\n' "$path" >&2; exit 1 ;;
  esac
done < <(git diff --name-only "$control" HEAD)
printf 'Control commit is ancestor. Only baseline files differ.\n'
