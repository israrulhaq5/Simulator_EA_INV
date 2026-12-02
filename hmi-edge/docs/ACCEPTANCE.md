# HMI Edge Acceptance Record

Last reconciled: 2026-12-02 15:09 PKT  
Target: Windows 192.168.100.189; Haiwell HMI 192.168.100.139  
Current handoff: [WORKING-STATE.md](../../docs/hmi-edge/WORKING-STATE.md)

## Software and CI

- [x] Python compilation and HMI Edge unit/API tests passed on the PR #44 merge baseline commit 74acca65f8a9b306acbb5cbb1a3d4559ec047201.
- [x] Disposable HMI Push authentication, duplicate protection and SQLite integrity smoke tests pass.
- [x] Chromium browser acceptance passes for dashboard navigation, charts, trends and analytics.
- [x] Latest exact-head self-hosted Mac Backend CI: [46861482053](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46861482053) on documentation head `ee077c1c9e6260ea8cef8a558d6da810c0107a95`.
- [x] Latest HMI Edge Chromium browser acceptance: [46861048960](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46861048960) on HMI Edge code head `f6b515983412f62ce8fa47abd9fa261c2ac5cf4a`.
- [x] HMI Edge Python suite 33/33 PASS; 21-case Haiwell ES3/runtime matrix PASS; frontend production build PASS.
- [x] Browser evidence artifact: [15594840716](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46861048960/artifacts/15594840716).

## Windows host acceptance — reported PASS

- [x] Installed on DESKTOP-6E5MR3T / 192.168.100.189.
- [x] Startup task and Python worker active.
- [x] Admin listener on 127.0.0.1:18080.
- [x] HMI Push listener on 0.0.0.0:8081.
- [x] Read-only WebView listener on 0.0.0.0:8082.
- [x] /api/health and WebView assets respond.
- [x] WebView configuration/write endpoints are not exposed; POST is rejected.
- [x] Ingest rejects a missing/incorrect token.
- [x] SQLite PRAGMA quick_check returned ok.
- [x] Database/config/token persistence checked across restart.
- [x] Existing Simulator HTTP 8080 and Modbus TCP 502 remained available and untouched.
- [x] Disposable acceptance samples IDs 1 and 2 plus ten measurement rows were removed with guarded checks.

## Field acceptance — partially verified; production gate remains open

- [x] Actual Haiwell HMI WebView at 192.168.100.139 renders the read-only dashboard (owner screenshot).
- [x] Mac Chrome at 192.168.100.189:8082 renders after the exact-IP WebView helper authorized 192.168.100.75 (owner screenshot).
- [x] Actual Haiwell Common.Ajax GET `/api/health` on 8082 returned HTTP 200.
- [x] Actual Haiwell tokenless raw-JSON POST `/api/ingest` on 8081 returned HTTP 401 after Edge parsed the body and rejected the missing token; no sample was accepted.
- [x] Owner-side `EDGE_TEST.TestValue` was read and changing values appeared in adapter logs and JSON payload construction (262–263 bytes). This is a test variable only.
- [ ] Obtain owner-confirmed successful native HMI AIO compile result/log. Drive currently contains updated `.hwdev` and `.hwrun` binary artifacts, but their presence is not compiler evidence by itself.
- [ ] Confirm and bind actual production HMI AIO variable names, data types and engineering units. Do not infer them from the legacy PV-DG map.
- [ ] Configure the existing private token locally in Haiwell; never commit, share or log it.
- [ ] Manually send one authenticated real sample and verify HTTP acceptance, exactly one genuine SQLite sample, expected metric values/units/timestamp/quality, dashboard, trends and CSV.
- [ ] Verify retry/deduplication, partial/offline and stale-data behavior using safe controlled tests.
- [ ] Keep `EDGE_PUSH_ENABLED=false` and `EDGE_MAPPING_CONFIRMED=false` until the owner approves enabling both after acceptance.

## Host security hardening — still open

- [ ] Windows Firewall profile is reported disabled. Enable only with owner approval and verify effective inbound rules for TCP 8081/8082; keep HMI ingest peer `.139` only and WebView peers `.139` + authorized Mac `.75` + loopback as intended.
- [ ] Verify admin port 18080 is not reachable from the LAN.
- [ ] Review the SYSTEM Scheduled Task and qualify a least-privilege runtime identity.
- [ ] Verify Haiwell HMI LAN access password is non-empty. The 2026-12-01 Drive project baseline showed `Warning LAN access password is empty`; current setting is not re-verified. This password is separate from the HMI Edge API token and must remain local.
- [ ] Verify task recovery without reboot; reboot requires explicit owner approval.

A host-side installer PASS, owner WebView screenshot or browser CI PASS is not proof of authenticated production ingestion. Do not claim field acceptance until the native HMI AIO project compile is confirmed and the first authenticated real sample is visible in SQLite and the dashboard.


## Documentation regression follow-up

Documentation and script-copy parity are included in the current exact-head tests. The latest verified source SHA and CI evidence are recorded at the top of this acceptance record and in [WORKING-STATE.md](../../docs/hmi-edge/WORKING-STATE.md).


## Actual Haiwell transport acceptance — PASS — 2026-12-02

- [x] Native Haiwell Common.Ajax GET to `192.168.100.189:8082/api/health` returned HTTP 200.
- [x] Edge reported version 2.0.1.
- [x] JSON.stringify succeeded; UTF-8 Content-Length 169 bytes.
- [x] Native Haiwell Common.Ajax POST to `192.168.100.189:8081/api/ingest` returned HTTP 401 as expected for a tokenless probe.
- [x] Edge confirmed JSON body parsed and missing API token correctly rejected.
- [x] Probe contained no API token and no measurement values; no historian sample accepted.

This is transport and request-body acceptance only. It is not authenticated production-ingestion acceptance. The legacy EM500/GRID/GEN/inverter mapping checklist belongs to the previous PV-DG project and must not be used to infer HMI AIO variable names. For HMI AIO, confirm its own native compile, actual tag map and units, configure the private token locally, then verify one genuine authenticated sample through SQLite, dashboard, trends, analytics and CSV. Keep cyclic production push disabled until those gates pass.
