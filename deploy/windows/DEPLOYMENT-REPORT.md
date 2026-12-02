# Windows deployment preparation report

**Report date:** 2026-12-02  
**Repository:** `israrulhaq5/Simulator_EA_INV`  
**Deployment branch:** `deploy/simulator-page-20261130`  
**Pinned application release branch:** `release/windows-simulator-20261202`  
**Pinned application commit:** `8e467e6d427cc39b52868e6bf299aea1ab45b3c3`

## Verified application source and CI

## Latest RTU diagnostics release — 2026-12-02

PR #45 ([merged](https://github.com/israrulhaq5/Simulator_EA_INV/pull/45)) adds the missing live-wire evidence needed to isolate the Solis FC03/FC04 timeout:

- Exact merge commit: `8e467e6d427cc39b52868e6bf299aea1ab45b3c3`.
- Exact-head self-hosted Mac CI: [run 46833125366 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46833125366).
- Backend lint/regression tests, PowerShell AST validation, frontend build and Chromium/Playwright acceptance: PASS.
- RTU diagnostics now report RX/TX bytes, frames, CRC failures, unknown Slave IDs, replies, Modbus exceptions and serial write errors.
- Solis fresh RTU setup defaults to 9600 8N1 (Parity None); existing saved settings are preserved.
- Windows diagnostic script targets the actual loopback API port 3001 (dashboard remains 8080).
- Immutable release branch: `release/windows-simulator-20261202`, pointing to the exact merge commit above.
- Windows deployment pin PR #47: [merged](https://github.com/israrulhaq5/Simulator_EA_INV/pull/47), merge commit `94dc35e1c5789be1fe2e2a18ec95ef2308180c8b`.
- Exact-head self-hosted Mac CI for PR #47: [run 46834179119 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46834179119); 216/216 backend tests passed, PowerShell AST, frontend build and Chromium/Playwright passed.

The current Windows installation has not yet been upgraded to this diagnostics-enabled release. Its existing request counters cannot distinguish a silent physical link from bytes rejected by CRC; the new release adds the required raw RX and frame counters.

## 2026-12-02 Windows RTU evidence

The owner-provided PowerShell output confirms:

- `AutomatrixSimulator` is Running and Automatic.
- Backend API `127.0.0.1:3001` is healthy; dashboard listens on 8080 and Modbus TCP on 502.
- COM3 and COM4 both enumerate through the Windows Plug-and-Play inventory and the application's serialport runtime as FTDI adapters.
- Solis RTU is Running on COM3 at 9600 8N1 (Parity None), with active Slave IDs 3, 6 and 9.
- While Modbus Poll was polling COM4, the installed release recorded zero valid RTU requests. The current build does not expose raw RX-byte counters, so this alone cannot prove whether COM3 received bytes that failed framing/CRC.
- Previous A/B polarity swapping did not resolve the timeout; do not repeat that as the only diagnostic.

Next acceptance after installing the pinned diagnostics release: run `deploy/windows/diagnose-rtu.ps1` with Modbus Poll continuously polling COM4, first FC04 address 2999 quantity 3, then FC03. RX=0 isolates the physical transmit/link path; RX>0 with CRC errors isolates serial framing/signal quality; valid frames and replies move the remaining check to COM4 receive/direction.


PR #33 completed the RTU configuration backup/recovery work and established the original immutable Windows release branch `release/windows-simulator-20261201` at `4f1ba7c36c667aad931676672f619519bcb14947`. That historical release was superseded on 2026-12-02 by the diagnostics-enabled release `release/windows-simulator-20261202` at `8e467e6d427cc39b52868e6bf299aea1ab45b3c3`, which is the current pin recorded at the top of this report and in the upgrade script.

