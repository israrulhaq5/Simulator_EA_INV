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

curl -fsS "$PUBLIC_BASE_URL/api/v1/simulator" | SIMULATOR_TCP_PORT="$SIMULATOR_TCP_PORT" python3 -c '
import json, os, sys
devices = json.load(sys.stdin)["data"]["devices"]
assert len(devices) == 32, len(devices)
expected_port = int(os.environ["SIMULATOR_TCP_PORT"])
entries = list(devices.items())
shared_host = entries[0][1]["host"]
def selected_ids(key, device):
    ids = device.get("unitIds") or [device["unitId"]]
    assert ids and len(ids) == len(set(ids)), (key, ids)
    assert device["unitId"] in ids, (key, device["unitId"], ids)
    assert all(isinstance(value, int) and 1 <= value <= 247 for value in ids), (key, ids)
    return set(ids)
active = []
for index, (key, device) in enumerate(entries):
    assert device["host"] == shared_host, (key, device["host"], shared_host)
    assert device["port"] == expected_port, (key, device["port"], expected_port)
    configured = device.get("configured") is True
    enabled = device.get("enabled") is True
    assert not enabled or configured, (key, "enabled before configured")
    expected_state = "RUNNING" if configured and enabled else "STOPPED"
    assert device["state"] == expected_state, (key, device["state"], configured, enabled)
    if configured and enabled:
        active.append(key)
    ids = selected_ids(key, device)
    for other_key, other in entries[index + 1:]:
        overlap = ids.intersection(selected_ids(other_key, other))
        assert not overlap, (key, other_key, "duplicate Slave IDs", sorted(overlap))
print("Configured and enabled profiles:", len(active), active)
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
  SIMULATOR_TCP_PORT="$SIMULATOR_TCP_PORT" \
  "$NODE_BIN" scripts/verify-simulator-farm.js
)

echo "ACCEPTANCE PASS: 32 profiles loaded; only configured/enabled devices run on shared TCP $SIMULATOR_TCP_PORT; SQLite integrity and disabled physical controls verified."
