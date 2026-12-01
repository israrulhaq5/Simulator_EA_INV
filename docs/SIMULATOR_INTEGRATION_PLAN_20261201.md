# Simulator_EA_INV — consolidated integration and completion plan

Date: 2026-12-01

## Objective

Deliver one coherent, testable simulator release from the current deployment candidate branch. Preserve the RTU worker's implementation and the active-Slave-ID/UI worker's implementation. Do not mix this work with the Energy Management System or other repositories.

## Canonical refs and reconciliation

- Repository: `israrulhaq5/Simulator_EA_INV`
- Deployment branch: `deploy/simulator-page-20261130`; latest integration merge commit `4f1ba7c36c667aad931676672f619519bcb14947`
- Immutable Windows release branch: `release/windows-simulator-20261201` at `4f1ba7c36c667aad931676672f619519bcb14947`
- RTU source: PR #30, head `053ee3e5d415c139626fa7378bc742b044e90f3a`
- Active-ID source: PR #31, handoff commit `14f052034ca68b45a52f1af0e02ccb1e0e4669e7`, PR head `a383d612a5b4797842bc377c697cf1a7707341bd`
- Older RTU PR #29 had the same 17 RTU paths as #30 and was closed as superseded after PR #32 merged. The two branches had identical blobs for the RTU routes, farm, protocol, settings repository, RTU controls, RTU tests and supporting package files; PR #30 had the later simulator device, tests and SimulatorView changes.
- PR #21's simulator-page audit head `be07a5f40a611929ab48ce895cffef75b1c44486` was closed as superseded after confirming it had no unique commits ahead of the deployment branch; its UI/search/loading work is already integrated.
- No force-push. Reconcile by adding a merge commit whose parents preserve both PR #30 and PR #31 histories.

## Workstreams

### A. Shared Modbus TCP device farm

- One shared TCP endpoint, default port 502.
- All 32 profiles are available on the shared endpoint.
- Every profile may have one or more explicitly selected Slave IDs in 1–247.
- IDs are unique across profiles on the same endpoint; conflicts are surfaced and Start is rejected rather than silently changing an operator's IDs.
- No wildcard / Any Slave ID responder. Legacy wildcard settings migrate to explicit IDs.
- Each profile can start/stop independently while sharing the listener; linked EMS polling keeps the primary selected ID.
- Preserve real TCP regression coverage for multiple devices and multiple IDs.

### B. Independent RS485 / Modbus RTU transport

- Every profile has independent serial configuration and ON/OFF intent.
- Each profile may select a COM/USB serial path, baud rate, parity, stop bits and one or more Slave IDs.
- Multiple profiles can share one adapter when line settings match and their IDs do not overlap; different adapters are independent buses.
- TCP and RTU Start/Stop are independent. RTU failure or unplugging must not stop TCP.
- Persist RTU settings and desired state in SQLite; recover only profiles saved ON.
- Default RTU FC03/FC04 maximum is 125 words; configurable from 1 to 125.
- RTU supports the tested framing, CRC, read/write function codes and exception responses. Broadcast writes remain disabled.
- The optional `serialport` dependency must be present on supported hosts; real adapter acceptance is a separate hardware gate.

### C. Active Slave ID runtime contract

- `unitIds` remains the configured/selected ID list and stays visible while stopped.
- `activeUnitIds` reports TCP IDs only when the TCP responder is configured, enabled and actually RUNNING; Start must not expose IDs early and Stop clears them immediately.
- RTU status reports its own active IDs separately; the RTU panel must not label configured IDs as active while stopped.
- Cards show active IDs as compact wrapping badges, mark the primary EMS ID with `P`, show a `+N` overflow badge and retain the complete list in accessible/test attributes.

### D. Simulator UI and usability

- Preserve the existing simulator-page audit: searchable device cards, type/status/configuration filters, grid/list views, keyboard-accessible multi-select, labels, validation, loading, empty, error and busy states.
- Keep the card hierarchy clear: identity/runtime state, active IDs and endpoint, communication health, then actions.
- Keep TCP and RTU configuration/actions independent and visible on each device card.
- Keep the max read quantity default at 125; explicit lower values remain supported for device-specific protocol tests.
- Avoid horizontal overflow and keep dialogs usable on phone, tablet and desktop.

### E. QA and release evidence

