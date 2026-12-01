#!/usr/bin/env bash
set -Eeuo pipefail

if [[ -z "${CRON_SECRET:-}" && -f .env.local ]]; then
  CRON_SECRET=$(grep -m1 '^CRON_SECRET=' .env.local | cut -d '=' -f2- | tr -d "\"'\r")
fi

BASE_URL="${BASE_URL:-http://localhost:3000}"
JOB="${1:-all}"
INTERVAL="${INTERVAL:-10}"

case "$JOB" in
  all) JOBS=(sync-locations process-messages) ;;
  sync-locations|process-messages) JOBS=("$JOB") ;;
  *)
    echo "Usage: $0 [all|sync-locations|process-messages]" >&2
    exit 2
    ;;
esac

: "${CRON_SECRET:?Set CRON_SECRET in .env.local or pass it in the environment}"

trap 'echo -e "\nStopped."; exit 0' INT TERM

echo "Polling ${JOBS[*]} at ${BASE_URL%/}/api/cron every ${INTERVAL}s (Press Ctrl+C to stop)..."

while true; do
  for job in "${JOBS[@]}"; do
    printf '[%s] %s: ' "$(date '+%H:%M:%S')" "$job"
    curl \
      --fail-with-body \
      --silent \
      --show-error \
      --max-time 60 \
      --header "Authorization: Bearer ${CRON_SECRET}" \
      "${BASE_URL%/}/api/cron/${job}" || true
    printf '\n'
  done
  sleep "$INTERVAL"
done
