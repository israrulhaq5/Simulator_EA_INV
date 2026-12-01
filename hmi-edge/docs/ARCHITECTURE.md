# Architecture

Python standard-library HTTP service, SQLite WAL historian, static browser UI with Canvas charts and no external frontend runtime dependencies. Data modes: Demo, token-protected Haiwell HMI Push, read-only FC03/FC04 Modbus TCP. Historian analytics use bounded time ranges and bucketed average/min/max/last/count. The browser uses same-origin APIs and renders missing/stale live values as unavailable. The HMI template remains mapping-disabled by default.


## Windows LAN host

The Windows host installs the Python application at `C:\ProgramData\Automatrix\HMI-Edge` with persistent configuration/SQLite state in `Data`. A native `AutomatrixHmiEdge` Windows service runs under the dedicated `NT SERVICE\AutomatrixHmiEdge` virtual account. A small .NET Framework service host supervises the Python process, captures stdout/stderr into rotating logs, restarts a failed worker, and uses SCM failure actions to restart a failed service host. Application/runtime files are read/execute-only for the service identity; only Data is writable.

The production service requires a valid HMI Push configuration and a 32-byte-or-longer random token. DEMO and Modbus polling are rejected while `AUTOMATRIX_REQUIRE_CONFIG=1`; the illustrative Modbus register map remains unused. The application exposes loopback administration at `127.0.0.1:18080`, HMI Push at `0.0.0.0:8081`, and read-only GET-only WebView at `0.0.0.0:8082`. Application allowlists and Windows Firewall restrict both LAN listeners to HMI client `192.168.100.139`; administration is not LAN-exposed.

Upgrades stage and test a release before stopping the HMI Edge service, preserve the Data directory, back up previous code/configuration, and restore them on failed acceptance. A previous Task Scheduler runner from the pilot installer is stopped and left disabled so it cannot race the service. The existing Simulator ports `8080` and `502` are probed read-only and never changed. The old Pi database is not copied or migrated.
