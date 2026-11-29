#!/usr/bin/env bash
set -euo pipefail
base=http://127.0.0.1:8080
curl -fsS "$base/" >/dev/null
curl -fsS "$base/ready" | python3 -c 'import json,sys; p=json.load(sys.stdin); assert p["success"] and p["data"]["database"]["engine"]=="sqlite" and p["data"]["database"]["connected"]'
curl -fsS "$base/api/v1/register-profiles/export" | python3 -c 'import json,sys; p=json.load(sys.stdin); assert p["profileCount"]>=18, p["profileCount"]'
curl -fsS "$base/api/v1/simulator" | python3 -c 'import json,sys; d=json.load(sys.stdin)["data"]["devices"]; assert len(d)==18 and all(x["state"]=="RUNNING" for x in d.values())'
for path in gateway zero-export; do
  curl -fsS "$base/api/v1/$path" | python3 -c 'import json,sys; p=json.load(sys.stdin); assert p["success"] and p["data"]["configuration"]["enabled"] is False and p["data"]["status"]["running"] is False'
done
sqlite3 /var/lib/zero-export-pi/zero-export.sqlite 'PRAGMA integrity_check;' | grep -qx ok
cd /opt/automatrix/zero-export-pi/backend
/opt/automatrix/node-pi-22/bin/node scripts/verify-farm-port502.js
echo "ACCEPTANCE PASS: UI, SQLite integrity, all 18 simulator profiles on shared TCP 502, disabled physical control."
