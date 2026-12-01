# Haiwell → HMI Edge mapping (read-only)

## Existing source tags

The PV-DG project screens and scripts reference the groups GRID, GEN1, and GEN2. Each group contains V12/V23/V31, A1/A2/A3, P1/P2/P3/PT, Q1/Q2/Q3/QT, PF1/PF2/PF3/PFT, E_IMP/E_EXP, HZ, and _commStatus.

The existing TotalLoadCalculation script reads GRID.PT, GEN1.PT, GEN2.PT, INV1.P, and INV2.P. It sets TOTAL_GEN = GEN1.PT + GEN2.PT, TOTAL_SOLAR = INV1.P + INV2.P, and TOTAL_LOAD = GRID.PT + TOTAL_GEN. This formula excludes solar from TOTAL_LOAD; the transport mirrors it without changing native HMI logic.

## Edge metrics

| Edge metric | Haiwell source | Unit |
|---|---|---|
| voltage | Average of GRID.V12/V23/V31 | V, line-to-line |
| current | Average of GRID.A1/A2/A3 | A |
| frequency | GRID.HZ | Hz |
| power_factor | GRID.PFT | PF |
| grid_power | GRID.PT | kW |
| generator_power | GEN1.PT + GEN2.PT | kW |
| solar_power | INV1.P + INV2.P | kW |
| load_power | GRID.PT + GEN1.PT + GEN2.PT | kW |
| energy_import/export | GRID.E_IMP/E_EXP | kWh |

Phase and source-specific metrics are also stored for trend/history.

## Production transport

- HMI Push endpoint: http://192.168.100.189:8081/api/ingest.
- Read-only dashboard: http://192.168.100.189:8082/.
- HMI client/source IP: 192.168.100.139.
- Admin remains local to Windows PC at 127.0.0.1:18080.
- Production acquisition is HMI Push. The Modbus register map in HMI Edge is only an illustrative bench map and must not be used for a real meter without verified manufacturer documentation.

## Safety / validation

- The transport script passes values through as read by Haiwell; it applies no second scale factor.
- Confirm actual engineering units on the live HMI before setting HMI_MAPPING_CONFIRMED=true. The EM500 replacement plan specifies V12/V23/V31 in V, A1/A2/A3 in A, PT in kW, PFT in PF, HZ in Hz, and E_IMP/E_EXP in kWh; do not assume those units for another meter map.
- Grid V12/V23/V31 are line-to-line voltages, not phase-to-neutral.
- _commStatus is used to mark partial samples. Offline groups are not silently replaced with zero.
- No reset, write, control, or Modbus command registers are included.
- The token is a private secret. Configure it only in the native HMI environment and never commit it to this repository.
- HMI_MAPPING_CONFIRMED=false remains the safe default until tag values and units are verified.
