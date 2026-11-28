# Extended inverter profile manual audit

Six generic Modbus TCP inverter profiles are seeded after the existing Unit IDs 1–4. The extended profiles use Unit IDs **5–10** in this order: SOFAR, Growatt, Deye/Nitrox, FoxESS, GoodWe and ESINV.

## Manual coverage

| Profile | Source manual | Definitions | Holding (FC03) | Input (FC04) | Write functions |
|---|---|---:|---:|---:|---|
| SOFAR 110KTL | [SOFAR register workbook](https://docs.google.com/spreadsheets/d/1w7n2BHKOBV-zs1enzNzO2Y86zRo8TqDp/edit) | 1,906 imported / 1,907 typed named source rows | 1,906 | — | 0x10 (FC16) |
| Growatt MAX | [Modbus V1.13](https://drive.google.com/file/d/1f_PtEQhFqvni5wYkYIZCzhN4pRkqdGj6/view) | 595 | 286 | 309 | 0x06 + 0x10 |
| Deye / NITROX 50 kW | [Modbus V1.34](https://drive.google.com/file/d/10dOowgYYibYXr8Y5JM5qNniaxQfrzNv0/view) | 254 | 254 | — | 0x10 (FC16) |
| FoxESS R/V/H3Plus | [Modbus V1.07](https://drive.google.com/file/d/1vRWJOxO-eS5ZzC83ZqLg_u3XVCKCNLXb/view) | 559 | 559 | — | 0x06 + 0x10 |
| GoodWe Hybrid | [Modbus V1.3](https://drive.google.com/file/d/1XvQqYtvcPU0xyzXfZY4IDWuNGokdcBi4/view) | 156 | 156 | — | 0x10 (FC16) |
| ESINV-33000ID | [Modbus V3.4](https://drive.google.com/file/d/128BIZGVoqwRNozznQOHcGiPUErooRHch/view) | 768 | 437 | 331 | 0x06 + 0x10 |
| **Total** | | **4,238** | | | |

A dash means that the supplied manual does not define that register table for the profile. All six profiles support FC03 and FC16 (Modbus function 0x10) writes. FC04 is supported only by Growatt MAX and ESINV. FC06 single-register writes are supported only by Growatt MAX, FoxESS and ESINV; unsupported FC04/FC06 requests are rejected with Modbus exception 0x01 rather than returning synthetic zeroes or accepting a write.

## Register reconciliation and source caveats

- **SOFAR 110KTL:** The workbook has 1,954 named rows: 1,907 have a data type and 47 do not. Of the typed named rows, 1,902 have explicit access metadata; four Root_Password words have no access metadata and are represented as read-only zero placeholders. `Production_Code` at `0x0444` is typed `U16` but has no access mode, so it is excluded. A separate unnamed typed row at `0x102F` is also excluded because it has no field name. The resulting 1,906 definitions therefore reconcile without inventing access semantics.
- **SOFAR controls:** `0x0900` is the Remote Config bitfield (bit 0 enables active-power shedding; bit 1 enables remote on/off); `0x0901` is ActiveOutputLimit at 0.1%/count; `0x1104` is the direct remote switch command (0=off, 1=on). The simulator control mapping follows these distinct functions. Power limiting remains inactive until the Remote Config enable bits are written.
- **Growatt MAX:** The V1.13 PDF is a combined-family manual. This profile now contains only the MAX-applicable main FC03/FC04 tables: 595 definitions (286 holding, 309 input). SPA1–3K input registers 108–109, storage-only input registers 116–120 and 999, the 1000–1999 Storage Power/buck-boost blocks, the 2000–2124 SPA1–3K block, and the 3000–3124 holding / 3000–3249 input TL-X/TL-XH blocks are excluded. The manual's MAX-applicable input rows 112–115 are retained. Explicitly reserved/no-use rows and the SPH-only TrakerModel 2 register are excluded. PID PV1–PV8 leakage-current registers 126, 128, 130, 132, 134, 136, 138 and 140 use signed INT16 with a -10…+10 mA range at 0.1 mA/count; DCI_R/S/T use 0.1 mA/count; GFCI uses 1 mA/count; PID bus voltage uses 0.1 V/count; timing fields use 1 ms/count.
- **Deye / NITROX:** The 32-bit active/apparent-power values are kept as separate UINT16 low-word then high-word registers, matching the manual's address order. Heatsink and IGBT temperatures at 90–91 decode as `(raw × 0.1) − 100 °C`. Tripping-time registers 308–319 use 10 ms/count. Debug block 120–149 is not exposed because the manual does not define per-word types or meanings.
- **FoxESS:** Manual addresses are one-based; the map stores PDU offsets (manual address minus one). Numeric multipliers are represented in `scaleFactor`, not embedded in the unit label. The manual prints String 1/2/9 current units as `0 01A`, which is ambiguous; those three registers are disabled until FoxESS confirms the scale. Model 701 length is set to 153 from the next model start at 40226; the manual's printed length 31 conflicts with that contiguous block. Three overlapping Act Pt U32 / Dept Ref fields remain disabled. The SunSpec model chain and end marker are retained.
- **GoodWe:** The 0x0200 serial-number block (8 words) and 0x0210 model-name block (5 words) are represented as ASCII strings. Meter connection status registers 0x059D and 0x059E are included as read-only UINT16 values. Multiword values use the manual's high-word-first order.
- **ESINV-33000ID:** The map contains 331 input and 437 holding definitions. SOC/SOH at 34200, 34201, 34216 and 34217 use a 0.001 ratio; the simulator supplies fractional values (0.785 for 78.5%). Register 34203 is labeled Current but the manual prints `0.1V`; its `10 raw = 1A` conversion is consistent with 0.1 A/count, so the unit is normalized to A. Register 43077 is an enumeration, not a seconds value. Register 43074 uses 100 W/count for the ESINV-33000ID/S6/RHI 3–6 kW variants; the RHI-1P/3P 5–10 kW family is a separate 1 W/count variant and must use a separate profile.

## Byte order and word order

- All catalogued definitions declare **BIG_ENDIAN** byte order and word order.
- SOFAR, GoodWe and ESINV manuals specify high-byte-first / high-word-first ordering for their multiword values.
- Growatt's 16-bit words are high-byte-first; fields explicitly split into low/high words remain separate definitions.
- Deye is high-byte-first within each register. Its low-word/high-word pairs are modeled separately with the low word at the lower address.
- FoxESS uses SunSpec register types and big-endian word order by SunSpec convention. The V1.07 manual does not explicitly spell out the multiword word-order sentence; physical readback should be part of the first FoxESS bench test.

## Runtime and verification

- Unit IDs 5–10 route independently; existing Unit IDs 1–4 are unchanged.
- The TCP integration test opens real loopback TCP sockets and verifies FC03 holding reads, FC04 input reads where defined, FC06 single-register writes where defined, FC16 (0x10) writes and readback, enable-gated power limiting, remote-stop writes, rejection of unsupported FC04/FC06 requests, and rejection of an unknown Unit ID.
- Register-audit tests verify the corrected manual counts and partitions, family-specific exclusions, signed PID-current encoding, data types, byte/word order, scaling, offsets, explicit exclusions and SOC/SOH engineering conversion.
- Built-in profile version is 3 so existing version-2 seeds are upgraded with the corrected map and protocol capabilities.
- CI is defined in `.github/workflows/backend-ci.yml` and runs on a self-hosted macOS ARM64 runner with Node 22, `npm ci` and `npm run check`.

**Important:** TCP integration tests exercise the simulator's Modbus TCP server, not physical inverter hardware. Physical-device bench validation is still required before enabling the three ambiguous FoxESS current registers or commissioning a real inverter.
