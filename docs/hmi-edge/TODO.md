# HMI Edge — TODO / Live Checklist

This checklist is committed with the source branch documentation and is the durable continuation point for future sessions.

## Software — implemented in source package v2.0.1

- [x] Demo, Haiwell HMI Push and Modbus TCP acquisition modes.
- [x] Live KPIs, four indicative gauges and power-balance chart.
- [x] Trend explorer: 1h, 6h, 24h, 7d, 30d and 90d.
- [x] Line, area and column chart styles; bucketed average/min/max/last/count.
- [x] Statistical summaries, previous-period comparison and quality insights.
- [x] SQLite WAL storage, indexed measurements, retention and legacy migration.
- [x] CSV export, status/health/history/analytics APIs.
- [x] HMI Push token validation, bounded payload, retry dedupe and stale status.
- [x] Haiwell script template with `Common.Ajax(options)` and mapping guard disabled by default.
- [x] Fix analytics bucket boundary leakage.
- [x] Make counter-reset detection energy-unit-aware.
- [x] Restrict CORS to HMI ingest and reject cross-origin administrative requests.
- [x] Apply browser security headers and loopback-only local development defaults.
- [x] Add architecture, acceptance and commissioning documentation.
- [x] Local test suite: 18/18 passing.
- [x] Add conditional HMI Edge CI steps to self-hosted Mac workflow.

## Branch integration — outstanding

- [x] Extract the repaired v2.0.1 package to materialize `hmi-edge/`.
- [x] Commit the repaired source tree on this same branch: `d21902fe64aa792e25ec77021ed36c2177039b05`.
- [x] Keep conditional HMI Edge shell/Python CI checks ready in the self-hosted Mac workflow.
- [ ] Verify HMI Edge CI on the exact source-tree commit.

## External acceptance — deliberately pending HMI/hardware

- [ ] Actual Haiwell external-register mapping and HMI runtime callback test.
- [ ] Select board and confirm exact hardware revision/specification.
- [ ] Select/flash the correct OS image.
- [ ] Configure static IP only after subnet/gateway/DNS/address availability is confirmed.
- [ ] Verify port/reverse-proxy arrangement if co-hosting with the Simulator web service.
- [ ] Install systemd service and verify reboot recovery.
- [ ] Verify actual meter data, scaling, units, quality and historian retention.
- [ ] Measure target CPU/RAM/temperature/storage and complete physical acceptance.

## Working constraints

- Continue on `orange-pi/sqlite`; do not create a new branch for this module.
- Do not change or replace the existing Simulator_EA_INV app/database while working on HMI Edge.
- Do not claim hardware deployment or HMI tag acceptance without direct evidence.
- Keep all real meter register maps evidence-based; never reuse the demo register map on real meters without manual confirmation.


## 2026-12-01 — source recovery and owner sequencing

- [x] Keep Pi HMI Edge isolated in `Simulator_EA_INV` / `orange-pi/sqlite`; native Haiwell Historian scripts remain in `PV-DG-Haiwell-HMI-only` / `feat/universal-sqlite-historian-integration`.
- [x] Add Mac-only recovery workflow: `.github/workflows/hmi-edge-source-recovery.yml` (commit `b5b3bf8370c249cd88ca5e6a8f564a630bcb50b2`).
- [x] Identify the pre-cleanup archive in Git history: `hmi-edge/source-v2.0.1.tar.xz` at the parent of removal commit `b71a1e9e386aa73d676d809973724ffd5c42bea4`; blob SHA `bfbfb4fc8f1de22e4cbf793555dcc42739b3c05c`.
- [x] Run the recovery workflow on the self-hosted Mac and inspect the recovered artifact/file manifest (run 46568228837).
- [x] Salvage/repair the v2.0.1 source tree without replacing it with the older v1.0 pilot. Frontend reconstruction is not byte-identical to the original.
- [ ] Commit the verified `hmi-edge/` source tree on this same branch and run exact-head Mac tests.
- [ ] Complete browser UI acceptance (responsive dashboard, gauges, power balance, trend ranges, analytics, CSV, stale/error states) against Demo and simulated HMI Push.
- [ ] Verify Haiwell `Common.Ajax(options)` callback, mapping, units, timestamp, quality and token handling in a disposable native project.
- [ ] Only after native HMI release, continue Pi board/OS/static-IP/service and physical acceptance.

### Recovery evidence

The prior exact-head Mac run `46492135131` passed simulator backend tests (189/189) and frontend production build, then failed at “Extract and test HMI Edge source bundle” because the XZ archive was corrupt while reading `hmi-edge/tests/test_frontend_contract.py`. The archive was removed from the branch head, but its Git object remains in the parent of `b71a1e9`.

An older Library file named `automatrix-hmi-edge-pilot.zip` was inspected and is the 2026-11-30 12:01 pilot (v1.0-era tree). Do not use it as a replacement for the v2.0.1 source package; it does not contain the newer 18-test HMI Push/analytics/security package.

### Release sequencing

Both lanes may develop and test in parallel. Native Haiwell compile, acceptance and deployment are the first release priority. Pi Edge remains an independent Web UI/historian product and must not share the native HMI database, tasks or source files.


### 2026-12-01 — older pilot baseline inspection (not a v2.0.1 substitute)