- Backend lint and full regression suite.
- Frontend production build.
- Chromium/Playwright against production Vite output.
- Browser acceptance: initial running/stopped states, Start/Stop, secondary-ID search, separate active-vs-configured RTU ID states, no console/page errors, no overflow at 390/768/1440 px and responsive screenshots.
- RTU tests: CRC, malformed frames, exceptions, quantity limits, multi-profile shared COM routing, duplicate IDs, persistence/restart and adapter-loss isolation.
- PR #33 exact-head self-hosted Mac CI passed on `6ca542e0a94610bc354ad1763288c5676ed2d2a3` (run `46621240429`).
- Post-merge exact-commit self-hosted Mac CI passed on `4f1ba7c36c667aad931676672f619519bcb14947` (run `46624083808`), including PowerShell AST, backend tests, SQLite runtime, React build and Chromium/Playwright acceptance.
- Final deployment-pin regression CI passed on `23e96d096b55048d433eed84312a0e983ce3bc31` (run `46625173857`): backend 212/212, PowerShell AST, frontend build and Chromium/Playwright all PASS.

## Known CI repair

PR #30's prior run `46499676302` reported 206/208 tests. The only two failures were stale Solis and Sungrow tests expecting an implicit 50-word default. The approved default is 125. Keep those 50-word boundary tests by setting `maxReadQuantity: 50` explicitly, and assert the 125-word default across all 32 profiles.

## Release and hardware gates

- Software integration and CI are separate from physical acceptance.
- Windows PC `192.168.100.189` is now reachable on the LAN. Owner screenshot on 2026-12-01 confirms the existing dashboard at `http://192.168.100.189:8080/simulator`, Simulator API online, 32 profiles, 15 configured, 1 running, 31 stopped, 0 errors and SQLite connected. This verifies the existing installation only; its installed release SHA has not yet been read back, so it does not prove the latest candidate is deployed.
- Physical RS485 acceptance requires a real USB-to-RS485 adapter and a second independent RTU master. Test TCP-only, RTU-only, both simultaneously, multi-ID routing, baud/parity/stop-bit matching, read/write behavior, and unplug/replug recovery.
- No physical equipment, production database or live plant configuration is changed by the software-only integration.
- Windows upgrade remains gated on exact pinned release CI, target-side backup/rollback, service restart recovery, saved TCP/RTU settings verification, LAN client access and firewall-scope acceptance. The target is now reachable; these upgrade checks have not yet been run against the latest candidate.

## Completion checklist

- [x] Reconcile the canonical RTU implementation against the duplicate PR.
- [x] Preserve the active TCP Slave ID implementation and Playwright suite.
- [x] Preserve the shared TCP and per-device RTU configuration models.
- [x] Separate active TCP IDs from selected TCP IDs.
- [x] Expose active RTU IDs separately from saved RTU IDs.
- [x] Align tests with the 125-word default while retaining explicit 50-word profile tests.
- [x] Final exact-head Mac CI: backend 209/209, frontend production build and Chromium/Playwright on `4549f9f9152d64ceadfd49c0cb64e2fe7b76bff9` (run `46567312081`).
- [x] Downloaded and inspected final desktop/tablet/mobile screenshots; active-ID panels and card layout are readable, no horizontal overflow, and no browser/page errors.
- [x] Merge verified integration and card-layout polish into `deploy/simulator-page-20261130` via PR #32; merge commit `9213a700ec45d3528f9fbf7d578fef499f983eee`.
- [x] Implement schema-v2 JSON configuration export/import for RTU serial settings, schema-v1 compatibility and destination ON/OFF preservation; add Windows serialport runtime and COM-port enumeration checks.
- [x] Pass exact-head self-hosted Mac CI for PR #33, merge it, and pass post-merge exact-commit Mac CI.
- [x] Create immutable Windows release branch `release/windows-simulator-20261201` at `4f1ba7c36c667aad931676672f619519bcb14947` and update the Windows upgrade script to verify this exact branch/SHA; update the operator README and deployment report.
- [x] Refresh pin-specific regression assertions and pass exact deployment-branch CI (212/212 backend tests, PowerShell AST, React production build and Chromium/Playwright).
- [ ] Upgrade the Windows PC to the pinned release, verify saved TCP/RTU state, service recovery, dashboard and Modbus acceptance; confirm second-client access and firewall scope.
- [ ] Physical RS485 acceptance with a real USB-to-RS485 adapter and independent RTU master.


## Remaining release gates

- Physical USB/RS485 acceptance requires the real adapter and an independent RTU master; test TCP-only, RTU-only, simultaneous TCP+RTU, shared-bus multi-ID routing, serial framing, reads/writes and unplug/replug recovery.
- Latest Windows candidate deployment is pending. The owner screenshot confirms the existing installation is online, but its installed release SHA and the new candidate's upgrade acceptance still need readback.
- The container-local Chromium attempt was blocked by the environment's managed browser URL policy and unavailable download DNS. No policy bypass was attempted; exact-head Chromium/Playwright runs on the self-hosted Mac runner are the accepted browser evidence.
