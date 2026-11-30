# Simulator manual coverage — 2026-11-30

## Integrated in the 32-device Modbus TCP farm

All devices share the configured TCP port (default 502) and use distinct Unit IDs. IDs 19 and 20 are intentionally unallocated because the available AOTAI Library guide contains no register map.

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
| 21 | KLEA 220P / POWYS 3121 / 3122 — 39 FC03 FLOAT32 core measurements; big-endian simulator encoding is provisional because manual omits word-order detail |
| 22 | Solis grid-tied 3-phase legacy protocol — FC04 read-only subset; 3X addresses use the manual's -1 PDU offset, type register 35000 uses no offset |
| 23 | SICES MC200 generator controller — 65 documented FC04 input registers, read-only; holding-register passwords, breaker/emergency-stop/governor/voltage-regulator commands excluded |
| 24 | Janitza UMG 96-S2 — 61 documented FLOAT32 read-only measurements, FC03 worked example, addresses 19000–19120, Motorola big-endian encoding |
| 25 | Janitza UMG 96RM — 61 documented read-only FLOAT32 measurements, source doc 1.040.034.s, firmware 1.14+ |
| 26 | Janitza UMG 96RM-E — 61 documented read-only FLOAT32 measurements, source doc 1.040.085.8.l, firmware 3.01+ / hardware 104 |
| 27 | Janitza UMG 96-PA / UMG 96-PAMID+ — 61 documented read-only FLOAT32 measurements, source doc 2.061.029.2.e, firmware 3.0+ |
| 28 | Janitza UMG 96RM-PN — 61 base measurements plus 24 read-only extension measurements from the PROFINET extension address list |
| 29 | Lovato DMG210 — 50 read-only core measurement/counter definitions from DMG Modbus protocol I317 I GB 02_22; 1-based table addresses converted to zero-based wire offsets |
| 30 | Lovato DMED330 — 46 read-only core measurement/energy definitions from DME Modbus protocol I315IGB08_22; 1-based table addresses converted to zero-based wire offsets |
| 31 | CHINT DTSU666 — 30 read-only FLOAT32 measurements; FC03, IEEE754 ABCD; Table 11 from manual ZTW0.464.0104 V1 |
| 32 | Eastron SDM630-Modbus — 49 read-only FC04 FLOAT32 measurements; high-word-first, 0-based PDU addresses; official protocol V1.8 |
| 33 | Eastron SDM630MCT / SDM630MCT-2T — 69 read-only FC04 FLOAT32 measurements and phase energy counters; manual 2026 V1.2 |
| 34 | Eastron SDM630MCT-TCP — 69 read-only FC04 FLOAT32 measurements and phase energy counters; manual 2025 V1.00 |

CN310 and WM15 are three-phase AC meters; DJSF1352-RN is a DC meter. The twelve added meter profiles (CN310, WM15, DJSF1352-RN, Iskra MC3x0x, KLEA/POWYS, five Janitza models and two Lovato models) are read-only. GoodWe grid-tied G3 is separate from GoodWe Hybrid EN / 3EM. Growatt RTU II V1.05 is separate from Growatt MAX V1.13.

## Janitza UMG 96-S2 profile

The `janitza-umg96-s2` profile uses the Library/Drive copy `janitza-bhb-umg96S2-en.pdf` (Janitza UMG 96-S2 User Manual and Technical Data, document 2.062.019.0.l, 04/2023). Section 8 documents the RS485 Modbus RTU address range 1–247, IEEE-754 FLOAT32 and Motorola high-byte-first byte ordering, and explicitly excludes broadcast address 0. Table 17.4 lists 61 read-only FLOAT32 measurements at raw Modbus addresses 19000–19120. The worked voltage-read example uses FC03 at address 19000, so the simulator exposes this documented FC03 path only; the manual's function summary separately lists FC04 but does not provide a separate FC04 measurement-address table. No write registers are enabled. The farm assigns default Unit ID 24 to avoid collisions; the UI allows changing it.

