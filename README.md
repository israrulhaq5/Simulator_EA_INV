# Automatrix Energy Simulator

Portable EMS / Modbus simulator package built with Node.js 22, Express, React and SQLite. The package is not Orange Pi-specific: its simulator runtime supports ARMv7, ARM64 and x86-64 Linux hosts. A managed installer is provided for Debian/Ubuntu-compatible Linux with systemd.

## Included software

- 32 manual-derived device/register profiles and 32 corresponding simulator devices.
- One shared Modbus TCP listener by default (port 502), with optional dedicated per-device TCP ports; Unit IDs 1–18 and 21–34.
- Modbus TCP/RTU client transport, register decoding/encoding, polling, communication history and system diagnostics.
- Modbus forwarding gateway, traffic analyzer and configurable write-through mappings.
- SQLite persistence using Node.js built-in `node:sqlite`; no MongoDB server is required.
- React operations console and Express REST API.
- Fresh-install Linux installer, service configuration, acceptance checks and portable deployment documentation.


## Automatrix HMI Edge — separate Python + SQLite historian

**Status (2026-12-02): Edge software and exact-head Mac CI/browser acceptance PASS; Mac Chrome and Haiwell WebView rendering verified by owner; authenticated production HMI AIO sample remains pending.**

Automatrix HMI Edge is a standalone monitoring, analytics and historian companion. Its code is maintained in this repository, not inside the native Haiwell project.

