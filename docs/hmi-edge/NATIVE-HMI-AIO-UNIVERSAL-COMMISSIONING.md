# Native HMI AIO — Universal Device Commissioning Architecture

**Status:** Architecture decision record and engineering plan; not yet implemented in the native HMI project.  
**Date:** 2026-12-03  
**Native project:** HMI AIO.hwdev (owner-managed locally)  
**Companion repository:** israrulhaq5/Simulator_EA_INV, branch orange-pi/sqlite  
**Scope boundary:** This document records native Haiwell commissioning/control architecture. It does not authorize edits to the native .hwdev/.hwrun files from the HMI Edge coding lane.

## 1. Decisions now locked

1. **Generic device slots, not role-bound devices.** The native project will contain pre-engineered generic device slots named D1, D2, D3, and onward up to an engineering-validated internal capacity. A slot has no permanent Grid/Generator/Inverter role.
2. **Role assignment belongs to commissioning.** The commissioning UI on the Raspberry Pi selects the logical role and instance for each configured device. The HMI scripts consume the accepted role map.
3. **The customer must not be shown the HMI's engineering slot ceiling.** The UI presents an Add source workflow and only usable choices. Internal capacity is an implementation constraint, not a customer-facing device limit.
4. **Role-dependent profile selection.** Grid and Generator roles offer meter profiles. Inverter roles offer inverter manufacturer/model profiles.
5. **Communication and register profile are separate.** A communication endpoint/bus configuration is distinct from the selected meter/inverter register map and control strategy.
6. **HMI tag references are static.** Do not use dynamic HMI tag expressions such as $D[i].P. Use explicit static D1, D2, ... adapters that expose a common normalized JavaScript object to shared algorithms. Loops may iterate ordinary JavaScript objects/arrays after the static tag reads have been adapted.
7. **Model-specific control is mandatory.** External-control enable flags, multi-register write sequences, scaling, byte/word order, readback, and fault/status decoding belong to the selected model profile. No generic inverter write sequence may be assumed safe for every model.
8. **Current HMI-to-Pi transport remains AJAX.** HMI as a Modbus slave over Ethernet/RS485 is future roadmap only and is not part of the current implementation.
9. **Failsafe target is zero.** The inverter failsafe action must write the model-correct zero-power command through Modbus. The requested periodic interval is 10 minutes. Activation condition, arbitration with normal control, and recovery behaviour remain open decisions; the zero write must not run unconditionally while normal production is requested.
10. **Commissioning configuration is intended to persist in HMI retentive memory.** The Pi UI stages and validates the user's configuration; the HMI must accept, validate, commit and read back the active configuration before the site is marked commissioned. The exact retentive variable mechanism and power-cycle behaviour still require a native test.

## 2. Customer commissioning workflow

The user-facing workflow is:

1. Select Add source.
2. Select role: Grid, Generator, or Inverter.
3. Select instance/name where multiple sources of the same role exist, e.g. Generator 1, Generator 2, Inverter 1, Inverter 2.
4. For Grid/Generator, select a supported meter manufacturer/model profile.
5. For Inverter, select a supported inverter manufacturer/model profile.
6. Select transport: Ethernet, COM2, or COM3, subject to the actual HMI hardware.
7. Enter endpoint/bus communication settings.
8. Review profile-provided register mapping, byte/word order, scaling and units; expose advanced overrides only where explicitly supported.
9. Enter commissioned rating and role-specific setpoints.
10. Configure inverter control enable, ramp, zero/failsafe and write-sequence options where supported by the selected profile.
11. Run communication test, register-read validation, data-quality validation and (for control profiles) a separately authorized non-production control-path test.
12. Save/apply. HMI validates the configuration, commits it to retentive memory, reads it back, and returns an acknowledgement/revision to the Pi UI.

Do not present unsupported device models or communication combinations as selectable options.

## 3. Device and bus data model

### 3.1 Generic slot record

