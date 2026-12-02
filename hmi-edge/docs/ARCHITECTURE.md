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

The HMI ingest allowlist is restricted to 127.0.0.1 and 192.168.100.139. The WebView allowlist includes 127.0.0.1, the HMI 192.168.100.139 and the explicitly authorized Mac browser 192.168.100.75. The WebView frame ancestor is http://192.168.100.139. The Mac IP is not allowed on ingest.

## Runtime and persistence

- Application releases: C:\Program Files\Automatrix\HMI Edge
- Persistent SQLite/config/token: C:\ProgramData\Automatrix\HMI-Edge\Data
- Logs: C:\ProgramData\Automatrix\HMI-Edge\Logs
- Startup: Windows Scheduled Task Automatrix HMI Edge, SYSTEM account, at startup with restart settings.

The deployed task runs as SYSTEM. A least-privilege identity is not yet achieved and remains a security-hardening item.

The 2026-12-01 native HMI AIO project baseline also recorded a Haiwell warning that its LAN access password was empty. This is a native-HMI access credential, separate from the HMI Edge ingest token. Its current setting has not been re-verified; the owner must set/verify a non-empty password locally before relying on remote/LAN access. Never store it in this repository.

The installer creates inbound TCP allow rules for 8081 and 8082 limited to 192.168.100.139; the WebView authorization helper adds 192.168.100.75 only to the WebView/8082 rule. The Windows Firewall profile was reported disabled and has not been re-verified in this continuation, so do not treat those rules as effective until the profile and effective policy are checked. The helper did not enable Firewall.

## Application modes

- Demo: synthetic data for isolated development only.
- HMI Push: production Windows host mode. It waits for the first real Haiwell payload and does not synthesize readings.
- Modbus TCP: optional read-only bench mode; default register map is illustrative and is not a production meter map.

## HMI AIO native integration contract

The active HMI AIO script is project-neutral and uses `Common.Ajax(options)`. Its only native mapping boundary is `HMI_AIO_NATIVE_ADAPTER.readSnapshot()`, which returns `null` by default and contains no assumptions about the old PV-DG groups. `EDGE_PUSH_ENABLED=false` and `EDGE_MAPPING_CONFIRMED=false` are the safe defaults. Missing values are omitted, explicit numeric zero is preserved, and unavailable values never become fabricated zeroes.

The deployed Edge v2 ingest API accepts the versioned HMI AIO payload using the existing `values` object as the keyed metrics map; no backend/database migration is required. The private token is sent in `X-API-Key` and must remain local to the native HMI configuration.

The owner has verified a test variable `EDGE_TEST.TestValue` can be read and JSON can be generated. This is not the production variable map and does not prove authenticated ingestion. The blank native `HMI AIO.hwdev`, its Runtime/TempRuntime artifacts and Script Tasks belong to the separate owner-controlled Haiwell project lane. HMI Edge owns only its independent Python application and SQLite database. Do not modify native binaries from this repository.