- PR #33 exact-head CI: [run 46621240429 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46621240429)
- Post-merge exact-commit CI: [run 46624083808 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46624083808)
- Final deployment-pin regression CI: [run 46625173857 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46625173857)
- Backend lint and regression suite: PASS; final pin regression run 212/212 tests passed
- Built-in Node.js SQLite runtime smoke test: PASS
- Mandatory Windows PowerShell 7.7.0 AST validation: PASS
- React frontend production build: PASS
- Chromium/Playwright UI acceptance: PASS, including schema-v2 RTU backup/restore and schema-v1 compatibility
- PR #33 merge commit: `4f1ba7c36c667aad931676672f619519bcb14947`
- Deployment metadata/test commit: `23e96d096b55048d433eed84312a0e983ce3bc31`

## Offline Windows upgrade audit and remediation

A deeper source audit found that the earlier Windows PowerShell upgrade draft had a truncated pinned-SHA guard and a duplicated trailing block. The previous CI only ran the PowerShell parser when `pwsh` happened to be installed; on the Mac runner it was absent, so static Node tests had not caught the syntax defect.

The Windows upgrade script has now been rebuilt as one complete, non-duplicated script. The CI workflow now installs PowerShell Core on the self-hosted Mac runner when needed and makes PowerShell AST parsing mandatory. A Node regression test also invokes the parser whenever `pwsh` is present.

Additional safeguards now include:

- Exact release branch and full SHA verification before any service stop or database write.
- Existing WinSW executable/XML and `windows-host.js` preflight; confirms the wrapper still loads `service.env`.
- `APP_DIR`, `HOST`, `PORT`, `SQLITE_PATH`, `SIMULATOR_BIND_ADDRESS`, `SIMULATOR_TCP_PORT`, `UI_BIND_ADDRESS`, and `UI_PORT` validation.
- Exact bundled Node.js `v22.23.5` and npm 10+ checks, matching the previously recorded Windows installation.
- Active local IPv4 and CORS-origin validation for the dashboard and simulator listeners.
- Actual listener checks: API port 3001 must listen only on `127.0.0.1`; dashboard port 8080 must listen on its configured address.
- Full pre-upgrade snapshot and post-upgrade/post-restart comparison of all 32 profiles, including configured/enabled state, host, port, primary Slave ID, and selected Slave ID list.
- SQLite/WAL/SHM backup, backup integrity check, retained previous application, automatic rollback, and final SQLite integrity check.
- A `deployment-result.json` written to the timestamped backup directory after successful local Windows acceptance.
- Caller PowerShell environment variables restored when the upgrade script exits.

The application release is now pinned at `8e467e6d427cc39b52868e6bf299aea1ab45b3c3` on `release/windows-simulator-20261202`. The deployment script has been updated to fetch this exact branch and reject any SHA mismatch before touching the Windows service or database. The exact merge-commit CI above is green.

## Current deployment-tooling CI

The application release and Windows deployment tooling have both been verified:

- Release application exact-commit CI: [run 46624083808 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46624083808), on `4f1ba7c36c667aad931676672f619519bcb14947`.
- Earlier deployment-pin regression CI: [run 46625173857 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46625173857), with 212/212 backend tests.
- Windows upgrade hardening PR #40: [merged](https://github.com/israrulhaq5/Simulator_EA_INV/pull/40) into `deploy/simulator-page-20261130`.
- PR #40 exact-head CI: [run 46643653515 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46643653515), on `b2c268d810b57c44eb3d757e0680a3f17cc66e07).
- PR #40 merge commit: `8f30eafe5f36f64d00e0f3d6f25d4a3d9bad3b14`; its Git tree is identical to the CI-tested PR head.
- Latest suite: 213/213 backend tests passed; PowerShell AST, SQLite runtime, frontend production build, and Chromium/Playwright acceptance all passed. Browser evidence was uploaded by the workflow.

PR #40 corrected the Windows native-process handling: every npm operation now uses the bundled Node/npm CLI, the undefined `$Npm` preflight reference is removed, and regression coverage protects the frontend build invocation. The README records the bundled npm CLI path.

A post-merge push run for the merge commit was queued separately. The exact same source tree already passed PR CI above.

## Live Windows deployment status

**Latest candidate not yet deployed.**

