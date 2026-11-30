#!/usr/bin/env bash
set -Eeuo pipefail
umask 022

trap 'echo "INSTALL FAILED at line $LINENO; inspect the error above. Application was not commissioned." >&2' ERR

[[ $EUID == 0 ]] || { echo "Run with sudo or as root." >&2; exit 1; }
[[ "$(uname -s)" == Linux ]] || { echo "The managed installer supports Linux only." >&2; exit 1; }
command -v apt-get >/dev/null || { echo "Debian/Ubuntu-compatible apt-get is required." >&2; exit 1; }
command -v systemctl >/dev/null || { echo "systemd is required." >&2; exit 1; }

APP_DIR=${APP_DIR:-/opt/automatrix/zero-export}
STATE_DIR=${STATE_DIR:-/var/lib/automatrix/zero-export}
RUNTIME_DIR=${RUNTIME_DIR:-/opt/automatrix/node-v22}
SERVICE_NAME=${SERVICE_NAME:-automatrix-simulator}
ENV_FILE=${ENV_FILE:-/etc/automatrix-simulator.env}
NGINX_CONF=${NGINX_CONF:-/etc/nginx/conf.d/automatrix-simulator.conf}
HTTP_PORT=${HTTP_PORT:-8080}
API_PORT=${API_PORT:-3001}
SIMULATOR_TCP_PORT=${SIMULATOR_TCP_PORT:-502}
SIMULATOR_BIND_ADDRESS=${SIMULATOR_BIND_ADDRESS:-127.0.0.1}
SIMULATOR_LAN_CIDR=${SIMULATOR_LAN_CIDR:-127.0.0.1/32}
POLLING_CONCURRENCY=${POLLING_CONCURRENCY:-2}
COMMUNICATION_LOG_RETENTION_DAYS=${COMMUNICATION_LOG_RETENTION_DAYS:-7}
NODE_VERSION=${NODE_VERSION:-v22.23.5}

export APP_DIR STATE_DIR RUNTIME_DIR SERVICE_NAME ENV_FILE NGINX_CONF
export HTTP_PORT API_PORT SIMULATOR_TCP_PORT SIMULATOR_BIND_ADDRESS SIMULATOR_LAN_CIDR
export POLLING_CONCURRENCY COMMUNICATION_LOG_RETENTION_DAYS NODE_VERSION

[[ "$SERVICE_NAME" =~ ^[a-z][a-z0-9-]{1,30}$ ]] || { echo "Invalid SERVICE_NAME." >&2; exit 1; }
for value in "$HTTP_PORT" "$API_PORT" "$SIMULATOR_TCP_PORT"; do
  [[ "$value" =~ ^[1-9][0-9]{0,4}$ ]] && (( value <= 65535 )) || {
    echo "HTTP_PORT, API_PORT and SIMULATOR_TCP_PORT must be decimal ports in 1..65535." >&2
    exit 1
  }
done
[[ "$NODE_VERSION" =~ ^v22\.[0-9]+\.[0-9]+$ ]] || {
  echo "NODE_VERSION must be a pinned Node.js 22.x.y release." >&2
  exit 1
}
[[ "$HTTP_PORT" != "$API_PORT" && "$HTTP_PORT" != "$SIMULATOR_TCP_PORT" && "$API_PORT" != "$SIMULATOR_TCP_PORT" ]] || {
  echo "HTTP_PORT, API_PORT and SIMULATOR_TCP_PORT must be different." >&2
  exit 1
}
[[ "$POLLING_CONCURRENCY" =~ ^[0-9]+$ ]] && (( POLLING_CONCURRENCY >= 1 && POLLING_CONCURRENCY <= 1000 )) || {
  echo "POLLING_CONCURRENCY must be in 1..1000." >&2; exit 1;
}
[[ "$COMMUNICATION_LOG_RETENTION_DAYS" =~ ^[0-9]+$ ]] && (( COMMUNICATION_LOG_RETENTION_DAYS >= 1 && COMMUNICATION_LOG_RETENTION_DAYS <= 3650 )) || {
  echo "COMMUNICATION_LOG_RETENTION_DAYS must be in 1..3650." >&2; exit 1;
}
python3 - "$APP_DIR" "$STATE_DIR" "$RUNTIME_DIR" "$ENV_FILE" "$NGINX_CONF" <<'PY'
from pathlib import Path
import re
import sys

