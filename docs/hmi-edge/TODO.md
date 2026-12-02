# Automatrix HMI Edge — Live TODO and Acceptance Checklist

Last updated: 2026-12-02 15:09 PKT  
Repository: israrulhaq5/Simulator_EA_INV / orange-pi/sqlite  
Current handoff: [WORKING-STATE.md](WORKING-STATE.md)  
Latest HMI Edge code head: `f6b515983412f62ce8fa47abd9fa261c2ac5cf4a`; latest docs/branch head at backend verification: `ee077c1c9e6260ea8cef8a558d6da810c0107a95`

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
- [x] Exact-head self-hosted Mac CI and Chromium browser acceptance PASS: [Backend CI 46861482053](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46861482053) on docs head `ee077c1c9e6260ea8cef8a558d6da810c0107a95`; [Browser 46861048960](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46861048960) on code head `f6b515983412f62ce8fa47abd9fa261c2ac5cf4a`; [browser artifact 15594840716](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46861048960/artifacts/15594840716).
- [x] Provide the exact [HMI AIO script](../../hmi-edge/web/HAIWELL_AJAX_INTEGRATION.js), [contract and local import/compile steps](../../hmi-edge/docs/HMI-AIO-EDGE-CONTRACT.md).
- [x] Owner-side test binding `EDGE_TEST.TestValue` was read successfully; changing values appeared in adapter logs and JSON payload generation (262–263 bytes). This is a test probe, not a production map.
- [ ] Obtain explicit native HMI AIO compile result/log for the current Drive project revision. `.hwdev` and `.hwrun` files exist, but their presence alone does not prove compile success.
- [ ] Confirm the actual production HMI AIO variable names, types and engineering units; bind only those in `HMI_AIO_NATIVE_ADAPTER.readSnapshot()`.
- [ ] Verify one authenticated real payload from HMI AIO reaches Edge and appears in SQLite/dashboard.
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
- [x] Exact-head self-hosted Mac HMI Edge browser acceptance PASS: [run 46654241798](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241798).
- [x] Current PR browser acceptance PASS on [run 46813305140](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46813305140); the run also identified Mac browser source IP 192.168.100.75 and reproduced the expected 403 allowlist denial.
- [x] Exact-head Simulator Backend CI PASS: [run 46654241930](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241930).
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
- [x] Confirm exact-head Chromium dashboard navigation, charts, trends, analytics, CSV, mobile viewport and browser-error checks in [run 46856114018](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46856114018).
- [ ] Owner confirms any remaining Chrome-session-specific workflows if required.

## P0 — security gates before relying on the LAN listeners

- [ ] Enable Windows Firewall on the target PC.
- [ ] Verify effective inbound TCP 8081 and 8082 rules allow 192.168.100.139 only.
- [ ] Verify TCP 18080 remains loopback-only and is not reachable from the LAN.
- [ ] Review the current Automatrix HMI Edge Scheduled Task, which runs as SYSTEM; qualify a dedicated least-privilege identity/service model before treating this as least-privilege deployment.
- [ ] Verify the Haiwell HMI LAN access password is non-empty. The 2026-12-01 Drive project baseline showed `Warning LAN access password is empty`; current setting is not re-verified. Set it locally and never commit/share it. This is separate from the HMI Edge API token.
- [ ] Confirm automatic restart behavior by stopping/restarting only the HMI Edge task; do not reboot without owner approval.

## Legacy PV-DG-specific adapter — historical reference only (not HMI AIO)

