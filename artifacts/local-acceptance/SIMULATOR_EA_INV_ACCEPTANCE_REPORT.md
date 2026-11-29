# Simulator_EA_INV acceptance report

- **Date:** 2026-11-29
- **Host:** macOS arm64, Node v22.23.4, npm 10.9.9
- **Verified candidate SHA:** `f4411db3205f1db31d7b31ceaf1d84701eba8a9b`
  - The commit that adds this report contains documentation only.
- **Branch:** `integration/simulator-11-device-20261129`
- **Pull request:** #4 (draft), targets `arena/019fbcfb-zero-export` (`1d18812`)

## Sources integrated

| PR | Branch | HEAD integrated | Notes |
|---|---|---|---|
| #3 | `feat/extended-inverter-profiles-20261128` | `0d55c0e` | The brief said `e0e91055`; the branch has since moved to `0d55c0e`. Already contains PR #2 (`eb58b79`) and the squashed Knox integration (`d306ad3`). |
| #2 | `feat/modbus-tcp-port-502-20261128` | `eb58b79` | An ancestor of PR #3, so it was not merged again. |
| #1 | `feat/knox-asw110-simulator-502-20261122` | `4f24096` | Merged for history. All conflicts were resolved in favour of PR #3's generalized 11-device code, which already contains every Knox feature. |

PRs #1 and #2 were already closed on GitHub before this work. PR #3 stays open.

## Defects found and fixed

1. **Corrupted test file.** `backend/tests/zero-export.service.test.js` on PR #3 HEAD had a syntax error from a bad merge, so the PR #3 suite could never pass.
2. **FoxESS SunSpec lengths were served as 0.** PDF word splits ("followi ng") broke the matcher, and "SunSpec Model ID 707/708" were served as the SunSpec magic word.
3. **Growatt PID status (input register 141) was forced to 0.** Its description lists a "Fault" option, which the generic fault-zeroing rule caught.
4. **EM500 energy counters were no longer served.** PR #3 skipped every `enabled:false` row. Those rows are now hidden only for generic manual-derived maps; legacy built-ins keep serving them.
5. **The six extended inverters were rejected by the API.** The validator and the `SimulatorDeviceSettings` model allowed only 5 device keys.
6. **Knox Unit ID migration was missing.** Added the 3 → 11 migration with conflict reporting and linked EMS record synchronisation.
7. **The UI only supported 5 devices.** It now renders all 11 from runtime status and profile capabilities.
8. **Stale assertions.** Tests that assumed 10 devices or 9 created profiles were updated.

## Unit IDs (shared TCP 502)

| Device | Unit ID | Read FC | Write FC | Live port-502 read |
|---|---:|---|---|---|
| EM500 | 1 | 03/04 | 06/16 | PASS |
| Huawei SUN2000 | 2 | 03/04 | 06/16 | PASS |
| Solis | 3 | 03/04 | 06/16 | PASS |
| Sungrow | 4 | 03/04 | 06/16 | PASS |
| SOFAR 110KTL | 5 | 03 | 16 | PASS (FC04 returns exception 01) |
| Growatt MAX | 6 | 03/04 | 06/16 | PASS |
| Deye/NITROX | 7 | 03 | 16 | PASS |
| FoxESS | 8 | 03 | 06/16 | PASS |
| GoodWe | 9 | 03 | 16 | PASS |
| ESINV-33000ID | 10 | 03/04 | 06/16 | PASS |
| Knox 110 kW | 11 | 03/04 | 06 | PASS (FC06 write to 5402 reads back) |

- An unallocated unit (99) returns exception 0B.
- A stopped device returns exception 0B while the rest of the farm keeps serving (automated test).

## Register maps

| Profile | Definitions | Served by simulator |
|---|---:|---:|
| SOFAR | 1,906 | 1,906 |
| Growatt | 595 | 595 |
| Deye/NITROX | 254 | 254 |
| FoxESS | 559 | 553 (6 ambiguous or overlapping rows kept disabled) |
| GoodWe | 156 | 156 |
| ESINV | 768 | 768 |
| **Total** | **4,238** | |
| Knox | 64 | 64 |