paths = [Path(value) for value in sys.argv[1:]]
for path in paths:
    if not path.is_absolute() or ".." in path.parts or not re.fullmatch(r"/[A-Za-z0-9._/-]+", str(path)):
        sys.exit(f"Unsafe installation path: {path}")
if len({str(path) for path in paths}) != len(paths):
    sys.exit("APP_DIR, STATE_DIR, RUNTIME_DIR, ENV_FILE and NGINX_CONF must be distinct.")
for index, left in enumerate(paths):
    for right in paths[index + 1:]:
        if left in right.parents or right in left.parents:
            sys.exit(f"Installation paths must not contain one another: {left} / {right}")
PY

python3 - "$SIMULATOR_BIND_ADDRESS" "$SIMULATOR_LAN_CIDR" <<'PY'
import ipaddress
import sys

try:
    bind = ipaddress.ip_address(sys.argv[1])
    network = ipaddress.ip_network(sys.argv[2], strict=False)
except ValueError as error:
    sys.exit(f"Invalid simulator bind address or LAN CIDR: {error}")

if bind.version != 4 or network.version != 4:
    sys.exit("The managed Nginx installer currently requires IPv4 bind and LAN addresses.")
if not (bind.is_loopback or bind.is_private):
    sys.exit("SIMULATOR_BIND_ADDRESS must be loopback or a private IPv4 address.")
if not (network.is_loopback or network.is_private):
    sys.exit("SIMULATOR_LAN_CIDR must be loopback or a private IPv4 network.")
if bind not in network:
    sys.exit("SIMULATOR_BIND_ADDRESS must belong to SIMULATOR_LAN_CIDR.")
PY

src="$(cd "$(dirname "$0")/../.." && pwd)"
service_unit="/etc/systemd/system/$SERVICE_NAME.service"
if [[ "$SIMULATOR_BIND_ADDRESS" != "127.0.0.1" ]]; then
  ip -4 -o address show | awk -v ip="$SIMULATOR_BIND_ADDRESS" '
    { split($4, address, "/"); if (address[1] == ip) found = 1 }
    END { exit !found }
  ' || { echo "SIMULATOR_BIND_ADDRESS is not assigned to this host." >&2; exit 1; }
fi

for path in "$APP_DIR" "$STATE_DIR" "$RUNTIME_DIR" "$ENV_FILE" "$service_unit" "$NGINX_CONF"; do
  [[ ! -e "$path" && ! -L "$path" ]] || {
    echo "Existing deployment object detected ($path). This installer is fresh-install only; it will not overwrite data." >&2
    exit 1
  }
done
id "$SERVICE_NAME" >/dev/null 2>&1 && {
  echo "Dedicated service account $SERVICE_NAME already exists; refusing to reuse it." >&2
  exit 1
}

apt-get update
apt-get install -y --no-install-recommends ca-certificates curl xz-utils build-essential python3 nginx-light sqlite3 rsync iproute2
command -v ss >/dev/null

for port in "$HTTP_PORT" "$API_PORT" "$SIMULATOR_TCP_PORT"; do
  if ss -H -lnt "sport = :$port" | grep -q .; then
    echo "Required TCP port $port is already in use." >&2
    exit 1
  fi
done

free_mb="$(df -Pm / | awk 'NR==2 { print $4 }')"
(( free_mb >= 1800 )) || { echo "At least 1800 MB free on the root filesystem is required." >&2; exit 1; }

case "$(uname -m)" in
  armv7l|armv8l) node_arch=armv7l ;;
  aarch64) node_arch=arm64 ;;
  x86_64) node_arch=x64 ;;
  *) echo "Unsupported CPU architecture: $(uname -m)" >&2; exit 1 ;;
esac
if [[ "$(getconf LONG_BIT)" == 32 && "$node_arch" == arm64 ]]; then
  node_arch=armv7l
fi

