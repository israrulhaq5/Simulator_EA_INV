# Knox simulator — local verification (macOS and Windows, no CI)

This is a **local automated acceptance test**, not a deployment. It does not require a running MongoDB instance and does not contact a physical inverter. The TCP port test binds only to `127.0.0.1`.

## Prerequisites

- Repository: `israrulhaq5/Simulator_EA_INV`
- Node.js 22.10+ (Node 22 LTS recommended) and npm 10+
- Git
- macOS (Apple Silicon or Intel) or Windows 10/11
- No other local Modbus server listening on `127.0.0.1:502` during the port-502 test

## 1. Update an existing checkout

Run from the repository root:

```sh
git status --short
git fetch origin
git switch feat/knox-asw110-simulator-502-20261122
git pull --ff-only
npm run verify:knox
```

If the branch does not exist locally yet:

```sh
git switch --track origin/feat/knox-asw110-simulator-502-20261122
npm run verify:knox
```

Commit or safely preserve any local changes before switching branches. Do not discard uncommitted work.

## 2. Fresh checkout

```sh
git clone https://github.com/israrulhaq5/Simulator_EA_INV.git
cd Simulator_EA_INV
git switch --track origin/feat/knox-asw110-simulator-502-20261122
npm run verify:knox
```

On Windows PowerShell, use `npm.cmd` in place of `npm`.

## What the one-command verification runs

The runner executes these steps sequentially and stops on the first failure:

1. `npm ci` for the backend lockfile
2. `npm ci` for the frontend lockfile
3. Knox unit tests and dynamic-port Modbus TCP FC03/FC04/FC06 checks
4. Zero-export controller tests, including failsafe behavior
5. Full backend ESLint and Node test suite
6. Vite production frontend build
7. Localhost-only TCP port 502 acceptance with test Slave ID 11:
   - FC04 31371/31372 (wire offset 1370) reads 88,000 W
   - FC06 45403 (wire offset 5402) writes 5000 = 50%
   - FC03 readback is 5000 and FC04 output becomes 44,000 W
   - Remote OFF/ON changes output
   - Restart on a dynamically selected local port with Slave ID 17
   - FC06 25% command produces 22,000 W

The report is written to `knox-verification.log` in the repository root.

## macOS note: privileged port 502

On macOS, binding a port below 1024 may require administrator privileges. **Do not run the entire npm verification runner with sudo.** First run the full test suite and frontend build without elevated privileges:

```sh
npm run verify:knox -- --skip-port502
```

This result is explicitly **PARTIAL PASS** and does not prove port 502 availability.

If the owner explicitly authorizes an elevated localhost-only port check, and no other service owns port 502, run only the final check with the Node executable already selected by the current shell:

```sh
sudo "$(command -v node)" backend/scripts/verify-knox-port502.js
```

Do not use sudo for npm install, the backend test suite, or the frontend build. If permission is denied, stop and request authorization rather than changing system port-range settings. If port 502 is occupied, inspect it with:

```sh
lsof -nP -iTCP:502 -sTCP:LISTEN
```

Do not terminate an unknown process or an existing simulator to make the test pass. Identify the owner and obtain approval first.

## Rerun after a code fix

If dependencies are already installed:

```sh
npm run verify:knox -- --skip-install
```

For a rerun that intentionally skips the privileged port check:

```sh
npm run verify:knox -- --skip-install --skip-port502
```

A skipped port check is never a full port-502 acceptance.

## Run the local application

A live local UI/API run is separate from the automated acceptance suite. MongoDB must already be installed and running; the default URI is `mongodb://127.0.0.1:27017/zero_export`.

From the repository root:

```sh
npm run dev
```

The launcher starts:

- Backend API: `http://localhost:3001`
- Frontend UI: `http://localhost:5173/simulator`
- Modbus TCP simulator: port `502`, Knox default Slave ID `11` unless saved settings override it

The launcher may create `backend/.env` from `.env.example` if the file is absent. Preserve any existing `.env`, database, and saved operator configuration. MongoDB is not installed or started automatically. Press Ctrl+C to stop the local app.

## Evidence and release limits

Share `knox-verification.log` and the separate privileged-port test output (if authorized) for review. The last line of the runner indicates:

- `RESULT: ALL AUTOMATED LOCAL KNOX ACCEPTANCE STEPS PASSED.`
- `RESULT: FAIL.`
- `RESULT: PARTIAL PASS` when port 502 was skipped

These tests validate local simulator software and loopback Modbus TCP behavior only. They do **not** prove compatibility with a physical Knox inverter, MongoDB-backed production deployment, or live browser acceptance on a target device.

For Linux deployment, the service needs narrowly scoped permission to bind port 502 (for example, `CAP_NET_BIND_SERVICE`); do not run the Node service as root. Do not deploy or connect physical equipment as part of this local test.
