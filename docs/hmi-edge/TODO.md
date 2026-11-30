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

- [ ] Extract the delivered `automatrix-hmi-edge-v2.0.1.zip` at the repository root to materialize `hmi-edge/`.
- [ ] Commit the extracted source tree on this same branch.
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
