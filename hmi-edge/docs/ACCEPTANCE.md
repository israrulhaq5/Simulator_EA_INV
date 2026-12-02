# HMI Edge Acceptance Record

Last reconciled: 2026-12-02  
Target: Windows 192.168.100.189; Haiwell HMI 192.168.100.139

## Software and CI

- [x] Python compilation and HMI Edge unit/API tests passed on the PR #44 merge baseline commit 74acca65f8a9b306acbb5cbb1a3d4559ec047201.
- [x] Disposable HMI Push authentication, duplicate protection and SQLite integrity smoke tests pass.
- [x] Chromium browser acceptance passes for dashboard navigation, charts, trends and analytics.
- [x] Exact-head self-hosted Mac workflow: [46654241798](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241798).
- [x] Exact-head Simulator Backend CI: [46654241930](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241930).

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

## Outstanding — not accepted yet

- [ ] Windows Firewall is reported disabled. Enable it and verify effective inbound rules allow TCP 8081/8082 only from 192.168.100.139.
- [ ] Verify admin port 18080 is not reachable from the LAN.
- [ ] Review the SYSTEM Scheduled Task and qualify a least-privilege runtime identity.
- [ ] Open http://192.168.100.189:8082/ on the actual Haiwell HMI at 192.168.100.139.
- [ ] Verify actual Common.Ajax(options) callback behavior on the installed Haiwell firmware.
- [ ] Confirm live tag mapping/units for GRID, GEN1, GEN2, INV1, INV2 and _commStatus.
- [ ] Configure the private token in the native HMI environment; keep the repository template secret-free.
- [ ] Keep HMI_MAPPING_CONFIRMED=false until mapping is verified and owner approves enabling it.
- [ ] Confirm the first real HMI payload, expected metrics, timestamps, quality and duplicate retry handling.
- [ ] Verify live readings in dashboard, trends, analytics and CSV export.

A host-side installer PASS or browser CI PASS is not proof of physical Haiwell panel acceptance. Do not claim field acceptance until the HMI opens the WebView and the first real payload is visible in SQLite.


## Documentation regression follow-up

The root README/context/plan/TODO linkage test was added after the merge baseline. Its initial assertion wording was corrected in commit 1508c4fd5f1aa570f6061d6a96b167b71b9be324. Exact-head self-hosted Mac verification is queued: [run 46671416765](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46671416765). Do not mark that follow-up test as passed until the run concludes successfully.


## Actual Haiwell transport acceptance — PASS — 2026-12-02

- [x] Native Haiwell Common.Ajax GET to `192.168.100.189:8082/api/health` returned HTTP 200.
- [x] Edge reported version 2.0.1.
- [x] JSON.stringify succeeded; UTF-8 Content-Length 169 bytes.
- [x] Native Haiwell Common.Ajax POST to `192.168.100.189:8081/api/ingest` returned HTTP 401 as expected for a tokenless probe.
- [x] Edge confirmed JSON body parsed and missing API token correctly rejected.
- [x] Probe contained no API token and no measurement values; no historian sample accepted.

This is transport and request-body acceptance only. It is not authenticated production-ingestion acceptance. Outstanding field acceptance remains: verify live EM500 tags/units and `_commStatus`, configure the private token only in the native HMI project, owner-approve `HMI_MAPPING_CONFIRMED=true`, correct/verify inverter scales and Energy64Bit routing before enabling their gates, then verify a genuine sample through SQLite, dashboard, trends, analytics and CSV. Keep cyclic production push disabled until those gates pass.
