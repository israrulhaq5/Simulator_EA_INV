# Simulator manual coverage — 2026-11-29

## Integrated in the 18-device Modbus TCP farm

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
| 18 | SMA Sunny Tripower CORE1 STP 50-40 — 38 core definitions from the official SMA register list; firmware 3.11.02.R and country data set year < 2018 |

CN310 and WM15 are three-phase AC meters; DJSF1352-RN is a DC meter. The four added meter profiles (CN310, WM15, DJSF1352-RN and Iskra MC3x0x) are read-only. GoodWe grid-tied G3 is separate from GoodWe Hybrid EN / 3EM. Growatt RTU II V1.05 is separate from Growatt MAX V1.13.

## SMA CORE1 profile boundary

The new `sma-core1-stp50-40` profile implements 38 core register definitions from the official 549-entry SMA `Modbus Parameters and Measured Values` list for STP 50-40 / STP 50-JP-40. It includes documented data types and FIX scaling for 6 DC channels, AC phase measurements, energy counters, operating status, and active-power setpoints. It is not the full 549-entry parameter catalogue.

- Source list: [SMA modbuslist_en.html](https://drive.google.com/file/d/1haLLnMlIIAjVD0R17F-OlyVpOZd8jD7e/view?usp=drivesdk). It is valid from firmware 3.11.02.R and requires a country data set with specification year < 2018.
- Interface reference: [SMA Modbus technical information](https://drive.google.com/file/d/1j3JZBvitoMDfzVyFsp4CLBbU-GRxJknI/view?usp=drivesdk). SMA Modbus default Unit ID is 3; this farm assigns Unit ID 18 because Unit ID 3 is already used by Solis.
- The profile uses SMA addresses as listed: 30xxx Input Registers (FC04) and 40xxx Holding Registers (FC03/FC06/FC16). The separate SunSpec address column needs a -1 PDU offset and is not used by this profile.
- SMA guidance calls for a minimum 10-second polling interval and no more than five parameters per inverter. The simulator is a server and does not impose a client polling schedule.
- The STP 50-40 / STP 50-JP-40 list must not be assumed to cover STP 50-41 or other CORE1 variants. Confirm the physical model and firmware before field commissioning.
- Active-power W and percentage setpoints are simulated. The separate write-only external-control activation command at SMA register 40151 (802 activate / 803 deactivate) is intentionally disabled until the complete command sequence is validated.

## Knox/AISWEI scope

The Knox profile now includes 105 base identity, PV-string, AC, energy and status/control registers. The AISWEI V2.1.5 manual marks 31601–31681 and 41102–41156 as storage-inverter-only; these are intentionally not exposed in the grid-tied Knox profile. Optional PV3–PV10 and String1–String20 channels are included but default to zero unless MPPT/string counts are configured.

## Manuals not promoted to production profiles yet

| Device/document | Reason |
|---|---|
| KPM37 | The Library copy `KPM37-Three-Phase-Rail-Smart-Power-Meter-instruction-Manual-V4.4-2025.3.pdf` gives serial settings but directs integrators to the supplier for the Modbus-RTU protocol. A vendor-attributed V4.3 protocol mirror was recovered from Scribd, but no vendor-hosted copy was verified and the document does not specify 32-bit float word order. The V4.4 manual does not confirm that protocol revision. |
| AOTAI ASP-500/630KTL | Gmail contains the vendor-sent `AOTAI Inverter Modbus communication protocol 1.5.8.1.pdf`, which includes some ASP-500K/TL and ASP-630K/KTL entries. However, the accompanying vendor email states applicability for ASP-30–50KTLC-Plus. High-power applicability, AC power/reactive-power scaling, and control-register semantics need written confirmation before implementation. |
| Axpert VM IV 4K/6K Twin | The available Voltronic user manual identifies PC communication over RS232/USB and a separate BMS RS485 port for battery communication. It does not provide an inverter Modbus register map. The Voltronic serial command protocol is a different protocol and must not be presented as Modbus. |
| Solis S6 Hybrid 80–125 kW | Gmail contains `Solis_S6_Hybrid_80-125kW_Modbus_Register_Reference.pdf` (194 monitoring and 191 control/time entries), but it is a compiled engineering reference without reliable data types, scales, word order or write permissions. The official S6 manual directs integrators to local Solis service for the protocol. Support case 1054433 only routed the request to Pakistan service. |
| Generic three-phase energy analyzer | Drive contains a KLEA-220P / POWYS 3121/3122 Modbus manual, but its auxiliary supply (85–300 VAC/DC and 18–70 VDC) and measurement ranges do not match the separately recorded generic analyzer specification (60–280 VAC/DC, 450 V / 5 A, DI, 92×92 mm cutout). Do not assign that map without a matching nameplate. |
| SICES MC200 | Generator controller, not an inverter or meter; keep as a separate controller-simulator scope. |

## Safety boundaries

- Software simulation does not imply physical hardware commissioning.
- CN310's ambiguous 24-bit energy counters and parameter/settings block are excluded.
- DJSF1352-RN models the documented base channel only; channel 2 remains disabled until the exact ordered variant/address behavior is confirmed.
- No service-setting or alarm-word writes are enabled on the new meter profiles.
- SMA's separate write-only external-control activation command is disabled; the two documented active-power setpoints are simulated independently.

## Iskra MC3x0x mapping boundary

The Iskra profile implements the manual's normalized measurement table using PDU offsets 801–880 (73 listed registers). The simulator defaults its configurable CT primary rating to 1,000 A (rated voltage 230 V, frequency 50 Hz); adjust these to match the actual installation. The manual's 3xxxx input-register references start at 30000, so source reference 30801 is read at FC04 PDU address 801; these are not literal wire addresses. The raw measurement tables use T5/T6/T7 packed 32-bit formats and two selectable compatibility maps via holding register 40100; those raw maps are not part of this profile. The normalized values are expressed relative to the manual's Un/In/Pn/Pt/100% references, not presented as direct volts/amps/watts.

## External-source review and remaining evidence needed

- **KPM37:** V4.4 user manual supplies RS485 defaults but no register map. The V4.3 vendor-attributed protocol mirror has a register table but not an authenticated vendor-hosted revision or explicit 32-bit word order.
- **AOTAI ASP-500/630KTL:** vendor-sent protocol file contains high-power references, but the email's applicability statement names ASP-30–50KTLC-Plus. Obtain written confirmation for ASP-500/630KTL and the exact firmware.
- **Axpert VM IV:** confirm whether the intended simulator is a separate Voltronic serial-command emulator or whether the exact inverter firmware supports a Modbus interface. The BMS RS485 port is not proof of inverter Modbus telemetry.
- **Solis S6 80–125 kW:** obtain the original Solis protocol revision for the exact inverter/logger firmware, including data types, word order, scale factors, function codes and write permissions.
- **Generic energy analyzer:** confirm the exact manufacturer/model and firmware from the nameplate, then obtain its matching protocol table.
- **SMA CORE1:** profile implemented for STP 50-40 / STP 50-JP-40 only. Confirm the actual nameplate and firmware before physical commissioning.

### Required before the remaining profiles can be implemented safely

1. KPM37 official protocol revision and 32-bit float word order.
2. AOTAI confirmation that protocol 1.5.8.1 applies to ASP-500/630KTL, plus the missing high-power scales/control semantics.
3. Axpert VM IV protocol selection: Voltronic serial commands versus a confirmed Modbus interface.
4. Solis S6-EH3P(80-125)K10-NV-YD-H original register table and firmware revision.
5. Generic three-phase analyzer exact manufacturer, model and firmware, plus its matching protocol table.

No empty or guessed profiles are added for these blockers. The implemented SMA profile is a software simulation only; no physical commissioning has been performed.


## Orange Pi SQLite package boundary

The 18 profile definitions and generic simulator runtime are included in the SQLite branch. The Orange Pi package serves all profiles on one shared TCP 502 listener (Unit IDs 1–18). The Pi installer and acceptance script do not deploy to a device automatically; run them only after reviewing the target board, backup and network isolation. The automated farm acceptance checks every device's first documented register block and verifies that physical gateway and zero-export outputs remain disabled.
