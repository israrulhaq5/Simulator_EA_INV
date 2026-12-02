# LEGACY REFERENCE ONLY — PV-DG Haiwell → HMI Edge mapping

> **Important:** This document records the old PV-DG project's native tag model. It is retained for historical audit only. Do not use this mapping in the blank HMI AIO project, do not paste its adapter into HMI AIO, and do not create legacy tags to satisfy it. The active HMI AIO contract is [HMI-AIO-EDGE-CONTRACT.md](HMI-AIO-EDGE-CONTRACT.md).

## Source of truth

This mapping was reconciled against the native PV-DG project exports in
[PV-DG-Haiwell-HMI-only](https://github.com/israrulhaq5/PV-DG-Haiwell-HMI-only):

- `Scripts/Operation/Selection.hwExport`
- `Scripts/Configuration/SourceConfiguration.hwExport`
- `Scripts/Operation/TotalLoadCalculation.hwExport`
- `Scripts/Operation/Inv_Mov.hwExport`
- Internal tag exports for `CONFIG`, `GRID`, `GEN`, and `INV_DATA`
- External tag exports for `Wapda`, `Gen`, and `INV1` through `INV6`

The old template's `GEN1`, `GEN2`, `$INV1.P`, and `$INV2.P` assumptions did not match the native variable groups and are removed.

## Actual native groups

| Group | Kind | Use |
|---|---|---|
| `CONFIG` | Internal HMI variables | `ANALYZER`, `GRID_STS`, `GEN1_STS`, `INV1_STS` … `INV6_STS` |
| `Wapda` | External device variables | First EM500 source and `TARIFF_STATUS` |
| `Gen` | External device variables | Second EM500 source in two-analyzer mode |
| `GRID` | Internal HMI variables | Routed grid-meter values |
| `GEN` | Internal HMI variables | Routed generator-meter values |
| `INV1` … `INV6` | External device variables | Per-inverter communication status and raw source |
| `INV_DATA` | Internal HMI variables | Converted inverter values and `INVx_Data_Valid` flags |

### Analyzer routing

The native `Selection` task defines two modes:

- `CONFIG.ANALYZER == 1`: one analyzer. `Wapda._commStatus` is the source status; `Wapda.TARIFF_STATUS == 0` selects `GRID`, and `TARIFF_STATUS == 1` selects `GEN`. The inactive internal group is cleared to zero, so the Edge script sends only the selected source and never presents the inactive side as a measured zero.
- `CONFIG.ANALYZER != 1`: two analyzers. `Wapda._commStatus` gates `GRID`; `Gen._commStatus` gates `GEN`. The source enable flags are `CONFIG.GRID_STS` and `CONFIG.GEN1_STS`.

The Edge script reads engineering values from the internal `GRID` and `GEN` groups. It does not reapply the raw EM500 scale factors from the native `Selection` script.

### Meter fields

The internal `GRID` and `GEN` CSV exports define:

- Voltage: `V12`, `V23`, `V31` (line-to-line V)
- Current: `A1`, `A2`, `A3` (A)
- Active power: `P1`, `P2`, `P3`, `PT` (kW)
- Reactive power: `Q1`, `Q2`, `Q3`, `QT` (kvar)
- Power factor: `PF1`, `PF2`, `PF3`, `PFT`
- Frequency: `HZ` (Hz)
- Energy counters: `Grid_IMP`, `Grid_EXP` are assigned by the separate `Energy64Bit` task, not by `Selection`.

Voltage/current/power/PF/frequency are native internal engineering values after the `Selection` task's EM500 conversion. Edge does not scale them again. The energy counters have a separate unresolved defect: `Energy64Bit` currently writes both export counters as zero, and in one-analyzer tariff mode it does not route the Wapda energy counter into `GEN`. The 64-bit scale/word order also requires validation.

## Six-inverter handling

The native `TotalLoadCalculation` sums `INV_DATA.INV1_P` through `INV_DATA.INV6_P` for solar power. `Inv_Mov` copies each converted inverter into `INV_DATA` and sets `INVx_Data_Valid`.

The current `Inv_Mov` source labels its per-inverter scale arrays **initial provisional scales** and says to confirm each inverter brand/model's exact factors. Therefore:

- `INVERTER_MAPPING_CONFIRMED=false` remains the default.
- Individual inverter metrics and combined `solar_power` are withheld until the inverter conversion profiles are verified.
- Each enabled inverter must also have an online external group and `INV_DATA.INVx_Data_Valid == 1`.
- If an enabled inverter is offline or invalid, the sample is marked `partial` and the combined solar/load totals are omitted rather than treating the missing inverter as zero.
- If no inverter is enabled, `solar_power=0` is an explicit configuration result, not a substitute for an offline device.

### Energy-counter gate

- `ENERGY_MAPPING_CONFIRMED=false` remains the default.
- Edge withholds `energy_import`, `energy_export`, `gen_energy_import` and `gen_energy_export` until the native `Energy64Bit` routing, export counters, 64-bit word order and engineering scale are corrected and verified in both analyzer modes.
- Do not set the gate true while `Grid_EXP` is hard-coded to zero or while the one-analyzer GEN energy route is unverified.

## Edge metric mapping

| Edge metric | Haiwell source | Unit / rule |
|---|---|---|
| `grid_power` | `GRID.PT` | kW |
| `generator_power` | `GEN.PT` | kW |
| `voltage` / `current` | Average of selected `V12/V23/V31` and `A1/A2/A3` | V / A |
| `power_factor` / `frequency` | Selected meter `PFT` / `HZ` | PF / Hz |
| `energy_import` / `energy_export` | `GRID.Grid_IMP` / `GRID.Grid_EXP` | kWh; gated by `ENERGY_MAPPING_CONFIRMED` |
| `gen_energy_import` / `gen_energy_export` | `GEN.Grid_IMP` / `GEN.Grid_EXP` | kWh; gated by `ENERGY_MAPPING_CONFIRMED` |
| `inverterN_power` | `INV_DATA.INVN_P` | kW; gated by valid conversion |
| `inverterN_daily_energy` | `INV_DATA.INVN_DY` | kWh; gated by valid conversion |
| `inverterN_total_energy` | `INV_DATA.INVN_TY` | kWh; gated by valid conversion |
| `solar_power` | Sum of enabled `INV_DATA.INVN_P` values | kW; only when every enabled inverter is confirmed and valid |
| `load_power` | Selected `GRID.PT + GEN.PT + solar` | kW; only when all configured sources are valid |

Phase-specific and source-specific voltage/current/power/reactive-power/PF/frequency metrics are also stored for trend/history.

## Production transport

- HMI Push endpoint: http://192.168.100.189:8081/api/ingest.
- Read-only dashboard: http://192.168.100.189:8082/.
- HMI client/source IP: 192.168.100.139.
- Admin remains local to Windows PC at 127.0.0.1:18080.
- Production acquisition is HMI Push. The Modbus register map in HMI Edge is only an illustrative bench map and must not be used for real equipment without verified manufacturer documentation.

## Safety / validation

- The transport is read-only. It sends no Modbus writes, inverter control commands, or HMI variable writes.
- `HMI_MAPPING_CONFIRMED=false` remains the global safe default until live meter values and units are verified.
- `INVERTER_MAPPING_CONFIRMED=false` remains the separate inverter gate until each inverter's actual brand/model and scale factors are confirmed.
- `ENERGY_MAPPING_CONFIRMED=false` remains the separate meter-energy gate until native Energy64Bit routing, export counters, word order and scale are verified.
- `Wapda._commStatus`, `Gen._commStatus`, and `INVx._commStatus` gate source availability. Offline or invalid configured sources are never silently replaced with zero.
- The HMI token is a private secret. Configure it only in the native HMI environment and never commit it to this repository.
- The script retains the `Common.Ajax(options)` transport and the existing 5-second schedule; confirm callback behavior on the installed Haiwell firmware before production enablement.