Each pre-engineered slot needs a static adapter and a configurable record containing at least:

- slot_id: D1, D2, ...
- enabled / commissioned state
- logical role: GRID, GENERATOR, INVERTER
- role instance: e.g. 1, 2, 3
- selected model_profile_id and profile version
- transport_id / bus_id
- device station or Unit ID
- endpoint or serial-bus reference
- communication timeout, retry and poll policy
- register-map version, data types, signedness, scale, units, byte order and word order
- last successful read, current quality, last error and reconnect state
- role-specific rating and setpoints
- control permissions and control-profile reference, where applicable

### 3.2 Ethernet device settings

The commissioning form should support only settings accepted by the selected driver/profile, normally:

- target IP address
- TCP port
- Modbus Unit/Station ID
- protocol/transport mode
- timeout, retry and polling policy

The exact runtime mutability of each field must be proven on the target HMI before it is advertised as an editable runtime setting.

### 3.3 RS485 bus settings versus device settings

COM2 and COM3 are physical buses, not independent serial channels for every logical device. Serial framing belongs to the bus:

- physical port: COM2 or COM3
- baud rate
- data bits
- parity
- stop bits
- RTU/ASCII mode where supported
- bus timeout, retry, inter-request gap and serialized polling policy

Each device on that bus has its own Modbus slave ID and model/register profile. Devices sharing one physical RS485 bus must use compatible framing. A single bus cannot simultaneously run different baud/parity settings for different slaves. Slave IDs must be unique on the same bus. Bus capacity, wiring, termination, biasing and poll budget must be commissioned and validated.

### 3.4 Model profile

A model profile must define:

- manufacturer, exact model and firmware variants where relevant
- register addresses and function codes
- block boundaries and maximum read/write lengths
- data types, signedness, scale, units
- byte order and word order
- validity/quality rules and sentinel values
- electrical measurements and energy counters
- alarm, warning, status and fault-code decoding
- control enable requirements
- active-power command encoding and limits
- single or multi-register write sequence
- readback/acknowledgement requirements
- failsafe zero command and supported recovery procedure

A user may select a tested profile. Manual overrides must be explicit, validated and recorded as a site-specific profile revision; do not silently modify a factory profile.

## 4. Static HMI adapter pattern

Dynamic tag indexing is not supported by the current design assumption. The native HMI project will bind each static slot explicitly, for example D1 adapter reads only D1's pre-created tags, D2 adapter reads only D2's pre-created tags, and so on.

Each adapter returns the same normalized shape to the shared engine, such as:

- slot identity and enabled state
- communication health and timestamp
- normalized measurement keys with value, unit, quality and source timestamp
- alarm/status/fault fields
- control capability and command/readback state

Shared calculations then iterate normalized JavaScript objects, not dynamically generated HMI tag names. The implementation must stay within the verified Haiwell ES3/runtime language profile. Adapter tests must prove that a missing tag, invalid number, stale value or failed callback never becomes a fabricated zero.

The existing bench-confirmed Device.ModbusReadBatch usage is useful for read blocks on already configured device names. It does not, by itself, prove that the underlying device driver's IP/port/serial settings can be changed at runtime.

## 5. Haiwell documentation audit

Official Haiwell D-Series SmartLink HMI documentation was reviewed as a reference:

- The Add Device workflow documents Ethernet (TCP/IP) and Serial (COM) interfaces.
- The Ethernet device properties dialog shows Protocol, Address, Port and Device station number, plus timeout, retry, communication-detect and reconnection settings.
- The manual says serial communication failures should be checked against COM port, station number, communication type, baud rate and data format configured in the engineering project.
- The manual documents COM2 RS485 and COM3 RS485 on applicable D-Series models. Exact port availability depends on the HMI model.
- The manual states the default high/low byte order is CD AB and that byte order is adjusted in engineering configuration.
- The Device Manager section describes local/cloud device management and project download; it does not document a JavaScript runtime API for creating devices or mutating active driver connection properties.
- Haiwell product material describes secondary configuration and flexible variable invocation. This does not explicitly establish runtime mutation of the HMI communication driver's endpoint or serial framing.

