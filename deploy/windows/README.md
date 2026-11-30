# Windows upgrade — Automatrix Simulator

This upgrades the existing Windows service in place. It does not reinstall the service wrapper, replace the bundled Node runtime, rewrite service.env, delete SQLite data, change firewall rules, or reboot the PC.

## Pinned release

- Release branch: release/windows-simulator-20261130
- Exact application commit: d1fdc0e6bfebe32017b0a108815b9f15f42e051c
- Exact-head self-hosted Mac CI: [run 46443544973 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46443544973)
- CI evidence: backend lint, 194 regression tests, built-in SQLite runtime smoke test, deployment-script checks, and React production build all passed.
- Final deployment-tooling exact-head CI: [run 46463537890 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46463537890); 197 tests passed, 0 failed, and the React production build passed. Final documentation exact-head CI: [run 46463827395 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46463827395). PowerShell Core was not installed on the Mac runner, so native PowerShell parsing remains a Windows-host check.

The deployment branch distributes this upgrade script and its documentation. The application source is fetched from the dedicated release branch above and checked against the full pinned commit SHA. A later movement of the deployment branch cannot silently change the application version installed by this script.

## Target host

- Windows service: AutomatrixSimulator
- Install root: C:\ProgramData\Automatrix\Simulator
- Application directory: C:\ProgramData\Automatrix\Simulator\app
- Persistent database: the SQLITE_PATH value in service.env (currently data\zero-export.sqlite)
- Dashboard: http://192.168.100.189:8080/simulator
- Backend API: 127.0.0.1:3001 only
- Shared Modbus TCP: port 502

## Prerequisites

Run from 64-bit Windows PowerShell 5.1 or later, elevated with Run as Administrator. The host must have:

- The existing AutomatrixSimulator service and application directory.
- The existing bundled Node.js 22 runtime and npm under runtime\.
- Git for Windows (git.exe) available in PATH.
- Outbound HTTPS access to GitHub.
- Existing service.env must keep HOST=127.0.0.1 and explicitly set UI_BIND_ADDRESS to the Windows LAN IP or 0.0.0.0.
- Enough free disk space for a staged production build, a database backup, and the retained rollback directory.

The script deliberately refuses to guess a missing database path, a missing runtime, a missing service, a Node.js version other than v22.23.5, npm older than 10, dashboard/API ports other than 8080/3001, a Modbus port other than 502, a dashboard bind limited to loopback, or an API bind address other than 127.0.0.1.

## Run the upgrade

Open PowerShell as Administrator on the Windows simulator PC and paste:

~~~powershell
$ErrorActionPreference = 'Stop'
$script = Join-Path $env:TEMP 'automatrix-simulator-upgrade.ps1'
Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/israrulhaq5/Simulator_EA_INV/deploy/simulator-page-20261130/deploy/windows/upgrade.ps1' -OutFile $script -UseBasicParsing
Set-ExecutionPolicy -Scope Process Bypass -Force
& $script
~~~

The script:

1. Fetches the dedicated release branch and rejects any SHA other than the pinned commit.
2. Checks the installed Node.js 22 runtime, service, API loopback binding, existing service.env, and persistent SQLite path.
3. Builds backend production dependencies and the React frontend before stopping the running service.
4. Stops the service cleanly and backs up SQLite plus WAL/SHM files and service.env.
5. Performs a guarded application-directory swap and records the installed SHA in RELEASE_COMMIT.
6. Checks API readiness, SQLite connectivity, dashboard HTTP 200, all 32 profiles, and persisted configured/enabled state.
7. Restarts the service and verifies that every profile's saved desired state is recovered.
8. Runs the Modbus farm verifier against the shared TCP listener and performs a final SQLite integrity check.

## What it preserves

- The AutomatrixSimulator Windows service and its automatic-start/recovery configuration.
- AutomatrixSimulator.exe, AutomatrixSimulator.xml, windows-host.js, and the bundled Node runtime.
- Existing service.env and configured ports/bind addresses.
- The persistent SQLite database and all non-application files under data.
- Existing logs.

Before swapping the app, the script copies the SQLite database plus any WAL/SHM files into:

C:\ProgramData\Automatrix\Simulator\backups\upgrade-<timestamp>\

The old application is retained at:

C:\ProgramData\Automatrix\Simulator\app.rollback.<timestamp>\

If readiness, UI, database integrity, device-state recovery, or Modbus acceptance fails, the script attempts to restore the previous application and database, then restarts the existing service. It does not remove the backups.

## Network and firewall requirements

The application API must remain bound to 127.0.0.1:3001; the upgrade script refuses a non-loopback HOST value.

The dashboard is unauthenticated. Before calling the Windows deployment complete, verify the Windows Firewall allows inbound TCP 8080 and 502 only from the authorized plant LAN 192.168.100.0/24, and does not expose API port 3001. Do not create public port-forwarding rules. The upgrade script intentionally does not rewrite firewall policy; the live host firewall must be inspected separately.

The script's dashboard smoke test is local to the Windows host. A second LAN client must still confirm dashboard reachability after the host is back on the LAN.

## Modbus and device-state behavior

- All 32 profiles remain available.
- All profiles use the shared TCP port 502 and their selected Slave IDs (1–247).
- Duplicate selected IDs on the shared endpoint are rejected by the verifier.
- Fresh profiles remain OFF and unconfigured.
- Save persists a profile's configuration; Start persists ON; Stop persists OFF.
- Only profiles with both configured=true and enabled=true are restored after service restart.
- If all profiles are OFF, no Modbus listener is expected and the verifier accepts that safe state. To prove live Modbus reads, configure and enable at least two profiles with distinct selected Slave IDs, then rerun the farm verifier.

## Rollback and operator rules

- Do not delete the timestamped backup or rollback directories after a failed upgrade.
- Do not reinstall the Windows service wrapper or replace its runtime as part of this in-place upgrade.
- Do not reboot the PC; service restart is sufficient.
- Do not mark deployment complete until a second LAN client verifies the dashboard, firewall scope is checked, and live Modbus reads pass for enabled profiles.