The 32-bit values use the manual's Motorola big-endian representation. The model derives per-phase energy counters as equal shares of the simulated three-phase total; these are synthetic simulator values, not field measurements.

## Remaining Janitza UMG 96RM family and UMG 96-PA profiles

The remaining Janitza candidate manuals are now integrated as separate selectable devices with independent Unit IDs:

- **UMG 96RM (Unit 25):** Library manual janitza-mal-umg96rm-en.pdf, document 1.040.034.s (07/2022), firmware 1.14+. Uses the 61-row measured-values FLOAT table at addresses 19000–19120.
- **UMG 96RM-E (Unit 26):** Library manual janitza-mal-umg96rme-en.pdf, document 1.040.085.8.l (08/2021), firmware 3.01+ and hardware release 104. Its documented core measured-value table matches the 61-row UMG96RM map.
- **UMG 96-PA / UMG 96-PAMID+ (Unit 27):** Library manual janitza-mal-umg96pa-fw3-en.pdf, document 2.061.029.2.e (06/2021), firmware 3.0+. It has 61 read-only FLOAT32 values; its starred per-phase energy aliases are mapped to inductive per-phase counters rather than the generic reactive total.
- **UMG 96RM-PN (Unit 28):** Uses the UMG96RM base 61-row map plus 24 extension read-only measurements from the UMG96RM-PN address list: I4/I5/I6 current, two temperature inputs, digital input states and bit fields, I4 overrange status, output 3–5 status and output-condition flags.

All four profiles use the documented Motorola big-endian FLOAT32 representation and expose an FC03 read-only bank. The manuals also list FC04 as a supported slave function, but do not provide a separate measured-value address bank to duplicate; FC03 is the explicit simulator read path. No setup, parameter, remote output or control-write registers are enabled. RM-PN extension values are synthetic simulator values and do not constitute physical extension commissioning.


## Lovato DMG210 and DMED330 profiles

Two Lovato models are now present as separate simulator devices:

- **DMG210 (Unit 29):** Manufacturer protocol I317 I GB 02_22 (07/02/2022), DMG series tables 2 and 3. The profile includes 50 read-only core measurement/counter definitions: phase and line voltages, currents, active/reactive/apparent power, power factor, frequency, equivalent phase voltage/current, L1/L2 voltage THD, phase-sequence status, 10 32-bit energy counters, all 10 firmware-revision-07+ 64-bit energy counters and hour meters in seconds. Table addresses are 1-based hexadecimal; the stored Modbus request address is table address minus one. The manufacturer worked example uses FC04 and confirms high-word-first 32-bit encoding. The physical DMG210 interface is RS-485 RTU/ASCII; the software simulator exposes the mapped slave over the farm's shared Modbus TCP listener.
- **DMED330 (Unit 30):** Manufacturer protocol I315IGB08_22 (23/08/2022), DME series tables 2 and 4, DMED330 column. The profile includes 36 instantaneous measurements and 10 total/partial energy counters (46 definitions). It stores the 1-based table addresses as zero-based wire offsets, uses the documented FC04 worked-example path and high-word-first big-endian values. The four-word energy counters are represented as UINT64; DMED330 frequency uses the manual's Hz/1000 scale.

Both Lovato profiles are read-only. Commands, setup parameters, maximum/minimum/average blocks, tariff configuration and all write functions are excluded. Energy counters are synthetic model values; physical firmware and scaling must be confirmed before commissioning. The DMG210 and DMED330 maps are separate device families and must not be conflated.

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

## Existing manuals not promoted to production profiles

| Device/document | Reason |
|---|---|

