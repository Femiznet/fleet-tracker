#!/usr/bin/env bash
set -Eeuo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd -- "$script_dir/.." && pwd)"

if [[ -f "$repo_root/.env.local" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$repo_root/.env.local"
  set +a
fi

seed_trucks=false
if [[ "${1:-}" == "--seed-trucks" ]]; then
  seed_trucks=true
  shift
fi

if (( $# > 0 )); then
  echo "Usage: $0 [--seed-trucks]" >&2
  exit 2
fi

: "${DEV_DATABASE_URL:?Set DEV_DATABASE_URL to a dedicated disposable test database}"

psql "$DEV_DATABASE_URL" \
  --set ON_ERROR_STOP=1 \
  --file "$script_dir/seed-customers.sql"

psql "$DEV_DATABASE_URL" \
  --set ON_ERROR_STOP=1 \
  --file "$script_dir/seed-skids.sql"

if [[ "$seed_trucks" == true ]]; then
  : "${CRON_SECRET:?Set CRON_SECRET to seed trucks}"
  BASE_URL="${BASE_URL:-http://localhost:3000}"

  curl \
    --fail-with-body \
    --silent \
    --show-error \
    --max-time 60 \
    --header "Authorization: Bearer ${CRON_SECRET}" \
    "${BASE_URL%/}/api/cron/seed-trucks"
  printf '\n'
fi
