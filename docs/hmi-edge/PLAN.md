# HMI Edge — Development Plan

**Branch:** `orange-pi/sqlite`  
**Source package:** `Automatrix HMI Edge v2.0.1`  
**Execution rule:** software-first on Mac; no hardware dependency for development or regression tests.

## Phase 0 — Branch documentation and integration path

- [x] Identify and preserve the existing `orange-pi/sqlite` branch.
- [x] Add durable project context, plan and TODO in this branch.
- [x] Link the HMI Edge companion from the repository README.
- [x] Add conditional HMI Edge checks to the existing self-hosted Mac CI workflow.
- [ ] Materialize the v2.0.1 source archive into `hmi-edge/` on this branch so CI executes those conditional checks.

## Phase 1 — Core software and dashboard (source package complete)

- [x] Demo mode runs without a physical meter or edge board.
- [x] Haiwell HMI Push API uses the supplied `Common.Ajax(options)` pattern.
- [x] Optional Modbus TCP FC03/FC04 read-only acquisition and local simulator.
- [x] SQLite WAL historian, normalized metric index, retention cleanup and v1 migration.
- [x] Live KPIs, electrical gauges and power-balance charts.
- [x] Trend explorer: 1h, 6h, 24h, 7d, 30d and 90d.
- [x] Line, area and column chart styles; bucketed average/min/max/last/count.
- [x] Statistical summaries, previous-period comparison, quality analysis and automated observations.
- [x] CSV export, status/health/history/analytics APIs.
- [x] HMI token validation, bounded payload, retry dedupe, stale detection and guarded placeholder mapping.

## Phase 2 — Reliability and security hardening (source package complete)

- [x] Constrain bucket last-values to the requested analytics window.
- [x] Classify counter resets only for cumulative energy units.
- [x] Scope CORS to authenticated HMI ingestion.
- [x] Reject cross-origin browser requests to administrative configuration and manual-poll routes.
- [x] Add CSP, frame denial, no-sniff, no-referrer and permissions headers.
- [x] Bind local development and bench scripts to loopback by default.
- [x] Keep target installer LAN binding explicit and fail safely if port 80 is occupied.
- [x] Add regression tests for the above cases.
- [x] Local source test suite: 18 tests pass.

## Phase 3 — Continuous integration on Mac

- [x] Add HMI Edge shell syntax, Python compile and unittest steps to the existing self-hosted macOS ARM64 workflow.
- [ ] Verify the workflow run for the exact branch commit after the source directory is materialized; fix any runner-specific failure before calling branch CI green.

## Phase 4 — Native HMI acceptance (requires HMI runtime)

- [ ] Map each dashboard metric to actual Haiwell external-register/script variables.
- [ ] Verify the installed HMI firmware's `Common.Ajax` success/error callback behavior.
- [ ] Verify API token handling, timestamp, units, scale, quality and 5-second scheduling on a disposable HMI project.
- [ ] Confirm the HMI runtime can reach the selected edge host and port.

## Phase 5 — Physical edge commissioning (requires selected hardware)

- [ ] Identify exact board model/revision, CPU architecture, RAM, storage and network interfaces.
- [ ] Select and verify the correct minimal OS image for that exact board revision.
- [ ] Install the OS and confirm Ethernet/DHCP link.
- [ ] Confirm subnet, gateway, DNS and address availability before reserving/configuring a static IP.
- [ ] Install the service and verify startup, `/api/health`, dashboard and reboot recovery.
- [ ] Measure CPU, RAM, temperature, storage growth and SQLite recovery at the chosen poll/retention settings.
- [ ] Complete HMI-to-edge end-to-end acceptance and document evidence.

## Release gate

Software completion means the source package passes its local regression suite and the self-hosted Mac workflow passes on the exact branch head. It does **not** mean HMI tag mapping or physical target acceptance. Do not merge HMI Edge into the simulator runtime or install it on a target without an explicit port and data-ownership plan.
