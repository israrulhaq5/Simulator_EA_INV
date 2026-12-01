#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export AUTOMATRIX_BIND="${AUTOMATRIX_BIND:-127.0.0.1}"
export AUTOMATRIX_PORT="${AUTOMATRIX_PORT:-8080}"
exec python3 app.py
