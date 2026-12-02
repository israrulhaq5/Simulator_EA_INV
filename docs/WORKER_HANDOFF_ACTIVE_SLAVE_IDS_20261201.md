# Simulator active Slave IDs — worker handoff (2026-12-01)

## Purpose

This is a handoff of the active-Slave-ID card work, Chromium/Playwright acceptance and UI-polish criteria. It is additive to the ongoing RS485/Modbus RTU work. It is not permission to replace or discard the RTU worker's changes.

## Repository and exact refs

- Repository: `israrulhaq5/Simulator_EA_INV`
- Integration branch: `feat/simulator-active-slave-integration-20261201`
- Handoff source commit: `9abc7062871e7386175ae3ad2fada93fd77174d2`
- Base/deployment branch: `deploy/simulator-page-20261130`
- Base SHA at handoff: `af7d86d782e31d18ee79db578fd3a0dfad972748`
- Existing RTU integration PR: [#30](https://github.com/israrulhaq5/Simulator_EA_INV/pull/30)
- Existing RTU PR head at handoff: `053ee3e5d415c139626fa7378bc742b044e90f3a`
- The RTU implementation also exists as PR #29; PR #30 is the integration branch that the active worker is currently advancing.

## Work committed on the integration branch

1. **Runtime contract** — `backend/src/simulator/simulator-device.js` exposes `activeUnitIds`. It is populated only while the device is configured, enabled and actually `RUNNING`; it is empty when stopped, disabled or not configured. Existing `unitIds` continues to represent saved/selected IDs.
2. **Regression test** — `backend/tests/eleven-device-farm.test.js` checks that desired ON does not falsely count as active before the shared responder starts, Start exposes all selected IDs, and Stop clears active IDs while retaining selected IDs.
3. **Cards** — `frontend/src/features/simulator/SimulatorView.jsx` distinguishes Active Slave IDs from Selected IDs, marks the primary EMS polling ID with `P`, shows compact badges and a `+N` overflow indicator, and exposes stable test attributes.
4. **Browser acceptance** — `e2e/simulator_ui_playwright.py` tests production Vite output with deterministic API fixtures. It covers initial running/stopped states, Start/Stop transitions, search by a secondary Slave ID, responsive layouts at 390/768/1440 px, and browser console/page errors.
5. **Workflow** — `package.json` adds `npm run test:e2e`; `e2e/requirements.txt` pins Playwright; `.github/workflows/backend-ci.yml` builds the frontend, installs Chromium and runs the Playwright suite, and uploads breakpoint screenshots.
6. **Docs** — `docs/simulator-operations-center.md` defines active-vs-selected semantics and UI acceptance; README links the guide.

## Verified evidence

Exact integration SHA `9abc7062871e7386175ae3ad2fada93fd77174d2`:

- GitHub Actions run [46499831480](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46499831480): **SUCCESS**.
- Backend regression/lint step: **199 tests, 199 passed, 0 failed**.
- Frontend production build: PASS.
- Chromium + Playwright: PASS.
  - Production Simulator page loaded.
  - Active and selected Slave IDs are distinct.
  - Start adds active IDs; Stop clears them.
  - Search by secondary Slave ID finds its card.
  - 390 px mobile, 768 px tablet and 1440 px desktop have no horizontal overflow.
  - No uncaught page errors or console errors.
- Screenshot evidence artifact: `simulator-ui-playwright-evidence-9abc7062871e7386175ae3ad2fada93fd77174d2` (Actions artifact, 7-day retention).

A separate attempt to run the downloaded browser snapshot in the ChatGPT local container was blocked by the container's managed Chromium policy (`URLBlocklist=["*"]`); the Playwright browser download was also unavailable because outbound DNS was blocked. That local-container attempt is **not** a pass. The exact-head GitHub workflow did execute Chromium/Playwright successfully; use its logs and screenshot artifact as the valid browser evidence. Do not weaken or bypass the managed browser policy.

## Conflict map with the active RTU worker

PR #30 currently modifies some of the same files:

- `backend/src/simulator/simulator-device.js`
- `frontend/src/features/simulator/SimulatorView.jsx`

The active-Slave-ID branch additionally adds/changes:

- `backend/tests/eleven-device-farm.test.js`
- `e2e/requirements.txt`
- `e2e/simulator_ui_playwright.py`
- `package.json`
- `.github/workflows/backend-ci.yml`
- `docs/simulator-operations-center.md`
- `README.md`

Do not overwrite PR #30 or replace its RTU changes with this branch. Reconcile the two overlapping files manually or by a normal merge, preserving both feature sets. No force-push.

## Prompt for the current Simulator worker

> Continue the existing RS485 / Modbus RTU integration in `israrulhaq5/Simulator_EA_INV`, keeping PR #30 and its current branch as your working ownership.
>
> First read `docs/WORKER_HANDOFF_ACTIVE_SLAVE_IDS_20261201.md` and inspect the exact current PR #30 head. Then fetch branch `feat/simulator-active-slave-integration-20261201` at `9abc7062871e7386175ae3ad2fada93fd77174d2`.
>
> Integrate the active-Slave-ID work without losing any RTU transport code, API routes, tests or controls. The two known overlapping files are `backend/src/simulator/simulator-device.js` and `frontend/src/features/simulator/SimulatorView.jsx`; reconcile these deliberately. Keep `unitIds` as the configured/selected list and `activeUnitIds` as the actual runtime responder list. Do not report IDs active just because saved desired state is ON. Start must expose selected IDs only after the responder is running; Stop must clear active IDs while retaining configured IDs.
>
> Preserve the regression in `backend/tests/eleven-device-farm.test.js`. Keep the Playwright acceptance suite and CI screenshot artifacts. Fix the snapshot packaging path so the script is stored under `e2e/simulator_ui_playwright.py` alongside `frontend-dist/`; this makes `ROOT = Path(__file__).resolve().parents[1]` resolve correctly when extracted in an isolated container. The integration branch includes that packaging correction.
>
> After reconciling, run backend tests and frontend build, then exact-head Chromium/Playwright acceptance. Retain the responsive screenshots and confirm no console/page errors. Run the relevant RTU tests too. Report exact SHA, CI run/job IDs and actual test counts. Do not treat a queued/zero-step runner as a pass.
>
> Do not force-push, overwrite the active-Slave-ID changes, or merge/deploy without the repository's normal acceptance gates. Do not connect to or transmit on physical RS485/Modbus equipment as part of this software integration.

## Current disposition

- Active-Slave-ID implementation and browser acceptance are committed and green at the exact integration SHA above.
- PR #30's RTU implementation remains separately owned by its current worker.
- This handoff is for reconciliation; it does not claim that the combined RTU + active-Slave-ID feature set is already merged or deployed.


## Latest handoff verification — exact PR head (2026-12-01)

- Handoff commit: `14f052034ca68b45a52f1af0e02ccb1e0e4669e7`; PR #31 head after the handoff note: `a383d612a5b4797842bc377c697cf1a7707341bd`.
- Exact-head pull-request workflow [46501188917](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46501188917): **SUCCESS**.
- Backend regression/lint: **199 tests, 199 passed, 0 failed**.
- Frontend production build: PASS.
- Chromium + Playwright: PASS — active/selected IDs, Start/Stop transitions, secondary-ID search, 390/768/1440 px no-overflow, no page/console errors.
- Screenshot artifact: `simulator-ui-playwright-evidence-c51034d3e311bf66de7812e0c2ecca152e46e237` (Actions artifact ID 15418821441).
- Latest PR #31 head `a383d612a5b4797842bc377c697cf1a7707341bd` also passed Actions run [46503142561](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46503142561); screenshot artifact ID `15419993251`.

The PR-event run skipped the optional isolated-container snapshot packaging steps. The ChatGPT local container attempt is separately blocked by its managed Chromium URLBlocklist and unavailable browser-download DNS; neither is represented as a local-container PASS. The exact-head CI above is the valid Chromium/Playwright evidence.

PR #31 remains DRAFT for the RTU worker's reconciliation with PR #30. The RTU worker was sent the handoff prompt on PR #30.

## Reconciled integration disposition

The RTU implementation from PR #30 and the active-Slave-ID/UI acceptance from PR #31 are being reconciled on `feat/simulator-rtu-active-ids-integration-20261201`. The RTU branch remains the source of truth for serial transport and 125-word defaults; active TCP IDs and active RTU IDs are exposed separately and only while their respective responder is actually running. PR #29 is the older duplicate RTU implementation and is not an additional feature to merge.


## RTU/RS485 FC03 and FC04 timeout investigation — 2026-12-01

### Observed state

- Simulator dashboard: RTU responder on COM3 is RUNNING with active Slave IDs 3, 6 and 9.
- External Modbus Poll master: COM4.
- FC03 and FC04 requests to Slave ID 3 time out.
- The dashboard previously omitted parity and USB adapter identity, so RUNNING status alone did not prove serial-wire communication.

### Source findings and implementation

- The Solis read plan uses FC04 at address 2999, quantity 3, and FC03 at address 3051, quantity 1.
- A fresh Solis RTU setup now defaults to 9600 8N1 (Parity None). Existing saved serial settings are deliberately preserved.
- The RTU backend now reports RX/TX bytes, complete/valid frames, invalid CRC, unknown Slave IDs, no-response events, replies after serial drain, exceptions, write errors and the last request frame.
- Serial port enumeration now includes manufacturer, friendly name, VID/PID, serial number, PnP ID and location ID where available.
- The setup dialog displays the complete serial line and adapter identities.
- A read-only Windows diagnostic script compares COM3/COM4 PnP identities and monitors RTU counters during separate FC04 and FC03 polling windows.

### Acceptance sequence after the diagnostics-enabled release is installed

1. Compare COM3/COM4 USB serial numbers first; different unique serial numbers strongly indicate separate adapters. If serial numbers are unavailable or identical, PnP/location IDs alone may be inconclusive for a multi-port adapter, so record the physical adapter separation as unverified.
2. Confirm the saved Solis settings are COM3, 9600 8N1, Slave IDs 3/6/9, and RTU state RUNNING.
3. Keep Modbus Poll transmitting FC04, address 2999, quantity 3 on COM4 for 15 seconds; run the diagnostic.
4. Repeat with FC03, address 3051, quantity 1.
5. Expected successful result: RX bytes and valid frames increase, CRC errors and unknown IDs remain zero, and reply count increases.
6. If replies increase but Modbus Poll still times out, investigate the COM4 receive path, adapter direction and RS485 wiring.
7. Confirm the TCP simulator continues serving normally while RTU is active.

**Current gate:** PR #45 contains the software changes and automated tests. Physical COM3/COM4 FC03/FC04 acceptance remains pending until the diagnostics-enabled release is installed and the Windows test output is reviewed. No live serial settings or Windows service/database have been changed by this work.