- Inspected Library file `automatrix-hmi-edge-pilot.zip`; its README and runtime identify it as the older 1.0.0 pilot, not the newer v2.0.1 source package.
- Ran its isolated Python unittest suite in a temporary container copy: **5/5 PASS** (configuration validation, register decoding, little-word order, Modbus TCP read and SQLite history).
- Started the old demo service on loopback port 18080 with an isolated temporary database; `GET /api/health` returned HTTP 200.
- This validates only the old pilot baseline. It does not qualify v2.0.1, its 18-test suite, its analytics/security changes, or the current Pi Web UI. The old ZIP was not copied into the repository and was not used to replace v2.0.1.
- Browser/Playwright acceptance of the current v2.0.1 UI remains unperformed because the v2.0.1 source tree is not yet recovered.


### Manual Mac trigger (needed once)

The GitHub connector commits updated the branch but no push-triggered recovery run is visible yet. To generate a real push event and run the recovery workflow on the self-hosted Mac, run this one block in a Mac terminal. It clones only the existing `orange-pi/sqlite` branch into a temporary folder, adds a recovery marker, commits and pushes that marker; it does not deploy or change Simulator runtime code.

```bash
set -euo pipefail
WORKDIR="$(mktemp -d /tmp/hmi-edge-recovery.XXXXXX)"
gh repo clone israrulhaq5/Simulator_EA_INV "$WORKDIR/Simulator_EA_INV" -- --branch orange-pi/sqlite
cd "$WORKDIR/Simulator_EA_INV"
mkdir -p docs/hmi-edge
printf 'Trigger v2.0.1 archive recovery on %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > docs/hmi-edge/RECOVERY_TRIGGER.md
git add docs/hmi-edge/RECOVERY_TRIGGER.md
git commit -m "ci(hmi-edge): trigger v2.0.1 source recovery"
git push origin orange-pi/sqlite
```

After the push, inspect the Actions run named **HMI Edge source recovery (self-hosted Mac)** and its artifact. Do not merge or deploy the recovered tree until the file manifest and tests are inspected.


## 2026-12-01 — source integration confirmed

- Owner's Mac terminal recorded ZIP integrity, syntax checks, 18/18 passing tests, and successful push of `d21902fe64aa792e25ec77021ed36c2177039b05`. GitHub readback confirms this source head. The 401/403/404 responses in security tests were intentional; the Python ResourceWarnings were non-fatal.
- Exact source commit CI: [46597615688](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46597615688), queued at inspection. Do not infer CI PASS from local tests.
- Added a dedicated self-hosted Mac Chromium/Playwright workflow, isolated loopback port and temporary database, pinned browser test dependency, and screenshot/log artifacts. Browser acceptance remains pending actual results. No hardware or native HMI deployment.
- The old manual recovery trigger is no longer needed; repaired source is present. Preserve native-first release order.


## 2026-12-01 — Pi bench acceptance and HMI ingress preparation

- Owner-provided Orange Pi Zero output confirms ARMv7 / Armbian Ubuntu 26.04, 484 MiB RAM, 4.4 GiB free storage.
- Pi bench install is successful: isolated `automatrix-hmi-edge-bench` service active and enabled, loopback port 8080, demo mode, SQLite integrity `ok`, and 18/18 tests passed on ARMv7. Observed service RSS about 9.7 MB. Browser screenshots confirm Overview, Trends, Analytics, Historian and Configuration render through SSH tunnel.
- This is a demo-only pilot. No physical HMI data has been ingested yet. Keep native HMI and Pi UI separate.
- Added an optional HMI ingest-only LAN listener design (port 8081) with mandatory source IP allowlist and token. Dashboard/admin remains loopback-only. This listener is not yet deployed to Pi.
- Existing HMI tags are documented in `hmi-edge/docs/HAIWELL-TAG-MAPPING.md`. The transport script reads `GRID`, `GEN1`, `GEN2`, `INV1`, and `INV2`, but remains disabled until live values/units are verified.
- Known current HMI address: `192.168.100.139`; Pi currently uses DHCP `192.168.100.152`. Configure a DHCP reservation for the Pi before relying on the endpoint address.
- Remaining: exact-head Mac CI and browser acceptance; deploy restricted listener; set HMI Push mode/token; verify source values and communication flags; enable 5-second HMI task; verify SQLite, trend/history, stale/partial quality, restart/reboot; final LAN/thermal/power acceptance.

- UI review: corrected demo voltage to 400 V-class three-phase line-to-line values and changed gauge scale to 360–460 V, matching GRID.V12/V23/V31 semantics. Added regression assertions for this range.


## 2026-12-01 — Haiwell WebView refusal fix (source prepared)
- [x] Add a dedicated read-only dashboard listener for the HMI WebView on port 8082.
- [x] Restrict WebView requests to an explicit peer-IP allowlist.
- [x] Expose only dashboard assets and GET health/status/latest/history/analytics/CSV routes; reject writes and CORS preflight.
- [x] Allow the HMI project origin in CSP for embedded WebView use; keep the admin listener's frame denial unchanged.
- [x] Hide Configuration and manual Poll controls on port 8082.
- [ ] Deploy the updated app.py and systemd drop-in to the Orange Pi; preserve /var/lib/automatrix-hmi-edge-bench/history.sqlite3.
- [ ] Confirm HTTP 200 from the HMI WebView client and refresh the Haiwell page.
