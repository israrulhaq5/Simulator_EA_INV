# Automatrix HMI Edge — Project Context and Source of Truth

## OWNER SCOPE LOCK — 2026-12-02 (authoritative)

- **New native target:** `HMI AIO.hwdev` — a fresh blank Haiwell project in [Google Drive — HMI AIO](https://drive.google.com/drive/folders/1i1Ehn33x26MEYwXpIVMeeyYkoqbwBuIf). All new native screens, device groups, variables and Script Tasks are built in this project.
- **Old reference only:** `DG-Haiwell-HMI-only` / prior PV-DG HMI project. Use it only to inspect proven patterns and old mappings. Do not paste its scripts into HMI AIO or assume its tags exist.
- **Owner/local lane:** the owner performs native Haiwell project editing, variable/device setup, compile and panel operations locally.
- **Coding lane:** a separate coding worker owns HMI Edge application/integration code in this repository. PMO coordinates scope, tests, documentation, branch/CI and handoff.
- **Release order:** HMI AIO Edge integration first. Native Historian work is deferred until Edge is accepted.
- **Current PR #46 adapter is legacy-specific:** its `CONFIG`, `Wapda`, `Gen`, `GRID`, `GEN`, `INV1–INV6` and `INV_DATA` references describe the old PV-DG project only. They are not a valid script for the new blank HMI AIO project. Do not ask the owner to create these legacy variables just to satisfy that script.
- The deployed Edge application already provides the HTTP ingest endpoint and read-only WebView. Do not disturb the Windows installation, existing configuration/token, SQLite data, Simulator listeners or native project while refactoring the HMI AIO adapter.
- The existing Edge application contains SQLite/history capabilities. Do not expand or start a separate Historian implementation in this phase; preserve the existing deployed data path while Edge integration is completed.


**Last reconciled:** 2026-12-02  
**Status:** Windows deployment installed and host-side acceptance verified. HMI AIO test-variable reading and local payload generation are verified; authenticated field ingestion and firewall enforcement remain pending.

## Latest working handoff — 2026-12-02

See [WORKING-STATE.md](WORKING-STATE.md) for the concise, current handoff, exact-head CI evidence, Drive artifact snapshot, preservation boundaries and ordered remaining field gates. Latest exact-head backend and Chromium acceptance both PASS on commit `36cb0fc2c3d8f59bec23b2ecc88fc3180f44aff2`: [Backend 46863198371](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46863198371), [Browser 46863198302](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46863198302).

**Current status:** software implementation and exact-head Mac CI/browser acceptance PASS. Owner-side test-variable read and JSON payload generation PASS. Mac Chrome and Haiwell WebView dashboard rendering PASS. Native project compile confirmation, actual production variable map and first authenticated real sample remain pending. Both production push gates remain false.

## Canonical source

- Repository: [israrulhaq5/Simulator_EA_INV](https://github.com/israrulhaq5/Simulator_EA_INV)
- Branch: orange-pi/sqlite
- Source directory: hmi-edge/
- Current application version: 2.0.1
- Windows installer release pin: b05b6c785782f62761be97d76509882364ba9ca9
- Documentation baseline: PR #44 merge commit 74acca65f8a9b306acbb5cbb1a3d4559ec047201
- Native tag reconciliation and browser authorization helper: PR #46 merged at da35ce735069eae01e4797d92cbe405314807b06
- Exact-head self-hosted Mac checks: [HMI Edge browser acceptance run 46654241798](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241798), [Simulator Backend CI run 46654241930](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241930)

Do not create another repository or branch for this module. Keep its code, context, plan and TODO in this repository.

## Product boundary

HMI Edge is a separate Python standard-library web application and SQLite historian. It is not the native Haiwell project and is not the Node.js Simulator.

### Data flow

1. Haiwell already reads its external Modbus registers.
2. A guarded native HMI script snapshots verified values and posts JSON with Common.Ajax(options) to HMI Edge.
3. HMI Edge authenticates the API token, validates and deduplicates the sample, and persists it to its own SQLite database.
4. The HMI WebView reads dashboard, health, status, history, analytics and CSV endpoints from a separate read-only listener.

Production mode is hmi_push. Demo and Modbus TCP modes remain useful for isolated development/bench tests, but are not the production source on the Windows host. The illustrative register map is not a real meter map.

### Features already in the codebase

- Demo, HMI Push and read-only Modbus TCP bench modes.
- Python HTTP server and static HTML/CSS/JavaScript UI; no frontend build or CDN required.
- Live KPI cards, electrical gauges and power-balance views.
- Trend explorer for 1h, 6h, 24h, 7d, 30d and 90d.
- Line, area and column views; bucketed average/min/max/last/count.
- Statistics, previous-period comparison, data-quality insights and observations.
- SQLite WAL history, indexed measurements, retention, dedupe and CSV export.
- Health/status/history/analytics APIs and stale-data handling.
- Read-only HMI WebView listener separate from administration and ingestion.


## HMI AIO generic Edge contract — implementation handoff

Active script: hmi-edge/web/HAIWELL_AJAX_INTEGRATION.js. Its dashboard download copy in hmi-edge/docs/ is byte-identical. Contract: [HMI-AIO-EDGE-CONTRACT.md](../../hmi-edge/docs/HMI-AIO-EDGE-CONTRACT.md).

- Payload version 1.0: site, source, Unix-millisecond timestamp, event_id, quality and keyed values metrics (finite numeric value, unit, label).
- The deployed Edge v2 endpoint expects the field name values; this is the keyed metrics map and preserves compatibility without backend/database migration.
- Native mapping is isolated in HMI_AIO_NATIVE_ADAPTER.readSnapshot(); it returns null until the actual HMI AIO variable map is supplied.
- Push and mapping gates default false. Missing values are omitted; missing metrics downgrade good to partial; explicit numeric zero remains valid.
- Owner-side runtime probe confirmed reads of `EDGE_TEST.TestValue` (65.76, 369.25 and 7452.55) and local JSON payload generation (262–263 bytes). This is a test probe, not the final production variable map; no POST was sent.
- Common.Ajax uses raw JSON, UTF-8 byte Content-Length, Connection close and X-API-Key. Bounded retries reuse the same event ID/body; HTTP status parsing also handles Haiwell error-string and error-object callbacks.
- PR #44 Windows installer/ACL/HTTP fixes are preserved. PR #46's PV-DG adapter is historical only.
- No Windows runtime/config/token/database, Simulator listener, native project or Historian feature was changed.

## Network topology

| Service | Bind / address | Port | Access |
|---|---|---:|---|
| Existing Simulator web app | 192.168.100.189 | 8080 | Existing application; do not touch |
| Existing Modbus TCP simulator | 192.168.100.189 | 502 | Existing listener; do not touch |
| Historian administration | 127.0.0.1 | 18080 | Local PC only |
| HMI Push ingest | 0.0.0.0 | 8081 | API token + HMI source-IP allowlist |
| Read-only WebView | 0.0.0.0 | 8082 | GET-only + HMI source-IP allowlist |
| Haiwell HMI | 192.168.100.139 | — | Ingest source and WebView client |

**HMI URL:** http://192.168.100.189:8082/

## Browser client access diagnosis — 2026-12-02

The self-hosted Mac runner reached .189:8082 from source IP **192.168.100.75** and initially received HTTP 403. The owner then ran `hmi-edge/deploy/Authorize-HMI-WebView-Client.ps1 -ClientIP 192.168.100.75`; Windows reported `HMI EDGE WEBVIEW ACCESS: PASS`, and owner screenshots confirm Mac Chrome dashboard rendering. The helper changed only the read-only WebView allowlist and TCP/8082 rule, preserved the HMI `.139` and loopback, and did not change the HMI ingest allowlist, API token or Windows Firewall profile. Current WebView allowlist is loopback + HMI `.139` + Mac `.75`; ingest remains loopback + HMI `.139`. If the Mac IP changes, re-authorize its exact observed IP only. Do not widen to the whole LAN.

### Windows paths and startup

- Application: C:\Program Files\Automatrix\HMI Edge
- Persistent configuration/database: C:\ProgramData\Automatrix\HMI-Edge\Data
- Logs: C:\ProgramData\Automatrix\HMI-Edge\Logs
- Scheduled task: Automatrix HMI Edge, triggers at Windows startup, runs as SYSTEM, restarts on failure.

The current deployment uses Task Scheduler, not a native Windows service. This is the implementation actually installed on the PC. A dedicated least-privilege runtime identity remains a security-hardening TODO; do not describe the current task as least-privileged.

## Current verified state

### Windows host — verified 2026-12-01

The HMI Edge application is installed on DESKTOP-6E5MR3T at 192.168.100.189.

Host-side checks reported:
- Automatic startup task and Python worker active.
- Listeners active on 127.0.0.1:18080, 0.0.0.0:8081, and 0.0.0.0:8082.
- WebView health and static assets responding.
- WebView is read-only; write/configuration operations are rejected.
- HMI Push rejects requests without the correct token.
- SQLite PRAGMA quick_check returned ok.
- Persistent database/configuration/token survived service/task restart checks.
- Existing Simulator ports 8080 and 502 remained available and were not modified.
- The two disposable acceptance samples (IDs 1 and 2) and their ten measurement rows were deleted using guarded checks. The production database was not used for further synthetic smoke samples.

### CI

PR #44 merged to orange-pi/sqlite at 74acca65f8a9b306acbb5cbb1a3d4559ec047201. PR #46 (native tag reconciliation, ES3/runtime coverage and scoped Mac browser authorization helper) merged at da35ce735069eae01e4797d92cbe405314807b06. The exact-head PR checks and post-merge checks passed on the self-hosted Mac:
- [PR #46 backend CI — 46814192633](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46814192633)
- [PR #46 browser acceptance — 46814192599](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46814192599)
- [Post-merge backend CI — 46814409523](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46814409523)
- [Post-merge browser acceptance — 46814409578](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46814409578)

The PR #44 merge-baseline commit 74acca65f8a9b306acbb5cbb1a3d4559ec047201 also passed the self-hosted Mac HMI Edge browser workflow and Simulator Backend CI:
- [HMI Edge browser acceptance — 46654241798](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241798)
- [Simulator Backend CI — 46654241930](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46654241930)



### HMI AIO generic integration — latest exact-head software acceptance

- Latest backend-verified branch head: `15d6956d902770702c96cad51f5c43af89d58243`; latest HMI Edge subtree head: `a35a6d3059bd14d2acf51aefd4963520afcd76f1`.
- [Simulator Backend CI — self-hosted Mac ARM64 — PASS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864973555).
- [HMI Edge Chromium browser acceptance — self-hosted Mac — PASS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557).
- Python HMI Edge suite: 33/33 tests PASS; 21-case generic Haiwell ES3/runtime matrix PASS; frontend production build PASS.
- Browser evidence artifact: [15594348776](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557/artifacts/15594348776).
- Active web script and dashboard download copy have identical blob SHA `ad7f4379dbd5dc534b6a167a7b5e6927fc7bb700`.
- Additional callback tests cover HTTP 401/400 terminal handling and HTTP 408/429/503 retry behavior when Haiwell returns the status in an error string or error object.
- The blank native HMI AIO project is not compiled by Mac CI.

### Remaining field/security gates

- Windows Firewall is currently reported disabled; this was not re-queried on the Windows host in this continuation. The installer creates inbound rules for 192.168.100.139 on TCP 8081/8082, and the WebView helper adds the Mac IP only to the TCP/8082 rule. Rules are not effective while the relevant firewall profile is disabled. Enable only with owner approval and verify effective policy before relying on the host firewall.
- The Drive project baseline from 2026-12-01 records Haiwell warning `LAN access password is empty`. The current setting has not been re-verified. Owner must set/verify a non-empty Haiwell LAN access password before relying on remote/LAN access. This is separate from the HMI Edge ingest API token and must not be stored in Git, chat or screenshots.
- **WebView field access verified 2026-12-02:** the Windows authorization helper completed with `HMI EDGE WEBVIEW ACCESS: PASS`, authorizing MacBook browser IP `192.168.100.75` for read-only WebView while preserving Haiwell `.139` and loopback. Owner screenshots show the dashboard in Mac Chrome and in the Haiwell HMI WebView.
- Both screenshots show HMI PUSH status `waiting`, zero historian samples, and “Waiting for the first Haiwell HMI payload.” This proves dashboard reachability/rendering, **not** successful ingestion.
- The Drive project baseline from 2026-12-01 described a clean shell with `1:Main_display`, a Web Display object and a temporary variable table; no permanent production variable map was documented. The owner later verified the test variable `EDGE_TEST.TestValue`, but this is not the production map.
- The earlier diagnostic reached the Edge ingest listener but received HTTP 400 before token validation. Backend order is `_read_json()` first, then token validation; the empty-values normalizer is later and cannot explain that 400. This issue is now resolved for the one-shot probe: see the 2026-12-02 actual Haiwell POST acceptance below.
- The latest Haiwell screenshot showed HTTP 404 for `GET /api/health` on TCP/8081. This is expected by architecture: port 8081 is deliberately an ingest-only listener whose GET handler always returns 404; the health route is served on the read-only WebView listener TCP/8082, where `.139` is already allowlisted.
- The corrected diagnostic now sends body-free `GET http://192.168.100.189:8082/api/health`, uses only the `Common.Ajax` success callback, parses the status code from Haiwell's error string, and references no native HMI variables. Expected HTTP 200 confirms the health JSON without writing a sample or requiring a token.
- Owner-side `EDGE_TEST.TestValue` reads and JSON payload generation have been confirmed; this is a test probe only, not the final production variable map. The first authenticated real HMI Push payload has not yet been confirmed.
- The old HMI_MAPPING_CONFIRMED gate belongs only to the historical PV-DG adapter below. The new HMI AIO script uses EDGE_PUSH_ENABLED=false and EDGE_MAPPING_CONFIRMED=false; its native adapter returns null until the owner supplies the actual HMI AIO variable map. Compile locally, bind only real local tags, configure the private token locally and verify one authenticated sample before enabling either gate. Never put the token in Git, screenshots or service logs.
- Common.Ajax GET/POST callback and request-body behavior have been confirmed on the actual Haiwell runtime by the one-shot tokenless diagnostic (GET 200, POST 401 after JSON parsing). Production tag names, engineering units and scales still require a separate native mapping acceptance.
- The current Task Scheduler task runs as SYSTEM; assess a dedicated least-privilege identity/service model. This was not changed because it requires a controlled Windows-host change and regression acceptance.
- Do not reboot the PC without explicit owner approval.

## Legacy PV-DG tag context — reference only

The following mapping documents the old PV-DG native project. It is retained for reference and regression history only; it is not the variable schema of the new blank HMI AIO project.


The native project exports were reconciled against the integration template. Actual groups are CONFIG, external Wapda and Gen, internal GRID and GEN, external INV1–INV6, and internal INV_DATA. One-analyzer routing uses Wapda.TARIFF_STATUS to select GRID or GEN; two-analyzer routing maps Wapda to GRID and Gen to GEN. The native TotalLoadCalculation sums GRID.PT + GEN.PT + INV_DATA.INV1_P…INV6_P.

Historical PV-DG implementation note only: that old adapter followed the legacy group names and carried separate inverter/energy mapping gates. None of those groups or gates are part of HMI AIO. The new HMI AIO adapter does not reference or require CONFIG, Wapda, Gen, GRID, GEN, INV1–INV6 or INV_DATA.

The full source table, routing logic, metric mapping and unit cautions are in [hmi-edge/docs/HAIWELL-TAG-MAPPING.md](../../hmi-edge/docs/HAIWELL-TAG-MAPPING.md).

## Native project ownership and current target

- Current native target: [Google Drive — HMI AIO](https://drive.google.com/drive/folders/1i1Ehn33x26MEYwXpIVMeeyYkoqbwBuIf), containing `HMI AIO.hwdev`, a Runtime `HMI AIO.hwrun` artifact and TempRuntime project copy. Drive metadata last observed 2026-12-02 14:29 PKT for `.hwdev` (12,905,472 bytes) and `.hwrun` (15,490,048 bytes); TempRuntime `.hwdev` was 13,643,776 bytes, modified 14:27 PKT. These proprietary binary files were not modified. Their presence does not independently prove a successful native compile; compiler output and actual panel acceptance remain owner-side evidence.
- Old reference workspace: [Google Drive — HMI ONLY UNIVERSAL](https://drive.google.com/drive/folders/1r-CvPqwyAu1KYj6YlwCEVwRRkK98sZ2n); the prior DG/PV-DG project is reference only.
- The owner edits and compiles `HMI AIO.hwdev` locally. This repository's coding worker must not modify, replace or regenerate the native `.hwdev` binary.
- Do not use the old PV-DG native repository's Historian branch as the target for this new HMI AIO build. Historian implementation is deferred until the Edge phase is accepted.

## Hard constraints

- Never stop, replace or reconfigure the Simulator on TCP 8080 or Modbus TCP 502.
- Do not change 192.168.100.189, change the native HMI project, or reboot without explicit approval.
- Do not migrate the old Pi/Orange Pi historian database.
- Do not insert synthetic Demo samples into the production historian.
- Do not enable guessed register maps or claim physical acceptance without direct evidence.
- Keep admin bound to loopback; keep HMI Push and WebView allowlists narrow.
- Never commit or log the HMI API token.
- Never commit or share the Haiwell LAN access password; verify that it is non-empty locally before enabling remote/LAN access.

## Documentation map

- Module commands and Windows deployment: [hmi-edge/README.md](../../hmi-edge/README.md)
- Architecture: [hmi-edge/docs/ARCHITECTURE.md](../../hmi-edge/docs/ARCHITECTURE.md)
- Acceptance evidence: [hmi-edge/docs/ACCEPTANCE.md](../../hmi-edge/docs/ACCEPTANCE.md)
- Tag mapping: [hmi-edge/docs/HAIWELL-TAG-MAPPING.md](../../hmi-edge/docs/HAIWELL-TAG-MAPPING.md)
- Current working handoff: [WORKING-STATE.md](WORKING-STATE.md)
- Development plan: [PLAN.md](PLAN.md)
- Current checklist: [TODO.md](TODO.md)
- Drive asset inventory: [DRIVE_ASSETS.md](DRIVE_ASSETS.md)


## Documentation contract-test and latest exact-head follow-up — 2026-12-02

The latest exact-head self-hosted Mac backend verification is [46864973555](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864973555) on branch head `15d6956d902770702c96cad51f5c43af89d58243`; Chromium browser acceptance [46864861557](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557) PASS on HMI Edge subtree head `a35a6d3059bd14d2acf51aefd4963520afcd76f1`. The backend workflow includes the 33-test HMI Edge Python suite and the 21-case generic Haiwell ES3/runtime matrix. The browser workflow uploaded artifact [15594348776](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557/artifacts/15594348776).


## Haiwell connectivity acceptance — 2026-12-02

Owner-provided Haiwell logs confirm two successful body-free GET requests from HMI 192.168.100.139 to the read-only WebView health endpoint on Windows 192.168.100.189:8082. Both returned HTTP 200 and reported Edge version 2.0.1. This closes the HMI-to-Edge TCP/HTTP and Common.Ajax GET callback check.

The next isolated check is a one-shot valid-JSON POST to the ingest-only listener 192.168.100.189:8081/api/ingest. The diagnostic intentionally sends no API token and an empty values object; the server must reject it before POLLER.ingest, so it cannot create a historian sample. Expected HTTP 401 means the JSON body parsed and the configured HMI Push token gate rejected the missing token. HTTP 403 means no ingest token is configured; HTTP 409 means the server is not in HMI Push mode; HTTP 400 means the body is still empty/invalid. Never interpret HTTP 200 as acceptable for this probe.

Diagnostic source: [HAIWELL_INGEST_AUTH_DIAGNOSTIC.js](../../hmi-edge/web/HAIWELL_INGEST_AUTH_DIAGNOSTIC.js). Keep production HMI push disabled and all mapping confirmation gates false until live tag units/scales are independently verified.


### POST serialization finding and consolidated diagnostic

The owner ran the initial unauthenticated POST probe twice. Both attempts returned HTTP 400; the GET health endpoint remains HTTP 200. The captured Haiwell runtime source shows `Common.Ajax(options)` forwards `options.data` to its internal `requestUtil` as the `data` property. The first probe passed a pre-serialized JSON string. The consolidated diagnostic therefore passes the plain JavaScript payload object as `options.data`, retains the JSON content-type header, and runs only after the health GET succeeds.

Use only [HAIWELL_CONNECTIVITY_DIAGNOSTIC.js](../../hmi-edge/web/HAIWELL_CONNECTIVITY_DIAGNOSTIC.js). It performs GET health followed by one tokenless POST with empty values. The owner executed it on the actual Haiwell panel and confirmed GET HTTP 200 followed by POST HTTP 401. This proves JSON body parsing succeeded and the token gate rejected the missing credential. The separate HAIWELL_INGEST_AUTH_DIAGNOSTIC.js has been retired. No real tags, token, or measurements are included.


### HMI POST body-length finding — 2026-12-02

The combined Haiwell diagnostic now confirms GET health HTTP 200 but POST still returns HTTP 400, even when `options.data` is a plain object. Review of the Edge `RequestHandler._read_json()` shows it requires a positive `Content-Length` and reads exactly that many bytes; it does not decode chunked transfer encoding. A missing Content-Length is therefore a concrete candidate for the zero-length-body failure (not yet confirmed from packet capture).

The single combined diagnostic has been updated to send a raw JSON string and explicitly set UTF-8 `Content-Length` plus `Connection: close`. It logs callback metadata and response data when exposed by Haiwell. Expected POST result remains HTTP 401 (JSON parsed, missing token rejected); 400 means the transport still does not satisfy the Edge parser. The diagnostic sends no token, no measurements, and empty values; it cannot create a historian sample. Do not enable cyclic push or mapping confirmation until an actual authenticated production payload is separately verified.


### Chunked POST framing hardening — 2026-12-02

The HMI probe's HTTP 400 persisted for both string and object `options.data`. The Edge request parser was confirmed to read only `Content-Length`; Python's `BaseHTTPRequestHandler` does not decode chunked request bodies. Edge now explicitly supports bounded `Transfer-Encoding: chunked` bodies (max 64 KiB), rejects ambiguous Content-Length + Transfer-Encoding framing, validates chunk delimiters/trailers, and continues to require valid JSON before authentication. The HMI one-shot diagnostic sends a raw JSON string with explicit UTF-8 Content-Length. Backend regression coverage sends a chunked unauthenticated probe and expects HTTP 401 with zero historian writes.


### Actual Haiwell POST acceptance — PASS — 2026-12-02 12:41

Owner-provided Haiwell Script Editor log `2026-12-02 12-41-33.txt` confirms the full combined diagnostic ran on the physical/native Haiwell runtime:

- GET `http://192.168.100.189:8082/api/health`: HTTP 200; Edge version 2.0.1.
- Local JSON serialization: PASS; UTF-8 Content-Length 169 bytes.
- POST `http://192.168.100.189:8081/api/ingest`: HTTP 401.
- Haiwell callback received the HTTP 401 error; Edge response classified it as `JSON body parsed; missing API token correctly rejected`.
- No token or measurements were sent; payload values were empty. No historian sample was accepted.

This closes only the one-shot Common.Ajax transport/body-format diagnostic on the previously used Haiwell runtime. It does NOT prove the blank HMI AIO project compiles, that its native variable map is correct, or that authenticated production ingestion works. For HMI AIO, import the new generic script, bind only actual HMI AIO variables in HMI_AIO_NATIVE_ADAPTER.readSnapshot(), compile locally, configure the token locally and verify one real sample. Keep EDGE_PUSH_ENABLED and EDGE_MAPPING_CONFIRMED false until those checks pass; do not enable cyclic production push before owner approval.


## PMO continuation — local authentication handoff (2026-12-02)

- [Verified local credential handoff and field acceptance](LOCAL-AUTH-HANDOFF.md). Existing token location confirmed from installer and server source; no credential retrieved, printed or rotated by PMO.
- Native test-variable runtime and JSON generation are accepted as probe evidence only. Full current native compile, real production tag map and authenticated genuine sample remain pending.
- Manual authenticated acceptance with scheduler OFF is distinct from approval of unattended cyclic push. Do not save a plaintext credential in shared/synced project artifacts.
- Windows installer currently prints the credential; source hardening remains open. No Windows configuration, database, native project or Simulator service changed.


## Latest PMO handoff — five-device simulator commissioning (2026-12-02)

[Current commissioning evidence, device map, lessons and acceptance gates](HMI-AIO-MODBUS-COMMISSIONING.md) supersedes earlier pending test-transport status: authenticated test POSTs returned HTTP 200 for two values, Safari UI showed two samples, and EM500 V1.1 decoded 33 metrics on Haiwell. These are simulator/test results, not production meter acceptance. Owner is manually testing Universal Modbus Reader V2.0 (five devices, 149 selected metrics, 17 sequential requests). Keep cyclic multi-device polling and production Edge push disabled; prioritize saved log reconciliation, exact register validation, timeout/overlap protection and driver source/tests. SQLite row-level verification, host hardening and Historian remain deferred. No runtime changes in this documentation pass.

## Native HMI AIO universal commissioning architecture — 2026-12-03

Authoritative design and open-decision record: [NATIVE-HMI-AIO-UNIVERSAL-COMMISSIONING.md](NATIVE-HMI-AIO-UNIVERSAL-COMMISSIONING.md).

- Generic pre-engineered device slots D1...Dn are role-neutral. The Pi commissioning UI assigns Grid, Generator N or Inverter N and selects a supported meter/inverter profile.
- The customer UI must not expose the internal maximum slot count.
- Each slot uses an explicit static HMI tag adapter. Dynamic tag indexing such as $D[i].P is not supported by the current design assumption.
- Transport settings (Ethernet endpoint or RS485 bus framing) are separate from the model-specific register/control profile.
- Current HMI/Pi integration remains AJAX. A reverse Pi-to-HMI configuration exchange must be proven; the proposed HMI-polls-Pi-and-acknowledges pattern is not yet verified.
- HMI retentive memory is the intended active configuration store, but retention, atomic commit and readback require target-runtime tests.
- The owner-shared _comm* / SOLAR_comm* variables are candidate runtime-configuration controls only. Their semantics and effect on the active HMI driver are not established by public documentation or current bench evidence.
- Official Haiwell documentation confirms engineering-time Ethernet/Serial device configuration, endpoint/station fields, communication settings and configurable byte order. It does not document a JavaScript runtime API for changing the active driver endpoint/serial framing. See the architecture record for page references and the isolated experiment.
- The inverter failsafe target is a model-correct zero-power Modbus command with a requested 10-minute periodic interval. Trigger, priority, arbitration and recovery remain unresolved; periodic HMI writes cannot guarantee zero during HMI or communications loss.
- HMI-as-Modbus-slave over Ethernet/RS485 remains future roadmap only.
- This design record does not modify the owner-managed native HMI AIO project or the deployed HMI Edge/Windows runtime.
