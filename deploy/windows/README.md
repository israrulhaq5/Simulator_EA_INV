# Windows upgrade — Automatrix Simulator

This performs an in-place application upgrade of the existing Windows installation. It keeps the WinSW service wrapper, Node runtime, service environment, and persistent SQLite database in place. It does not reinstall the Windows service, change firewall rules, reboot the PC, rewrite service.env, or delete user data.

## Pinned application release

- Release branch: `release/windows-simulator-20261201`
- Exact application commit: `4f1ba7c36c667aad931676672f619519bcb14947`
- PR #33: merged into `deploy/simulator-page-20261130`.
- Exact-merge-commit self-hosted Mac CI: [run 46624083808 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46624083808)
- Exact deployment-pin regression CI: [run 46625173857 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46625173857)
- Verified on the exact release commit: backend lint and regression tests, PowerShell 7.7.0 AST validation, built-in SQLite runtime smoke test, React production build, Chromium and Playwright UI acceptance.
- Final pin/documentation regression run: 212/212 backend tests passed; PowerShell AST and Chromium/Playwright passed.

The immutable release branch was created from the tested merge commit. The deployment script pins both the release branch and full SHA and refuses to proceed if the fetched branch head differs.

The deployment branch contains the upgrade script. It fetches the dedicated release branch and refuses to continue unless the fetched SHA exactly matches the full pinned commit. Moving the deployment branch cannot silently change the application version installed.

## Existing Windows installation

- Windows computer: `192.168.100.189`
- Install root: `C:\ProgramData\Automatrix\Simulator`
- Windows service: `AutomatrixSimulator` (WinSW)
- Wrapper files: `AutomatrixSimulator.exe` and `AutomatrixSimulator.xml`
- Service entry point: `windows-host.js`
- Application directory: `C:\ProgramData\Automatrix\Simulator\app`
- Bundled runtime: `runtime\node.exe` — Node.js `v22.23.5`
- Bundled npm CLI: `runtime\node_modules\npm\bin\npm-cli.js` — npm 10+
- Persistent SQLite database: `data\zero-export.sqlite`
- Dashboard: `http://192.168.100.189:8080/simulator`
- Backend API: `127.0.0.1:3001` only
- Shared simulator Modbus TCP endpoint: `192.168.100.189:502`

The existing WinSW wrapper launches `windows-host.js`; that host starts the backend and serves the built React frontend from `APP_DIR\frontend\dist`.

## Required service.env configuration

The script checks the existing `service.env` before changing anything. The expected settings are:

~~~dotenv
APP_DIR=C:\ProgramData\Automatrix\Simulator\app
HOST=127.0.0.1
PORT=3001
SQLITE_PATH=C:\ProgramData\Automatrix\Simulator\data\zero-export.sqlite
SIMULATOR_BIND_ADDRESS=192.168.100.189
SIMULATOR_TCP_PORT=502
UI_BIND_ADDRESS=192.168.100.189
UI_PORT=8080
CORS_ORIGINS=http://192.168.100.189:8080
~~~

Keep the actual existing values if the Windows PC has a different assigned LAN address. The UI and simulator bind addresses must be assigned to an active local network interface. The API must remain loopback-only. The CORS origin must match the dashboard's browser origin.

## Prerequisites

Run from 64-bit Windows PowerShell 5.1 or later, elevated with **Run as Administrator**. Before starting:

- Reconnect the Windows PC to the intended plant LAN and confirm its configured IP is present on an active network interface.
- Confirm the existing `AutomatrixSimulator` service is running.
- Confirm the wrapper executable/XML, `windows-host.js`, `service.env`, application directory, bundled Node.js, npm, and SQLite database exist.
- Keep bundled Node.js at `v22.23.5` and npm at version 10 or later.
- Ensure Git for Windows (`git.exe`) and outbound HTTPS access to GitHub are available.
- Ensure enough free disk space for the staged application build, database backup, and retained rollback directory.

The script also checks the WinSW XML still launches `windows-host.js` and loads `service.env`, verifies `APP_DIR`, validates API/UI/Modbus ports 3001/8080/502, checks local interface binding addresses, and confirms the CORS list permits the dashboard origin.

## Windows PowerShell 5.1 process handling

The upgrade invokes the bundled npm CLI through `runtime\node.exe` rather than launching `npm.cmd` as a native PowerShell command. Standard output and standard error are drained separately through .NET process streams, and the process exit code is checked directly. This avoids Windows PowerShell 5.1 converting ordinary npm diagnostic output on standard error into a terminating `NativeCommandError`.

## Run the upgrade

Open **PowerShell as Administrator** on the Windows simulator PC and paste this single block:

~~~powershell
$ErrorActionPreference = 'Stop'
$script = Join-Path $env:TEMP 'automatrix-simulator-upgrade.ps1'
Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/israrulhaq5/Simulator_EA_INV/deploy/simulator-page-20261130/deploy/windows/upgrade.ps1' -OutFile $script -UseBasicParsing
Set-ExecutionPolicy -Scope Process Bypass -Force
& $script
~~~

The script performs these steps:

1. Checks the existing service, WinSW wrapper, Node/npm runtime, service environment, active LAN addresses, ports, and persistent database.
2. Confirms the old application is ready and captures all 32 profiles' configured/enabled state, bind address, TCP port, primary Slave ID, and selected Slave ID list.
3. Fetches the pinned application release and verifies its exact full SHA before any service or database changes.
4. Installs backend production dependencies and builds the React frontend in a separate staging directory while the existing service continues running.
5. Stops the service cleanly, then backs up SQLite and any WAL/SHM sidecars, `service.env`, the WinSW XML, and `windows-host.js`.
6. Runs SQLite integrity validation on the backup, swaps the application directory, and writes the installed SHA to `RELEASE_COMMIT`.
7. Starts the existing service and verifies API readiness, the actual API loopback listener, the dashboard listener and HTTP 200, all 32 profiles, and every saved device setting.
8. Restarts the Windows service and repeats the readiness, listener, dashboard, and saved-state checks.
9. Runs the Modbus farm verifier on shared TCP port 502. Every configured/enabled profile and each selected Slave ID is read. If all profiles are OFF, the verifier confirms that no Modbus listener is expected; it does not turn devices ON.
10. Enumerates Windows serial ports through the installed serialport runtime after installation and after service restart. The detected COM port names are recorded in `deployment-result.json`; an empty list does not block a TCP-only upgrade.
11. Runs the final SQLite integrity check and writes `deployment-result.json` into the timestamped backup directory.

The upgrade script also restores the calling PowerShell session's environment variables when it exits.

## Backup and rollback

For each run, the script creates:

- Database/configuration backup: `C:\ProgramData\Automatrix\Simulator\backups\upgrade-<timestamp>\`
- Previous application: `C:\ProgramData\Automatrix\Simulator\app.rollback.<timestamp>\`
- Failed application (if rollback is required): `C:\ProgramData\Automatrix\Simulator\app.failed.<timestamp>\`

The backup contains the SQLite database plus any `-wal`/`-shm` files, the original `service.env`, WinSW XML, and `windows-host.js`. If startup, readiness, listener binding, UI, saved-state recovery, Modbus acceptance, or SQLite integrity fails, the script stops the new service, restores the previous application and database backup, and starts the original service again. It retains the backup and failed application for diagnosis.

Do not delete the timestamped backup or rollback directories after a failed upgrade.

## USB-to-RS485 / Modbus RTU acceptance

The upgrade verifies that the Windows serialport runtime loads and that the RTU API can enumerate COM ports. This is a driver/port-discovery check, not proof of Modbus wire communication.

After deployment, connect the normal USB-to-RS485 adapter and:

1. Open the simulator dashboard and select a device card's **RTU setup / live** control.
2. Scan ports and select the detected COM port. If the list is empty, check Windows Device Manager and the adapter driver; do not guess a COM number.
3. Set baud rate, parity and stop bits to match the external Modbus RTU master (8 data bits). Configure unique Slave IDs on the shared adapter.
4. Save the RTU settings and explicitly start RTU for each profile that should respond.
5. From a second independent Modbus RTU master, poll FC03/FC04 on at least two assigned Slave IDs, then test an allowed FC06/FC16 write and read-back.
6. Verify TCP and RTU can run simultaneously, stop/restart recovery preserves saved settings, and unplug/replug produces a recoverable RTU error without stopping TCP.

The simulator is a Modbus slave responder: the external master initiates requests; the simulator does not transmit unsolicited register frames. Physical acceptance must be recorded separately from the Windows software-upgrade result.

## Network and final acceptance

The script does not modify Windows Firewall. Before declaring deployment complete, verify:

- Inbound TCP 8080 (dashboard) and TCP 502 (Modbus) are restricted to the authorized plant LAN `192.168.100.0/24`.
- Backend API TCP 3001 remains bound only to `127.0.0.1` and is not exposed to the LAN or Internet.
- A second LAN client can open `http://192.168.100.189:8080/simulator`.
- At least two profiles with distinct selected Slave IDs can be enabled for a real multi-slave Modbus TCP read test, if live device simulation is required.

The script's UI check runs locally on the Windows host. It cannot prove access from another LAN client or verify the firewall's remote scope; those checks remain separate operator acceptance.

## Completion boundary

A green source CI and this offline deployment package do not mean the Windows PC has been upgraded. Installation, service restart, firewall scope, second-client dashboard access, and live Modbus reads are only complete after the Windows PC is reachable and the on-host acceptance script succeeds.


