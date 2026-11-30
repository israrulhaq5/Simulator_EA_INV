# Windows upgrade — Automatrix Simulator

This upgrades the existing Windows service in place without reinstalling the service wrapper, replacing its runtime, rewriting service.env, deleting SQLite, or rebooting the PC.

## Target host

- Windows service: AutomatrixSimulator
- Install root: C:\ProgramData\Automatrix\Simulator
- Application directory: C:\ProgramData\Automatrix\Simulator\app
- Persistent database: the SQLITE_PATH value in service.env (currently data\zero-export.sqlite)
- UI: http://192.168.100.189:8080/simulator
- API: 127.0.0.1:3001
- Modbus TCP: shared port 502

## Run the upgrade

Open **PowerShell as Administrator** on the Windows simulator PC and paste:

~~~powershell
$ErrorActionPreference = 'Stop'
$script = Join-Path $env:TEMP 'automatrix-simulator-upgrade.ps1'
Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/israrulhaq5/Simulator_EA_INV/deploy/simulator-page-20261130/deploy/windows/upgrade.ps1' -OutFile $script -UseBasicParsing
Set-ExecutionPolicy -Scope Process Bypass -Force
& $script
~~~

The script fetches the deployment branch, resolves and records its exact commit, builds the backend and frontend using the bundled Node.js 22 runtime, and performs a guarded application-directory swap.

## What it preserves

- The AutomatrixSimulator Windows service and its automatic-start/recovery configuration
- AutomatrixSimulator.exe, AutomatrixSimulator.xml, windows-host.js, and bundled Node runtime
- Existing service.env and all configured ports/bind addresses
- The persistent SQLite database and all non-application files under data
- Existing logs

Before swapping the app, it stops the service cleanly and copies the SQLite database plus any WAL/SHM files into:

C:\ProgramData\Automatrix\Simulator\backups\upgrade-<timestamp>\

The old application is retained at:

C:\ProgramData\Automatrix\Simulator\app.rollback.<timestamp>

If readiness, UI, database integrity, device-state recovery, or Modbus acceptance fails, the script attempts to restore the previous app and database, then restarts the existing service. It does not remove the backups.

## Acceptance performed by the script

1. Exact Git commit checkout and Node.js 22 runtime check
2. Backend production dependency installation
3. Frontend production build
4. Clean Windows service stop and consistent SQLite backup
5. Service restart and /ready SQLite readiness
6. HTTP 200 from /simulator
7. Exactly 32 simulator profiles returned by the API
8. Runtime state matches configured && enabled
9. Windows service restart preserves every profile's configured/enabled state
10. Modbus farm verifier checks unique selected Slave IDs and reads every enabled profile; an all-OFF farm is accepted without opening a Modbus listener
11. Final SQLite PRAGMA integrity_check

## Operating rule after upgrade

- Fresh profiles are OFF and unconfigured.
- Open a card, set its Slave ID(s) and simulation parameters, then Save. Save marks the profile configured but does not start it.
- Press Start to persist ON in SQLite and start only that profile.
- Press Stop to persist OFF and stop that profile.
- On Windows service restart or PC power recovery, only profiles with both configured=true and enabled=true are restored.
- SQLite uses WAL mode with synchronous=FULL; committed desired-state changes are durable across power loss.

Do not enable all profiles just to test the dashboard. Start only the simulator profiles needed for the current bench test.
