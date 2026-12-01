# Architecture

Python standard-library HTTP service, SQLite WAL historian, static browser UI with Canvas charts and no external frontend runtime dependencies. Data modes: Demo, token-protected Haiwell HMI Push, read-only FC03/FC04 Modbus TCP. Historian analytics use bounded time ranges and bucketed average/min/max/last/count. The browser uses same-origin APIs and renders missing/stale live values as unavailable. The HMI template remains mapping-disabled by default.
