# Modbus RTU / RS485 simulator

Each of the 32 existing profiles can be started on TCP, RTU, or both. The RTU instance is independent: it has its own register state, configured and enabled flags, serial Slave IDs and request counters. It snapshots the current profile simulation inputs when started, while the serial read quantity is independently configurable (default 125 words).

## Setup on Windows, macOS or Linux

1. Plug an isolated USB-to-RS485 adapter into the simulator PC and install its driver if the operating system requires one.
2. Connect RS485 A/B and reference ground as required by the adapter and test master. Use termination only at the bus ends. The adapter must support automatic transmit-direction switching and not echo its own transmissions.
3. In each device card open RTU setup / live, scan ports and choose the detected adapter. Typical paths are `COM3` on Windows, `/dev/cu.usbserial-*` on macOS, and `/dev/ttyUSB0` or `/dev/ttyACM0` on Linux. On Linux, grant the service account serial-device permissions (commonly the `dialout` group) and reconnect after changing group membership.
4. Select the same baud rate, parity and stop bits used by the master (default 9600, even, 1 stop bit; 8 data bits). Set unique Slave IDs 1–247.
5. Save the RTU setup, then explicitly Start RTU. TCP can be left stopped, or started independently.
6. Use an external Modbus RTU master to poll the profile's documented registers. The simulator is a responding slave, not a periodic unsolicited transmitter.

Multiple profiles may share one adapter if their line settings match and IDs do not overlap. Separate adapters have independent address spaces. The same ID can be used on TCP and RTU because they are separate transports. Closing the last RTU profile closes its COM port. Serial settings and ON/OFF intent persist in a separate SQLite collection. An absent or disconnected adapter is shown as an RTU error; TCP is not stopped. Reconnect and explicitly retry Start RTU.

FC01/02/03/04/05/06/15/16 and MEI device identification (FC43/MEI 0x0E) use the existing profile vector and its access rules. Unsupported coils or registers return the profile's Modbus exception. Unsupported functions return exception 01. The configurable FC03/04 maximum defaults to 125 words; set a lower value to emulate a particular device's documented limit. Bad CRC, unknown IDs and broadcast requests receive no response. Broadcast writes are deliberately disabled. Versioned JSON configuration export/restore schema v2 includes configured RTU serial settings (COM/device path, baud rate, parity, stop bits, maximum read quantity and selected Slave IDs) while preserving each destination profile's current ON/OFF intent. Schema-v1 TCP-only backups remain supported and leave RTU settings unchanged. Full SQLite backups remain the complete persisted-state backup.

## Acceptance

Automated tests cover CRC, exception codes, quantity limits, shared serial bus routing, partial chunks, duplicate IDs, restart intent and missing adapters with an injected serial port. Physical acceptance requires a real USB/RS485 adapter and a second independent master, including reads/writes, baud/parity matching, TCP-only, RTU-only, concurrent modes and unplug/replug recovery. No physical hardware acceptance is implied by a passing software CI.