- **GitHub source:** [israrulhaq5/Simulator_EA_INV](https://github.com/israrulhaq5/Simulator_EA_INV)
- **Branch:** orange-pi/sqlite
- **Code:** [hmi-edge/](hmi-edge/)
- **Current working state / handoff:** [docs/hmi-edge/WORKING-STATE.md](docs/hmi-edge/WORKING-STATE.md)
- **Project context:** [docs/hmi-edge/PROJECT_CONTEXT.md](docs/hmi-edge/PROJECT_CONTEXT.md)
- **Development plan:** [docs/hmi-edge/PLAN.md](docs/hmi-edge/PLAN.md)
- **Live TODO:** [docs/hmi-edge/TODO.md](docs/hmi-edge/TODO.md)
- **Drive asset inventory:** [docs/hmi-edge/DRIVE_ASSETS.md](docs/hmi-edge/DRIVE_ASSETS.md)
- **Module guide:** [hmi-edge/README.md](hmi-edge/README.md)

### Purpose and separation

The Haiwell HMI already reads external Modbus registers. In production, it sends a timestamped snapshot through its native Common.Ajax(options) function. HMI Edge authenticates the payload, stores it in its own SQLite historian, and serves a read-only WebView.

This package is deliberately separate from:
- The Node.js/React Energy Simulator and its database.
- The native HMI AIO.hwdev project and its runtime databases.
- Native Haiwell Script Tasks and native Historian work in [PV-DG-Haiwell-HMI-only](https://github.com/israrulhaq5/PV-DG-Haiwell-HMI-only).

Do not merge these data stores or overwrite native HMI files from this repository. The illustrative Modbus register map is for bench testing only; production acquisition is HMI Push.

### Current LAN topology

| Component | Address | Purpose |
|---|---|---|
| Existing Simulator web app | 192.168.100.189:8080 | Existing application; do not touch |
| Existing Modbus TCP simulator | 192.168.100.189:502 | Existing listener; do not touch |
| Historian administration | 127.0.0.1:18080 | Local PC only |
| HMI Push ingest | 192.168.100.189:8081 | Token-protected POST |
| Read-only Historian WebView | 192.168.100.189:8082 | GET-only HMI dashboard |
| Haiwell HMI | 192.168.100.139 | Push source and WebView client |

**HMI WebView URL:** http://192.168.100.189:8082/

Windows paths:
- Application releases: C:\Program Files\Automatrix\HMI Edge
- Persistent configuration and SQLite: C:\ProgramData\Automatrix\HMI-Edge\Data
- Logs: C:\ProgramData\Automatrix\HMI-Edge\Logs

### Verified deployment and integration status — 2026-12-02

- Windows PC 192.168.100.189 has HMI Edge installed; its startup task and Python worker are active.
- The three Historian listeners, /api/health, WebView assets, HMI Push authentication rejection and SQLite integrity were checked.
- PRAGMA quick_check returned ok; database/configuration/token preservation and restart persistence were checked.
- Existing Simulator ports 8080 and 502 remained available and were not changed.
- Test samples IDs 1 and 2 and their ten measurement rows were removed using guarded identity/count checks. No synthetic Demo readings are intended to remain in the production historian.
- PR #44 is merged to orange-pi/sqlite. The PR #44 merge-baseline self-hosted Mac checks passed: [HMI Edge browser acceptance](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241798) and [Simulator Backend CI](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241930).

**HMI AIO integration:** the active [generic ES3 script](hmi-edge/web/HAIWELL_AJAX_INTEGRATION.js) uses a versioned project-neutral payload and an intentionally unbound native adapter. It has no legacy PV-DG tag references. Owner-side `EDGE_TEST.TestValue` reads and JSON payload generation have been verified; the one-shot tokenless JSON POST was correctly rejected with HTTP 401 and created no sample. The latest self-hosted Mac backend CI [46864973555](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864973555) PASS on branch head `15d6956d902770702c96cad51f5c43af89d58243`; Chromium browser acceptance [46864861557](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557) PASS on HMI Edge subtree head `a35a6d3059bd14d2acf51aefd4963520afcd76f1`. The browser evidence artifact is [15594348776](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557/artifacts/15594348776). The 21-case ES3/runtime matrix tests HTTP status fields on Haiwell error objects. Native compile result, production tag map and first authenticated sample remain pending. Keep both production gates false; never commit or log the private token.

**WebView access:** owner ran the exact-IP authorization helper for Mac browser `192.168.100.75`; Mac Chrome and the Haiwell HMI `.139` both rendered the read-only dashboard. This changes WebView access only; the ingest allowlist remains HMI-only. Windows Firewall was reported disabled, so effective host-firewall enforcement remains unverified. The startup model is the `Automatrix HMI Edge` SYSTEM Scheduled Task, not a native Windows service; a least-privilege runtime identity remains a hardening task. The 2026-12-01 HMI AIO Drive baseline also showed a Haiwell `LAN access password is empty` warning; the current setting must be re-verified and secured locally before relying on remote/LAN access. This password is separate from the HMI Edge API token and must never be stored in Git.

### Operating boundaries

- Never stop, reconfigure or replace Simulator listeners 8080 / 502.
- Do not change the Windows PC IP or reboot without explicit approval.
- Do not migrate the old Pi historian database or insert synthetic production samples.
- Do not modify HMI AIO.hwdev or native Haiwell scripts in this coding lane.
- Keep admin on loopback; restrict ingest and WebView to the HMI IP.
- No production register map is enabled without verified source documentation and owner approval.

For implementation history, acceptance evidence, the current plan and next actions, use the linked project context, plan and TODO files above.

## Device farm

| Unit ID | Device |
|---:|---|
| 1 | EM500 |
| 2 | Huawei SUN2000 |
| 3 | Solis |
| 4 | Sungrow |
| 5 | SOFAR 110KTL |
| 6 | Growatt MAX |
| 7 | Deye / NITROX |
| 8 | FoxESS |
| 9 | GoodWe Hybrid |
| 10 | ESINV-33000ID |
| 11 | Knox / AISWEI |
| 12 | CN310 |
| 13 | Carlo Gavazzi WM15 |
| 14 | DJSF1352-RN |
| 15 | GoodWe XS G3 |
| 16 | Growatt RTU II V1.05 |
| 17 | Iskra MC3x0x |
| 18 | SMA CORE1 STP 50-40 |
| 21 | KLEA 220P / POWYS 3121 / 3122 |
| 22 | Solis grid-tied 3-phase legacy protocol (INV-3000ID / EPM-36000ID) |
| 23 | SICES MC200 generator controller (read-only input registers) |
| 24 | Janitza UMG 96-S2 energy analyzer (61 read-only FLOAT32 measurements) |
| 25 | Janitza UMG 96RM energy analyzer (61 read-only FLOAT32 measurements) |
| 26 | Janitza UMG 96RM-E energy analyzer (61 read-only FLOAT32 measurements) |
| 27 | Janitza UMG 96-PA / UMG 96-PAMID+ energy analyzer (61 read-only FLOAT32 measurements) |
| 28 | Janitza UMG 96RM-PN (61 base + 24 extension read-only measurements) |
| 29 | Lovato DMG210 digital multimeter (50 read-only measurements/counters) |
| 30 | Lovato DMED330 digital energy meter (46 read-only measurements/counters) |
| 31 | CHINT DTSU666 three-phase energy meter (30 read-only FLOAT32 measurements) |
| 32 | Eastron SDM630-Modbus (49 read-only FC04 FLOAT32 measurements) |
| 33 | Eastron SDM630MCT / SDM630MCT-2T (69 read-only measurements and energy counters) |
| 34 | Eastron SDM630MCT-TCP Ethernet meter (69 read-only measurements and energy counters) |

By default, devices share the configured simulator TCP port and have distinct editable Unit IDs. IDs 19 and 20 are intentionally unallocated: the available AOTAI Library guide has no register map, so those IDs remain reserved rather than hosting guessed profiles. The Simulator page also offers **Respond on Any Slave ID**. Multiple Any Slave ID devices can run concurrently in one Simulator process by using separate TCP ports; enabling the mode on a shared endpoint automatically assigns a free dedicated port. A single host:port can only have one wildcard responder because a Modbus request carries no additional device selector. The default port is 502; set `SIMULATOR_TCP_PORT` to use another port without changing the device allocation.

## Runtime requirements

- Node.js 22.13+ with built-in `node:sqlite`.
- npm 10+.
- Linux managed installer: Debian/Ubuntu-compatible distribution, systemd, apt-get, Nginx and 1.8 GB free disk.
- Supported managed-installer architectures: ARMv7/armhf, ARM64/AArch64 and x86-64/AMD64.

The application can be run manually on other operating systems where Node.js 22.13+ and `node:sqlite` are available; see [the cross-platform manual run guide](deploy/manual/README.md). The provided managed installer configures Linux/systemd only.

## Development

```bash
cd backend
npm ci
npm run check

cd ../frontend
npm ci
npm run build
```

For local development, run the backend and frontend dev servers separately or use the root `npm run dev` command after installing root, backend and frontend dependencies.

## Portable Linux installation

See [deploy/linux/README.md](deploy/linux/README.md). A safe loopback-only fresh install is:

```bash
git clone --branch orange-pi/sqlite --single-branch https://github.com/israrulhaq5/Simulator_EA_INV.git /tmp/automatrix-simulator
cd /tmp/automatrix-simulator
sudo bash deploy/linux/install.sh
```

To expose the Modbus farm to a trusted private controller network, explicitly set `SIMULATOR_BIND_ADDRESS` to the server's private interface IP and `SIMULATOR_LAN_CIDR` to the trusted LAN subnet. The installer rejects public bind addresses. The web UI has no application authentication; keep it behind a trusted LAN/VPN and never port-forward it to the public internet. The API binds to loopback. Fresh installs keep the gateway and zero-export physical-control services disabled.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `SQLITE_PATH` | `backend/data/zero-export.sqlite` | Persistent SQLite file |
| `HOST` | `0.0.0.0` | HTTP API bind address |
| `PORT` | `3001` | HTTP API port |
| `SIMULATOR_TCP_PORT` | `502` | Shared simulator Modbus TCP port |
| `SIMULATOR_BIND_ADDRESS` | `0.0.0.0` | Simulator listener bind address |
| `SIMULATOR_AUTO_START` | development: true | Start simulator farm on boot |
| `POLLING_CONCURRENCY` | `10` | Scheduled device poll concurrency |
| `COMMUNICATION_LOG_RETENTION_DAYS` | `90` | SQLite communication log retention |

Production installation overrides host, state path, concurrency and retention to match the target. Persisted simulator settings intentionally take precedence over defaults.

## Verification

The self-hosted Mac CI workflow runs the built-in SQLite runtime smoke test, backend lint and regression suite, then the frontend production build. Require a successful run for the exact commit before release. Target-side installer acceptance runs the same backend tests and performs live local Modbus reads against all 32 simulator Unit IDs (1–18, 21–34).

- [Portable Linux installer](deploy/linux/install.sh)
- [Portable Linux acceptance script](deploy/linux/acceptance.sh)
- [SQLite online backup utility](deploy/linux/backup.sh)
- [Runtime environment example](deploy/linux/automatrix-simulator.env.example)
- [Manual device coverage and evidence gaps](docs/manual-device-coverage.md)
- [GitHub Actions](https://github.com/israrulhaq5/Simulator_EA_INV/actions)

## Device evidence boundary

The 32 profiles listed above are integrated, including the remaining Janitza and Lovato models, CHINT DTSU666, Eastron SDM630-Modbus, SDM630MCT/2T and SDM630MCT-TCP. AOTAI ASP-500/630KTL, KPM37 and Axpert VM IV remain evidence-gated because the available Library manuals do not provide a usable Modbus register map. Solis S6 Hybrid 80–125 kW remains separate from the implemented legacy Solis grid-tied protocol because its compiled reference does not establish raw data types and scales. The brand-neutral analyzer candidate map is preserved separately in [candidate-register-maps](docs/candidate-register-maps/brand-neutral-energy-analyzer.json); it is not enabled until FC03/FC04 selection and word order are verified. The INV1–INV6 aggregation map is also preserved as a candidate. The primary Library workbook is the corrected UPDATED_NO_SW_STS version (six 200-register blocks, FC03); an alternative 128-register proposed layout is not mixed into it. FLOAT32 word order is unspecified, source Unit ID 1 conflicts with EM500, and several data semantics remain unresolved. Remaining evidence gaps are recorded in [manual-device-coverage.md](docs/manual-device-coverage.md). No guessed register addresses, scales or write permissions are activated.

Physical deployment, RTU commissioning and live-equipment control are intentionally separate from software build and CI verification.


## PMO continuation — local authentication handoff (2026-12-02)

- [Verified local credential handoff and field acceptance](docs/hmi-edge/LOCAL-AUTH-HANDOFF.md). Existing token location confirmed from installer and server source; no credential retrieved, printed or rotated by PMO.
- Native test-variable runtime and JSON generation are accepted as probe evidence only. Full current native compile, real production tag map and authenticated genuine sample remain pending.
- Manual authenticated acceptance with scheduler OFF is distinct from approval of unattended cyclic push. Do not save a plaintext credential in shared/synced project artifacts.
- Windows installer currently prints the credential; source hardening remains open. No Windows configuration, database, native project or Simulator service changed.


## Latest PMO handoff — five-device simulator commissioning (2026-12-02)

[Current commissioning evidence, device map, lessons and acceptance gates](docs/hmi-edge/HMI-AIO-MODBUS-COMMISSIONING.md) supersedes earlier pending test-transport status: authenticated test POSTs returned HTTP 200 for two values, Safari UI showed two samples, and EM500 V1.1 decoded 33 metrics on Haiwell. These are simulator/test results, not production meter acceptance. Owner is manually testing Universal Modbus Reader V2.0 (five devices, 149 selected metrics, 17 sequential requests). Keep cyclic multi-device polling and production Edge push disabled; prioritize saved log reconciliation, exact register validation, timeout/overlap protection and driver source/tests. SQLite row-level verification, host hardening and Historian remain deferred. No runtime changes in this documentation pass.

## Native HMI AIO — universal device commissioning

The native HMI AIO commissioning/control architecture is documented separately from the HMI Edge application and Modbus simulator: [Universal Device Commissioning Architecture](docs/hmi-edge/NATIVE-HMI-AIO-UNIVERSAL-COMMISSIONING.md). It records generic D1...Dn slots, Pi-side role/model selection, static HMI adapters, Ethernet/COM2/COM3 configuration, runtime-reconfiguration experiments, retentive configuration, failsafe-zero requirements and unresolved engineering decisions. This is a design/verification plan, not a claim that native runtime reconfiguration is already proven.
