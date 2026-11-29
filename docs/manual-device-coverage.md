# Simulator manual coverage — 2026-11-29

## Integrated in the 17-device Modbus TCP farm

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
| 11 | Knox 110 kW / AISWEI ASW GEN — 105 mapped base registers |
| 12 | CN310 Series meter — FC03 measurement block, 34 measurements at addresses 0x0042–0x0080 |
| 13 | Carlo Gavazzi WM15 — FC04 physical-address map; 32-bit LSW-first word order |
| 14 | DJSF1352-RN DC meter — FC03; high-word-first 32-bit energy |
| 15 | GoodWe XS G3 / DNS G3 / MS G3 / SDT G3 — customer protocol V1.3 |
| 16 | Growatt Modbus RTU Protocol II V1.05 — separate legacy profile |
| 17 | Iskra MC320 / MC330 / MC350 / MC350H — normalized FC04 input-register table (T16/T17/T1), 73 registers; manual references 30801–30880 map to PDU offsets 801–880 |

CN310 and WM15 are three-phase AC meters; DJSF1352-RN is a DC meter. The four added meter profiles (CN310, WM15, DJSF1352-RN and Iskra MC3x0x) are read-only. GoodWe grid-tied G3 is separate from GoodWe Hybrid EN / 3EM. Growatt RTU II V1.05 is separate from Growatt MAX V1.13.

## Knox/AISWEI scope

The Knox profile now includes 105 base identity, PV-string, AC, energy and status/control registers. The AISWEI V2.1.5 manual marks 31601–31681 and 41102–41156 as storage-inverter-only; these are intentionally not exposed in the grid-tied Knox profile. Optional PV3–PV10 and String1–String20 channels are included but default to zero unless MPPT/string counts are configured.

## Manuals not promoted to production profiles yet

| Device/document | Reason |
|---|---|
| KPM37 | The Library copy `KPM37-Three-Phase-Rail-Smart-Power-Meter-instruction-Manual-V4.4-2025.3.pdf`, §5.1, gives serial settings but explicitly says to contact the supplier for the Modbus-RTU protocol details. No register addresses/types/scales are supplied. |
| AOTAI ASP-500/630KTL | Available guide documents RS485 wiring and 9600-8N1 commissioning, but contains no Modbus register addresses, types, scales or control map. |
| Axpert VM IV 4K/6K Twin | The available Voltronic user manual contains no Modbus register map. Do not treat the inverter's serial/PI30 communications as a Modbus register map; obtain the separate vendor Modbus protocol, if supported by the exact model/firmware. |
| Solis S6 Hybrid 80–125 kW | The Library file is a compiled engineering reference, not an original Solis protocol; many types, word order, scales and write permissions are unresolved. A community-maintained Solis RHI/S6 Hybrid map exposes only a small read-only subset and does not identify the exact S6-EH3P(80-125)K10-NV-YD-H firmware; it is not promoted as an exact production profile. |
| Generic three-phase energy-analyzer manual | Neutral edition has no authenticated part number or firmware identity. |
| SMA families | No matching SMA Modbus manual located in the searched Library material. |
| SICES MC200 | Generator controller, not an inverter or meter; keep as a separate controller-simulator scope. |

## Safety boundaries

- Software simulation does not imply physical hardware commissioning.
- CN310's ambiguous 24-bit energy counters and parameter/settings block are excluded.
- DJSF1352-RN models the documented base channel only; channel 2 remains disabled until the exact ordered variant/address behavior is confirmed.
- No service-setting or alarm-word writes are enabled on the new meter profiles.


## Iskra MC3x0x mapping boundary

The Iskra profile implements the manual's normalized measurement table using PDU offsets 801–880 (73 listed registers). The simulator defaults its configurable CT primary rating to 1,000 A (rated voltage 230 V, frequency 50 Hz); adjust these to match the actual installation. The manual's 3xxxx input-register references start at 30000, so source reference 30801 is read at FC04 PDU address 801; these are not literal wire addresses. The raw measurement tables use T5/T6/T7 packed 32-bit formats and two selectable compatibility maps via holding register 40100; those raw maps are not part of this profile. The normalized values are expressed relative to the manual's Un/In/Pn/Pt/100% references, not presented as direct volts/amps/watts.

## External-source review and remaining evidence needed

- **KPM37:** the vendor's own V4.4 manual gives RS485 defaults (9600 baud, no parity) but directs integrators to the supplier for the actual Modbus-RTU protocol. No guessed register map is safe.
- **SMA CORE1:** official product page: https://www.sma.de/en/products/solarinverters/sunny-tripower-core1
- **SMA Modbus interface FAQ:** https://www.sma.de/en/products/product-features-interfaces/modbus-protocol-interface — it documents generic Modbus behavior and warns that legacy phase-current addresses are obsolete and device-specific availability differs.
- **Solis community reference:** https://github.com/szlaskidaniel/solar-inverter-modbus-registers — contains a small generic “Solis RHI / S6 Hybrid” read-only field set; it is not proof of exact register compatibility with the 80–125 kW model/firmware.
- **AOTAI ASP-500/630KTL:** the available TAOKE field guide provides RS485 wiring, 9600-8N1 and address setup, but explicitly no Modbus register map.
- **Axpert VM IV:** a separate Voltronic Modbus register document is still needed; the available user manual alone is insufficient.
- **Solis S6 80–125 kW:** obtain the original Solis protocol revision for the exact inverter firmware/logger and its types, word order, scale factors, function codes and write permissions.

### Required before the remaining profiles can be implemented safely

1. KPM37 manufacturer Modbus-RTU protocol/register table.
2. AOTAI ASP-500/630KTL Modbus register map for the exact hardware/firmware.
3. Axpert VM IV 4K/6K Twin Modbus protocol document (not a different serial protocol).
4. Solis S6-EH3P(80-125)K10-NV-YD-H original register table and firmware revision.
5. SMA CORE1/STP 50-40 device-specific Modbus parameter/measured-value list.
6. Generic three-phase analyzer exact manufacturer, model and firmware, plus its protocol table.

No empty or guessed profiles are added for these blockers. Once the corresponding register tables are available, they can be implemented as separate, tested profiles without changing the 17 existing Unit IDs.