References:
- Official D-Series SmartLink HMI manual: https://cdnda.static.haiwell.com/daruanjianen/User%27s%20Manual%20of%20Haiwell%20D%20Series%20Smartlink%20HMI.pdf — project device setup pp. 62–64; device manager/project download pp. 65–68; serial communication and byte-order troubleshooting pp. 87–88; port definitions in the interface section.
- Haiwell Cloud SCADA capabilities: https://haiwell.com/products/SCADA-en.html
- Haiwell FAQ on PLC communication-port baud/data format: https://en.haiwell.com/faq/553.html (PLC port configuration, not proof of HMI runtime-driver reconfiguration).

**Documentation conclusion:** engineering-time device configuration is documented. Runtime mutation of the active HMI driver configuration through JavaScript is not established by the reviewed public documentation. This is an experiment, not a confirmed capability. The reviewed PDF is the D-Series SmartLink HMI manual; it must not be treated as proof for a different HMI product family or firmware build. The project baseline identifies Haiwell Cloud SCADA 3.51.0.15, but the exact physical HMI model and runtime firmware still need confirmation.

The owner-shared variable names (_commBaudRate, _commDatabit, _commParityCheck, _commStopbit, _commPort, _commAddress, _commType, _commIP1..4, _commModify, _commOperation, _commStatus) are recorded as candidate runtime-configuration controls. Their owner, address space, semantics, valid values and effect on the HMI driver are not yet verified. Read/write metadata alone does not prove that a tag changes the HMI's active driver object.

## 6. P0 experiment: runtime communication reconfiguration

Run only on a spare preconfigured device slot and an isolated simulator/bench target. Do not change a live meter, inverter, production bus, production IP or control command.

1. Record the exact HMI model, firmware, Cloud SCADA runtime version, project revision and initial driver properties.
2. Create a known-good spare Modbus TCP test endpoint and a separate serial test endpoint if available.
3. Prove baseline read and record the active endpoint, station ID, last-success timestamp and communication status.
4. Test one setting at a time: IP, TCP port, Unit/Station ID, COM selection, baud rate, data bits, parity, stop bits, protocol and communication enable/disable.
5. Identify the exact write sequence and meaning of candidate _comm* / SOLAR_comm* variables from the installed help/project and controlled observation.
6. After each write, verify whether the active HMI driver reconnects and reads from the new endpoint without project download, runtime restart or power cycle.
7. Verify readback, failure status, timeout, rollback to the previous valid endpoint and behaviour after HMI power cycle.
8. Repeat on COM2 and COM3 separately. Confirm that changing bus framing affects every device sharing that physical bus.
9. Record a parameter-by-parameter result: PASS at runtime, PASS only after reconnect/restart, engineering-only, unsupported, or not tested.

**Pass criteria:** the new endpoint is demonstrably used; old endpoint is no longer polled; the correct slave responds; no stale value is presented as fresh; configuration survives the required persistence boundary; and the HMI returns a verifiable acknowledgement.

If runtime reconfiguration fails, fallback is to pre-engineer a finite set of generic device drivers/transport variants in the project and map user selections only to compatible preconfigured drivers. Do not pretend that runtime-created Haiwell devices are supported.

## 7. Pi-to-HMI configuration delivery

The current proven integration direction is HMI-originated AJAX to the Pi/Edge endpoint. A Pi web form cannot be assumed to write directly into HMI memory until a supported reverse channel is proven.

Preferred experiment/design candidate:

1. Pi commissioning UI writes a staged desired configuration to the Pi API.
2. HMI periodically requests the pending configuration using an outbound AJAX request.
3. HMI validates schema, profile version, transport compatibility, ranges and safety gates.
4. HMI applies the configuration, writes the retentive active copy, reads it back and reports revision/checksum/status to Pi.
5. Pi displays the HMI acknowledgement and marks the configuration commissioned only after readback succeeds.