| KPM37 | The Library copy `KPM37-Three-Phase-Rail-Smart-Power-Meter-instruction-Manual-V4.4-2025.3.pdf` gives serial settings but explicitly directs integrators to the supplier for the Modbus-RTU protocol. No register map is included. |
| AOTAI ASP-500/630KTL | The Library contains the ASP-500/630KTL field commissioning guide only. It confirms RS485 Modbus RTU, 9600 bit/s, 8N1, address range 1–254 and daisy-chain wiring, but explicitly states that it does not contain register addresses, function codes, data types or scaling. No simulator profile is enabled. |
| Axpert VM IV 4K/6K Twin | The available Voltronic user manual identifies PC communication over RS232/USB and a separate BMS RS485 port for battery communication. It does not provide an inverter Modbus register map. The Voltronic serial command protocol is a different protocol and must not be presented as Modbus. |
| Solis S6 Hybrid 80–125 kW | The available 15-page file is a compiled engineering reference, not an original Solis protocol. It lists monitoring/control addresses but warns that types, scales, signedness, word order and write permissions vary by firmware, country code and logger. No write registers are implemented from this document. |
| Generic three-phase energy analyzer | The KLEA/POWYS family has its own profile. It is not assigned to the separately recorded generic analyzer (60–280 VAC/DC, 450 V / 5 A, DI, 92×92 mm cutout) because the available nameplate/model does not match. |
| INV1–INV6 aggregation map | The Library workbook defines one FC03 4X slave with six 200-register FLOAT32 inverter blocks. It is retained as a candidate only: word order is explicitly unspecified, source Unit ID 1 conflicts with EM500, status/fault dictionaries and several units are missing, and the workbook does not define write function codes. |

## Other Drive integration documents reviewed

| Document | Scope decision |
|---|---|
| Device Connection Configuration Instructions | Provides communications and serial settings for Caterpillar EMCP4, ComAp InteliLite AMF20/25, DSE 7300/8610, Delta RPI MxA, Eaton SC200 and eGauge devices. It does not provide the complete per-model register addresses, data types and scales needed for new simulator profiles. |
| SMA ClusterController Modbus technical information | Describes the ClusterController gateway and subordinate SMA profile assignment. The device-level SMA CORE1 register profile is already implemented; the gateway is not a separate inverter model in this farm. |
| Sungrow Logger1000 User Manual | Describes Modbus server/client and data-transfer configuration for the logger, not a standalone inverter register map. The Sungrow inverter profile remains separate. |
| ePowerControl / ePowerLog manuals | EMS/monitoring integration documentation; they do not supply a new model-specific inverter register table for this simulator. |

## Editable Unit IDs and Any Slave ID mode

Every simulator has an editable Unit ID from 1 to 247. The optional `respondOnAnyUnitId` setting makes one selected device respond to any valid Unit ID on its shared host:port endpoint, taking priority over exact Unit ID routes. Other devices on that endpoint remain configured but are shadowed while the wildcard responder is running. Only one wildcard responder is permitted per endpoint. Unit ID 0 remains a broadcast address and is not included in the wildcard range. The option is disabled by default and is persisted across application restarts.

## Safety boundaries

- Software simulation does not imply physical hardware commissioning.
- All Janitza UMG 96-S2, 96RM, 96RM-E, 96-PA/PAMID+ and 96RM-PN profiles are read-only; only the documented measurement banks are exposed, with no parameter or output writes.
- Lovato DMG210 and DMED330 profiles are read-only; setup, command and write registers are excluded. The DMG210 64-bit counters are firmware revision 07+; its 32-bit counters remain included for older firmware.
- CN310's ambiguous 24-bit energy counters and parameter/settings block are excluded.
- DJSF1352-RN models the documented base channel only; channel 2 remains disabled until the exact ordered variant/address behavior is confirmed.
- No service-setting or alarm-word writes are enabled on the new meter profiles.
- SMA's separate write-only external-control activation command is disabled; the two documented active-power setpoints are simulated independently.
- AOTAI ASP-500/630KTL remains unimplemented because the available Library guide contains no Modbus register map.
- The Solis S6 compiled reference is not treated as sufficient evidence for engineering-value scaling or live control.

## Iskra MC3x0x mapping boundary

