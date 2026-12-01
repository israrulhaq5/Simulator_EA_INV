# HMI Edge — Project Context

**Status:** software-first development; physical commissioning deferred  
**Repository:** `israrulhaq5/Simulator_EA_INV`  
**Working branch:** `orange-pi/sqlite`  
**Intended module path:** `hmi-edge/`  
**Current source package:** `Automatrix HMI Edge v2.0.1`  
**Branch baseline before this documentation update:** `66d7199459acdcd27514e83971a5ffb43fb9e0dd`

## Owner direction

- Continue software development on the MacBook; do not wait for the Orange Pi to appear on the LAN.
- Keep the implementation independent of a particular Orange Pi model or other edge hardware.
- Keep the project plan, architecture/context and TODO in this same Git branch.
- Select/replace the edge board, install its OS and configure a static IP only after software work is ready and hardware is available.
- Do not claim physical deployment, OS flashing, static IP configuration, HMI tag acceptance or field commissioning until each is actually verified.

## Repository boundary

The HMI Edge is a standalone companion to the existing Energy Simulator. It must remain isolated:

- Separate Python standard-library runtime; no Node.js or React dependency.
- Separate SQLite database under `hmi-edge/data/` in development or `/opt/automatrix-hmi-edge/data/` when installed.
- Separate HTTP service and installer.
- No changes to simulator device profiles, simulator ports, backend database, gateway runtime or existing Linux installer.

The current repository may already use Nginx/HTTP port 80. The HMI Edge installer checks for a port-80 listener and aborts rather than replacing it. If both services are ever intended to share one host, resolve the port/reverse-proxy arrangement explicitly before installation.

## Functional scope

### Acquisition modes

1. **Demo:** continuously changing synthetic readings; no hardware/network access.
2. **Haiwell HMI Push:** preferred integration when Haiwell already polls the external Modbus registers. A Haiwell Script Task posts a timestamped JSON snapshot with `Common.Ajax(options)` to `/api/ingest`.
3. **Modbus TCP:** optional read-only FC03/FC04 polling for standalone bench tests or a separate TCP gateway.

### Data and presentation

- Python HTTP server and static HTML/CSS/JavaScript; no CDN or frontend build step.
- Canvas gauges, overview KPIs, power-balance trends, six time ranges, line/area/column trend views, summary statistics, previous-period comparison, quality analysis and rule-based observations.
- SQLite WAL historian with normalized metric/time index, retention cleanup, v1 migration/backfill and CSV export.
- HMI API token, exact-retry deduplication, stale-data status and bounded payload validation.

### Safety boundary

- Monitoring and historian only.
- Modbus supports reads only (FC03/FC04); no coil writes, holding-register writes, inverter control or HMI internal-tag writes.
- Gauge display ranges are indicative UI scales, not protection/alarm settings.
- Real tag mappings, units, scaling and meter register addresses must come from the actual HMI project and manufacturer's verified documentation. Do not invent a Haiwell tag-read function.

## Integration contract

The provided `HAIWELL_AJAX_INTEGRATION.js` is a guarded template. It retains the supplied `Common.Ajax(options)` callback signature and keeps `HMI_MAPPING_CONFIRMED = false`. Numeric values are placeholders only. The script must not transmit until the actual external-register variables are mapped and explicitly confirmed in the HMI project.

## Development and installation defaults

- Local development: `bash run_local.sh`, loopback `127.0.0.1:8080` by default.
- Modbus bench: included simulator on TCP `1502`; app defaults to loopback.
- Linux target install: `/opt/automatrix-hmi-edge`, systemd service, port `80`, explicit trusted-LAN bind.
- Hardware/OS/static-IP selection is a later commissioning activity, not a prerequisite for software CI.

## Source package and branch workflow

The v2.0.1 source package is delivered as `automatrix-hmi-edge-v2.0.1.zip` in this task. Place it at the repository root on the MacBook and extract it with `unzip -o automatrix-hmi-edge-v2.0.1.zip -d .` to materialize the editable `hmi-edge/` tree. The existing self-hosted Mac CI workflow contains conditional HMI Edge shell/Python checks; they activate automatically once `hmi-edge/app.py` is committed. The local release package has 18 passing Python/integration/frontend-contract tests. Exact-head Mac CI for HMI Edge remains pending until the source tree is materialized.

## Source of truth

- Module overview and commands: [`hmi-edge/README.md`](../../hmi-edge/README.md)
- Architecture: [`hmi-edge/docs/ARCHITECTURE.md`](../../hmi-edge/docs/ARCHITECTURE.md)
- Software/target acceptance: [`hmi-edge/docs/ACCEPTANCE.md`](../../hmi-edge/docs/ACCEPTANCE.md)
- Implementation plan: [`PLAN.md`](PLAN.md)
- Current task checklist: [`TODO.md`](TODO.md)


## 2026-12-01 — separate native and Pi execution lanes

The native Haiwell project is maintained independently in `israrulhaq5/PV-DG-Haiwell-HMI-only`, including `feat/universal-sqlite-historian-integration`. That branch owns native Haiwell Script Tasks and its native SQLite Historian. This HMI Edge module owns only the separate Pi Web UI and its independent local SQLite historian. Do not mix repositories, task exports, databases or deployment steps.

Both lanes continue in parallel. Native Haiwell Compile/F6, acceptance and deployment have first release priority; Pi software work continues on this branch in parallel, with physical Pi hardware commissioning after native release.

### Source package recovery status

The v2.0.1 archive was removed from the branch head as corrupt, but its Git object is still available at the parent of removal commit `b71a1e9e386aa73d676d809973724ffd5c42bea4` (blob `bfbfb4fc8f1de22e4cbf793555dcc42739b3c05c`). The Mac-only recovery workflow is `.github/workflows/hmi-edge-source-recovery.yml`; run and inspect its artifact before committing any recovered source. Do not substitute the older v1.0 pilot ZIP.