This polling/acknowledgement pattern is a proposed architecture, not a verified Haiwell feature. Confirm Common.Ajax GET support, payload size, polling cadence and HMI retentive storage before locking it. Never mark a Pi-side draft as active before HMI acknowledgement.

## 8. Power and control engines

### 8.1 Primary-source detection

A Grid/Generator source is eligible for on-load status only when its measurement is valid, fresh and above a commissioned active-power threshold. The requested kw > 0 rule needs a deadband/hysteresis and sign convention before implementation. Stale, invalid or communication-failed readings must not be treated as zero or as a healthy source.

### 8.2 Dynamic Total Low Limit

TLL is the sum of low-limit contributions from all valid, fresh, enabled primary sources that are confirmed on-load. Grid and multiple synchronized generators may contribute simultaneously. The source-specific contribution formula and import/export sign convention must be finalized.

### 8.3 Dynamic solar available capacity

Available solar capacity is derived from commissioned, enabled and healthy inverters. A disconnected inverter is excluded only after its configured communication-loss delay. Re-entry after recovery should require valid fresh readings and a defined recovery-stability rule. The delay and recovery rule remain commissioning parameters to finalize.

### 8.4 Inverter control

Each inverter has an enable toggle. OFF means the model-specific power command is zero. ON means the shared power-management engine's scaled/ramped command is sent. The selected profile controls enable registers, multi-register write ordering, command scaling, limits and readback. A write failure must not be displayed as a successful command.

### 8.5 Failsafe zero

The confirmed target is a zero-power Modbus command with a requested 10-minute periodic interval. The following remain open:
- whether the periodic zero write is active only while an inverter is disabled/in failsafe, or under another explicitly defined condition
- how the zero write arbitrates against the normal non-zero power command
- whether the inverter requires an external-control enable sequence before accepting zero
- whether zero must be written as a simultaneous register group
- how command acceptance/readback is proven
- how normal control resumes after a failsafe state

A 10-minute write from the HMI cannot guarantee zero if HMI power is lost, the communication path is broken, or the inverter does not accept the command. Any required autonomous zero-on-watchdog behaviour must be implemented/verified in the inverter itself or an independent safety layer. Do not claim the periodic HMI write is an independent hardware failsafe.

### 8.6 Phase mode

The commissioning profile will support Average or Minimum phase-load mode where the selected site requires it. In export mode, the owner requested maximum-phase selection to prevent any phase exceeding the configured export limit. The exact signed-power formula, phase selection, invalid-phase handling and transition hysteresis remain to finalize.

## 9. Measurements, alarms and communications history

Required meter telemetry includes Grid/Generator phase voltages, currents, active/reactive/apparent power, power factor, frequency and supported energy counters.

Required inverter telemetry includes model-supported status code, alarm/fault code, AC voltage/current/power/frequency/PF, DC/string or MPPT voltage/current, temperature and inverter energy counters. Exact metric availability and scaling are profile-specific.

For each device, record:
- last successful read timestamp
- first failed read timestamp / outage start
- last error and consecutive failure count
- last good value timestamp and stale age
- communication recovery timestamp
- controller boot/session identifier and boot time
- device status/alarm/fault transitions

This supports distinguishing device communication loss from controller restart when evidence is available. If controller power-off time cannot be observed directly, report the last-seen/next-seen interval rather than inventing an exact outage cause.

## 10. Retentive configuration and safe apply

Before a configuration is treated as commissioned, implement and test:
- schema and profile version
- revision number and checksum
- staged versus active configuration
- validation of unique role instances, bus IDs and slave IDs
- range checks for IP, port, serial framing, ratings and setpoints
- last-known-good configuration
- atomic commit marker or equivalent interrupted-write protection
- read-after-write verification
- startup validation before any power-control output is enabled
- power-cycle and project-download retention tests
- authorized commissioning/apply action and audit trail

