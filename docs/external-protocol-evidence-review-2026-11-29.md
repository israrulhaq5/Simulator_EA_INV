# External protocol evidence review — 2026-11-29

## Scope and decision

This review follows the SMA CORE1 STP 50-40 profile added in commit `e408cc94c0d2e8769d8fca8cd1ace8fb0a670208`. The integration farm now contains 18 profiles. Five external device families remain in the evidence queue: KPM37, AOTAI ASP-500/630KTL, Axpert VM IV Twin, Solis S6 80–125 kW, and the unidentified three-phase analyzer.

**Do not add guessed production register maps.** A product manual, serial-port description, generic family map, or compiled third-party table is not sufficient evidence for register address, type, word order, scaling, or write semantics.

## Evidence matrix

| Family | Evidence now available | Safe implementation decision | Evidence still required |
|---|---|---|---|
| KPM37 | Manufacturer's current V4.4 (2025.3) user manual specifies RS485/Modbus-RTU defaults (9600, no parity) and explicitly directs integrators to the supplier for the detailed protocol. Manufacturer-hosted older V2.1 manual references a separate V1.2 register protocol. A V4.3 protocol copy is present on a third-party document host, but it is not a vendor-hosted source and V4.4 does not identify it as compatible. | Hold production profile. Do not silently promote the older or mirrored map to the current V4.4 meter. | Current vendor-issued KPM37 protocol revision, confirmation of V4.4 firmware compatibility, register data types/scales, float word order, DI/relay semantics and supported function codes. |
| AOTAI ASP-500/630KTL | Vendor-sent protocol 1.5.8.1 includes high-power model references for ASP-500K/TL and ASP-630K/KTL and describes FC03 measurement data. The accompanying vendor email, however, explicitly states applicability for ASP-30–50KTLC-Plus and only confirms remote active-power limitation at 0x29 and start/stop at 0x31 for that family. | Hold ASP-500/630KTL production profile until the vendor confirms applicability to the exact high-power model and firmware. No remote control writes. | Written confirmation that protocol 1.5.8.1 and the relevant table sections apply to ASP-500K/TL and ASP-630K/KTL; exact model suffix/firmware; confirmation of the high-power AC/reactive/MPPT scaling and 32-bit energy word order. |
| Axpert VM IV 4K/6K Twin | Official Voltronic VM IV Twin manual describes USB/RS232 communication to PC and a separate BMS communication port. The product page lists several physical interfaces, but neither source establishes an inverter Modbus register map. Voltronic serial-command protocol is not Modbus. | Do not add a Modbus profile based on PI30/Voltronic serial commands or the BMS port. This may need a separate serial-protocol simulator, outside the current Modbus TCP farm. | Confirm the exact hardware/firmware and intended protocol. If Modbus is required, obtain the exact vendor Modbus specification and identify the actual interface. If PI30/Voltronic serial commands are intended, approve a separate protocol emulator scope and provide the matching command-protocol revision. |
| Solis S6-EH3P(80-125)K10-NV-YD-H | Official Solis product page publishes the exact product family manual (current listed revision: EUR V1.2, 2026-11-06). The available register reference is explicitly a compiled engineering/community document and warns that data types, scales, signedness and write permissions can vary by firmware, country code, logger and EMS interface. Solis support case 1054433 routed the request to Pakistan service; no protocol table was supplied in that reply. | Hold production profile. The compiled map must not be treated as a Solis-issued protocol; no control-register writes. | Original Solis-issued Modbus protocol for the exact model, firmware, country code and logger/EMS interface; data types, signedness, word order, scaling, FCs, address convention and write permissions. |
| Generic three-phase analyzer | Existing generic specification is 60–280 VAC/DC auxiliary supply, 450 V / 5 A inputs, DI and 92×92 mm cutout. The KLEA-220P / POWYS 3121/3122 manual found in Drive has different auxiliary-supply and measurement specifications, so it is not a reliable match. | Hold production profile; do not borrow the KLEA/POWYS register map. | Clear nameplate photograph or manufacturer + exact model + firmware, terminal/measurement variant, and its matching vendor protocol/register table. |

## Verified public references

- KPM37 manufacturer product/support page: https://www.compere-power.com/helpdoc/2020/0611/827.html
- KPM37 manufacturer V4.4 manual: https://comperepower.com/wp-content/uploads/2025/07/KPM37-Three-Phase-Rail-Smart-Power-Meter-instruction-Manual-V4.4-2025.3.pdf
- KPM37 older manufacturer V2.1 manual: https://www.compere-power.com/uploads/soft/200110/1-200110162G4.pdf
- Third-party KPM37 V4.3 protocol copy (not accepted as vendor-authenticated evidence): https://www.scribd.com/document/1071993225/Kpm37-en-Modbus-Rtu-v4-3
- Voltronic Axpert VM IV Twin product page: https://voltronicpower.com/en-US/Product/Detail/Axpert-VM-IV-4K-6K-TWIN-PV-5600-8000
- Voltronic official VM IV Twin manual: https://voltronicpower.com/content/download/Manual/Axpert%20VM%20IV-4K6K-TWIN-Off-grid-manual-20220629.pdf
- Solis exact product page and manual downloads: https://www.solisinverters.com/pk/energy_storage_inverters38/S6-EH3P%2880-125%29K10-NV-YD-H_pk.html

## AOTAI protocol interpretation notes

The vendor-sent 1.5.8.1 PDF has an FC03 data block with a 16-bit register table. Its text includes model-specific scale differences, including current and MPPT power differences for ASP-500K/KTL and ASP-630K/KTL. Those values must not be generalized from the ASP-30–50KTLC-Plus email applicability statement. Until the high-power model applicability and firmware are confirmed, retain the document as evidence only. In particular, do not enable 0x29 or 0x31 writes on the 500/630KTL profile.

## SMA CORE1 status

SMA is no longer an outstanding profile family. The feature branch adds `sma-core1-stp50-40` as Unit ID 18 with 38 definitions from the official STP 50-40 / STP 50-JP-40 parameter list. Its stated applicability is firmware 3.11.02.R with country data set specification year < 2018. It is not a complete 549-entry catalogue and must not be generalized to STP 50-41 or other CORE1 variants. Physical commissioning remains unperformed.

## Exit criteria for each blocked family

1. Archive the exact vendor-issued source and record its revision/date/hash.
2. Record model suffix, firmware, logger/interface and country configuration covered by that source.
3. Transcribe every implemented register with address convention, FC, type, length, signedness, byte/word order, scale, unit, access and source page/table.
4. Keep control/write registers disabled unless the source explicitly documents the command sequence and operating prerequisites.
5. Add profile validation tests for address uniqueness, read spans, encoding/decoding, scale boundaries, signed values, energy rollover and all enabled control guards.
6. Run the repository's full checks on the self-hosted Mac runner for the exact commit; retain CI evidence. No physical commissioning is implied by simulator tests.

## Owner inputs needed to close the evidence queue

- KPM37: obtain the current V4.4-compatible protocol from Compere.
- AOTAI: ask Oscar/AOTAI to confirm 1.5.8.1 applicability to the exact ASP-500/630KTL model and firmware.
- Axpert: decide whether the required target is a Voltronic serial-command emulator or a proven Modbus implementation.
- Solis: obtain the official protocol from Pakistan service for the exact installed firmware/logger.
- Analyzer: provide the front nameplate photo (manufacturer, model, firmware) so the correct protocol can be identified.

Until these gates are met, the five entries remain explicitly blocked rather than being represented as completed.