The owner-provided screenshot on 2026-12-01 confirms the existing Windows installation's dashboard at `http://192.168.100.189:8080/simulator`, Simulator API online, 32 profiles, 15 configured, 1 running, 31 stopped, 0 errors and SQLite connected. This confirms the existing installation only. The installed `RELEASE_COMMIT` has not yet been read back, and the new pinned release has not yet been installed. No Windows files, services, firewall rules or databases have been changed by this release-pinning work. A separate Windows SSH deployment preflight against `192.168.100.189` failed with `Permission denied (publickey,password)` in [run 46643170896](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46643170896); remote installation therefore remains blocked. No password retries or host-side changes were attempted.

The existing installation facts used by the upgrade script were previously recorded as:

- Root: `C:\ProgramData\Automatrix\Simulator`
- Service: `AutomatrixSimulator` (WinSW)
- Wrapper: `AutomatrixSimulator.exe` and `AutomatrixSimulator.xml`
- Service entry point: `windows-host.js`
- Bundled Node: `v22.23.5`; bundled npm: `10.9.9`
- API: `127.0.0.1:3001`
- Dashboard: `192.168.100.189:8080`
- Modbus: `192.168.100.189:502`
- SQLite: `data\zero-export.sqlite`

## Remaining target-side acceptance

The existing Windows dashboard was shown online in the latest owner screenshot. Before running the upgrade, confirm the PC is still connected to the intended plant LAN and that the `AutomatrixSimulator` service is healthy. Then:

1. Run the pinned in-place upgrade from elevated PowerShell.
2. Confirm the result file reports the exact application SHA and local acceptance PASS.
3. Confirm the service wrapper, runtime, service.env, SQLite database, and all 32 saved profile configurations remain intact.
4. Verify Windows Firewall restricts inbound TCP 8080 and 502 to `192.168.100.0/24`; ensure API 3001 remains loopback-only.
5. From a second LAN client, open the dashboard and verify its API-backed pages work.
6. If live Modbus simulation is required, enable at least two profiles with distinct Slave IDs and verify reads on shared TCP 502.
7. Connect the normal USB-to-RS485 adapter; confirm the COM port is enumerated, configure matching baud/parity/stop bits, and use an independent RTU master to test at least two Slave IDs, allowed reads/writes, simultaneous TCP+RTU, and unplug/replug recovery.
8. Record the installed SHA, result JSON, detected COM ports, firewall scope, second-client test, Modbus results, backup, and rollback paths.

**Completion boundary:** the offline source and deployment tooling can be completed and CI-verified without the Windows PC. Actual installation, service recovery, LAN access, firewall scope, and live Modbus acceptance cannot be honestly marked complete until the Windows host is reachable.


## RTU timeout investigation — 2026-12-01

The currently visible simulator dashboard reports the Solis RTU responder RUNNING on COM3 with active Slave IDs 3, 6 and 9. The external Modbus Poll master is using COM4. This confirms the configured responder state, not successful serial-wire communication.

Source audit found that the generic RTU setup dialog defaulted every new profile to Even parity, while the Solis setup must use 9600 8N1 (Parity None). The UI also did not show the saved parity or distinguish no incoming bytes from CRC failures and unassigned Slave IDs. The diagnostics patch therefore:

- Defaults a fresh Solis RTU setup to parity None without changing existing saved settings.
- Displays the complete serial line format (for example 9600 8N1) and USB adapter identity.
- Adds per-bus RX/TX byte, frame, CRC, unknown-ID, response, exception and serial-write counters.
- Adds a read-only PowerShell diagnostic for COM3/COM4 identity and 15-second FC03/FC04 monitoring.
- Adds regression coverage for Solis FC04 address 2999 quantity 3 and FC03 address 3051 quantity 1.

**Physical acceptance remains pending:** run the diagnostic on the Windows PC while Modbus Poll sends FC04 and FC03 separately. Do not change the running COM3 configuration until the saved parity is read and the wire counters identify the failing layer.


## Direct COM4 master result — 2026-12-02

The owner ran the corrected Windows PowerShell 5.1 master script from commit `2b0b3945196675fbbf8ccfc093568a23bf73153e`.

Observed result:

- COM4 opened successfully.
- FC04 (Slave 3, address 2999, quantity 3): no valid response in any of the four RTS modes.
- FC03 (Slave 3, address 3051, quantity 1): no valid response in any of the four RTS modes.
- COM3 RX byte delta: zero in every attempt.
- Valid-frame, CRC-error and simulator reply deltas: zero.
- Simulator RTU remained RUNNING; saved configuration and SQLite were untouched.

The RTU farm increments `rxBytes` in its raw serial-port `data` event before Modbus frame parsing. Therefore zero RX is conclusive that no bytes reached the simulator's COM3 serial listener during this test. Register address, function-code handling and Slave-ID dispatch are downstream of this point and cannot explain zero raw RX.

The test proved that Windows could open COM4 and that the serial write call completed without throwing; it did not electrically prove that the COM4 RS485 transceiver drove the bus. Previous A/B polarity swapping was already attempted and must not be repeated as the only next step.

A follow-up diagnostic revision is now testing the remaining common direction-enable wiring possibilities: automatic direction, RTS active-high/active-low, DTR active-high/active-low, and combined RTS+DTR active-high/active-low. If COM3 RX remains zero through those modes, the remaining work is physical adapter/transceiver/link verification: confirm COM4 is an actual USB-to-RS485 adapter (not a TTL/RS232 FTDI UART), confirm its RS485 mode/DE-RE jumper or switch, and confirm the A/B plus signal-reference wiring and adapter TX/RX indication. No further simulator register or parity changes are justified by the current evidence.


## Expanded seven-mode direct COM4 test — 2026-12-02

The owner reran the merged PR #50 direct master test on Windows PowerShell 5.1. Exact release script was fetched from `deploy/simulator-page-20261130`.

Test conditions: Solis RTU profile RUNNING on COM3, 9600 8N1, active Slave IDs 3/6/9; direct master opened COM4; read-only FC04 (Slave 3, address 2999, quantity 3) and FC03 (Slave 3, address 3051, quantity 1).

Both function codes were attempted using all seven direction-control modes:

- AUTO_DIRECTION
- RTS_ACTIVE_HIGH / RTS_ACTIVE_LOW
- DTR_ACTIVE_HIGH / DTR_ACTIVE_LOW
- RTS_DTR_ACTIVE_HIGH / RTS_DTR_ACTIVE_LOW

Every attempt reported `Write=True` and `queueDrained=True`, but COM3 raw RX delta remained zero. Valid frames, CRC errors, simulator replies and COM4 response bytes also remained zero for all 14 attempts. The simulator remained RUNNING; saved settings, service state and SQLite were not modified.

This confirms that changing the host-side RTS/DTR line levels did not make a request reach COM3. A successful .NET SerialPort Write and drained Windows output queue confirm only that the host serial stack accepted/transmitted the buffer to its device driver; they do not prove that an RS485 differential signal was electrically driven onto the A/B pair.

### Next hardware isolation — do not change simulator settings

1. Identify the actual COM3 and COM4 hardware by full Windows PnP instance ID / VID / PID and manufacturer/model. An FTDI USB serial driver/chip identifier alone does not establish that the adapter has an RS485 transceiver.
2. Confirm each device is genuinely USB-to-RS485 (not USB-TTL or USB-RS232) and record its exact model, terminal labels and any RS232/RS485 mode switch or DE/RE jumper.
3. During one short COM4 transmit, observe the COM4 TX indicator and COM3 RX indicator, if fitted. COM4 TX activity without COM3 RX activity points to the adapter's physical driver, bus wiring or receiving adapter. No COM4 TX indication points upstream to the COM4 port/adapter/driver.
4. Only after the models and terminals are identified, verify the two-wire A/B connection and signal-reference terminal according to those adapters' manuals. A/B polarity has already been swapped previously; do not repeat blind swaps.
5. Keep the simulator's COM3 configuration, baud/parity, Slave IDs, service and SQLite unchanged until electrical reception is established.

**Current conclusion:** the fault remains below the simulator's Modbus parser. The next required evidence is the COM3/COM4 adapter identity and physical RS485 interface/indicator state; further register or protocol changes are not justified.
