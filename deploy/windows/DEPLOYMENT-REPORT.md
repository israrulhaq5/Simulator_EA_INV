# Windows deployment preparation report

**Report date:** 2026-11-30  
**Repository:** israrulhaq5/Simulator_EA_INV  
**Deployment branch:** deploy/simulator-page-20261130  
**Deployment tooling commit:** 06f1295680febb48a8f1520481d3b76a3a63440b  
**Pinned application release branch:** release/windows-simulator-20261130  
**Pinned application commit:** d1fdc0e6bfebe32017b0a108815b9f15f42e051c

## Verified source and CI

The deployment branch had advanced seven commits beyond the earlier merge SHA 553d0704c9da5120fd4cd3a3fa6c0f7b65d69971. Those commits include the Windows upgrade/rollback package, persisted per-device ON/OFF state, the Operations Center, per-Slave-ID diagnostics, and the default maximum read quantity of 125.

The current release commit d1fdc0e6bfebe32017b0a108815b9f15f42e051c has an exact-head self-hosted Mac CI success:

- Workflow run: [46443544973 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46443544973)
- Backend lint: PASS
- Backend regression tests: 194 passed, 0 failed
- Built-in Node.js SQLite runtime smoke test: PASS
- Portable deployment-script validation: PASS
- React frontend production build: PASS

A separate duplicate run was cancelled by workflow concurrency; the successful exact-head run above is the passing evidence.

## Deployment-tooling CI

The deployment hardening was completed in two commits: befcb35fc351c1edeb2f1cbc894c2f7feb551d36 (endpoint enforcement) and 06f1295680febb48a8f1520481d3b76a3a63440b (Node.js 22.23.5 and LAN dashboard binding). The exact-head CI run for the final hardening commit is 46463537890.

- Workflow run: [46463537890 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46463537890)
- Backend lint: PASS
- Backend tests: 197 passed, 0 failed
- Portable shell deployment checks: PASS
- Node.js SQLite smoke test: PASS
- Frontend production build: PASS

PowerShell Core is not installed on the self-hosted Mac runner, so its optional PowerShell AST parser step used the documented fallback. The deployment invariants are covered by Node tests; native PowerShell parsing and execution remain part of the Windows-host deployment acceptance.

Final documentation commit d7dd80c99a8e99fac681396c724c12ce6ef09c5b also passed exact-head CI: [run 46463827395 — SUCCESS](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46463827395).

## Offline preparation completed

- Created the dedicated release ref release/windows-simulator-20261130 at the exact CI-verified SHA.
- Updated the Windows upgrade script to fetch that release ref and reject any SHA mismatch before stopping the service or touching SQLite.
- Added an installed RELEASE_COMMIT marker and removed the temporary Git metadata from the deployed application directory.
- Added strict preflight for exact Node.js v22.23.5, npm 10+, API loopback binding, LAN-reachable dashboard binding, and required API/UI/Modbus ports 3001/8080/502.
- Reworked the SQLite integrity check to use a temporary UTF-8 Node script file, avoiding PowerShell-to-native stdin encoding differences.
- Added automated tests for the immutable release pin, API loopback protection, SQLite backup/rollback, service recovery and Windows deployment documentation.
- Added optional PowerShell parser validation to Mac CI when PowerShell Core is installed.
- Documented the LAN firewall acceptance requirement: TCP 8080 and 502 restricted to 192.168.100.0/24; API port 3001 remains loopback-only.

## Live Windows deployment status

**Not deployed — target host unavailable.**

The Windows PC target 192.168.100.189 was unreachable from the Mac at 192.168.0.103. SSH TCP 22, dashboard TCP 8080, and Modbus TCP 502 timed out. No Windows files, services, firewall rules, or databases were changed.

## Remaining target-side acceptance

When the Windows PC is back on the LAN:

1. Confirm the installed service and source marker report the pinned SHA.
2. Confirm the existing service wrapper, Node runtime, service.env, and SQLite data remain intact.
3. Confirm API readiness on 127.0.0.1:3001 and dashboard HTTP 200 on port 8080.
4. Verify Windows Firewall restricts inbound TCP 8080 and 502 to 192.168.100.0/24; ensure API 3001 is not exposed.
5. Verify all 32 profiles and their configured/enabled state survive service restart.
6. Configure and enable at least two profiles with distinct Slave IDs, then verify real Modbus TCP reads through the shared port 502. If all profiles are OFF, no Modbus listener is expected.
7. Record actual installed SHA, test results, and rollback location in the final deployment report.

**Completion boundary:** source release and deployment preparation can be verified offline; installation, firewall scope, LAN access, and live Modbus acceptance require the Windows host to be reachable.
