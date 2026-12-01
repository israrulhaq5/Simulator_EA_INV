# LEGACY Pi-only helper. This script updates a Pi over SSH; do not use it for the Windows .189 host.
# Windows host deployment: use ../windows/Install-HmiEdge.ps1 via windows/deploy_from_mac.sh instead.
[CmdletBinding()]
param(
    [string]$PiHost = "192.168.100.152",
    [string]$HmiProjectHost = "192.168.100.139"
)

$ErrorActionPreference = "Stop"
$null = Get-Command ssh.exe -ErrorAction Stop
$null = Get-Command scp.exe -ErrorAction Stop

Write-Host "Checking Pi route and detecting this Windows PC's source IP..."
$probe = Test-NetConnection -ComputerName $PiHost -Port 22 -InformationLevel Detailed -WarningAction SilentlyContinue
if (-not $probe.TcpTestSucceeded) {
    throw "Cannot reach SSH on $($PiHost):22. Check LAN and Pi power/network."
}
$clientIp = $probe.SourceAddress.IPAddressToString
if ([string]::IsNullOrWhiteSpace($clientIp)) {
    throw "Could not detect the local source IP used to reach the Pi."
}

$allowedIps = @($clientIp, $HmiProjectHost, "127.0.0.1") | Sort-Object -Unique
$allowCsv = $allowedIps -join ","
Write-Host "Read-only WebView allowlist: $allowCsv"

