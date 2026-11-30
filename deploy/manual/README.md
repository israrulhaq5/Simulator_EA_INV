# Manual cross-platform run guide

Use this path when the target is Windows, macOS, a non-systemd Linux host, or a Linux distribution not covered by the managed installer. The application itself uses Node.js and SQLite; only the managed service installer is Debian/Ubuntu + systemd specific.

## Requirements

- Node.js 22.13+ (recommended pinned runtime: 22.23.5)
- npm 10+
- Writable storage for the SQLite database
- A static web server / reverse proxy for the production React build

## Build and verify

From the repository root:

```bash
cd backend
npm ci
npm run check
cd ../frontend
npm ci
npm run build
cd ..
```

## Run the backend — macOS / Linux

Use an unprivileged Modbus port for manual runs unless the process is deliberately granted permission to bind to a privileged port:

```bash
mkdir -p "$HOME/.local/share/automatrix-simulator"
export NODE_ENV=production
export HOST=127.0.0.1
export PORT=3001
export CORS_ORIGINS=http://127.0.0.1:5173,http://localhost:5173
export SQLITE_PATH="$HOME/.local/share/automatrix-simulator/zero-export.sqlite"
export SIMULATOR_TCP_PORT=1502
export SIMULATOR_BIND_ADDRESS=127.0.0.1
node backend/src/index.js
```

## Run the backend — Windows PowerShell

```powershell
$DataDir = Join-Path $env:LOCALAPPDATA "Automatrix\Simulator"
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
$env:NODE_ENV = "production"
$env:HOST = "127.0.0.1"
$env:PORT = "3001"
$env:CORS_ORIGINS = "http://127.0.0.1:5173,http://localhost:5173"
$env:SQLITE_PATH = Join-Path $DataDir "zero-export.sqlite"
$env:SIMULATOR_TCP_PORT = "1502"
$env:SIMULATOR_BIND_ADDRESS = "127.0.0.1"
node .\backend\src\index.js
```

## Serve the React UI

The production build is in `frontend/dist`. Configure the chosen web server to:

1. Serve static files from `frontend/dist`.
2. Fall back to `index.html` for client-side routes.
3. Reverse-proxy `/api/v1/`, `/health` and `/ready` to `http://127.0.0.1:3001`.
4. Keep the UI and API on the same origin, or explicitly set `CORS_ORIGINS` to the UI origin.

For development only, run the Vite server from `frontend` with `npm run dev -- --host 127.0.0.1`; its configured proxy forwards API and health requests to the backend on port 3001. Do not use the Vite dev server as a production web server.

## Modbus network binding

- Default manual example uses `127.0.0.1:1502`; this is local-only.
- To expose the simulator to a trusted controller LAN, set `SIMULATOR_BIND_ADDRESS` to the host's private interface address, not a public address or wildcard.
- Set `SIMULATOR_TCP_PORT` to the port expected by the controller. Port 502 is privileged on Unix-like systems; port 1502 avoids elevated privileges.
- Restrict the host firewall to the intended controller subnet. The UI has no application authentication; do not expose it directly to the public internet.
- All 32 simulator profiles share one TCP listener and keep unique selected Slave IDs (1–247) across the endpoint.

## Persistence and safety

- Set `SQLITE_PATH` to a durable writable path. Do not place the database in a temporary build directory.
- Back up SQLite with its online backup API before upgrades or moving hosts.
- Gateway forwarding and zero-export controls remain disabled on a fresh database.
- Every simulator profile starts OFF. Saving a valid configuration marks only that profile configured; Start persists ON, and Stop persists OFF.
- SQLite uses WAL mode with synchronous=FULL; configured/enabled state is restored after a Windows service restart or PC power recovery.
- Only profiles with both configured=true and enabled=true run after startup. A stopped profile stays OFF even when other devices share the same TCP listener.
- For the existing Windows service deployment, see the Windows upgrade guide at ../windows/README.md. This guide does not perform RTU commissioning or live-equipment control.
