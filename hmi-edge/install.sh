#!/usr/bin/env bash
set -euo pipefail

APP_NAME="automatrix-hmi-edge"
APP_DIR="/opt/${APP_NAME}"
SERVICE_NAME="${APP_NAME}.service"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REQUESTED_USER="${SUDO_USER:-${USER:-}}"
APP_USER="${REQUESTED_USER}"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Please run: sudo bash install.sh"
  exit 1
fi
# Never run the web application as root just because installation was started
# from a root shell. Use a dedicated, unprivileged system account in that case.
if [[ -z "${APP_USER}" || "${APP_USER}" == "root" ]]; then
  APP_USER="automatrix"
  if ! id "${APP_USER}" >/dev/null 2>&1; then
    useradd --system --user-group --home-dir "${APP_DIR}" --shell /usr/sbin/nologin "${APP_USER}"
  fi
elif ! id "${APP_USER}" >/dev/null 2>&1; then
  echo "Linux user '${APP_USER}' does not exist. Create/choose the correct Orange Pi user first."
  exit 1
fi
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 is required. Install it with: sudo apt update && sudo apt install -y python3"
  exit 1
fi
if command -v ss >/dev/null 2>&1 && ss -ltnH 'sport = :80' 2>/dev/null | grep -q .; then
  echo "TCP port 80 is already in use. Stop the existing web service or choose a different port before installing."
  exit 1
fi

echo "[1/5] Installing application files..."
install -d -o "${APP_USER}" -g "$(id -gn "${APP_USER}")" "${APP_DIR}"
cp -a "${SCRIPT_DIR}/app.py" "${SCRIPT_DIR}/web" "${SCRIPT_DIR}/tools" "${SCRIPT_DIR}/tests" "${SCRIPT_DIR}/docs" "${SCRIPT_DIR}/config.example.json" "${SCRIPT_DIR}/README.md" "${APP_DIR}/"
install -d -o "${APP_USER}" -g "$(id -gn "${APP_USER}")" "${APP_DIR}/data"
chown -R "${APP_USER}:$(id -gn "${APP_USER}")" "${APP_DIR}"

echo "[2/5] Creating systemd service..."
cat > "/etc/systemd/system/${SERVICE_NAME}" <<EOF
[Unit]
Description=Automatrix HMI Edge
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${APP_USER}
Group=$(id -gn "${APP_USER}")
WorkingDirectory=${APP_DIR}
Environment=PYTHONUNBUFFERED=1
Environment=AUTOMATRIX_BIND=0.0.0.0
Environment=AUTOMATRIX_PORT=80
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
ExecStart=/usr/bin/python3 ${APP_DIR}/app.py
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=${APP_DIR}/data

[Install]
WantedBy=multi-user.target
EOF

echo "[3/5] Enabling service..."
systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"

echo "[4/5] Starting service..."
systemctl restart "${SERVICE_NAME}"

echo "[5/5] Checking service..."
sleep 2
systemctl --no-pager --full status "${SERVICE_NAME}" || true

IP_ADDR="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
echo "Installation complete."
echo "Open: http://${IP_ADDR:-ORANGE_PI_IP}/"
echo "Logs: sudo journalctl -u ${SERVICE_NAME} -f"
echo "Default mode: DEMO (no physical Modbus device is contacted)."