Do not assume all internal variables are retentive by default. Verify the exact Haiwell power-off protection/retentive-memory behaviour on the target model/runtime.

## 11. HMI Edge and future protocol boundaries

- HMI Edge remains a separate read-only historian/dashboard companion; do not merge its SQLite database with native HMI memory or the simulator database.
- The native HMI remains the Modbus acquisition/control execution point in the current design unless the owner explicitly approves a future architecture change.
- HMI-as-Modbus-slave over Ethernet/Modbus TCP or RS485/Modbus RTU is future roadmap only. Do not implement now.
- Keep all device and role data transport-neutral so a future protocol adapter can be added without rewriting power calculations.

## 12. Needs finalization — do not assume

1. Exact HMI product model, firmware, Cloud SCADA runtime build and actual physical port list.
2. Runtime mutability of each communication parameter and the exact semantics of candidate _comm* / SOLAR_comm* variables.
3. Whether changing a driver parameter requires a reconnect, device disable/enable, script restart, runtime restart, HMI power cycle or engineering download.
4. Whether Pi-to-HMI configuration delivery will use HMI polling over outbound AJAX, a supported HMI endpoint, or another documented mechanism.
5. Exact retentive-memory variables, capacity, write endurance, atomicity and power-cycle/project-download retention.
6. Internal pre-engineered slot count after HMI RAM/CPU/driver/polling/scan-time tests. Do not expose this number in the customer UI.
7. Complete supported meter and inverter model catalogue, firmware variants and validated register/control profiles.
8. Bus sharing limits, device count per COM port, duplicate-ID handling, termination/biasing, cable topology and polling budget.
9. Primary-source on-load threshold, deadband, hysteresis, active-power sign convention and stale-data policy.
10. Grid Zero Export / Limited Export / Max Export setpoint meaning, sign convention and exact control formula.
11. Generator minimum loading setpoint and contribution to TLL when multiple generators synchronize.
12. Inverter exclusion delay after communication loss and recovery-stability delay before capacity is restored.
13. Average/Minimum phase mode formulas and maximum-phase export-limit behaviour.
14. Per-inverter external-control enable sequence, multi-register write grouping/order, ramp scale, command acceptance and readback.
15. 10-minute zero failsafe activation condition, arbitration/priority, inverter watchdog behaviour and recovery.
16. Alarm thresholds, fault-code catalogue, controller power-off detection limits and outage classification.
17. Configuration user permissions, site identity, commissioning audit log and rollback policy.
18. HMI Edge metric names, units, quality codes and historian sampling cadence for the new universal device model.
19. Confirm where the commissioning UI will run: a dedicated Raspberry Pi or the existing Windows HMI Edge host. Keep this separate from the native HMI runtime and record the final LAN topology.

## 13. Acceptance gates before production control

- Runtime communication-parameter experiment passes on isolated endpoints or a documented engineering-only fallback is selected.
- Retentive configuration survives required power-cycle and download tests.
- Pi/HMI configuration exchange is acknowledged and read-back verified.
- Each selected meter/inverter profile passes register decoding, scale, byte/word-order and quality tests.
- Communication timeout, stale-value, callback overlap and recovery tests pass.
- Primary-source, TLL, solar capacity and phase-mode calculations pass deterministic test cases.
- Inverter zero, enable, multi-register, ramp, readback and failsafe tests pass on an isolated bench under the selected model profile.
- Safety review confirms no uncontrolled inverter command can be emitted by incomplete or invalid commissioning data.
- Only after owner approval may the system be commissioned at a live site.

**Current state:** architecture decisions recorded; runtime driver mutation, exact HMI model, retentive storage and Pi-to-HMI configuration exchange remain unverified. No native HMI project, Windows service, production token, SQLite database, simulator listener or live inverter control was changed by this documentation work.