## Read-only COM3 / COM4 RTU diagnostic

Use this after the simulator is running on COM3 and Modbus Poll is transmitting on COM4. The diagnostic reads Windows Plug and Play identities, the simulator's serial-port enumeration, saved RTU settings and live wire counters. It does not open COM3/COM4, change parity, stop RTU, restart the service, or write to SQLite.

Open PowerShell on the Windows simulator PC and run:

~~~powershell
$script = Join-Path $env:TEMP 'automatrix-rtu-diagnostic.ps1'
Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/israrulhaq5/Simulator_EA_INV/deploy/simulator-page-20261130/deploy/windows/diagnose-rtu.ps1' -OutFile $script -UseBasicParsing
Set-ExecutionPolicy -Scope Process Bypass -Force
& $script -Profile solis -Ports COM3,COM4 -Seconds 15
~~~

Keep Modbus Poll continuously polling COM4 for the full 15-second window. Run it once with **FC04, address 2999, quantity 3**, then repeat with **FC03**. The script reports the actual saved Solis line settings; it warns if parity is not None but does not change it.

Interpretation:

- **RXBytes = 0:** no serial bytes reached the simulator's COM port.
- **InvalidCRC greater than 0:** bytes arrived but the frame failed CRC validation; compare line settings and wiring.
- **UnknownSlaveIDs greater than 0:** a valid request targeted an ID not active on the simulator bus.
- **RepliesSent greater than 0:** the simulator transmitted replies; inspect the COM4 receive path and RS485 direction if Modbus Poll still times out.
- **ModbusExceptions greater than 0:** the request reached the simulator, but the requested function/register range was rejected.

The output includes COM3/COM4 PnP IDs and adapter VID/PID/serial numbers where available. Different unique USB serial numbers are the strongest evidence of separate adapters. PnP IDs and location IDs can be inconclusive for a multi-port adapter, so do not infer physical separation from COM numbers or different interface IDs alone. The RX/CRC/Slave-ID wire counters require the diagnostics-enabled application release; if an older pinned release is installed, the script will explicitly report that those counters are unavailable. Upgrade the application only after its exact-head Mac CI is green.


## Direct COM4-to-COM3 Modbus master acceptance (preferred)

The passive diagnostic above only observes counters. When RX remains zero, use this active master test instead. It opens COM4 itself, sends real read-only Modbus RTU frames to the simulator on COM3, tests automatic direction, RTS active-high/active-low, DTR active-high/active-low, and combined RTS+DTR direction-control modes, returning the direction lines to receive after each write, validates the response CRC, and reads the simulator's RX/frame/CRC/Slave-ID/reply counters.

It deliberately does **not** open COM3, stop or restart `AutomatrixSimulator`, change saved serial settings, or write to SQLite. Only FC04 and FC03 read requests are sent; no register writes are performed.

Close Modbus Poll first so COM4 is free. Leave the simulator service and its Solis RTU profile running on COM3. Run this single block in PowerShell on the Windows PC:

~~~powershell
$ErrorActionPreference = 'Stop'
$script = Join-Path $env:TEMP 'automatrix-test-rs485-link.ps1'
Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/israrulhaq5/Simulator_EA_INV/deploy/simulator-page-20261130/deploy/windows/test-rs485-link.ps1' -OutFile $script -UseBasicParsing
Set-ExecutionPolicy -Scope Process Bypass -Force
& $script -Profile solis -MasterPort COM4 -SlaveId 3 -Address 2999 -Quantity 3
~~~

The test reads the actual baud/parity/stop-bit settings from the running Solis RTU profile rather than assuming them. It tries automatic direction plus RTS, DTR, and combined RTS+DTR active-high/active-low transmit modes. This covers common auto-direction and hardware direction-enable wiring without changing saved Windows or simulator settings. The JSON evidence is saved under the current user's temporary directory.

Interpret the result:

- **FC03 and FC04 PASS:** COM4 transmitted, COM3 received, and COM4 received CRC-valid replies. The physical RTU path and both read functions are accepted.
- **COM3 RX stays zero:** the fault is upstream of the simulator parser: COM4 transmit/RTS mode, RS485 A/B/GND wiring, adapter mode, or physical link.
- **COM3 RX increases, CRC errors increase:** bytes reach COM3 but are corrupted or framed incorrectly.
- **Valid frames increase but no response is received:** inspect the last frame outcome, slave selection and simulator reply counter.
- **Simulator reply counter increases but COM4 receives no valid frame:** the simulator queued a reply, but the master receive direction or COM3 adapter transmitter direction is not reaching COM4.
- **A CRC-valid Modbus exception is received:** physical communication works; investigate the exception code/register range separately.

This active test supersedes repeated Modbus Poll timeout screenshots for transport isolation. Reopen Modbus Poll only after the direct test has completed and released COM4.
