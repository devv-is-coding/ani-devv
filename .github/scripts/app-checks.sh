#!/usr/bin/env bash
# App checks 1-5 from .ai/rules/github.md, the same locally and in CI.
#   app-checks.sh [lint|types|test|db|build|all]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

lint() { npm run lint -- --max-warnings 0; }

types() {
  npx next typegen
  npx tsc --noEmit
}

unit() { npm test; }

db() { npm run test:db; }

build() {
  # The build prerenders live AniList data. It is made to finish without it, but a
  # network hiccup can still get in the way. CI tries once more; a real error
  # fails twice.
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
  db) db ;;
  build) build ;;
  all) lint; types; unit; db; build ;;
  *) echo "Usage: app-checks.sh [lint|types|test|db|build|all]" >&2; exit 2 ;;
esac