- [x] Reconcile native exports: CONFIG, Wapda, Gen, GRID, GEN, INV1–INV6 and INV_DATA.
- [x] Correct the old GEN1/GEN2 and INV1/INV2 integration assumptions.
- [x] Implement one-analyzer TARIFF_STATUS routing and two-analyzer meter routing.
- [x] Add six-inverter metrics with communication and Data_Valid gates.
- [x] Keep INVERTER_MAPPING_CONFIRMED=false while Inv_Mov scales remain provisional.
- [x] Keep ENERGY_MAPPING_CONFIRMED=false while native Energy64Bit export and one-analyzer routing are incorrect/unverified.
- [x] Add runtime tests for one/two analyzer modes, inverter aggregation, partial quality and no-zero substitution.
- [x] Confirm dashboard rendering from the actual HMI 192.168.100.139; screenshot received 2026-12-02.
- [x] Add a tag-independent Haiwell HTTP health diagnostic using body-free GET `/api/health`; no token or native variables required.
- [x] Retire the earlier empty-body POST probe after it returned HTTP 400 before token validation.
- [x] Confirm port 8081 is intentionally POST-only and returns 404 for GET; move health diagnostic to read-only WebView port 8082.
- [x] Parse the HTTP status code from Haiwell Common.Ajax error strings.
- [x] Run the corrected GET on port 8082 from actual Haiwell and verify health JSON / HTTP 200; Edge version 2.0.1 confirmed.
- [x] Consolidate GET health + unauthenticated JSON POST checks into one one-shot Haiwell Script Editor diagnostic.
- [x] Add explicit UTF-8 Content-Length and raw JSON string to the POST probe after auditing Edge `_read_json()`; actual Haiwell execution PASS.
- [x] Harden Edge `_read_json()` to decode bounded chunked POST bodies safely and reject ambiguous framing; regression test verifies token rejection with zero historian writes.
- [x] Run combined diagnostic on actual Haiwell: GET HTTP 200; tokenless JSON POST HTTP 401; Edge confirmed JSON parsed and missing token rejected; no historian sample accepted.
- [x] Align the authenticated production HMI push template with the tested transport: raw JSON string, UTF-8 Content-Length, and Connection: close; keep token header separate.
- [x] Exact-head self-hosted Mac verification for this production framing update: backend tests + frontend build PASS [run 46835217845](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46835217845); browser acceptance PASS [run 46835217377](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46835217377).
- [ ] Verify _commStatus semantics and live EM500 tag values/units on installed Haiwell firmware.
- [ ] Confirm live EM500 values and units; only then set HMI_MAPPING_CONFIRMED=true with owner approval.
- [ ] Confirm inverter model-specific scales; only then set INVERTER_MAPPING_CONFIRMED=true with owner approval.
- [ ] Correct Energy64Bit export counters and one-analyzer Wapda-to-GEN routing; verify 64-bit word order and kWh scale before setting ENERGY_MAPPING_CONFIRMED=true.
- [ ] Retrieve/use the private token from the owner-only deployment handoff; configure it only in the native HMI environment.
- [ ] Confirm first real HMI Push payload; check site, source, timestamp, event ID, quality and metric count.
- [ ] Confirm 5-second schedule, retry dedupe, partial/offline group handling and stale-data behavior.
- [ ] Verify real data appears in dashboard, trends, analytics and CSV.

## P1 — operational acceptance

- [ ] Capture screenshots/logs for actual HMI WebView and first payload.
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


### 2026-12-02 actual Haiwell transport and HMI AIO test probe

- [x] Actual panel GET health HTTP 200; Edge v2.0.1.
- [x] Actual panel tokenless POST HTTP 401; Edge explicitly logged JSON parsed and missing API token correctly rejected.
- [x] No production token/measurement included; no sample accepted.
- [x] Owner-side `EDGE_TEST.TestValue` read and changing values reflected in adapter logs and JSON generation (262–263 bytes).
- [ ] Confirm native compile success with compiler output/log; Drive `.hwrun` artifact is recorded but not treated as proof alone.
- [ ] Confirm actual HMI AIO production variable map and units; do not use old EM500/GRID/GEN/INV mapping as a substitute.
- [ ] Configure the private token locally and verify one authenticated real sample.
- [ ] Keep `EDGE_PUSH_ENABLED` and `EDGE_MAPPING_CONFIRMED` false until compile, real mapping and authenticated sample are accepted and owner approves.
- [ ] Do not enable cyclic push until owner approval.


Current HMI AIO field gate: the generic script and contract pass software CI, but the blank HMI AIO project has not yet been locally compiled or mapped. The default native adapter returns null and both push gates remain false. The owner must supply the actual HMI AIO variable map, bind only those real variables, compile locally, configure the private token locally and verify one authenticated sample. Do not create or require legacy PV-DG variables; do not enable cyclic push before owner approval.

## Implementation evidence — 2026-12-02

- Generic script: `hmi-edge/web/HAIWELL_AJAX_INTEGRATION.js` (matching dashboard copy in `hmi-edge/docs/`).
- Contract: `hmi-edge/docs/HMI-AIO-EDGE-CONTRACT.md`.
- Exact-head Mac CI and browser acceptance PASS on `a587b113559f21203ada0f8ae01328ff1e2969c8`: [Backend 46856114044](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46856114044), [Browser 46856114018](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46856114018), artifact [15590794481](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46856114018/artifacts/15590794481). Python HMI Edge tests 33/33 PASS; 21-case generic ES3/runtime matrix PASS; frontend build and Chromium acceptance PASS.
- Mac `.75` and Haiwell `.139` WebView rendering verified by owner; no authenticated HMI sample accepted.
- Owner-side native compile evidence, production variable map and first authenticated real sample remain pending; cyclic push remains disabled.
