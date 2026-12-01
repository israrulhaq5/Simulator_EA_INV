# HMI Edge Architecture

## Data path

Haiwell external groups → Common.Ajax(options) → HMI Push :8081 → Python validation/dedupe → SQLite WAL historian → read-only WebView :8082

Administration is separate on 127.0.0.1:18080. The HMI Push listener is ingest-only; it does not expose the dashboard or configuration. The WebView listener exposes static dashboard assets and read-only GET APIs only.

## Windows host topology

| Service | Address | Port | Security boundary |
|---|---|---:|---|
| Existing Simulator web app | 192.168.100.189 | 8080 | Separate; never modify |
| Existing Modbus TCP simulator | 192.168.100.189 | 502 | Separate; never modify |
| HMI Edge admin | 127.0.0.1 | 18080 | Loopback only |
| HMI Push | 0.0.0.0 | 8081 | Token + peer allowlist |
| HMI WebView | 0.0.0.0 | 8082 | GET-only + peer allowlist |

The current allowed HMI peer is 192.168.100.139. The WebView frame ancestor is http://192.168.100.139.

## Runtime and persistence

- Application releases: C:\Program Files\Automatrix\HMI Edge
- Persistent SQLite/config/token: C:\ProgramData\Automatrix\HMI-Edge\Data
- Logs: C:\ProgramData\Automatrix\HMI-Edge\Logs
- Startup: Windows Scheduled Task Automatrix HMI Edge, SYSTEM account, at startup with restart settings.

The deployed task runs as SYSTEM. A least-privilege identity is not yet achieved and remains a security-hardening item.

The installer creates inbound TCP allow rules for 8081 and 8082 limited to 192.168.100.139. The target Windows Firewall profile is reported disabled, so those rules are not currently enforced. Enable Firewall and verify the effective policy before treating the host firewall as a security boundary.

## Application modes

- Demo: synthetic data for isolated development only.
- HMI Push: production Windows host mode. It waits for the first real Haiwell payload and does not synthesize readings.
- Modbus TCP: optional read-only bench mode; default register map is illustrative and is not a production meter map.

## Native HMI contract

The native script template uses Common.Ajax(options) and reads existing external groups GRID, GEN1, GEN2, INV1 and INV2. It has no write/control operations. HMI_MAPPING_CONFIRMED=false remains the safe default until live tags, units and scales are checked.

The native HMI AIO.hwdev, its runtime databases and native Script Tasks belong to the separate Haiwell project lane. HMI Edge owns only its independent Python application and SQLite database.
