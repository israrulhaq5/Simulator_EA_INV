# Automatrix HMI Edge — Live TODO and Acceptance Checklist

Last updated: 2026-12-01  
Repository: israrulhaq5/Simulator_EA_INV / orange-pi/sqlite

## Completed — source, application and CI

- [x] HMI Edge source maintained in hmi-edge/ in this repository.
- [x] Python standard-library app with Demo, HMI Push and optional Modbus TCP bench modes.
- [x] SQLite WAL historian, retention, indexed history and retry deduplication.
- [x] Dashboard KPIs, gauges, power balance, trends, analytics, quality insights and CSV export.
- [x] Dedicated HMI ingest-only and read-only WebView listeners.
- [x] Token authentication, source-IP allowlists, read-only WebView and browser security headers.
- [x] HMI integration template uses Common.Ajax(options) and keeps HMI_MAPPING_CONFIRMED=false.
- [x] Exact-head self-hosted Mac HMI Edge browser acceptance PASS: [run 46654241798](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241798).
- [x] Exact-head Simulator Backend CI PASS: [run 46654241930](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241930).
- [x] PR #44 merged to orange-pi/sqlite at 74acca65f8a9b306acbb5cbb1a3d4559ec047201.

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

## P0 — security gates before relying on the LAN listeners

- [ ] Enable Windows Firewall on the target PC.
- [ ] Verify effective inbound TCP 8081 and 8082 rules allow 192.168.100.139 only.
- [ ] Verify TCP 18080 remains loopback-only and is not reachable from the LAN.
- [ ] Review the current Automatrix HMI Edge Scheduled Task, which runs as SYSTEM; qualify a dedicated least-privilege identity/service model before treating this as least-privilege deployment.
- [ ] Confirm automatic restart behavior by stopping/restarting only the HMI Edge task; do not reboot without owner approval.

## P0 — actual Haiwell HMI integration

- [ ] Open http://192.168.100.189:8082/ from the actual HMI 192.168.100.139.
- [ ] Confirm the HMI WebView renders and refreshes.
- [ ] Verify the source groups and live units: GRID, GEN1, GEN2, INV1, INV2, _commStatus.
- [ ] Retrieve/use the private token from the owner-only deployment handoff; configure it only in the native HMI environment.
- [ ] Confirm Common.Ajax(options) callbacks, HTTP status handling and response parsing on the installed Haiwell firmware.
- [ ] Keep HMI_MAPPING_CONFIRMED=false until live tags/units are verified and the owner approves enabling it.
- [ ] Confirm first real HMI Push payload; check site, source, timestamp, event ID, quality and metric count.
- [ ] Confirm 5-second schedule, retry dedupe, partial/offline group handling and stale-data behavior.
- [ ] Verify real data appears in dashboard, trends, analytics and CSV.

## P1 — operational acceptance

- [ ] Capture screenshots/logs for actual HMI WebView and first payload.
- [ ] Confirm production SQLite has only genuine HMI samples after the acceptance sample cleanup.
- [ ] Confirm historian retention and disk growth on the Windows host.
- [ ] Record final owner acceptance and date.

## Deferred / separate lanes

- [ ] Orange Pi/Pi physical commissioning only if still required; do not import its old database without inspection and approval.
- [ ] Native Haiwell screens, Script Tasks, HMI AIO.hwdev and native Historian remain in the separate native HMI repository/project.
- [ ] HMI AIO URLDisplay component acceptance (USB file:// and HTTP/HTTPS on actual Haiwell runtime) is a separate deliverable; do not mark it accepted based on Chrome-only tests.

## Non-negotiable constraints

- Do not modify or stop Simulator ports 8080/502.
- Do not change Windows IP or reboot without explicit approval.
- Do not modify native HMI AIO.hwdev or native scripts in this HMI Edge lane.
- Do not migrate the old Pi historian DB or create synthetic production readings.
- Do not enable an illustrative/guessed Modbus register map for real meters.
- Never commit or log the HMI token.
- Keep all project context, plan and this checklist in this repository branch.
