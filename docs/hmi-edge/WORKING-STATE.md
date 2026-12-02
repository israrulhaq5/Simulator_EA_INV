# HMI Edge — Current Working State

**Last reconciled:** 2026-12-02  
**Repository:** https://github.com/israrulhaq5/Simulator_EA_INV  
**Branch:** `orange-pi/sqlite`  
**Latest code commit:** `f6b515983412f62ce8fa47abd9fa261c2ac5cf4a`  
**Latest exact-head verification commit:** `8b351d254592764a679ea2abe0263ac607badf00`  
**Tracking issue:** [#48 — HMI AIO Edge integration](https://github.com/israrulhaq5/Simulator_EA_INV/issues/48)

This is the concise current handoff. For historical design decisions, read [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md); for the full checklist, read [TODO.md](TODO.md); for sequencing, read [PLAN.md](PLAN.md).

## Executive status

**Software implementation and exact-head automated acceptance are complete. Native HMI AIO field acceptance is not complete.** Do not describe the integration as production-live until an authenticated sample is accepted and visible in the Edge dashboard/database.

| Area | Current evidence | Status |
|---|---|---|
| Generic HMI AIO ES3 script | Project-neutral; no old PV-DG tag references; adapter returns null by default | PASS |
| Versioned contract | Contract v1.0 uses deployed Edge `values` field; no backend/database migration | PASS |
| Payload safety | Missing values omitted; explicit zero preserved; partial quality; bounded 64 KiB body | PASS |
| Transport | Haiwell `Common.Ajax(options)`, raw JSON, UTF-8 byte Content-Length, Connection close, private X-API-Key header | PASS |
| Callback handling | Status parsed from response objects, Haiwell error objects and error strings; 400/401 terminal; 408/429/5xx retryable within bound | PASS |
| Duplicate/retry safety | Retries reuse same event ID/body; duplicate acknowledgement terminal | PASS |
| Script distribution | Active web script and dashboard download copy have identical blob SHA | PASS |
| Python HMI Edge tests | 33/33 | PASS |
| Haiwell ES3/runtime matrix | Includes download-copy parity and status-string cases | PASS |
| Backend/frontend Mac CI | [Run 46865601432](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46865601432) on exact head `8b351d254592764a679ea2abe0263ac607badf00` | PASS |
| Chromium browser acceptance | [Run 46865601372](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46865601372) on the same exact head; evidence artifact [15595962162](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46865601372/artifacts/15595962162) | PASS |
| Windows host and dashboard | Host-side installation/persistence checks recorded; Mac Chrome and Haiwell WebView rendering reported by owner | PASS, as reported |
| HMI AIO test variable | `EDGE_TEST.TestValue` read; changes reflected in logs and JSON generation (262–263 bytes) | TEST PROBE PASS |
| Native HMI AIO project compile | Drive contains updated `.hwdev` and `.hwrun` artifacts; no compiler log/result independently inspected | NOT YET ACCEPTED |
| Authenticated real sample | No authenticated POST/sample accepted; dashboard previously showed waiting/zero samples | PENDING |
| Cyclic production push | Both gates must remain false until field acceptance and owner approval | DISABLED |

## Current integration contract

- Native target is the blank `HMI AIO.hwdev`; old `DG-Haiwell-HMI-only` / PV-DG project is reference only.
- Active source: [`hmi-edge/web/HAIWELL_AJAX_INTEGRATION.js`](../../hmi-edge/web/HAIWELL_AJAX_INTEGRATION.js).
- Download copy: [`hmi-edge/docs/HAIWELL_AJAX_INTEGRATION.js`](../../hmi-edge/docs/HAIWELL_AJAX_INTEGRATION.js).
- Contract and local compile steps: [`HMI-AIO-EDGE-CONTRACT.md`](../../hmi-edge/docs/HMI-AIO-EDGE-CONTRACT.md).
- Only native binding point is `HMI_AIO_NATIVE_ADAPTER.readSnapshot()`.
- `EDGE_PUSH_ENABLED=false` and `EDGE_MAPPING_CONFIRMED=false` are intentional safe defaults.
- No legacy PV-DG groups (CONFIG, Wapda, Gen, GRID, GEN, INV1–INV6, INV_DATA) may be added to HMI AIO just to satisfy old code.

## Exact-head CI evidence

Latest self-hosted macOS ARM64 verification on exact commit `8b351d254592764a679ea2abe0263ac607badf00`:

- [Simulator Backend CI — 46865601432](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46865601432): PASS. Backend lint/regression tests, frontend production build, HMI Edge shell/Python checks, 33 Python tests and the 21-case generic Haiwell ES3/runtime matrix passed.
- [HMI Edge Chromium browser acceptance — 46865601372](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46865601372): PASS. LAN route diagnosis, isolated Playwright setup, Chromium acceptance, evidence upload and cleanup passed.
- Browser evidence artifact: [hmi-edge-browser-8b351d254592764a679ea2abe0263ac607badf00-1](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46865601372/artifacts/15595962162).

## Windows deployment and network boundaries

| Service | Address | Required boundary |
|---|---|---|
| Existing Simulator UI | `192.168.100.189:8080` | Preserve; do not touch |
| Existing Modbus TCP | `192.168.100.189:502` | Preserve; do not touch |
| HMI Edge admin | `127.0.0.1:18080` | Loopback only |
| HMI ingest | `192.168.100.189:8081` | Token + exact peer allowlist; HMI `192.168.100.139` |
| Read-only WebView | `192.168.100.189:8082` | GET-only + exact peer allowlist; HMI `.139`, Mac browser `.75`, loopback |

The owner ran `Authorize-HMI-WebView-Client.ps1 -ClientIP 192.168.100.75`; Windows reported `HMI EDGE WEBVIEW ACCESS: PASS`. Owner screenshots showed the dashboard in Mac Chrome and Haiwell WebView. This helper changed only the WebView allowlist and TCP/8082 rule. It did not change the ingest allowlist or token and did not enable Windows Firewall.

**Security gates still open:**
1. Windows Firewall profile was reported disabled. Enable it only with owner approval and verify effective inbound policy; ensure 8081 and 8082 are restricted to the required peer IPs and admin 18080 remains loopback-only.
2. The scheduled task `Automatrix HMI Edge` currently runs as `SYSTEM`. A least-privilege identity/service model has not been qualified.
3. Verify recovery/restart behavior without reboot. Do not reboot the Windows PC without explicit owner approval.
4. The Drive HMI AIO project baseline from 2026-12-01 recorded Haiwell warning `LAN access password is empty`. The current setting has not been re-verified. Owner must set/verify a non-empty Haiwell LAN access password before relying on remote/LAN access; do not put that password in Git, chat or screenshots.

The HMI WebView allowlist includes Mac browser IP `.75` only for read-only port 8082. The ingest allowlist remains HMI-only at `.139`. If the Mac DHCP address changes, re-authorize its exact new IP; do not widen to the whole LAN.

## Native project baseline (separate from Edge software)

The owner-controlled [PROJECT-BASELINE.md](https://docs.google.com/document/d/1DrNccOpt2kixPPoDnjGbs_HKvv63E137b/edit) records the 2026-12-01 starting snapshot: Haiwell Cloud Scada 3.51.0.15, 1024×600 canvas, one `1:Main_display` with a Web Display object and a temporary InternalVariable table. It explicitly says the permanent variable map, native Script Tasks, additional screens, compile/download and target runtime acceptance were not yet completed at that snapshot. It also records `Warning LAN access password is empty`; the current setting is not re-verified and must be checked locally before relying on LAN/remote access. The HMI AIO WebDisplay/URLDisplay deliverable is a separate component package, not a replacement `.hwdev` and not proof of HMI Edge ingestion.

## Native Drive artifact snapshot

The current [HMI AIO Drive folder](https://drive.google.com/drive/folders/1i1Ehn33x26MEYwXpIVMeeyYkoqbwBuIf) contains:
- `HMI AIO.hwdev` (12,905,472 bytes; modified 2026-12-02 14:29 PKT).
- `Runtime/HMI AIO.hwrun` (15,490,048 bytes; modified 2026-12-02 14:29 PKT).
- `TempRuntime/HMI AIO.hwdev` (13,643,776 bytes; modified 2026-12-02 14:27 PKT).

The files were inspected only as opaque binary artifacts; their internal project structure and compiler diagnostics were not readable through the available tooling. The Drive logs directory contains only 2026-11-30 note/error logs; the error log records missing Haiwell `projectParser` / `amrwb-dec` components and a Windows attempt to run `initstat.sh`, not a 2026-12-02 compile result. The 2026-12-01 project baseline also records a Haiwell warning that the LAN access password is empty; the current setting must be re-verified and secured by the owner. The presence of a `.hwrun` file is not, by itself, accepted proof of a successful native compile or a running panel. Do not modify, replace, delete or regenerate these native files from this coding lane.

## Remaining field acceptance — ordered

1. Owner confirms successful native Haiwell compile and supplies the compiler result/log or screenshot for the current `HMI AIO.hwdev`.
2. Owner supplies the actual production HMI AIO variable names, types and engineering units. The test tag `EDGE_TEST.TestValue` is not a production mapping.
3. Bind only those verified tags inside `HMI_AIO_NATIVE_ADAPTER.readSnapshot()`; preserve missing-value semantics and do not create synthetic values.
4. Configure the existing private ingest token locally in Haiwell. Never send it in chat, screenshots, source code, issue comments or logs.
5. Manually trigger one authenticated snapshot; verify accepted acknowledgement, exactly one new genuine sample, expected metrics/units/timestamp/quality, dashboard and CSV.
6. Verify same-event retry/duplicate behavior and stale/partial handling without creating synthetic production samples.
7. Only after steps 1–6 pass, owner may approve setting both gates true and scheduling cyclic push. Do not enable unattended push before approval.

## Non-negotiable preservation rules

- Do not modify `HMI AIO.hwdev`, `.hwrun`, Runtime/TempRuntime databases or native Script Tasks from this repository lane.
- Do not read, print, rotate or expose the production token.
- Do not modify Windows production config, SQLite data or deployed Simulator services.
- Do not stop/reconfigure ports 8080 or 502, change the Windows IP, or reboot without approval.
- Do not insert demo/synthetic samples into the production historian.
- Keep the separate native Historian work deferred until Edge acceptance is complete.

## Work completed in this continuation

- Fixed HTTP status parsing for Haiwell callbacks that provide status in an error string or an error object (`status` / `statusCode`).
- Added terminal rejection logging so HTTP 400/401 failures are visible without retrying.
- Added regression tests for 401/400 terminal handling and 408/429/503 retry handling.
- Synchronized active and downloadable integration scripts byte-for-byte and enforced parity in tests.
- Updated the project plan/context/TODO and acceptance evidence to use exact-head CI runs.
- Confirmed both exact-head workflows PASS and recorded their links/artifact.


## PMO continuation — local authentication handoff (2026-12-02)

- [Verified local credential handoff and field acceptance](LOCAL-AUTH-HANDOFF.md). Existing token location confirmed from installer and server source; no credential retrieved, printed or rotated by PMO.
- Native test-variable runtime and JSON generation are accepted as probe evidence only. Full current native compile, real production tag map and authenticated genuine sample remain pending.
- Manual authenticated acceptance with scheduler OFF is distinct from approval of unattended cyclic push. Do not save a plaintext credential in shared/synced project artifacts.
- Windows installer currently prints the credential; source hardening remains open. No Windows configuration, database, native project or Simulator service changed.


## Latest PMO handoff — five-device simulator commissioning (2026-12-02)

[Current commissioning evidence, device map, lessons and acceptance gates](HMI-AIO-MODBUS-COMMISSIONING.md) supersedes earlier pending test-transport status: authenticated test POSTs returned HTTP 200 for two values, Safari UI showed two samples, and EM500 V1.1 decoded 33 metrics on Haiwell. These are simulator/test results, not production meter acceptance. Owner is manually testing Universal Modbus Reader V2.0 (five devices, 149 selected metrics, 17 sequential requests). Keep cyclic multi-device polling and production Edge push disabled; prioritize saved log reconciliation, exact register validation, timeout/overlap protection and driver source/tests. SQLite row-level verification, host hardening and Historian remain deferred. No runtime changes in this documentation pass.

## Architecture analysis update — 2026-12-03

New design source of truth: [NATIVE-HMI-AIO-UNIVERSAL-COMMISSIONING.md](NATIVE-HMI-AIO-UNIVERSAL-COMMISSIONING.md).

**Finalized:** role-neutral pre-engineered D1...Dn slots; Pi-side role/instance/model selection; separate bus and model profiles; static HMI adapters (no $D[i].P); current AJAX transport; HMI retentive memory as intended active configuration store subject to proof; future HMI-as-Modbus-slave deferred; inverter failsafe target zero with a requested 10-minute periodic interval.

**Documentation audit:** official Haiwell D-Series manual confirms engineering-time Ethernet/Serial device setup, TCP address/port/station properties, communication timeout/retry fields, applicable COM2/COM3 RS485 ports, and byte-order configuration. The reviewed documentation does not establish a JavaScript API for runtime mutation of the active communication driver. Owner-shared _comm* / SOLAR_comm* tags are candidate controls and require isolated testing.

**P0 open:** exact HMI model/firmware; runtime IP/port/station/COM/framing/enable tests; candidate _comm* semantics; retentive memory power-cycle/download proof; Pi-to-HMI config delivery and acknowledgement; internal slot/resource limit; supported meter/inverter profile catalogue; bus/poll budget; source/TLL/phase rules; failsafe-zero activation/arbitration/recovery; alarm semantics.

No native HMI binary, production Windows service/configuration/token, SQLite database, simulator listener or live inverter control was changed in this documentation update.
