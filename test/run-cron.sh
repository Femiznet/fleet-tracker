#!/usr/bin/env bash
set -Eeuo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"
JOB="${1:-sync-locations}"

case "$JOB" in
  sync-locations|process-messages) ;;
  *)
    echo "Usage: $0 [sync-locations|process-messages]" >&2
    exit 2
    ;;
esac

: "${CRON_SECRET:?Set CRON_SECRET to the running app's cron secret}"

curl \
  --fail-with-body \
  --silent \
  --show-error \
  --max-time 60 \
  --header "Authorization: Bearer ${CRON_SECRET}" \
  "${BASE_URL%/}/api/cron/${JOB}"
printf '\n'
