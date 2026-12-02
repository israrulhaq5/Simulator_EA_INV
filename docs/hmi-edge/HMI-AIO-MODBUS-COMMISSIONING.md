# HMI AIO — Modbus commissioning handoff
Date: 2026-12-02. Owner is testing Universal Modbus Reader V2.0 in Haiwell. This is a simulator bench, not a live electrical site.

## Latest evidence and progress
- Haiwell 192.168.100.139, Windows simulator 192.168.100.189:502; Edge ingest :8081 and read-only UI :8082.
- Authenticated commissioning harness POST returned HTTP 200 and accepted acknowledgement for TestValue 123.45 and 4324.65. Safari dashboard showed HMI-AIO-TEST and SQLite 2 samples; individual persisted rows not inspected. Test samples are not genuine meter readings. No cleanup authorized.
- Mac current IP 192.168.100.149; health curl HTTP 200; Chrome ERR_ADDRESS_UNREACHABLE, Safari dashboard works. Do not restart services for browser-specific failure.
- EM500 V1.0 log: [Drive evidence](https://drive.google.com/file/d/1mvmaiyach9Pd6a3cPQzlLMVqdPQxD7nB/view). 74 batches of 74 words; each had five PF/frequency validation errors due to incorrect index. Correct index = register address minus request start. High-word-first, FC04, addr 1, count 74 proven on Haiwell simulator runtime. V1.1 screenshot shows 33 valid metrics and repeated approximately 2-second callbacks. Example 226.73/225.37/232.05 V and 50.023 Hz. Simulator values are not electrical truth; owner explicitly asked to ignore power/PF consistency anomalies during driver commissioning.
- No native external variable table required for raw registers: Device.ModbusReadBatch(deviceName,[{reg:FC,addr:start,type:"UINT16",cnt:count}],callback). Callback receives flat word array in the verified single-block case. Decode words arithmetically, not signed bitwise shifts.

## Current device map (owner screenshots)
All TCP 192.168.100.189:502; station/unit IDs below.
| Haiwell name | Simulator profile | ID | FC | word order | V2 blocks (start,count) |
|---|---|---:|---:|---|---|
| Grid | em500 | 1 | 4 | high first | (1,74) |
| CN310 | cn310-series | 12 | 3 | high first | (66,63) |
| WM15 | carlo-gavazzi-wm15 | 13 | 4 | low first | (0,32),(32,24),(78,4),(86,2) |
| Huawei | huawei-sun2000 | 2 | 3 | high first | (32016,8),(32064,14),(32080,10),(32106,2),(32114,2) |
| Solis | solis-inverter | 3 | 4 | high first | (3004,2),(3008,12),(3033,6),(3041,3),(3050,1),(3055,4) |

Maps derived from backend/src/seed/em500.profile.js, meter-profiles.js, huawei-sun2000.profile.js, solis-inverter.profile.js on default branch. EM500 default source profile says FC03; actual bench FC04 succeeded, do not extrapolate to physical meters. Huawei max 15 words, WM15 max 32, Solis max 50. V2 commissioning script supplied in conversation: 149 selected metrics, 17 sequential requests. This is not a complete profile export. Source maps for four new models have not yet been verified on Haiwell; test exact address alignment and actual simulator response. EM500 energy counters are disabled by default in profile and are not included. CN310 ambiguous energy fields excluded. Solis voltage semantics A/B/C vs line-line remain model dependent.

## Next acceptance / TODO
- [x] EM500 bench runtime decoding, 33 instantaneous metrics.
- [ ] Obtain owner V2 manual scan log from [HMI Logs folder](https://drive.google.com/drive/folders/1ErCj2ETUIoFXPtc6q1tWRTx0fksTJlJ-).
- [ ] Verify all five device summaries, raw response lengths, addressing, scale, signedness, and word order. Check individual block errors and compare simulator live values; no need to reconcile simulated electrical physics.
- [ ] Preserve partial failures and explicit zeros; distinguish all-zero uncertain data from communication errors; avoid fabricated zero on missing readings.
- [ ] Persist versioned driver source and deterministic replay fixtures/tests once reconciled; add callback timeout, duplicate callback handling, cross-invocation scan lock and stale-data quality before enabling cyclic multi-device polling. Current V2 only serializes blocks inside one invocation; no callback watchdog or persistent overlap protection.
- [ ] Define standardized internal variable groups after read acceptance; no invented tags or legacy PV-DG dependencies.
- [ ] Verify energy counters separately (64-bit exactness / unsupported addresses), then live Edge metric mapping and genuine production acceptance.
- [ ] SQLite individual-row verification, test-record cleanup (approval required), host security and native Historian deferred. Production push and multi-device cyclic execution remain OFF until accepted.
- [ ] Exact-head self-hosted Mac CI for new driver code; documentation-only update is not proof of new runtime or CI.
No native project, token, SQLite, Windows service, simulator configuration or inverter controls changed by this documentation update.

## Architecture boundary added — 2026-12-03

This document remains evidence for the current five-device Universal Modbus Reader V2.0 simulator bench only. Its current device map and successful register decoding do not prove runtime mutation of Haiwell communication-driver settings, arbitrary user commissioning, or live meter/inverter control.

The separate target design is [NATIVE-HMI-AIO-UNIVERSAL-COMMISSIONING.md](NATIVE-HMI-AIO-UNIVERSAL-COMMISSIONING.md). Keep simulator evidence, native-HMI runtime experiments and live-site acceptance as three distinct evidence classes.
