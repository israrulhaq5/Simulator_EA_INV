# Windows deployment preparation report

**Report date:** 2026-11-30  
**Repository:** `israrulhaq5/Simulator_EA_INV`  
**Deployment branch:** `deploy/simulator-page-20261130`  
**Pinned application release branch:** `release/windows-simulator-20261130`  
**Pinned application commit:** `d1fdc0e6bfebe32017b0a108815b9f15f42e051c`

## Verified application source and CI

The deployment branch contains the Windows upgrade package and later simulator changes beyond the earlier Windows deployment SHA `553d0704c9da5120fd4cd3a3fa6c0f7b65d69971`. The application release was pinned to an immutable expected commit so a moving deployment branch cannot silently change the installed application.

- Application exact-head Mac CI: [46443544973 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46443544973)
- Backend lint: PASS
- Backend regression tests: 194 passed, 0 failed
- Built-in Node.js SQLite smoke test: PASS
- Portable deployment-script checks: PASS
- React frontend production build: PASS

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

The application release branch remains pinned at `d1fdc0e6bfebe32017b0a108815b9f15f42e051c`; only the deployment script, CI, tests, and documentation have been updated on the deployment branch. The final exact-head deployment-tooling CI above is green.

## Current deployment-tooling CI

The final deployment-tooling exact-head verification is green: [run 46489786711 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46489786711), on code commit 8b7e9f5632286ef6435fd8318e5ccc0d9e55d017. The workflow installed the pinned PowerShell 7.7.0 macOS ARM64 tarball with SHA-256 verification, parsed the Windows upgrade script successfully, passed backend lint, passed 198/198 backend tests, passed the built-in SQLite smoke test, and built the React frontend successfully.

## Live Windows deployment status

**Not deployed — target host unavailable.**

The Windows PC is `192.168.100.189`; the Mac was previously on `192.168.0.103`. SSH TCP 22, dashboard TCP 8080, and Modbus TCP 502 timed out from that network. No Windows files, services, firewall rules, or databases have been changed during this continuation.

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

When the Windows PC is back on the plant LAN:

1. Run the pinned in-place upgrade from elevated PowerShell.
2. Confirm the result file reports the exact application SHA and local acceptance PASS.
3. Confirm the service wrapper, runtime, service.env, SQLite database, and all 32 saved profile configurations remain intact.
4. Verify Windows Firewall restricts inbound TCP 8080 and 502 to `192.168.100.0/24`; ensure API 3001 remains loopback-only.
5. From a second LAN client, open the dashboard and verify its API-backed pages work.
6. If live Modbus simulation is required, enable at least two profiles with distinct Slave IDs and verify reads on shared TCP 502.
7. Record the installed SHA, result JSON, firewall scope, second-client test, Modbus results, backup, and rollback paths.

**Completion boundary:** the offline source and deployment tooling can be completed and CI-verified without the Windows PC. Actual installation, service recovery, LAN access, firewall scope, and live Modbus acceptance cannot be honestly marked complete until the Windows host is reachable.
