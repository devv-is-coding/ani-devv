#!/usr/bin/env bash
# App checks 1-4 from .ai/rules/github.md, the same locally and in CI.
#   app-checks.sh [lint|types|test|build|all]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

lint() { npm run lint -- --max-warnings 0; }

types() {
  npx next typegen
  npx tsc --noEmit
}

unit() { npm test; }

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
  test) unit ;;
  build) build ;;
  all) lint; types; unit; build ;;
  *) echo "Usage: app-checks.sh [lint|types|test|build|all]" >&2; exit 2 ;;
esac
