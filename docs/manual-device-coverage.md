# Simulator manual coverage — 2026-11-29

## Integrated in the 16-device Modbus TCP farm

All devices share TCP port 502 by default and use distinct Unit IDs.

| Unit ID | Device/profile |
|---:|---|
| 1 | EM500 |
| 2 | Huawei SUN2000 |
| 3 | Solis 3X |
| 4 | Sungrow |
| 5 | SOFAR 110KTL |
| 6 | Growatt MAX 50–100K (V1.13) |
| 7 | Deye / NITROX 50 kW |
| 8 | FoxESS R / V / H3plus |
| 9 | GoodWe Hybrid EN / 3EM |
| 10 | ESINV-33000ID |
| 11 | Knox 110 kW / AISWEI ASW GEN |
| 12 | CN310 Series meter — FC03 measurement block, addresses 0x0042–0x0080 |
| 13 | Carlo Gavazzi WM15 — FC04 physical-address map; 32-bit LSW-first word order |
| 14 | DJSF1352-RN DC meter — FC03; high-word-first 32-bit energy |
| 15 | GoodWe XS G3 / DNS G3 / MS G3 / SDT G3 — customer protocol V1.3 |
| 16 | Growatt Modbus RTU Protocol II V1.05 — separate legacy profile |

CN310 and WM15 are three-phase AC meters; DJSF1352-RN is a DC meter. The three added meter profiles are read-only. GoodWe grid-tied G3 is separate from GoodWe Hybrid EN / 3EM. Growatt RTU II V1.05 is separate from Growatt MAX V1.13.

## Manuals not promoted to production profiles yet

| Device/document | Reason |
|---|---|
| KPM37 | Available manual does not supply the required Modbus register map; obtain the manufacturer's protocol table. |
| AOTAI ASP-500/630KTL | Available guide documents RS485 wiring and 9600-8N1 commissioning, but contains no Modbus register addresses, types, scales or control map. |
| Axpert VM IV 4K/6K Twin | Available user manual contains no Modbus register map. |
| Solis S6 Hybrid 80–125 kW | Available file is a compiled engineering reference, not an original Solis protocol; types, word order, scales and write permissions are unresolved for many rows. |
| Generic three-phase energy-analyzer manual | Neutral edition has no authenticated part number or firmware identity. |
| SMA families | No matching SMA Modbus manual located in the searched Library material. |
| SICES MC200 | Generator controller, not an inverter or meter; keep as a separate controller-simulator scope. |

## Safety boundaries

- Software simulation does not imply physical hardware commissioning.
- CN310's ambiguous 24-bit energy counters and parameter/settings block are excluded.
- DJSF1352-RN models the documented base channel only; channel 2 remains disabled until the exact ordered variant/address behavior is confirmed.
- No service-setting or alarm-word writes are enabled on the new meter profiles.