tmp="$(mktemp -d /var/tmp/automatrix-simulator.XXXXXXXX)"
swapfile=""
cleanup() {
  if [[ -n "$swapfile" ]] &&
    awk -v file="$swapfile" 'NR > 1 && $1 == file { found = 1 } END { exit !found }' /proc/swaps; then
    if ! swapoff "$swapfile"; then
      echo "Temporary build swap remains active: $swapfile" >&2
      return 1
    fi
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT

total_kb="$(awk '/^MemTotal:|^SwapTotal:/ { total += $2 } END { print total }' /proc/meminfo)"
if (( total_kb < 1000000 )); then
  swapfile="$tmp/build.swap"
  dd if=/dev/zero of="$swapfile" bs=1M count=768 status=none
  chmod 600 "$swapfile"
  mkswap "$swapfile" >/dev/null
  swapon "$swapfile"
fi

archive="node-$NODE_VERSION-linux-$node_arch.tar.xz"
url="https://nodejs.org/dist/$NODE_VERSION"
curl --fail --location --retry 3 "$url/$archive" -o "$tmp/$archive"
curl --fail --location --retry 3 "$url/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
(cd "$tmp"; awk -v archive="$archive" '$2 == archive { print }' SHASUMS256.txt > selected.sha; test -s selected.sha; sha256sum -c selected.sha)

mkdir -p "$RUNTIME_DIR" "$APP_DIR" "$STATE_DIR"
tar -xJf "$tmp/$archive" --strip-components=1 -C "$RUNTIME_DIR"
export PATH="$RUNTIME_DIR/bin:$PATH"
node -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE probe(value INTEGER);INSERT INTO probe VALUES(22)');if(db.prepare('SELECT value FROM probe').get().value!==22)process.exit(1);console.log(process.version,process.arch,'SQLite',db.prepare('SELECT sqlite_version() AS v').get().v);db.close()"

useradd --system --user-group --home-dir "$STATE_DIR" --shell /usr/sbin/nologin "$SERVICE_NAME"
install -d -m 0700 -o "$SERVICE_NAME" -g "$SERVICE_NAME" "$STATE_DIR"
if getent group dialout >/dev/null; then usermod -aG dialout "$SERVICE_NAME"; fi
rsync -a --exclude=.git --exclude=node_modules --exclude=dist --exclude=.env --exclude=data "$src/" "$APP_DIR/"
chown -R "$SERVICE_NAME:$SERVICE_NAME" "$APP_DIR"

run_build() {
  runuser -u "$SERVICE_NAME" -- env \
    PATH="$PATH" HOME="$STATE_DIR" npm_config_jobs=1 MAKEFLAGS=-j1 \
    NODE_OPTIONS=--max-old-space-size=384 "$@"
}

echo "=== Backend install and regression tests ==="
run_build npm --prefix "$APP_DIR/backend" ci --no-audit --no-fund
(cd "$APP_DIR/backend"; run_build node --test --test-concurrency=1)

echo "=== Frontend production build ==="
run_build npm --prefix "$APP_DIR/frontend" ci --no-audit --no-fund
run_build npm --prefix "$APP_DIR/frontend" run build
test -f "$APP_DIR/frontend/dist/index.html"
run_build npm --prefix "$APP_DIR/backend" prune --omit=dev --no-audit --no-fund
rm -rf "$APP_DIR/frontend/node_modules"
chown -R root:root "$APP_DIR" "$RUNTIME_DIR"
chmod 755 "$APP_DIR" "$APP_DIR/frontend" "$APP_DIR/frontend/dist"
find "$APP_DIR/frontend/dist" -type d -exec chmod 755 {} +
find "$APP_DIR/frontend/dist" -type f -exec chmod 644 {} +

install -d -m 0755 "$(dirname "$ENV_FILE")" "$(dirname "$NGINX_CONF")"
cat > "$ENV_FILE" <<ENV
NODE_ENV=production
HOST=127.0.0.1
PORT=$API_PORT
SQLITE_PATH=$STATE_DIR/zero-export.sqlite
CORS_ORIGINS=http://127.0.0.1:$HTTP_PORT
POLLING_SCHEDULER_ENABLED=true
POLLING_CONCURRENCY=$POLLING_CONCURRENCY
MODBUS_POOL_MAX_SIZE=16
COMMUNICATION_LOG_RETENTION_DAYS=$COMMUNICATION_LOG_RETENTION_DAYS
# Per-device desired ON/OFF state is restored from SQLite by the application.
SIMULATOR_TCP_PORT=$SIMULATOR_TCP_PORT
SIMULATOR_BIND_ADDRESS=$SIMULATOR_BIND_ADDRESS
LOG_FILE_ENABLED=false
LOG_LEVEL=warn
ENV
chmod 600 "$ENV_FILE"

if (( SIMULATOR_TCP_PORT < 1024 )); then
  bind_capability="CAP_NET_BIND_SERVICE"
else
  bind_capability=""
fi

cat > "$service_unit" <<UNIT
[Unit]
Description=Automatrix Energy Simulator
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$SERVICE_NAME
Group=$SERVICE_NAME
WorkingDirectory=$APP_DIR/backend
EnvironmentFile=$ENV_FILE
Environment=NODE_OPTIONS=--max-old-space-size=192
ExecStart=$RUNTIME_DIR/bin/node $APP_DIR/backend/src/index.js
Restart=on-failure
RestartSec=5
TimeoutStopSec=30
UMask=0077
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=$STATE_DIR
CapabilityBoundingSet=$bind_capability
AmbientCapabilities=$bind_capability

[Install]
WantedBy=multi-user.target
UNIT

cat > "$NGINX_CONF" <<NGINX
server {
    listen $HTTP_PORT;
    server_name _;
    root $APP_DIR/frontend/dist;
    index index.html;
    server_tokens off;
    allow 127.0.0.1;
    allow $SIMULATOR_LAN_CIDR;
    deny all;
    client_max_body_size 10m;

    location / {
        try_files \$uri \$uri/ /index.html;
    }

    location ~ ^/(api/|health\$|ready\$) {
        set \$simulator_origin_allowed 0;
        if (\$http_origin = "") { set \$simulator_origin_allowed 1; }
        if (\$http_origin = "http://\$http_host") { set \$simulator_origin_allowed 1; }
        if (\$simulator_origin_allowed = 0) { return 403; }
        proxy_pass http://127.0.0.1:$API_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header Origin "";
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }
}
NGINX

nginx -t
systemctl daemon-reload
systemctl start "$SERVICE_NAME"
trap 'systemctl stop "$SERVICE_NAME" >/dev/null 2>&1 || true; echo "INSTALL FAILED at line $LINENO; application stopped." >&2' ERR

ready=0
for attempt in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$API_PORT/ready" >/dev/null; then ready=1; break; fi
  sleep 1
done
(( ready == 1 )) || { echo "Backend readiness did not become healthy." >&2; exit 1; }

systemctl enable --now nginx
systemctl reload nginx
PUBLIC_BASE_URL="http://127.0.0.1:$HTTP_PORT" bash "$APP_DIR/deploy/linux/acceptance.sh"

systemctl restart "$SERVICE_NAME"
ready=0
for attempt in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$API_PORT/ready" >/dev/null; then ready=1; break; fi
  sleep 1
done
(( ready == 1 )) || { echo "Backend did not recover after restart." >&2; exit 1; }

PUBLIC_BASE_URL="http://127.0.0.1:$HTTP_PORT" bash "$APP_DIR/deploy/linux/acceptance.sh"
systemctl enable "$SERVICE_NAME"
systemctl --no-pager status "$SERVICE_NAME"
trap - ERR
echo "INSTALL PASS — backend tests, frontend build, SQLite integrity, all 18 Modbus slaves and service restart verified."
echo "UI port: $HTTP_PORT (trusted LAN allow-list: $SIMULATOR_LAN_CIDR)"
echo "Modbus TCP: $SIMULATOR_BIND_ADDRESS:$SIMULATOR_TCP_PORT (18 unique Unit IDs)"
echo "Persistent SQLite: $STATE_DIR/zero-export.sqlite"
echo "The UI has no application authentication. Keep it on a trusted LAN; do not port-forward it to the public internet."
