# Architecture

Python standard-library HTTP service, SQLite WAL historian, static browser UI with Canvas charts and no external frontend runtime dependencies. Data modes: Demo, token-protected Haiwell HMI Push, read-only FC03/FC04 Modbus TCP. Historian analytics use bounded time ranges and bucketed average/min/max/last/count. The browser uses same-origin APIs and renders missing/stale live values as unavailable. The HMI template remains mapping-disabled by default.


## Windows LAN host

The Windows deployment uses a Task Scheduler supervisor running as SYSTEM. Application releases live under Program Files; the persistent SQLite database, configuration, and token live under ProgramData. The admin listener binds to `127.0.0.1:18080`; the token-protected ingest listener binds to `0.0.0.0:8081` and allows the configured HMI source IP; the read-only WebView binds to `0.0.0.0:8082` and allows only the HMI source IP plus loopback. Windows Firewall rules restrict inbound 8081/8082 to `192.168.100.139`. Existing Simulator ports `8080` and `502` are not changed.
