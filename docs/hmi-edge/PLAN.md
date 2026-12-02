# Automatrix HMI Edge — Development and Delivery Plan

Repository: israrulhaq5/Simulator_EA_INV  
Branch: orange-pi/sqlite  
Source: hmi-edge/  
Last reconciled: 2026-12-02

## Owner-approved project scope and phase order — 2026-12-02

**New target:** the blank native `HMI AIO.hwdev` project. The old `DG-Haiwell-HMI-only` / PV-DG project is reference material only.

**Execution split**
- Owner: native Haiwell project editing, device/variable creation, Script Tasks, compile and panel acceptance locally.
- Separate coding worker: HMI Edge code, adapter/template, automated tests and implementation docs in this repository.
- PMO: scope control, task sequencing, PR/CI checks, integration acceptance and durable status updates.

**Phase order**
1. **Edge now:** complete the deployed Edge product and a clean HMI AIO integration contract. Remove old-project tag assumptions from the active HMI AIO script path. No native Historian work in this phase.
2. **Historian later:** start only after HMI AIO Edge transport and real payload acceptance are complete. Existing Edge SQLite/history code is preserved; do not expand it during this phase.

The PR #46 native adapter and `hmi-edge/docs/HAIWELL-TAG-MAPPING.md` are retained as **legacy PV-DG reference only**. Their tags must not be treated as variables in the new blank HMI AIO project.

## Active Phase — HMI AIO Edge integration

- [x] Define contract v1.0: site/source/Unix-ms timestamp/event_id/quality plus keyed values metrics with finite numeric value, unit and label; retain deployed Edge v2 field name for compatibility.
- [x] Produce a clean ES3 HMI AIO Script Task template using verified `Common.Ajax(options)`; active script has no legacy PV-DG tag references.
- [x] Isolate native binding in HMI_AIO_NATIVE_ADAPTER.readSnapshot(); default adapter returns null and references no undefined native variables.
- [x] Preserve private token handling, 64 KiB payload cap, UTF-8 byte Content-Length, event dedupe/retry and partial/no-zero safeguards.
- [x] Add deterministic ES3/runtime tests for payload shape, callbacks, missing/partial values, explicit zero, retry bounds, duplicate acknowledgement, request framing and legacy-tag absence.
- [x] Correct HTTP status extraction for Haiwell error-string callbacks so 401 authentication failures are not retried and 503 responses remain retryable.
- [x] Synchronize the downloadable docs script with the active web script and add a byte-for-byte regression assertion.
- [x] Run exact-head self-hosted Mac tests and Chromium browser acceptance; publish the updated script and local import/compile instructions. Backend CI [46844027433](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46844027433) and browser acceptance [46844027430](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46844027430) PASS on commit f8f13f70e338746df03f3e8a45644e678a8d559c.
- [x] Owner-side test binding `EDGE_TEST.TestValue` was read on the Haiwell runtime; manual value changes were reflected in adapter logs and JSON payload generation.
- [ ] Confirm full native HMI AIO project compile and bind the actual production variable map; `EDGE_TEST.TestValue` is only a test probe.
- [ ] Verify one authenticated real HMI AIO sample reaches Edge and appears on the live dashboard. Keep cyclic production push disabled until this passes.

## Phase 0 — source and project documentation
- [x] Keep HMI Edge in the existing Simulator_EA_INV repository and orange-pi/sqlite branch.
- [x] Preserve separation from the Node.js Simulator and native Haiwell project.
- [x] Maintain root README, project context, plan and TODO in this branch.
- [x] Add a Drive asset inventory and clean the HMI-only Drive workspace without modifying native project binaries.

## Phase 1 — Python application and dashboard
- [x] Hardware-independent Python standard-library HTTP application.
- [x] Demo, HMI Push and optional read-only Modbus TCP bench modes.
- [x] SQLite WAL historian, indexed measurements, retention and dedupe.
- [x] Live KPIs, electrical gauges, power balance and dashboard.
- [x] Trend explorer: 1h, 6h, 24h, 7d, 30d and 90d.
- [x] Line/area/column trend views and bucketed average/min/max/last/count.
- [x] Statistics, previous-period comparison, quality analysis and observations.
- [x] CSV export and health/status/history/analytics APIs.
- [x] Stale/partial data handling and bounded payload validation.
- [x] HMI token authentication and retry deduplication.
- [x] Keep the illustrative Modbus register map disabled for production use.

## Phase 2 — application and browser security
- [x] Separate admin, HMI ingest-only and read-only WebView listeners.
- [x] Require explicit peer-IP allowlists for both LAN listeners.
- [x] Keep administration on IPv4 loopback.
- [x] Restrict WebView to GET-only read APIs and static assets.
- [x] Hide configuration and manual-poll controls in WebView mode.
- [x] Add CSP, no-sniff, no-referrer and other browser security headers.
- [x] Keep production mode in HMI Push; no Demo/Modbus fallback.
- [x] Keep token out of repository and logs.

## Phase 3 — self-hosted Mac CI and browser acceptance
- [x] Python compile and unittest checks.
- [x] Disposable authenticated-ingest, duplicate protection and SQLite integrity smoke test.
- [x] Chromium/Playwright navigation, charts, trends and analytics acceptance.
- [x] Exact-head self-hosted Mac workflow passed on commit 74acca65f8a9b306acbb5cbb1a3d4559ec047201.
- [x] HMI Edge browser run [46654241798](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241798).
- [x] Merge PR #46 to orange-pi/sqlite at da35ce735069eae01e4797d92cbe405314807b06 after exact-head backend and browser checks passed.
- [x] Post-merge self-hosted Mac backend CI [46814409523](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46814409523) and browser acceptance [46814409578](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46814409578) passed.
- [x] Updated exact-head browser acceptance plus live LAN diagnostic on [run 46813305140](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46813305140): dashboard, charts, trends, CSV, analytics, historian, simulated push, stale-data behavior, mobile layout and JS error checks passed; live .189 WebView returned expected 403 from .75 before authorization.
- [x] Simulator Backend CI run [46654241930](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241930).

