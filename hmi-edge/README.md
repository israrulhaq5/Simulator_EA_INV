# Automatrix HMI Edge — v2.0.2 recovery candidate

Recovered from the damaged v2.0.1 archive via Actions run 46568228837. Backend, configuration, HMI template and original tests are retained; missing frontend JS/CSS and damaged HTML tail are reconstructed, not byte-identical original files. The bench simulator and installer are adapted from the earlier pilot. No Simulator Node.js application or database changes.

## Local development

`bash test.sh` then `bash run_local.sh` (Python 3, local port 8080). Demo mode uses synthetic readings. No device writes are implemented. Default Modbus registers are an illustrative bench map only. HMI Push requires a token of at least 16 characters and actual verified HMI tag mapping before enabling the supplied script. Do not expose the service to an untrusted network: administrative endpoints are intended for a trusted network, not public internet access.

## Release restrictions

Native Haiwell acceptance, physical register mapping, target board/OS, static IP, Linux/systemd deployment and hardware acceptance remain separate gates. The Windows PC service deployment is documented below and does not imply native HMI acceptance. Separate HMI Edge SQLite database; never replace native Haiwell or Simulator databases.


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

The Haiwell project URL is `http://192.168.100.189:8082/`. The configuration navigation and manual poll control are hidden on this read-only listener. For local development, DEMO remains available. The Windows production installer explicitly forces HMI Push, refuses DEMO/Modbus fallback, and reports waiting for the first Haiwell payload until real data arrives.


## Windows LAN host deployment

The production host is the Windows PC at `192.168.100.189`; the Haiwell HMI client is `192.168.100.139`. The actual HMI WebView URL is **http://192.168.100.189:8082/**. The HMI Push endpoint is `http://192.168.100.189:8081/api/ingest`.

### Deploy from the Mac over the existing SSH connection

The Windows package is copied from this feature branch and installed over SSH; no RDP or reboot is required. Use the SSH alias already configured on the Mac, or set the Windows account explicitly. The SSH session must already have an elevated local-administrator token:

```bash
HMI_EDGE_SSH_TARGET='windows-user@192.168.100.189' \
  HMI_EDGE_SSH_KEY="$HOME/.ssh/id_ed25519" \
  HMI_EDGE_TOKEN_FILE="$HOME/.config/automatrix/hmi-edge-token-20261201.txt" \
  bash hmi-edge/windows/deploy_from_mac.sh
```

If SSH config already supplies the username and key, set only `HMI_EDGE_SSH_TARGET`. Set repository variable `HMI_EDGE_SSH_TARGET` if the self-hosted Mac runner needs an explicit Windows username, for example `Administrator@192.168.100.189`. The script clones `feat/windows-hmi-edge-host-20261201`, copies the `hmi-edge` package to the Windows user's home directory with SCP, and runs `windows/Install-HmiEdge.ps1` over SSH. The installer refuses to run if the PC does not already own `192.168.100.189` or the SSH session is not elevated. It does not change the PC's IP address.

The feature branch also has a one-time deployment job gated by a push commit message containing `[deploy-windows]`. It runs only after the self-hosted Mac CI/browser job passes, and only on the self-hosted Mac runner. The token is captured from SSH output into a mode-`0600` file in the runner's temporary directory, encrypted with RSA-OAEP/SHA-256 using the public handoff key, and uploaded only as a one-day encrypted artifact. The plaintext file is deleted after encryption and by the unconditional cleanup step; token-bearing SSH output is redacted before it reaches logs. The matching private key is held outside GitHub in the deployment operator's secure working environment.

### Installed layout and service

- Application: `C:\ProgramData\Automatrix\HMI-Edge`
- Persistent configuration and SQLite database: `C:\ProgramData\Automatrix\HMI-Edge\Data`
- Rotating service logs: `C:\ProgramData\Automatrix\HMI-Edge\Data\Logs\service.log`
- Windows service: `AutomatrixHmiEdge`, Automatic startup, dedicated `NT SERVICE\AutomatrixHmiEdge` virtual account
- Python worker supervision: automatic restart after process exit or failed loopback health probes; Windows SCM recovery restarts a failed service host
- Upgrade rollback: previous application code is backed up; failed upgrades restore previous code/configuration while preserving the Data directory

The installer uses an existing Python 3.9+ installation and the Windows .NET Framework compiler; it adds no Python package dependencies. The service account has read/execute access to application/runtime files and modify access only to the persistent Data directory. Service logs rotate at 5 MB with bounded generations.

### Listener and firewall contract

| Service | Bind | Port | Access |
|---|---|---:|---|
| Historian administration | `127.0.0.1` | `18080` | Localhost only |
| HMI Push ingest | `0.0.0.0` | `8081` | Token + source IP `192.168.100.139` |
| Read-only WebView | `0.0.0.0` | `8082` | GET-only + source IP `192.168.100.139` |

Windows Firewall creates exactly two inbound allow rules: TCP 8081 and TCP 8082 from `192.168.100.139` only. Port 18080 has no LAN allow rule and is loopback-bound. The existing Simulator HTTP listener on `.189:8080` and Modbus TCP listener on `.189:502` are not stopped, reconfigured, replaced, or used by HMI Edge.

The service environment uses the required `AUTOMATRIX_*` values, including `AUTOMATRIX_REQUIRE_CONFIG=1`. The production application refuses to start or save configuration in DEMO/Modbus mode and requires an HMI Push token of at least 32 random bytes. The illustrative Modbus register map remains dormant and is not treated as a real meter mapping.

### Token, database and acceptance

The installer sets `mode=hmi_push`, preserves any existing valid HMI token (including the legacy token file when the JSON config is malformed), or generates a new 48-byte cryptographically random token. A malformed existing config is copied to `Data\config.json.invalid.<timestamp>` and replaced only after the previous service is stopped; rollback restores the original bytes. The active token is stored only in `Data\config.json`, never in Git, the service environment file, or service logs. The token is printed once in the interactive SSH deployment output for the owner to configure in the native Haiwell script; keep that output private. A legacy duplicate token file is removed after successful migration.

No synthetic DEMO samples are written to the production historian. A fresh database reports that it is waiting for the first HMI payload. The old Pi database is not copied or migrated, and the existing Windows Data directory is never replaced during upgrade.

Before reporting install success, the installer runs Python compilation, the existing unit suite, a disposable authenticated-ingest/duplicate-protection smoke test, WebView GET/POST checks, listener and firewall verification, SQLite `PRAGMA quick_check`, persistence across service restart, and read-only reachability checks for the existing Simulator HTTP/Modbus listeners. The previous Task Scheduler runner, if present, is stopped and left disabled; the native Windows service owns startup.

**Actual Haiwell panel acceptance is still manual:** open `http://192.168.100.189:8082/` on the HMI at `192.168.100.139`, verify the page renders, then configure the returned token in the native HMI script and confirm the first real payload. This coding/deployment lane does not modify `HMI AIO.hwdev` or native Haiwell scripts and does not claim HMI acceptance.