The Iskra profile implements the manual's normalized measurement table using PDU offsets 801–880 (73 listed registers). The simulator defaults its configurable CT primary rating to 1,000 A (rated voltage 230 V, frequency 50 Hz); adjust these to match the actual installation. The manual's 3xxxx input-register references start at 30000, so source reference 30801 is read at FC04 PDU address 801; these are not literal wire addresses. The raw measurement tables use T5/T6/T7 packed 32-bit formats and two selectable compatibility maps via holding register 40100; those raw maps are not part of this profile. The normalized values are expressed relative to the manual's Un/In/Pn/Pt/100% references, not presented as direct volts/amps/watts.

## Required before remaining device profiles can be implemented safely

1. KPM37 official Modbus-RTU register map from the manufacturer, including data types, scaling, word order and function codes.
2. Official AOTAI ASP-500/630KTL Modbus register map from the manufacturer, including exact firmware applicability, addresses, data types, scales, word order and function codes.
3. Axpert VM IV protocol selection: Voltronic serial-command emulator versus a confirmed inverter Modbus interface.
4. Original Solis S6-EH3P(80-125)K10-NV-YD-H register table for the exact inverter/logger firmware, including data types, signedness, word order, scaling, function codes and write permissions.
5. Generic analyzer exact manufacturer, model and firmware, plus its matching protocol table.
6. SMA CORE1 physical nameplate and firmware confirmation before field commissioning; the current software profile is for STP 50-40 / STP 50-JP-40 only.
7. INV1–INV6 map: confirm FLOAT32 byte/word order, assign a non-conflicting Unit ID, resolve source mapping anomalies and missing status/fault/energy semantics, and define safe write function codes.

No empty or guessed profiles are added for these blockers. The implemented SMA profile is a software simulation only; no physical commissioning has been performed.

## Portable Linux package boundary

The 32 profile definitions and generic simulator runtime are included in the SQLite branch. They run on supported Node.js 22.13+ hosts and can be deployed on ARMv7, ARM64 or x86-64 Linux. The managed installer currently targets Debian/Ubuntu-compatible systemd hosts; other OSes require a manual Node.js deployment. The installer and acceptance script do not deploy to a device automatically. All 32 simulators share one configured Modbus TCP port (default 502) with Unit IDs 1–18 and 21–34. Acceptance checks each device's first documented register block and verifies that physical gateway and zero-export outputs remain disabled.


## INV1–INV6 aggregation candidate map

The primary candidate is `INV1_INV6_Modbus_Register_Datasheet_UPDATED_NO_SW_STS.xlsx`, generated from the latest corrected 993-row CSV. It defines one source slave (Unit ID 1), FC03 4X holding registers and six 200-register blocks: 2–139, 202–339, 402–539, 602–739, 802–939 and 1002–1139. It maps 56 parameters for INV1/INV2 and 58 for INV3–INV6; SW/STS are explicitly excluded. FLOAT32 values occupy two registers with direct scale 1.0, but byte/word order remains explicitly TBD (ABCD/CDAB/BADC/DCBA). DeviceStatus/FaultCode dictionaries, efficiency/temperature units and MY/YY energy semantics are unresolved. INV2 source addresses for String_A19 (5340) and String_A20 (5388) are irregular relative to the surrounding sequence. The source Unit ID 1 conflicts with the active EM500 profile, and the workbook marks access `rw` without defining write function codes, so no writes are enabled. The earlier `INV1_INV6_Modbus_Register_Datasheet_FINAL.xlsx` includes SW/STS and is superseded. A separate `INV1_INV6_Modbus_Slave_Register_Map.xlsx` uses a different 128-register-block, 1-based proposed layout; do not combine it with the corrected 200-register-block map. The complete evidence summary is retained in [inv1-inv6-aggregation.json](candidate-register-maps/inv1-inv6-aggregation.json). It remains candidate-only.

## Brand-neutral three-phase analyzer candidate map