## Phase 4 — Windows LAN deployment
- [x] Install on Windows host 192.168.100.189 without RDP.
- [x] Preserve application releases and persistent Data directory.
- [x] Configure administration 127.0.0.1:18080.
- [x] Configure HMI Push 0.0.0.0:8081.
- [x] Configure read-only WebView 0.0.0.0:8082.
- [x] Configure automatic startup and restart task.
- [x] Verify /api/health, WebView GET and rejected write/configuration operations.
- [x] Diagnose Mac browser access from the self-hosted runner: source IP 192.168.100.75 receives HTTP 403 because it is not yet in the deployed WebView allowlist.
- [x] Apply the exact-IP WebView authorization helper for 192.168.100.75; Windows output `HMI EDGE WEBVIEW ACCESS: PASS` and owner screenshots confirm Mac Chrome dashboard rendering.
- [x] Verify actual Haiwell HMI WebView rendering from .139; owner screenshot confirms dashboard rendering.
- [x] Verify ingest token rejection and protected configuration.
- [x] Verify SQLite PRAGMA quick_check and persistence.
- [x] Confirm Simulator HTTP 8080 and Modbus TCP 502 remained available.
- [ ] Enable Windows Firewall and verify effective 8081/8082 source-IP restriction to 192.168.100.139.
- [ ] Review current SYSTEM Scheduled Task and implement/qualify a least-privilege runtime identity.
- [ ] Verify task recovery behavior without reboot; reboot requires explicit owner approval.

## Legacy PV-DG native integration work — reference only (not HMI AIO acceptance)
- [x] Reconcile native source groups against project exports: CONFIG, Wapda, Gen, GRID, GEN, INV1–INV6 and INV_DATA.
- [x] Implement one-analyzer tariff routing and two-analyzer GRID/GEN routing in the Edge transport template.
- [x] Implement six-inverter collection from INV_DATA with external communication and Data_Valid gates.
- [x] Keep the inverter mapping disabled because Inv_Mov scale arrays are explicitly provisional.
- [x] Keep EM500 energy counters disabled because Energy64Bit export values and one-analyzer GEN routing are not yet valid.
- [x] Add runtime tests for analyzer modes, six inverters, offline sources, invalid conversions and no-zero substitution.
- [ ] Verify _commStatus semantics and Common.Ajax(options) callbacks on the installed Haiwell firmware.
- [ ] Confirm live EM500 values/units; keep HMI_MAPPING_CONFIRMED=false until verified and owner-approved.
- [ ] Confirm each inverter model and scale factor; keep INVERTER_MAPPING_CONFIRMED=false until verified and owner-approved.
- [ ] Correct Energy64Bit export counters and one-analyzer Wapda-to-GEN routing; verify 64-bit word order and kWh scale before enabling ENERGY_MAPPING_CONFIRMED.
- [ ] Configure the private HMI Push token in the native HMI environment; never commit it.
- [x] Confirm the actual HMI can reach http://192.168.100.189:8082/; owner screenshot shows the dashboard rendering on the Haiwell WebView.
- [x] Add a one-shot unauthenticated HMI-to-Edge diagnostic that checks JSON.stringify/Common.Ajax and expects HTTP 401 without storing a sample.
- [ ] Run the one-shot diagnostic on Haiwell and verify callback/status logs; do not schedule it cyclically.
- [ ] Run the native HMI Push task at the agreed 5-second cadence only after live tag units/values are verified and HMI_MAPPING_CONFIRMED is approved.
- [ ] Confirm the first real payload and expected metric count; both screenshots still show waiting / 0 samples.
- [ ] Verify timestamps, units, partial quality, stale behavior, duplicate retries and no-zero substitution.
- [ ] Verify real samples appear in overview, trends, analytics and CSV export.
- [ ] Capture evidence and record owner acceptance.

## Deferred Phase — optional future edge-board commissioning
- [ ] Revisit Orange Pi/Pi deployment only if still required after Windows host acceptance.
- [ ] Confirm exact board revision, CPU architecture, RAM, storage and Ethernet.
- [ ] Select the OS image for the exact board; verify network/static-IP details.
- [ ] Install the independent HMI Edge service and test recovery, resource use and SQLite durability.
- [ ] Do not copy the old Pi database without content inspection and owner approval.

## Release gate

Host-side software and Windows deployment are complete only to the level of the verified checks above. The Haiwell WebView is reachable; HMI AIO field acceptance is not complete until the owner compiles the blank project, binds its actual variables and sends a verified first authenticated payload. Firewall enforcement and runtime-identity hardening remain explicit security gates.

## HMI AIO coding delivery — 2026-12-02

- Active generic script and dashboard download copy are byte-identical.
- Contract documentation: hmi-edge/docs/HMI-AIO-EDGE-CONTRACT.md.
- Automated implementation checks: hmi-edge/tests/haiwell_integration.test.cjs and frontend contract tests.
- Exact-head self-hosted Mac CI and Chromium browser acceptance PASS: backend run 46844027433 and browser run 46844027430 on implementation commit f8f13f70e338746df03f3e8a45644e678a8d559c.
- Owner-side Haiwell compile, actual native variable binding, first authenticated real payload and cyclic-task approval remain open acceptance gates.