$tempDir = Join-Path $env:TEMP ("amx-hmi-webview-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $tempDir | Out-Null
$appFile = Join-Path $tempDir "app.py"
$jsFile = Join-Path $tempDir "app.js"
$sourceUrl = "https://raw.githubusercontent.com/israrulhaq5/Simulator_EA_INV/orange-pi/sqlite/hmi-edge/app.py"
$jsUrl = "https://raw.githubusercontent.com/israrulhaq5/Simulator_EA_INV/orange-pi/sqlite/hmi-edge/web/app.js"

try {
    Write-Host "Downloading updated HMI Edge server and UI source..."
    Invoke-WebRequest -UseBasicParsing -Uri $sourceUrl -OutFile $appFile
    if ((Get-Item $appFile).Length -lt 20000) {
        throw "Downloaded app.py is unexpectedly small."
    }
    Invoke-WebRequest -UseBasicParsing -Uri $jsUrl -OutFile $jsFile
    if ((Get-Item $jsFile).Length -lt 1000) {
        throw "Downloaded web/app.js is unexpectedly small."
    }

    Write-Host "Copying server and read-only UI updates to the Pi..."
    & scp.exe -o StrictHostKeyChecking=yes $appFile "root@$($PiHost):/tmp/automatrix-hmi-edge-app.py"
    if ($LASTEXITCODE -ne 0) { throw "SCP upload of app.py failed." }
    & scp.exe -o StrictHostKeyChecking=yes $jsFile "root@$($PiHost):/tmp/automatrix-hmi-edge-app.js"
    if ($LASTEXITCODE -ne 0) { throw "SCP upload of web/app.js failed." }

    $remote = @'
set -euo pipefail
APP_DIR="/opt/automatrix-hmi-edge-bench"
DATA_DIR="/var/lib/automatrix-hmi-edge-bench"
SERVICE="automatrix-hmi-edge-bench.service"
DROPIN="/etc/systemd/system/$SERVICE.d/20-hmi-readonly-view.conf"
PREVIOUS="$APP_DIR/app.py.pre-webview"
PREVIOUS_JS="$APP_DIR/web/app.js.pre-webview"
PREVIOUS_DROPIN="$DROPIN.pre-webview"
HAD_DROPIN=0

test -f "$APP_DIR/app.py"
test -f "$APP_DIR/web/app.js"
test -f "$DATA_DIR/history.sqlite3"
cp -p "$APP_DIR/app.py" "$PREVIOUS"
cp -p "$APP_DIR/web/app.js" "$PREVIOUS_JS"
if [ -f "$DROPIN" ]; then cp -p "$DROPIN" "$PREVIOUS_DROPIN"; HAD_DROPIN=1; fi
restore_previous() {
    cp -p "$PREVIOUS" "$APP_DIR/app.py"
    cp -p "$PREVIOUS_JS" "$APP_DIR/web/app.js"
    if [ "$HAD_DROPIN" -eq 1 ]; then cp -p "$PREVIOUS_DROPIN" "$DROPIN"; else rm -f "$DROPIN"; fi
    systemctl daemon-reload
    systemctl restart "$SERVICE" || true
}
install -o root -g root -m 0644 /tmp/automatrix-hmi-edge-app.py "$APP_DIR/app.py.new"
install -o root -g root -m 0644 /tmp/automatrix-hmi-edge-app.js "$APP_DIR/web/app.js.new"
python3 -m py_compile "$APP_DIR/app.py.new"
mv -f "$APP_DIR/app.py.new" "$APP_DIR/app.py"
mv -f "$APP_DIR/web/app.js.new" "$APP_DIR/web/app.js"

mkdir -p "$(dirname "$DROPIN")"
cat > "$DROPIN" <<'EOF'
[Service]
Environment=AUTOMATRIX_HMI_VIEW_BIND=0.0.0.0
Environment=AUTOMATRIX_HMI_VIEW_PORT=8082
Environment=AUTOMATRIX_HMI_VIEW_ALLOWED_IPS=__ALLOWLIST__
Environment=AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS=__HMI_ORIGIN__
EOF

systemctl daemon-reload
if ! systemctl restart "$SERVICE"; then
    restore_previous
    exit 1
fi
ready=0
for attempt in $(seq 1 10); do
    if systemctl is-active --quiet "$SERVICE" && ss -lntH 'sport = :8082' | grep -q . && python3 -c 'import urllib.request; r=urllib.request.urlopen("http://127.0.0.1:8082/api/health", timeout=2); assert r.status == 200' >/dev/null 2>&1; then
        ready=1
        break
    fi
    sleep 1
done
if [ "$ready" -ne 1 ]; then
    restore_previous
    exit 1
fi
python3 - <<'PY'
import sqlite3
path = "/var/lib/automatrix-hmi-edge-bench/history.sqlite3"
db = sqlite3.connect("file:" + path + "?mode=ro", uri=True, timeout=5)
result = db.execute("PRAGMA quick_check").fetchone()[0]
db.close()
assert result == "ok", result
print("SQLITE INTEGRITY: PASS")
PY
rm -f "$PREVIOUS" "$PREVIOUS_JS" "$PREVIOUS_DROPIN" /tmp/automatrix-hmi-edge-app.py /tmp/automatrix-hmi-edge-app.js
'@
    $remote = $remote.Replace("__ALLOWLIST__", $allowCsv).Replace("__HMI_ORIGIN__", "http://$HmiProjectHost")

    Write-Host "Installing read-only WebView listener. Existing SQLite history is preserved..."
    $remote | & ssh.exe -o StrictHostKeyChecking=yes "root@$PiHost" "bash -s"
    if ($LASTEXITCODE -ne 0) {
        throw "Pi-side update failed. The deployment script attempted to restore the previous app.py and app.js; SQLite was not deleted."
    }

    Write-Host "Testing TCP/8082 from this Windows PC..."
    $webProbe = Test-NetConnection -ComputerName $PiHost -Port 8082 -WarningAction SilentlyContinue
    if (-not $webProbe.TcpTestSucceeded) {
        throw "Pi service is active, but TCP/8082 is not reachable from this PC. Check firewall/routing."
    }

    $health = Invoke-RestMethod -Uri "http://$($PiHost):8082/api/health" -TimeoutSec 8
    if (-not $health.ok) { throw "Read-only WebView health check did not return ok=true." }

    Write-Host "WEBVIEW HEALTH: PASS"
    Write-Host "URL: http://$($PiHost):8082/"
    Write-Host "Refresh the Haiwell project page; keep the WebView URL at http://$($PiHost):8082/."
}
finally {
    Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
}
