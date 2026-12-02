# Automatrix Energy Simulator

Portable EMS / Modbus simulator package built with Node.js 22, Express, React and SQLite. The package is not Orange Pi-specific: its simulator runtime supports ARMv7, ARM64 and x86-64 Linux hosts. A managed installer is provided for Debian/Ubuntu-compatible Linux with systemd.

## Included software

- 32 manual-derived device/register profiles and 32 corresponding simulator devices.
- One shared Modbus TCP listener by default (port 502); every profile can own multiple explicitly selected Slave IDs (1–247), unique across profiles on the same endpoint.
- Modbus TCP/RTU client transport, register decoding/encoding, polling, communication history and system diagnostics.
- Modbus forwarding gateway, traffic analyzer and configurable write-through mappings.
- SQLite persistence using Node.js built-in `node:sqlite`; no MongoDB server is required.
- React operations console and Express REST API.
- Versioned JSON configuration export/restore covers TCP profiles and configured RTU serial settings while preserving destination ON/OFF intent: [Operations Center guide](docs/simulator-operations-center.md).
- Read-only Windows COM-port and Modbus RTU wire diagnostic: [diagnose-rtu.ps1](deploy/windows/diagnose-rtu.ps1) and [Windows diagnostic guide](deploy/windows/README.md).
- Simulator card/runtime semantics and browser UI acceptance: [Operations Center guide](docs/simulator-operations-center.md).
- Active Slave IDs and current integration handoff: [Worker handoff](docs/WORKER_HANDOFF_ACTIVE_SLAVE_IDS_20261201.md).
- Fresh-install Linux installer, service configuration, acceptance checks and portable deployment documentation.

## Device farm

The table below shows each profile's default primary Slave ID. The Simulator page provides a searchable multi-select list to assign additional IDs; all selected IDs route to that profile's register map on the same TCP listener.

| Default primary Slave ID | Device |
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

By default, all simulator profiles share one configured Modbus TCP listener (port 502). Each profile can be assigned one or more explicit Slave IDs (1–247); every selected ID routes to that profile's own register map and simulated values. Slave IDs must be unique across profiles on the shared endpoint. The linked EMS polling device uses the profile's primary selected ID. The default primary allocation remains editable; set `SIMULATOR_TCP_PORT` to move the entire farm to another shared port. Legacy Any Slave ID and dedicated-port settings are migrated to the shared endpoint and the previously configured primary ID.

## Device activation and restart recovery

- A fresh installation loads the 32 built-in profiles with every device **OFF** and **unconfigured**. The shared Modbus TCP listener is not opened until at least one device is explicitly enabled.
- Open a device card, assign its Slave ID(s) and simulation parameters, then **Save**. Saving marks the profile as configured but does not start it.
- **Start** persists the desired ON state to SQLite before opening the shared listener. **Stop** persists OFF before detaching that profile.
- SQLite stores the device configuration, configured flag and desired ON/OFF state. On application/PC restart, saved configuration is loaded and only profiles with both `configured=true` and `enabled=true` are started.
- A normal application shutdown stops process-local listeners without clearing the saved ON intent. An explicit per-device Stop clears that intent. This also allows recovery after an unexpected PC power loss.
- Runtime-only details such as current uptime and last request time are recalculated after restart; they are not treated as durable device configuration.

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
git clone --branch deploy/simulator-page-20261130 --single-branch https://github.com/israrulhaq5/Simulator_EA_INV.git /tmp/automatrix-simulator
cd /tmp/automatrix-simulator
sudo bash deploy/linux/install.sh
```

To expose the Modbus farm to a trusted private controller network, explicitly set `SIMULATOR_BIND_ADDRESS` to the server's private interface IP and `SIMULATOR_LAN_CIDR` to the trusted LAN subnet. The installer rejects public bind addresses. The web UI has no application authentication; keep it behind a trusted LAN/VPN and never port-forward it to the public internet. The API binds to loopback. Fresh installs keep the gateway and zero-export physical-control services disabled.

## Existing Windows service upgrade

An in-place, rollback-capable Windows service upgrade is documented in [deploy/windows/README.md](deploy/windows/README.md). It installs the pinned, CI-verified release without replacing the existing service wrapper, runtime, service environment, or persistent SQLite database. Windows host connectivity and LAN acceptance must be verified on the target PC before deployment can be declared complete.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `SQLITE_PATH` | `backend/data/zero-export.sqlite` | Persistent SQLite file |
| `HOST` | `0.0.0.0` | HTTP API bind address |
| `PORT` | `3001` | HTTP API port |
| `SIMULATOR_TCP_PORT` | `502` | Shared simulator Modbus TCP port |
| `SIMULATOR_BIND_ADDRESS` | `0.0.0.0` | Simulator listener bind address |
| `POLLING_CONCURRENCY` | `10` | Scheduled device poll concurrency |
| `COMMUNICATION_LOG_RETENTION_DAYS` | `90` | SQLite communication log retention |

Production installation overrides host, state path, concurrency and retention to match the target. Persisted simulator settings intentionally take precedence over defaults.

## Verification

The self-hosted Mac CI workflow runs the built-in SQLite runtime smoke test, backend lint and regression suite, then the frontend production build. Require a successful run for the exact commit before release. Target-side installer acceptance runs the same backend tests and performs live local Modbus reads against every selected Slave ID for all 32 simulator profiles on the shared TCP listener.

- [Portable Linux installer](deploy/linux/install.sh)
- [Portable Linux acceptance script](deploy/linux/acceptance.sh)
- [SQLite online backup utility](deploy/linux/backup.sh)
- [Runtime environment example](deploy/linux/automatrix-simulator.env.example)
- [Manual device coverage and evidence gaps](docs/manual-device-coverage.md)
- [GitHub Actions](https://github.com/israrulhaq5/Simulator_EA_INV/actions)

## Device evidence boundary

The 32 profiles listed above are integrated, including the remaining Janitza and Lovato models, CHINT DTSU666, Eastron SDM630-Modbus, SDM630MCT/2T and SDM630MCT-TCP. AOTAI ASP-500/630KTL, KPM37 and Axpert VM IV remain evidence-gated because the available Library manuals do not provide a usable Modbus register map. Solis S6 Hybrid 80–125 kW remains separate from the implemented legacy Solis grid-tied protocol because its compiled reference does not establish raw data types and scales. The brand-neutral analyzer candidate map is preserved separately in [candidate-register-maps](docs/candidate-register-maps/brand-neutral-energy-analyzer.json); it is not enabled until FC03/FC04 selection and word order are verified. The INV1–INV6 aggregation map is also preserved as a candidate. The primary Library workbook is the corrected UPDATED_NO_SW_STS version (six 200-register blocks, FC03); an alternative 128-register proposed layout is not mixed into it. FLOAT32 word order is unspecified, source Unit ID 1 conflicts with EM500, and several data semantics remain unresolved. Remaining evidence gaps are recorded in [manual-device-coverage.md](docs/manual-device-coverage.md). No guessed register addresses, scales or write permissions are activated.

Physical deployment, RTU commissioning and live-equipment control are intentionally separate from software build and CI verification.
