#!/usr/bin/env bash
set -Eeuo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
export APP_DIR=${APP_DIR:-/opt/automatrix/zero-export-pi}
export STATE_DIR=${STATE_DIR:-/var/lib/zero-export-pi}
export RUNTIME_DIR=${RUNTIME_DIR:-/opt/automatrix/node-pi-22}
export SERVICE_NAME=${SERVICE_NAME:-zero-export-pi}
export ENV_FILE=${ENV_FILE:-/etc/zero-export-pi.env}
export HTTP_PORT=${HTTP_PORT:-8080}
export API_PORT=${API_PORT:-3001}
export SIMULATOR_TCP_PORT=${SIMULATOR_TCP_PORT:-502}
export SIMULATOR_BIND_ADDRESS=${SIMULATOR_BIND_ADDRESS:-127.0.0.1}
exec bash "$root/deploy/linux/acceptance.sh" "$@"