- **What is verified:** counts, FC03/FC04 partitions, documented exclusions and the scale/type spot checks in `extended-inverter-register-audit.test.js`. They are checked against the register data and source annotations in this repository. No register address, scale, type or access permission was added or changed.
- **What is not verified:** comparison with the original vendor PDF manuals. Those manuals were not available in this session, so that comparison is **UNVERIFIED** in this session.

## Test results (exact candidate SHA)

`npm run verify:knox -- --skip-port502`:

| Step | Result |
|---|---|
| Install locked backend and frontend dependencies | PASS |
| Knox Modbus TCP tests | 14/14 PASS |
| Zero-export controller tests | 14/14 PASS |
| Backend lint and full suite | **159/159 PASS** (includes 9 new 11-device farm tests) |
| Frontend production build (Vite) | PASS |

PR #3 branch before integration (`npm run check --prefix backend`): FAIL. The suite failed to load one file and had 5 failing tests. The fixes are listed above.

## Modbus TCP and runtime smoke test

The smoke test ran against MongoDB 127.0.0.1:27017 using a scratch DB `zero_export_smoke`, which was dropped afterwards. No `zero_export` database existed and nothing else was touched.

- API `/health` reported the database as connected.
- 11 built-in profiles were seeded.
- All 11 devices showed RUNNING on `0.0.0.0:502`; a normal user can bind that address on macOS.
- `POST /simulator/devices/esinv/control` with a watts limit applied through FC06 (200).
- Sending a percent limit to ESINV returned 422.
- A duplicate Unit ID 11 for SOFAR returned 422.

**Localhost-only port-502 acceptance** (`backend/scripts/verify-knox-port502.js`, 127.0.0.1:502, run once with `sudo` by the owner on 2026-11-29): **PASS**, all 10 checks.
- Server started on 127.0.0.1:502 with Slave ID 11.
- FC04 returned the Slave ID register and 88,000 W (110 kW rated at 80% availability).
- FC06 write of 5000 to 5402 read back over FC03 as 50.00%; output followed to 44,000 W.
- Remote OFF dropped output to 0 W; remote ON restored 44,000 W.
- Port and Slave ID stayed editable (60847 / 17); an FC06 25% command then gave 22,000 W.

## Migration and UI verification

**Automated migration tests:**
- Knox 3 → 11 when it collides with Solis; the setting is persisted and the linked EMS record follows.
- Knox 3 is preserved when Solis was moved off Unit ID 3.
- Knox 3 is preserved on a different port.
- A custom duplicate (Knox 4 against Sungrow 4) is reported, not rewritten, and the shared listener refuses to start.

**UI checks** (headless Chrome against the live API):
- 11 cards render with Unit IDs 1–11.
- 10 inverter limit controls render; ESINV's is in watts.
- Enable gates appear only for the profiles that document one: SOFAR 2304, Knox 4000, FoxESS 40299 and ESINV 43132.
- Remote ON/OFF appears for 5 profiles: Knox, SOFAR, Growatt, Deye and ESINV.

## CI

| Run | SHA | Status |
|---|---|---|
| 46221466323 | PR #3 | completed, **cancelled** |
| 46223388567 | PR #3 `0d55c0e` | queued |
| 46225169506 | candidate `f4411db` | **queued** |

CI is **NOT PASSED**. The repository has 0 registered self-hosted runners. The only local runner folder, `~/actions-runner-automatrix-erp`, belongs to a different repository. No new runner was registered, as instructed.

## Outstanding limitations

- **Physical hardware:** no inverter, meter, RS485 link or Orange Pi was tested. Physical commissioning is still outstanding.
- **Vendor manuals:** the original PDF manuals were not re-checked in this session.

## Deployment readiness

The software is ready for deployment except for exact-head Mac CI. See `docs/DEPLOYMENT.md` for:

- environment variables
- the Linux `CAP_NET_BIND_SERVICE` systemd unit
- start/stop instructions
- rollback (mongodump, then check out the previous SHA, then mongorestore)
- the deployment checklist

Rollback target: `1d18812` (`arena/019fbcfb-zero-export`).
