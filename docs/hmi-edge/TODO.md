# Automatrix HMI Edge — Live TODO and Acceptance Checklist

Last updated: 2026-12-02  
Repository: israrulhaq5/Simulator_EA_INV / orange-pi/sqlite  
Current handoff: [WORKING-STATE.md](WORKING-STATE.md)  
Latest backend-verified branch head: `15d6956d902770702c96cad51f5c43af89d58243`; latest HMI Edge subtree head: `a35a6d3059bd14d2acf51aefd4963520afcd76f1`

## OWNER SCOPE LOCK — 2026-12-02

- [x] Confirm new target is the blank native `HMI AIO.hwdev` project: [Drive folder](https://drive.google.com/drive/folders/1i1Ehn33x26MEYwXpIVMeeyYkoqbwBuIf).
- [x] Confirm old `DG-Haiwell-HMI-only` / PV-DG project is reference only.
- [x] Assign native Haiwell project editing, variable/device setup and compile to the owner locally.
- [x] Assign HMI Edge code and automated tests to a separate coding worker; PMO manages delivery and acceptance.
- [x] Lock order: Edge first; native Historian phase later.
- [x] Mark PR #46's CONFIG/Wapda/Gen/GRID/GEN/INV_DATA adapter as legacy PV-DG-specific, not valid for blank HMI AIO.
- [x] Replace the active HMI AIO integration script with a project-neutral transport and payload contract; do not ask the owner to create legacy PV-DG tags.
- [x] Keep existing deployed Edge data/configuration/token and Simulator listeners unchanged; no Windows production state or Simulator service was modified.

## P0 — ACTIVE: HMI AIO Edge integration

- [x] Publish versioned contract v1.0 for site/source/timestamp/event_id/quality and keyed numeric metrics (deployed API field: values).
- [x] Deliver generic ES3 HMI AIO script; active script contains no PV-DG tag references.
- [x] Isolate native reads in HMI_AIO_NATIVE_ADAPTER.readSnapshot(); default returns null and binds no undefined variables.
- [x] Preserve verified Common.Ajax(options), explicit UTF-8 Content-Length, token header, 64 KiB payload limit, bounded retry/deduplication and safe error handling.
- [x] Add deterministic tests for ES3 profile, callbacks, missing/partial values, explicit zero, payload framing, retry bounds, duplicates and legacy-tag absence.
- [x] Parse HTTP status codes returned in Haiwell error-string and error-object callbacks; HTTP 400/401 are terminal, while 408/429/503 remain retryable within the bounded retry policy.
- [x] Add terminal rejection logging without exposing token, payload or raw response.
- [x] Keep the downloadable docs script byte-identical to the active web script and enforce this with a regression test.
- [x] Latest exact-head self-hosted Mac Backend CI PASS on branch head `15d6956d902770702c96cad51f5c43af89d58243`: [Backend 46864973555](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864973555). Latest Chromium browser acceptance PASS on HMI Edge subtree head `a35a6d3059bd14d2acf51aefd4963520afcd76f1`: [Browser 46864861557](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557), artifact [15594348776](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557/artifacts/15594348776).
- [x] Provide the exact [HMI AIO script](../../hmi-edge/web/HAIWELL_AJAX_INTEGRATION.js), [contract and local import/compile steps](../../hmi-edge/docs/HMI-AIO-EDGE-CONTRACT.md).
- [x] Owner-side test binding `EDGE_TEST.TestValue` was read successfully; changing values appeared in adapter logs and JSON payload generation (262–263 bytes). This is a test probe, not a production map.
- [ ] Obtain explicit native HMI AIO compile result/log for the current Drive project revision. `.hwdev` and `.hwrun` files exist, but their presence alone does not prove compile success.
- [ ] Confirm the actual production HMI AIO variable names, types and engineering units; bind only those in `HMI_AIO_NATIVE_ADAPTER.readSnapshot()`.
- [ ] Verify the first real HMI Push payload is authenticated, accepted by Edge and visible in SQLite/dashboard.
- [ ] Enable the 5-second cyclic task only after the first real payload is verified and owner approves.

## Deferred — Historian phase

- [ ] Do not start new native Historian scripts, tables, rollups, reports or retention work during the Edge phase.
- [ ] Start Historian only after Edge integration acceptance; keep existing Edge SQLite records/configuration untouched.


## Completed — source, application and CI

- [x] HMI Edge source maintained in hmi-edge/ in this repository.
- [x] Python standard-library app with Demo, HMI Push and optional Modbus TCP bench modes.
- [x] SQLite WAL historian, retention, indexed history and retry deduplication.
- [x] Dashboard KPIs, gauges, power balance, trends, analytics, quality insights and CSV export.
- [x] Dedicated HMI ingest-only and read-only WebView listeners.
- [x] Token authentication, source-IP allowlists, read-only WebView and browser security headers.
- [x] Generic HMI AIO integration uses Common.Ajax(options), EDGE_PUSH_ENABLED=false and EDGE_MAPPING_CONFIRMED=false; native adapter is unbound by design.
- [x] Latest exact-head self-hosted Mac Backend CI PASS on branch head `15d6956d902770702c96cad51f5c43af89d58243`: [Backend 46864973555](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864973555). Latest Chromium browser acceptance PASS on HMI Edge subtree head `a35a6d3059bd14d2acf51aefd4963520afcd76f1`: [Browser 46864861557](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557), artifact [15594348776](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557/artifacts/15594348776).
- [x] Backend verification: HMI Edge Python tests 33/33 PASS; 21-case Haiwell ES3/runtime matrix PASS; frontend production build PASS.
- [x] Chromium verification: dashboard navigation, charts, trends, analytics, CSV, mobile viewport and browser-error checks PASS.
- [x] PR #44 merged to orange-pi/sqlite at 74acca65f8a9b306acbb5cbb1a3d4559ec047201.
- [x] PR #46 merged to orange-pi/sqlite at da35ce735069eae01e4797d92cbe405314807b06.
- [x] PR #46 exact-head backend/browser CI and post-merge backend/browser CI passed: runs 46814192633, 46814192599, 46814409523 and 46814409578.

## Completed — Windows host deployment

- [x] Install HMI Edge on DESKTOP-6E5MR3T / 192.168.100.189.
- [x] Application releases under C:\Program Files\Automatrix\HMI Edge.
- [x] Persistent configuration and SQLite under C:\ProgramData\Automatrix\HMI-Edge\Data.
- [x] Logs under C:\ProgramData\Automatrix\HMI-Edge\Logs.
- [x] Automatic startup task Automatrix HMI Edge and restart settings installed.
- [x] Admin listener 127.0.0.1:18080.
- [x] HMI Push listener .189:8081.
- [x] Read-only WebView listener .189:8082.
- [x] /api/health, WebView assets and read-only restrictions checked.
- [x] Ingest rejects a missing/incorrect token.
- [x] SQLite PRAGMA quick_check = ok.
- [x] Config/token/database preservation and restart persistence checked.
- [x] Existing Simulator .189:8080 and Modbus .189:502 remained available and untouched.
- [x] Removed only disposable acceptance samples IDs 1 and 2 and their ten measurement rows using guarded checks.

## P0 — browser access from the MacBook

- [x] Identify the MacBook browser source IP as 192.168.100.75 using the self-hosted Mac runner's routed connection to 192.168.100.189:8082.
- [x] Add an exact-IP authorization helper that changes only the read-only WebView allowlist and TCP/8082 firewall rule, preserving the HMI .139 and loopback.
- [x] Run hmi-edge/deploy/Authorize-HMI-WebView-Client.ps1 -ClientIP 192.168.100.75; Windows reports `HMI EDGE WEBVIEW ACCESS: PASS`.
- [x] Confirm Mac Chrome dashboard loads at .189:8082 after `.75` was added to the WebView allowlist (owner screenshot).
- [x] Confirm the Haiwell HMI `.139` WebView loads the same dashboard (owner screenshot).
- [x] Confirm exact-head Chromium dashboard navigation, charts, trends, analytics, CSV, mobile viewport and browser-error checks in [run 46863198302](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46863198302).
- [ ] Owner confirms any remaining Chrome-session-specific workflows if required.

## P0 — security gates before relying on the LAN listeners

- [ ] Enable Windows Firewall on the target PC.
- [ ] Verify effective inbound TCP 8081 is restricted to Haiwell `.139` (plus loopback as required) and read-only TCP 8082 is restricted to Haiwell `.139`, explicitly authorized Mac `.75`, and loopback. Confirm no broad LAN allow rule exists.
- [ ] Verify TCP 18080 remains loopback-only and is not reachable from the LAN.
- [ ] Review the current Automatrix HMI Edge Scheduled Task, which runs as SYSTEM; qualify a dedicated least-privilege identity/service model before treating this as least-privilege deployment.
- [ ] Verify the Haiwell HMI LAN access password is non-empty. The 2026-12-01 Drive project baseline showed `Warning LAN access password is empty`; current setting is not re-verified. Set it locally and never commit/share it. This is separate from the HMI Edge API token.
- [ ] Confirm automatic restart behavior by stopping/restarting only the HMI Edge task; do not reboot without owner approval.

## Legacy PV-DG integration — archived reference only (not HMI AIO)

The following historical work belongs to the prior PV-DG project: CONFIG, Wapda, Gen, GRID, GEN, INV1–INV6, INV_DATA, TARIFF_STATUS, EM500 routing, inverter scaling and Energy64Bit counter handling. Some model-specific validation was still open for that old project. It is **not an active HMI AIO task list** and must not be copied into the new blank HMI AIO project.

- Do not create legacy tags or groups to satisfy old code.
- Do not reopen old EM500, inverter or Energy64Bit mapping tasks as HMI AIO requirements.
- The HMI AIO production tag map must come from the actual current HMI AIO project and owner-confirmed variable list.

## P1 — operational acceptance

- [x] Actual HMI WebView screenshots received for Haiwell `.139` and Mac Chrome `.75`.
- [ ] Capture the first authenticated real-sample acknowledgement/log and matching dashboard record.
- [ ] Confirm production SQLite has only genuine HMI samples after the acceptance sample cleanup.
- [ ] Confirm historian retention and disk growth on the Windows host.
- [ ] Record final owner acceptance and date.

## Other deferred / separate lanes

- [ ] Orange Pi/Pi physical commissioning only if still required; do not import its old database without inspection and approval.
- [ ] Do not apply the old PV-DG scripts/tags to HMI AIO.hwdev; the owner builds the new native project locally. Native Historian remains deferred until Edge acceptance.
- [ ] HMI AIO URLDisplay component acceptance (USB file:// and HTTP/HTTPS on actual Haiwell runtime) remains a separate UI acceptance item; do not confuse it with Edge ingestion.

## Non-negotiable constraints

- Do not modify or stop Simulator ports 8080/502.
- Do not change Windows IP or reboot without explicit approval.
- Do not modify native HMI AIO.hwdev or native scripts in this HMI Edge lane.
- Do not migrate the old Pi historian DB or create synthetic production readings.
- Do not enable an illustrative/guessed Modbus register map for real meters.
- Never commit or log the HMI token.
- Keep all project context, plan and this checklist in this repository branch.


## Current field acceptance summary

The completed native test-variable probe, tokenless HTTP 401 transport diagnostic, exact-head software CI and remaining owner-side field gates are recorded in the active P0 section above and in [WORKING-STATE.md](WORKING-STATE.md). Do not create legacy PV-DG variables, share credentials, enable either production push gate or schedule cyclic push before the native compile, production tag map and first authenticated real sample are accepted.



## PMO continuation — local authentication handoff (2026-12-02)

- [Verified local credential handoff and field acceptance](LOCAL-AUTH-HANDOFF.md). Existing token location confirmed from installer and server source; no credential retrieved, printed or rotated by PMO.
- Native test-variable runtime and JSON generation are accepted as probe evidence only. Full current native compile, real production tag map and authenticated genuine sample remain pending.
- Manual authenticated acceptance with scheduler OFF is distinct from approval of unattended cyclic push. Do not save a plaintext credential in shared/synced project artifacts.
- Windows installer currently prints the credential; source hardening remains open. No Windows configuration, database, native project or Simulator service changed.


## Latest PMO handoff — five-device simulator commissioning (2026-12-02)

[Current commissioning evidence, device map, lessons and acceptance gates](HMI-AIO-MODBUS-COMMISSIONING.md) supersedes earlier pending test-transport status: authenticated test POSTs returned HTTP 200 for two values, Safari UI showed two samples, and EM500 V1.1 decoded 33 metrics on Haiwell. These are simulator/test results, not production meter acceptance. Owner is manually testing Universal Modbus Reader V2.0 (five devices, 149 selected metrics, 17 sequential requests). Keep cyclic multi-device polling and production Edge push disabled; prioritize saved log reconciliation, exact register validation, timeout/overlap protection and driver source/tests. SQLite row-level verification, host hardening and Historian remain deferred. No runtime changes in this documentation pass.

## P0 — Native HMI AIO universal commissioning architecture (design recorded 2026-12-03)

Detailed source of truth: [NATIVE-HMI-AIO-UNIVERSAL-COMMISSIONING.md](NATIVE-HMI-AIO-UNIVERSAL-COMMISSIONING.md).

### Finalized design decisions
- [x] Generic pre-engineered D1...Dn slots have no fixed logical role.
- [x] Pi commissioning UI assigns Grid / Generator N / Inverter N and selects the matching meter/inverter model profile.
- [x] Customer UI does not display the HMI's internal maximum slot count.
- [x] Transport/bus settings are separate from model-specific register, telemetry and control profiles.
- [x] Use explicit static HMI adapters; do not use $D[i].P or dynamic HMI tag names.
- [x] Keep HMI-originated AJAX as the current HMI/Pi integration; HMI-as-Modbus-slave remains future-only.
- [x] Record inverter failsafe target as a model-correct zero-power Modbus command with requested 10-minute periodic interval; activation/arbitration remain open.

### P0 — experiments / owner evidence required
- [ ] Confirm exact HMI product model, firmware, Cloud SCADA runtime build and available Ethernet/COM ports.
- [ ] On an isolated spare slot, test runtime IP change and prove the new endpoint is polled.
- [ ] Test runtime TCP port and Unit/Station ID changes independently.
- [ ] Test runtime COM2/COM3 selection and baud/data/parity/stop-bit changes independently.
- [ ] Verify communication enable/disable and reconnect semantics.
- [ ] Identify exact semantics/ownership/valid values of _commBaudRate, _commDatabit, _commParityCheck, _commStopbit, _commPort, _commAddress, _commType, _commIP1..4, _commModify, _commOperation, _commStatus and SOLAR_comm* variables.
- [ ] Verify whether runtime changes require driver reconnect, script/runtime restart, HMI reboot or engineering download.
- [ ] Verify retentive memory commit, power-cycle retention, project-download retention, write atomicity and storage capacity.
- [ ] Prove Pi-to-HMI config delivery/acknowledgement using a supported mechanism; current HMI-originated AJAX POST does not itself prove the reverse direction.
- [ ] Establish the internal slot capacity using resource, poll-load and script-time tests; keep the number hidden from customer UI.
- [ ] Verify RS485 bus framing is shared by every device on that COM bus; establish slave-ID uniqueness and bus poll budget.
- [ ] Build model-profile catalog with exact register maps, telemetry, byte/word order, scale, control-enable and write-sequence evidence.
- [ ] Build static D1...Dn adapters and deterministic tests for missing/stale/invalid reads and callback timeouts.
- [ ] Validate source on-load threshold, deadband, hysteresis, power sign convention and stale-data handling.
- [ ] Finalize Grid export setpoint semantics and Generator minimum-load/TLL contribution.
- [ ] Finalize inverter exclusion and recovery delays for available solar capacity.
- [ ] Finalize Average/Minimum phase formulas and maximum-phase export limiting.
- [ ] Define failsafe-zero trigger, priority over normal control, model-specific enable/write sequence, readback and recovery.
- [ ] Prove zero-power behaviour on an isolated inverter bench; do not run unverified writes on a live inverter.
- [ ] Define alarm thresholds, controller boot marker, last-good/first-failure/recovery timestamps and outage classification.
- [ ] Verify configuration revision/checksum, staged/active state, last-known-good rollback and startup validation.

### Acceptance boundary
- [ ] No live inverter control until the selected model profile, zero command, write ordering, readback and failsafe arbitration pass isolated bench acceptance.
- [ ] No claim of runtime device reconfiguration until every tested parameter has an evidence-backed result.
- [ ] No native .hwdev/.hwrun edits from the HMI Edge coding lane.

- [ ] Confirm the commissioning UI deployment host (dedicated Raspberry Pi versus existing Windows HMI Edge host) and document the LAN topology.
