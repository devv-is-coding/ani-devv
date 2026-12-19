#!/usr/bin/env bash
# App checks 1-3 from .ai/rules/github.md, the same locally and in CI.
#   app-checks.sh [lint|types|build|all]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

lint() { npm run lint -- --max-warnings 0; }

types() {
  npx next typegen
  npx tsc --noEmit
}

build() {
  # The build downloads Google Fonts and prerenders live AniList data, so a
  # network hiccup can fail it. CI tries once more; a real error fails twice.
  if [ -n "${CI:-}" ]; then
    npm run build || { echo "Build failed, trying once more."; sleep 20; npm run build; }
  else
    npm run build
  fi
}

case "${1:-all}" in
  lint) lint ;;
  types) types ;;
  build) build ;;
  all) lint; types; build ;;
  *) echo "Usage: app-checks.sh [lint|types|build|all]" >&2; exit 2 ;;
esac
