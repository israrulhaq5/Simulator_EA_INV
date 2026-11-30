# Automatrix Simulator — Operations Center

## Runtime and power state

- Every simulator profile is initially unconfigured and OFF.
- A profile must be configured and explicitly started before it serves requests.
- Start persists the desired ON state in the simulator settings database; Stop clears that intent.
- Only configured profiles with saved ON intent are eligible for automatic service-restart recovery.
- Bulk Start skips unconfigured profiles. Bulk Stop clears the saved ON intent for selected profiles.
- Bulk actions run sequentially to avoid SQLite write contention and shared-listener races.

## Shared Modbus TCP endpoint

All enabled profiles share the configured TCP listener (normally port 502). Slave IDs route requests to individual profiles. Each profile can own multiple explicitly selected Unit IDs; duplicate assignments are rejected.

## Connection diagnostics

The dashboard exposes:

- TCP listener state, runtime uptime and last request.
- Per-Slave-ID request totals, read/write counts, successful/failed counts, last function code, address, quantity, response time and last exception.
- Recent communication records for a linked EMS device.
- A real connection test that invokes the linked EMS device's manual polling operation and reports decoded registers, batch count and elapsed time.

The in-memory request counters describe the current simulator process and reset when the service restarts. EMS communication logs are stored separately by the EMS monitoring subsystem. The actual Test connection action requires a linked EMS device with polling enabled and an active register profile.

## Read-plan preview and quantity limits

The preview is derived from each profile's served register blocks. It splits word-register reads by the effective device limit and does not combine separate address blocks across unmapped gaps.

- Generic holding/input register default: 125 words per request.
- A vendor profile's documented lower default remains in force where specified (for example, Huawei SUN2000's profile limit) unless the operator deliberately saves another value.
- Holding/input register quantity is constrained to 1–125.
- Coil and discrete-input areas retain their separate Modbus protocol limits; the word-register setting does not change those limits.

## Configuration export and restore

Export produces a versioned JSON configuration file for all profiles. It is a configuration backup, not a copy of the SQLite database.

Restore behavior:

1. Only profiles marked configured in the backup are applied.
2. The shared bind address and TCP port are not changed by import.
3. Slave IDs, duplicate assignments and setting ranges are checked before writes begin.
4. Device ON/OFF intent is never imported or changed.
5. Updates are applied sequentially. If an update fails, already-applied profiles are rolled back to their previous settings where possible.
6. A restore that would require temporarily taking a Slave ID away from another profile is blocked before changes are made; reassign that profile first and retry.

The JSON backup does not contain passwords, credentials, communication history, runtime counters or a database snapshot.

## Live register export

The live monitor can export the current filtered register values as CSV, including register key/name, address, data type, engineering value, unit, raw words and sample timestamp. Cells that could be interpreted as spreadsheet formulas are prefixed to prevent formula execution when opened in spreadsheet software.