The existing `Three_Phase_Energy_Analyzer_User_Manual_Brand_Neutral.pdf` is retained as a candidate mapping in `docs/candidate-register-maps/brand-neutral-energy-analyzer.json`. Its electrical reference includes AC/DC auxiliary supply 60–280 V, AC voltage sensing, 5 A CT secondary and one digital input. The manual labels the register map as candidate mappings to bench-verify and describes both FC03 and FC04 without assigning a function code to each register. It also does not settle the byte/word order or address offset for the installed firmware. Therefore the candidate is not promoted to an active simulator profile and no FC03/FC04 choice is guessed. The manual's panel cutout is 91 × 91 mm; the separately recorded project specification says 92 × 92 mm, so confirm the physical nameplate/drawing before declaring the mechanical variant identical.

## SICES MC200 simulator boundary

The SICES MC200 profile imports 65 documented input registers from the existing Modbus Manual. The 32-bit UL_08/SL_08 and single-word US_08/SS_08 formats are represented with the manual's 1/256 scale; UL_00 energy counters use scale 1. The simulator exposes FC04 only. The manual's holding-register control/configuration sections are intentionally not enabled. The simulator's big-endian word encoding is provisional until confirmed against the actual controller firmware.


## CHINT DTSU666

The CHINT DTSU666/DSSU666 User Manual, document ZTW0.464.0104 V1, Chapter 5.3 and Table 11, is the source for Unit ID 31.

- The manual explicitly specifies Modbus RTU read command 03H and write command 10H. The profile exposes only the read-only measurement rows through FC03; programming, energy-clear, communication-address, baud-rate and protocol-switching registers are excluded.
- Measurement values are 32-bit IEEE754 FLOAT32, ABCD (high byte first). Voltage is scaled by 0.1 V, current by 0.001 A, active/reactive power by 0.1 W/var, PF by 0.001 and frequency by 0.01 Hz.
- The map includes three line voltages, three phase voltages, phase currents, combined and phase active/reactive power, PF, frequency, total forward/reverse active energy and per-phase forward/reverse energy.
- The manual lists DTSU666 CT input variants including 100A/40mA and 250A/50mA. These are measurement configurations, not separate register maps.

No CHINT configuration or write register is exposed.

## Eastron SDM630-Modbus

Unit ID 32 follows the Eastron SDM630Modbus Smart Meter Modbus Protocol Implementation V1.8.

- FC04 input registers only; 49 read-only FLOAT32 measurement definitions.
- The protocol specifies IEEE754 single precision, most-significant register first (ABCD), and a maximum read of 80 registers.
- PDU offsets are used rather than 3xxxx display labels. The map covers phase and line voltages, phase currents, active/reactive/apparent power, PF, phase angles, frequency, import/export active and reactive energy, apparent energy, neutral current and voltage/current THD.
- Holding-register setup and write parameters are intentionally excluded.

## Eastron SDM630MCT / SDM630MCT-2T

Unit ID 33 follows the official Eastron SDM630MCT(-2T) User Manual 2026 V1.2, Chapter 5.1.

- FC04 read-only input map with 69 FLOAT32 measurement and energy definitions.
- Includes phase voltages/currents, active/reactive/apparent power, PF and phase angle, totals, frequency, neutral current, line-to-line voltage, THD and per-phase import/export active/reactive energy.
- The profile uses the Eastron high-word-first FLOAT32 convention documented in the SDM630Modbus V1.8 protocol; the MCT model manual itself lists FLOAT32 and PDU addresses but does not restate the word order. Confirm the physical meter firmware/order before field commissioning.
- Password, CT/PT, tariff, reset, baud-rate, address and all writable holding-register parameters are excluded.

## Eastron SDM630MCT-TCP

Unit ID 34 follows the official Eastron SDM630MCT-TCP User Manual 2025 V1.00, Chapter 5.1.

- FC04 read-only input map with 69 FLOAT32 measurement and phase-energy definitions. The physical model provides Ethernet Modbus TCP; the simulator places it on the shared farm TCP listener.
- The profile uses the same Eastron high-word-first FLOAT32 convention as the SDM630Modbus V1.8 protocol; confirm the installed model/firmware before field commissioning.
- The manual also lists extended Int64/high-resolution energy and Int32 measurement blocks. They are not enabled because the manual does not state a complete word-order contract for those blocks. Writable holding/configuration registers are excluded.
