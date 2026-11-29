#!/usr/bin/env bash
set -Eeuo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
export APP_DIR=${APP_DIR:-/opt/automatrix/zero-export-pi}
export STATE_DIR=${STATE_DIR:-/var/lib/zero-export-pi}
export RUNTIME_DIR=${RUNTIME_DIR:-/opt/automatrix/node-pi-22}
export SERVICE_NAME=${SERVICE_NAME:-zero-export-pi}
export ENV_FILE=${ENV_FILE:-/etc/zero-export-pi.env}
export NGINX_CONF=${NGINX_CONF:-/etc/nginx/conf.d/zero-export-pi.conf}
exec bash "$root/deploy/linux/install.sh" "$@"
