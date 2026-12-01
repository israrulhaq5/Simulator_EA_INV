# Automatrix HMI Edge — v2.0.1 recovery candidate

Recovered from the damaged v2.0.1 archive via Actions run 46568228837. Backend, configuration, HMI template and original tests are retained; missing frontend JS/CSS and damaged HTML tail are reconstructed, not byte-identical original files. The bench simulator and installer are adapted from the earlier pilot. No Simulator Node.js application or database changes.

## Local development

`bash test.sh` then `bash run_local.sh` (Python 3, local port 8080). Demo mode uses synthetic readings. No device writes are implemented. Default Modbus registers are an illustrative bench map only. HMI Push requires a token of at least 16 characters and actual verified HMI tag mapping before enabling the supplied script. Do not expose the service to an untrusted network: administrative endpoints are intended for a trusted network, not public internet access.

## Release restrictions

Native Haiwell acceptance, physical register mapping, target board/OS, static IP, systemd deployment and hardware acceptance remain pending. The Linux installer is not executed during local software qualification. Separate HMI Edge SQLite database; never replace native Haiwell or Simulator databases.


## Haiwell LAN ingest (restricted)
The dashboard/admin listener stays on loopback (127.0.0.1:8080). A second optional listener can expose only `POST /api/ingest` and its CORS preflight; it never serves dashboard, history, status, or configuration routes. Enable it only with an explicit source-IP allowlist:
- `AUTOMATRIX_HMI_INGEST_BIND=0.0.0.0`
- `AUTOMATRIX_HMI_INGEST_PORT=8081`
- `AUTOMATRIX_HMI_INGEST_ALLOWED_IPS=192.168.100.139` (current Haiwell HMI address; update only if its address changes)

The listener refuses startup when the allowlist is missing. The API still requires HMI Push mode and a 16+ character token. Keep the admin UI on the SSH tunnel; do not expose port 8080 to the LAN. The HMI script is intentionally disabled until tag values/engineering units are checked against the live HMI and the token is configured. It reads existing `GRID`, `GEN1`, `GEN2`, `INV1`, and `INV2` tags; no meter writes are performed.


## Haiwell WebView dashboard (read-only, port 8082)
A separate optional listener serves the dashboard inside the Haiwell HTML/WebView object without exposing configuration or control writes. The main admin listener remains loopback-only on port 8080. The WebView listener allows only GET access to the dashboard assets, health/status/latest/history/analytics and CSV export. POST and OPTIONS are rejected, and the source peer IP is mandatory.

Set these service environment variables only after choosing the actual HMI/WebView client IP:
- `AUTOMATRIX_HMI_VIEW_BIND=0.0.0.0`
- `AUTOMATRIX_HMI_VIEW_PORT=8082`
- `AUTOMATRIX_HMI_VIEW_ALLOWED_IPS=127.0.0.1,<HMI-WebView-client-IP>,192.168.100.139`
- `AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS=http://192.168.100.139`

The Haiwell project URL is `http://192.168.100.189:8082/`. The configuration navigation and manual poll control are hidden on this read-only listener. Keep the dashboard in DEMO until actual Haiwell data is verified; the listener does not itself enable HMI Push.


## Windows LAN host deployment

The Windows deployment target is the dedicated PC at `192.168.100.189`. The Haiwell HMI at `192.168.100.139` opens the read-only dashboard at `http://192.168.100.189:8082/` and sends authenticated samples to `http://192.168.100.189:8081/api/ingest`.

The Windows installer is `deploy/Install-Windows-HMI-Edge.ps1`. From an elevated PowerShell window, run:

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force
$installer = Join-Path $env:TEMP 'Install-Windows-HMI-Edge.ps1'
Invoke-WebRequest -UseBasicParsing 'https://raw.githubusercontent.com/israrulhaq5/Simulator_EA_INV/orange-pi/sqlite/hmi-edge/deploy/Install-Windows-HMI-Edge.ps1' -OutFile $installer
& $installer
```

It installs the Python standard-library application under Program Files, keeps SQLite/configuration under ProgramData, and starts it at boot through Task Scheduler. It creates a secure HMI token and displays it once at the end for entry into the native Haiwell script. It uses:
- `127.0.0.1:18080` for administration only;
- `0.0.0.0:8081` for the allowlisted, token-protected HMI ingest endpoint;
- `0.0.0.0:8082` for the allowlisted read-only HMI WebView.

The installer does not modify the existing Simulator or its ports `8080` and `502`. It preserves the Historian SQLite database on upgrades. During a Windows upgrade it stops its own scheduled task before ACL repair, then verifies direct access to `config.json`, the ingest token, `history.sqlite3`, and any existing SQLite `-wal`, `-shm`, or rollback-journal sidecars. The HTTP acceptance probes explicitly send a body only for the ingest authentication test and disable connection reuse / `Expect: 100-continue` to match the local HTTP/1.0 listeners. Run PowerShell as Administrator and execute the installer from the release branch. The installer verifies Python tests, listener health, WebView read-only behavior and SQLite integrity before reporting success.
