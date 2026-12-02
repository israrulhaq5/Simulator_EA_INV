# Automatrix HMI Edge — Python + SQLite Historian

**Application version:** 2.0.1  
**Repository:** [israrulhaq5/Simulator_EA_INV](https://github.com/israrulhaq5/Simulator_EA_INV)  
**Branch:** orange-pi/sqlite  
**Source path:** hmi-edge/  
**Current handoff:** [docs/hmi-edge/WORKING-STATE.md](../docs/hmi-edge/WORKING-STATE.md)

Automatrix HMI Edge is a standalone monitoring dashboard and historian. It is separate from the Node.js Energy Simulator and the native Haiwell project. Production data arrives from the Haiwell HMI through the authenticated HMI Push API; optional Modbus TCP is for isolated bench testing only.

## Capabilities

- Demo, Haiwell HMI Push and optional read-only Modbus TCP bench modes.
- SQLite WAL historian, measurement indexing, retention and duplicate protection.
- Live KPIs, electrical gauges and power-balance views.
- Trend ranges: 1h, 6h, 24h, 7d, 30d and 90d.
- Line, area and column charts; bucketed average/min/max/last/count.
- Statistical summaries, previous-period comparison, data-quality insights and observations.
- Health/status/history/analytics APIs and CSV export.
- Separate admin, ingest-only and read-only WebView listeners.

## Current Windows LAN deployment

**Windows host:** 192.168.100.189  
**Haiwell HMI:** 192.168.100.139  
**HMI WebView:** http://192.168.100.189:8082/

Browser access:
- Windows host itself: http://127.0.0.1:8082/
- Haiwell HMI at 192.168.100.139: http://192.168.100.189:8082/
- The owner ran the exact-IP WebView authorization helper for **192.168.100.75**. Windows reported `HMI EDGE WEBVIEW ACCESS: PASS`; owner screenshots confirm Mac Chrome and the Haiwell HMI WebView both render the dashboard.
- Current WebView peer allowlist: `127.0.0.1`, `192.168.100.139` (Haiwell), `192.168.100.75` (Mac browser). The ingest allowlist remains `127.0.0.1,192.168.100.139`; the Mac IP was not added to ingest.
- If the Mac DHCP address changes, rerun the exact-IP helper on Windows for the new observed address. The helper self-elevates, backs up the supervisor, changes only the WebView allowlist and TCP/8082 rule, restarts only the HMI Edge scheduled task and verifies localhost HTTP 200:

      $u='https://raw.githubusercontent.com/israrulhaq5/Simulator_EA_INV/6f1e81fdd775f32227f08713ad679d07581bc6a6/hmi-edge/deploy/Authorize-HMI-WebView-Client.ps1'
      $p=Join-Path $env:TEMP 'Authorize-HMI-WebView-Client.ps1'
      [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
      Invoke-WebRequest -UseBasicParsing -Uri $u -OutFile $p
      Unblock-File -LiteralPath $p
      & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $p -ClientIP 192.168.100.75

- The helper did not add the Mac IP to the HMI Push/ingest allowlist and did not enable Windows Firewall. Do not authorize the entire LAN subnet.

| Listener | Bind | Port | Access |
|---|---|---:|---|
| Administration | 127.0.0.1 | 18080 | Local PC only |
| HMI Push | 0.0.0.0 | 8081 | API token + source-IP allowlist |
| Read-only WebView | 0.0.0.0 | 8082 | GET-only + source-IP allowlist |

The existing Simulator on .189:8080 and Modbus TCP on .189:502 are independent and must not be changed.

### Installed paths

- Application: C:\Program Files\Automatrix\HMI Edge
- Persistent Data: C:\ProgramData\Automatrix\HMI-Edge\Data
- Logs: C:\ProgramData\Automatrix\HMI-Edge\Logs

The deployed startup model is a Windows Scheduled Task named Automatrix HMI Edge, triggered at startup and running as SYSTEM. This is not a native Windows service. A least-privilege runtime identity remains a hardening item.

The installer creates inbound Firewall allow rules for TCP 8081 and 8082 from 192.168.100.139. The target Windows Firewall profile is currently reported disabled, so effective firewall enforcement remains pending. Do not assume the IP allowlist is protected by the host firewall until the profile and effective rules are verified.

The deployed application is in HMI Push mode and waits for the first real HMI payload. The production token is stored only in protected Windows Data files. Never put the token in Git, documentation, screenshots or service logs. Owner screenshots show zero historian samples / waiting state; WebView reachability is not proof of ingestion.

The HMI AIO project baseline in Drive (2026-12-01) showed Haiwell warning `LAN access password is empty`. The current setting has not been re-verified. The owner must set/verify a non-empty Haiwell LAN access password before relying on remote/LAN access. This is separate from the HMI Edge ingest token; do not put either credential in this repository.

## Haiwell integration

Template: [web/HAIWELL_AJAX_INTEGRATION.js](web/HAIWELL_AJAX_INTEGRATION.js)  
One-shot no-token connectivity probe: [web/HAIWELL_CONNECTIVITY_DIAGNOSTIC.js](web/HAIWELL_CONNECTIVITY_DIAGNOSTIC.js)  
Mapping reference: [docs/HAIWELL-TAG-MAPPING.md](docs/HAIWELL-TAG-MAPPING.md)

The combined connectivity probe is run once from Haiwell Script Editor (never cyclically). It sends GET `/api/health` to TCP/8082 and a tokenless JSON POST to TCP/8081 `/api/ingest`. Actual Haiwell acceptance on 2026-12-02 returned GET HTTP 200 and POST HTTP 401; Edge confirmed the JSON body parsed and the missing token was correctly rejected. No historian sample was accepted. This verifies transport/body parsing only; authenticated production ingestion still requires verified live tags and private token configuration.

The previous PV-DG-bound script is historical reference only. The active HMI AIO script is project-neutral, uses the verified Common.Ajax(options) transport, contains no old-project tag references and keeps push disabled until the real native variable map is supplied. Its only native binding point is HMI_AIO_NATIVE_ADAPTER.readSnapshot(), which returns null by default. The private token is configured locally only; no production mapping or zero substitution is assumed.


## HMI AIO integration (contract v1.0)

The active [Haiwell ES3 integration script](web/HAIWELL_AJAX_INTEGRATION.js) sends a versioned snapshot to the existing authenticated HMI Push endpoint using the verified Common.Ajax(options) transport.

- Contract and local import steps: [HMI AIO Edge contract](docs/HMI-AIO-EDGE-CONTRACT.md).
- Native binding is isolated in HMI_AIO_NATIVE_ADAPTER.readSnapshot(); it intentionally returns null until the real HMI AIO variable map is supplied.
- EDGE_PUSH_ENABLED and EDGE_MAPPING_CONFIRMED both default to false. No native tags are assumed and the default template sends no sample.
- The deployed API's values object is the keyed metrics map. Each metric has a finite numeric value, unit and optional label.
- Missing values are omitted and downgrade good quality to partial; explicit measured zero is preserved.
- Retries are bounded and reuse the exact event ID/body so Edge deduplication remains effective.
- The old PV-DG tag map is historical reference only and must not be copied into blank HMI AIO.

Windows installation, token, SQLite data and existing Simulator listeners are unchanged. Owner-side `EDGE_TEST.TestValue` reads and local JSON payload generation (262–263 bytes) were verified; this is only a test binding, not a production variable map. A native `.hwdev` and `.hwrun` artifact are present in Drive, but no compiler log/result has been independently inspected. Local compile confirmation, production tag mapping and first authenticated real sample remain owner-side acceptance gates.

## Local development and tests

Requirements: Python 3.9+; the application uses the Python standard library.

    cd hmi-edge
    bash test.sh
    node --check web/HAIWELL_AJAX_INTEGRATION.js
    node --check web/HAIWELL_CONNECTIVITY_DIAGNOSTIC.js
    node tests/haiwell_integration.test.cjs
    bash run_local.sh

Local demo defaults to loopback port 8080. The Modbus bench uses its own local simulator/port. Do not run the local default listener on the Windows Simulator host where port 8080 is already occupied; use an isolated machine or set the local admin port explicitly.

Latest self-hosted Mac verification:
- [HMI AIO Chromium browser acceptance — 46864861557](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557) on HMI Edge subtree head `a35a6d3059bd14d2acf51aefd4963520afcd76f1`.
- [Simulator Backend CI — 46864973555](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864973555) on branch head `15d6956d902770702c96cad51f5c43af89d58243`.
- [Chromium evidence artifact — 15594348776](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557/artifacts/15594348776).
- Backend workflow confirms 33/33 HMI Edge Python tests, frontend production build and the 21-case Haiwell ES3/runtime matrix PASS. The matrix includes status fields returned in Haiwell error objects.

## Windows installation and upgrade

Installer: [deploy/Install-Windows-HMI-Edge.ps1](deploy/Install-Windows-HMI-Edge.ps1)  
Startup supervisor: [deploy/Start-Windows-HMI-Edge.ps1](deploy/Start-Windows-HMI-Edge.ps1)

Run the installer from an elevated PowerShell session on the target PC, or use the approved Mac-to-Windows SSH workflow. The installer pins a tested source release, runs Python compilation and tests before installation, preserves the Data directory, repairs persistent file ACLs safely, configures the three listeners and scoped Firewall rules, registers the startup/restart task, and checks WebView read-only behavior, ingest authentication, SQLite integrity and existing Simulator listener reachability.

The live Windows installation was verified on 2026-12-01. On 2026-12-02, the owner confirmed Mac Chrome access from 192.168.100.75 and actual Haiwell WebView rendering from .139. The owner also verified the `EDGE_TEST.TestValue` native read and local JSON payload construction. The tokenless POST diagnostic returned HTTP 401 after successful JSON parsing; it did not write a sample. The first authenticated real HMI payload remains a field-acceptance gate. See the [current working state](../docs/hmi-edge/WORKING-STATE.md), project context, plan, TODO and acceptance record.

## Safety and separation

- Monitoring and historian only; no Modbus writes, inverter commands or native HMI writes.
- Keep administration on loopback.
- Restrict ingest and WebView to the actual HMI IP.
- Do not change the Simulator on TCP 8080 or Modbus TCP 502.
- Do not modify HMI AIO.hwdev or native Haiwell scripts in this module.
- Do not migrate the previous Pi database without inspecting its contents and receiving owner approval.
- Do not write synthetic/demo readings to the production historian.
- Never commit or log the HMI API token.
- Never commit or share the Haiwell LAN access password; verify it is non-empty locally before remote/LAN access.


HMI AIO generic integration v1.0 and callback hardening are committed on `orange-pi/sqlite` at code head `f6b515983412f62ce8fa47abd9fa261c2ac5cf4a`. Latest exact-head Backend CI [46864973555](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864973555) and Chromium browser acceptance [46864861557](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557) both PASS; the backend run is on the current branch head and the browser run is on the latest HMI Edge subtree head. The 21-case runtime matrix covers payload shape, callback status strings and objects, missing/partial values, explicit zero, UTF-8 framing, retry bounds, duplicate acknowledgements and byte-identical downloadable script. This is software acceptance only: native project compile confirmation, production variable binding and first authenticated real sample remain field gates.


### Actual Haiwell transport test — 2026-12-02

Owner executed `web/HAIWELL_CONNECTIVITY_DIAGNOSTIC.js` on the native Haiwell panel. GET health returned HTTP 200 (Edge 2.0.1); tokenless JSON POST returned HTTP 401, and the Edge log explicitly confirmed successful JSON parsing followed by missing-token rejection. The transport test is PASS. Live tag mapping, authenticated push, and historian/dashboard verification remain pending.


## PMO continuation — local authentication handoff (2026-12-02)

- [Verified local credential handoff and field acceptance](../docs/hmi-edge/LOCAL-AUTH-HANDOFF.md). Existing token location confirmed from installer and server source; no credential retrieved, printed or rotated by PMO.
- Native test-variable runtime and JSON generation are accepted as probe evidence only. Full current native compile, real production tag map and authenticated genuine sample remain pending.
- Manual authenticated acceptance with scheduler OFF is distinct from approval of unattended cyclic push. Do not save a plaintext credential in shared/synced project artifacts.
- Windows installer currently prints the credential; source hardening remains open. No Windows configuration, database, native project or Simulator service changed.
