#!/usr/bin/env bash
set -Eeuo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000/api/plant-status}"

check_status() {
  local request="$1"
  local code="$2"
  local body="$3"

  if [[ "$code" != "200" ]]; then
    printf '%s failed with HTTP %s\n%s\n' "$request" "$code" "$body" >&2
    exit 1
  fi
}

echo "=== 1. GET /api/plant-status ==="
GET_RES=$(curl -sS -w "\n%{http_code}" "$BASE_URL")
GET_CODE=$(echo "$GET_RES" | tail -n1)
GET_BODY=$(echo "$GET_RES" | sed '$d')
check_status "GET /api/plant-status" "$GET_CODE" "$GET_BODY"
echo "$GET_BODY" | node -e '
const fs = require("fs");
const response = JSON.parse(fs.readFileSync(0, "utf8"));
if (!response.success) {
  console.error(response.error);
  process.exit(1);
}
console.log("Current plant status:", response.data.plantStatus ? "available" : "not initialized");
'

echo
echo "=== 2. POST /api/plant-status (Update current status) ==="
POST_RES=$(curl -sS -w "\n%{http_code}" -X POST "$BASE_URL" \
  -H "Content-Type: application/json" \
  -d '{
    "officersOnDuty": "ADEYEMI/MAYOWA/EMMANUEL",
    "metrics": {
      "inletPressureBar": 13.1,
      "loadingPressureBar": 190,
      "landingGearBox": {
        "loadingAndWashingBay": 52,
        "workshop": 29,
        "wooden": 2
      },
      "newChassisInPlant": 12,
      "compressors": {
        "COMP 1": "On",
        "COMP 2": "On",
        "COMP 3": "On (NGV)"
      }
    },
    "skidUpdates": [],
    "notes": "API automated test"
  }')
POST_CODE=$(echo "$POST_RES" | tail -n1)
POST_BODY=$(echo "$POST_RES" | sed '$d')
check_status "POST /api/plant-status" "$POST_CODE" "$POST_BODY"
echo "$POST_BODY" | node -e '
const fs = require("fs");
const response = JSON.parse(fs.readFileSync(0, "utf8"));
if (!response.success || !response.data?.plantStatus) {
  console.error(response.error ?? "Response did not contain the updated plant status");
  process.exit(1);
}
console.log("Updated plant status ID:", response.data.plantStatus.id);
console.log("--- Formatted WhatsApp Preview ---");
console.log(response.data.formattedMessage);
'

echo
echo "=== 3. GET /api/plant-status (Verify update) ==="
VERIFY_RES=$(curl -sS -w "\n%{http_code}" "$BASE_URL")
VERIFY_CODE=$(echo "$VERIFY_RES" | tail -n1)
VERIFY_BODY=$(echo "$VERIFY_RES" | sed '$d')
check_status "GET /api/plant-status after update" "$VERIFY_CODE" "$VERIFY_BODY"
echo "$VERIFY_BODY" | node -e '
const fs = require("fs");
const response = JSON.parse(fs.readFileSync(0, "utf8"));
const inletPressureBar = response.data?.plantStatus?.metrics?.inletPressureBar;
if (!response.success || inletPressureBar !== 13.1) {
  console.error(response.error ?? `Expected inletPressureBar 13.1, got ${inletPressureBar}`);
  process.exit(1);
}
console.log("Verified inlet pressure:", inletPressureBar);
'

echo
echo "Plant status checks passed. POST updates the singleton record and leaves the update saved."
