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

## RTU wire diagnostics

The RTU status API and live dialog expose serial-bus counters independently of per-profile Modbus request metrics:

- RX/TX bytes and pending bytes.
- Complete frames, valid frames, invalid CRCs, unknown Slave IDs and requests that produced no response.
- Responses transmitted, Modbus exception responses and serial write errors.
- Last received/transmitted timestamps and the last frame's Slave ID, function code, address, quantity, profile and outcome.
- USB serial adapter path, manufacturer, friendly name, VID/PID, serial number, PnP ID and location ID where the driver supplies them.

Use the counters to isolate a timeout without changing the live setup:

1. **RX bytes remain zero:** no data is reaching the simulator's selected COM port. Check the master's COM port/transmit, USB adapter identity and RS485 A/B/reference wiring.
2. **RX bytes increase but CRC errors increase:** electrical data is arriving but does not decode as valid Modbus RTU. Compare baud, parity, stop bits and signal quality at both ends.
3. **Valid frames increase and unknown Slave IDs increase:** the master is addressing an ID that is not active on this shared RTU bus.
4. **Replies increase:** the simulator is transmitting responses. A remaining master timeout points to the master's COM-port receive path, adapter direction or wiring.
5. **Modbus exceptions increase:** the request reached the correct responder but the function/address/quantity was rejected; inspect the last frame and the returned exception.

A new Solis RTU setup defaults to 9600 8N1 (parity None). Existing saved settings are preserved; opening the dialog or running diagnostics never rewrites them. Confirm the saved settings before making a deliberate configuration change.

## Read-plan preview and quantity limits

The preview is derived from each profile's served register blocks. It splits word-register reads by the effective device limit and does not combine separate address blocks across unmapped gaps.

- Generic holding/input register default: 125 words per request.
- A vendor profile's documented lower default remains in force where specified (for example, Huawei SUN2000's profile limit) unless the operator deliberately saves another value.
- Holding/input register quantity is constrained to 1–125.
- Coil and discrete-input areas retain their separate Modbus protocol limits; the word-register setting does not change those limits.

## Configuration export and restore

Export produces a versioned JSON configuration file for all TCP profiles and every configured RTU serial profile. Schema version 2 includes the serial port path, baud rate, parity, stop bits, maximum RTU read quantity and selected RTU Slave IDs. It is a configuration backup, not a copy of the SQLite database.

Restore behavior:

1. Only configured TCP profiles and RTU profiles with saved serial settings are applied. Unconfigured profiles are left unchanged.
2. The shared TCP bind address and port are never changed by import.
3. TCP and RTU Slave IDs, duplicate assignments, shared-bus line settings, serial paths and setting ranges are validated before writes begin. RTU IDs must be unique on each serial bus; profiles sharing an adapter must use the same baud rate, parity and stop bits.
4. Desired ON/OFF state is informational in the JSON file and is never imported. Each destination profile keeps its current TCP and RTU ON/OFF intent.
5. RTU settings are applied as one validated batch. Profiles that were running before the import are reopened with the imported settings; stopped profiles remain stopped. If the RTU batch or its restart fails, its previous in-memory settings and running profiles are restored.
6. TCP updates are applied sequentially. If a later TCP or RTU update fails, already-applied TCP profiles are rolled back to their previous settings where possible.
7. A restore that would require temporarily taking a Slave ID away from another profile is blocked before changes are made; reassign that profile first and retry.
8. Schema version 1 TCP-only backups remain supported. Importing one leaves all existing RTU settings unchanged.

The JSON backup does not contain passwords, credentials, communication history, runtime counters or a database snapshot. Full SQLite backups retain the complete persisted application state, including RTU desired ON/OFF settings.


## Live register export

The live monitor can export the current filtered register values as CSV, including register key/name, address, data type, engineering value, unit, raw words and sample timestamp. Cells that could be interpreted as spreadsheet formulas are prefixed to prevent formula execution when opened in spreadsheet software.

## Active Slave IDs on simulator cards

The runtime status response exposes two different ID collections:

- `unitIds`: the profile's saved/selected Slave IDs. These remain visible when the simulator is stopped.
- `activeUnitIds`: IDs currently attached to a running Modbus responder. This is non-empty only when the profile is configured, its saved desired state is ON, and its runtime state is `RUNNING`. Starting and stopping a profile updates this list with the runtime state.

The simulator card displays Active Slave IDs as compact badges. The primary EMS polling ID is marked `P`. A stopped profile displays `None active` and keeps its selected IDs visible separately; the UI must not present selected IDs as active while the server is stopped. When a profile has more than five active IDs, the card shows the first five and a `+N` indicator while retaining the complete list in the accessible label and card data attribute.

## Browser acceptance and UI polish

The production React build is checked with Chromium and Playwright using deterministic API fixtures. The browser suite does not require a physical meter, live Modbus endpoint, plant network or production database.

Acceptance covers:

- Active IDs are shown for a running device and remain empty for a configured-but-stopped device.
- Start adds the selected IDs to the active list; Stop clears them without deleting the selected IDs.
- Search by a secondary Slave ID finds the correct device card.
- Phone (390 px), tablet (768 px) and desktop (1440 px) layouts have no horizontal page/card overflow.
- No uncaught browser exceptions or console errors.
- The primary EMS ID is visually distinguishable, and large ID sets remain readable without expanding the card excessively.

Run after the frontend production build:

```sh
npm run test:e2e
```

The UI polish acceptance checklist is:

1. Keep the card hierarchy consistent: device identity and runtime state first, active IDs and endpoint next, communication health and actions last.
2. Keep active IDs visually distinct from selected IDs; never infer a live responder from saved ON intent alone.
3. Preserve compact, wrapping ID badges on narrow screens; use a count overflow indicator for unusually large assignments.
4. Keep all actions keyboard reachable with visible focus, accessible names and non-colour-only status indicators.
5. Avoid horizontal scrolling at phone/tablet breakpoints and keep dialogs within the viewport.
6. Validate loading, empty, stopped, running, error, conflict and busy states with browser tests.
7. Capture screenshots at 390 px, 768 px and 1440 px for visual review before release.
8. Do not change the configured Modbus bind address, port, selected Slave IDs or device power state as a side effect of UI-only work.
