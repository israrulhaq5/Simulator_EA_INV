#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR=${APP_DIR:-/opt/automatrix/zero-export}
STATE_DIR=${STATE_DIR:-/var/lib/automatrix/zero-export}
RUNTIME_DIR=${RUNTIME_DIR:-/opt/automatrix/node-v22}
HTTP_PORT=${HTTP_PORT:-8080}
API_PORT=${API_PORT:-3001}
SIMULATOR_TCP_PORT=${SIMULATOR_TCP_PORT:-502}
SIMULATOR_BIND_ADDRESS=${SIMULATOR_BIND_ADDRESS:-127.0.0.1}
SQLITE_PATH=${SQLITE_PATH:-$STATE_DIR/zero-export.sqlite}
NODE_BIN=${NODE_BIN:-$RUNTIME_DIR/bin/node}
PUBLIC_BASE_URL=${PUBLIC_BASE_URL:-http://127.0.0.1:$HTTP_PORT}
SIMULATOR_API=${SIMULATOR_API:-http://127.0.0.1:$API_PORT}

curl -fsS "$PUBLIC_BASE_URL/" >/dev/null
curl -fsS "$PUBLIC_BASE_URL/ready" | python3 -c '
import json, sys
payload = json.load(sys.stdin)
assert payload["success"], payload
database = payload["data"]["database"]
assert database["engine"] == "sqlite" and database["connected"], database
'

curl -fsS "$PUBLIC_BASE_URL/api/v1/register-profiles/export" | python3 -c '
import json, sys
payload = json.load(sys.stdin)
assert payload["profileCount"] >= 32, payload.get("profileCount")
'

curl -fsS "$PUBLIC_BASE_URL/api/v1/simulator" | python3 -c '
import json, sys
devices = json.load(sys.stdin)["data"]["devices"]
assert len(devices) == 32, len(devices)
entries = list(devices.items())
wildcard_hosts = {"0.0.0.0", "::"}
def hosts_overlap(left, right):
    return left == right or left in wildcard_hosts or right in wildcard_hosts
for index, (key, device) in enumerate(entries):
    assert device["state"] == "RUNNING", (key, device["state"])
    for other_key, other in entries[index + 1:]:
        same_endpoint = device["port"] == other["port"] and hosts_overlap(device["host"], other["host"])
        if not same_endpoint:
            continue
        assert not device.get("respondOnAnyUnitId") and not other.get("respondOnAnyUnitId"), (key, other_key, "Any Slave ID endpoint must be dedicated")
        assert device["unitId"] != other["unitId"], (key, other_key, "duplicate Unit ID")
'

for path in gateway zero-export; do
  curl -fsS "$PUBLIC_BASE_URL/api/v1/$path" | python3 -c '
import json, sys
payload = json.load(sys.stdin)
assert payload["success"], payload
configuration = payload["data"]["configuration"]
status = payload["data"]["status"]
assert configuration["enabled"] is False and status["running"] is False, payload
'
done

sqlite3 "$SQLITE_PATH" 'PRAGMA integrity_check;' | grep -qx ok

(
  cd "$APP_DIR/backend"
  SIMULATOR_HOST="$SIMULATOR_BIND_ADDRESS" \
  SIMULATOR_API="$SIMULATOR_API" \
  "$NODE_BIN" scripts/verify-simulator-farm.js
)

echo "ACCEPTANCE PASS: UI/API, all 32 devices RUNNING with unambiguous Modbus TCP endpoints, SQLite integrity, and disabled physical controls."
