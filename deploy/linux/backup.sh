#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

STATE_DIR=${STATE_DIR:-/var/lib/automatrix/zero-export}
SQLITE_PATH=${SQLITE_PATH:-$STATE_DIR/zero-export.sqlite}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/automatrix-simulator}

[[ -f "$SQLITE_PATH" ]] || { echo "SQLite database not found: $SQLITE_PATH" >&2; exit 1; }
python3 - "$BACKUP_DIR" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
if not path.is_absolute() or ".." in path.parts or any(ord(char) < 32 for char in str(path)):
    sys.exit("BACKUP_DIR must be a safe absolute path.")
PY
install -d -m 0700 "$BACKUP_DIR"
destination="$(mktemp --suffix=.sqlite "$BACKUP_DIR/zero-export-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")"
trap 'rm -f "$destination"' ERR

python3 - "$SQLITE_PATH" "$destination" <<'PY'
import sqlite3
import sys

source_path, destination_path = sys.argv[1:3]
source = sqlite3.connect(source_path)
destination = sqlite3.connect(destination_path)
try:
    source.backup(destination)
    result = destination.execute("PRAGMA integrity_check").fetchone()[0]
    if result != "ok":
        raise SystemExit(f"SQLite backup integrity check failed: {result}")
finally:
    destination.close()
    source.close()
PY

chmod 0600 "$destination"
trap - ERR
echo "SQLite backup verified: $destination"
