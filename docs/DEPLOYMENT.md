# Deployment guide: 11-device simulator and EMS candidate

This guide covers the integrated candidate (Knox and six extended inverter profiles on one shared Modbus TCP listener). It is a software deployment guide only. It does not cover physical commissioning.

## 1. Runtime requirements

| Item | Requirement |
|---|---|
| Node.js | 22.10 or later (verified on 22.23.4) |
| npm | 10 or later (verified on 10.9.9) |
| MongoDB | Reachable instance, normally `mongodb://127.0.0.1:27017/zero_export` |
| API | `http://<host>:3001` |
| UI (dev) | `http://<host>:5173/simulator` (Vite), or `frontend/dist` behind any static web server in production |
| Modbus TCP | One shared listener, default `0.0.0.0:502` |

## 2. Modbus allocation (shared TCP 502)

| Device | Key | Unit ID | Read FC | Write FC |
|---|---|---:|---|---|
| EM500 meter | `em500` | 1 | 03/04 | 06/16 |
| Huawei SUN2000 | `huawei` | 2 | 03/04 | 06/16 |
| Solis | `solis` | 3 | 03/04 | 06/16 |
| Sungrow | `sungrow` | 4 | 03/04 | 06/16 |
| SOFAR 110KTL | `sofar` | 5 | 03 | 16 |
| Growatt MAX | `growatt` | 6 | 03/04 | 06/16 |
| Deye / NITROX | `deye` | 7 | 03 | 16 |
| FoxESS | `foxess` | 8 | 03 | 06/16 |
| GoodWe | `goodwe` | 9 | 03 | 16 |
| ESINV-33000ID | `esinv` | 10 | 03/04 | 06/16 |
| Knox 110 kW | `knox` | 11 | 03/04 | 06 |

- If a request uses a function code the profile does not document, the simulator returns exception 01.
- A request to an unallocated or stopped Unit ID returns exception 0B.
- The API rejects a duplicate Unit ID on the same endpoint with HTTP 422.
- **Migration at startup:**
  - Saved ports 15020–15023 are moved to 502.
  - A saved Knox Unit ID 3 is moved to 11 only if Solis holds Unit ID 3 on the same endpoint and Unit ID 11 is free there.
  - Linked `<key>-simulator` EMS devices are synchronised to the new values.
  - Custom settings that conflict are logged (`Simulator settings need operator attention`) and are not rewritten. The shared listener then refuses to start until the conflict is fixed.

## 3. Environment variables (`backend/.env`)

| Variable | Default | Notes |
|---|---|---|
| `MONGODB_URI` | none (required) | e.g. `mongodb://127.0.0.1:27017/zero_export` |
| `MONGODB_DB_NAME` | from URI | optional override |
| `PORT` / `HOST` | `3001` / `0.0.0.0` | API listener |
| `NODE_ENV` | `development` | `production` disables simulator autostart |
| `SIMULATOR_AUTO_START` | `true` outside production | Set `true` explicitly to run the simulator farm in production |
| `SEED_BUILTIN_PROFILES` | `true` | Seeds and upgrades all 11 built-in profiles; operator profiles are never touched |
| `CORS_ORIGINS` (or `CORS_ORIGIN`) | `http://localhost:5173` | comma-separated |
| `LOG_LEVEL`, `LOG_FILE_ENABLED`, `LOG_DIRECTORY` | `debug`/`info`, `false`, `logs` | |
| `POLLING_SCHEDULER_ENABLED`, `POLLING_CONCURRENCY` | `true`, `10` | EMS polling |
| `MODBUS_DEFAULT_TIMEOUT_MS`, `MODBUS_DEFAULT_RETRIES` | `3000`, `2` | EMS Modbus client |

## 4. Port 502 privileges

**macOS:** a normal user may bind `0.0.0.0:502`, but the OS refuses `127.0.0.1:502` (EACCES) without root. The default `0.0.0.0` host therefore works unprivileged. Do not run the whole application with `sudo`.

**Linux:** grant only `CAP_NET_BIND_SERVICE` and run as an unprivileged service user. Never run as root.

```ini
# /etc/systemd/system/zero-export.service
[Unit]
Description=Zero Export EMS + Modbus simulator
After=network-online.target mongod.service

[Service]
User=zeroexport
WorkingDirectory=/opt/zero-export/backend
EnvironmentFile=/opt/zero-export/backend/.env
ExecStart=/usr/bin/node src/index.js
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Prefer this service-scoped capability over `setcap cap_net_bind_service=+ep $(readlink -f $(which node))`, which grants the capability to every Node process on the host.

## 5. Build, start and stop

```bash
npm ci --prefix backend --no-audit --no-fund
npm ci --prefix frontend --no-audit --no-fund
npm run check --prefix backend          # lint + 159 tests
npm run build --prefix frontend         # -> frontend/dist
npm run verify:knox -- --skip-port502   # full local acceptance

# Development: API + UI together
npm run dev            # Ctrl+C stops both

# Production backend
npm start --prefix backend
sudo systemctl start zero-export
sudo systemctl stop zero-export
```

Check after start:

- `curl -s localhost:3001/health` reports `database.connected: true`.
- `lsof -nP -iTCP:502 -sTCP:LISTEN` shows the node process.
- The log line `Device simulators started` lists all 11 devices as RUNNING.

## 6. Rollback

1. Stop the service (`systemctl stop zero-export` or Ctrl+C).
2. Back up first with `mongodump --db zero_export --out backup-$(date +%F)`. The candidate changes these records:
   - `simulatordevicesettings` (port and Unit ID migration)
   - linked `*-simulator` devices
   - built-in register profiles (version upgrades)
3. Check out the previous release (`git checkout <previous-tag-or-sha>`), then run `npm ci` and rebuild the frontend.
4. If the previous release must see the old settings, restore them with `mongorestore --drop --db zero_export backup-<date>/zero_export`.
5. Start the service and repeat the checks in section 5.

## 7. Deployment checklist

- [ ] Exact-head self-hosted Mac CI is green for the release SHA
- [ ] `npm run verify:knox -- --skip-port502` passes on the release SHA
- [ ] MongoDB backup taken
- [ ] `.env` reviewed (`MONGODB_URI`, `NODE_ENV`, `SIMULATOR_AUTO_START`, `CORS_ORIGINS`)
- [ ] Linux: service uses `CAP_NET_BIND_SERVICE` and runs as a non-root user
- [ ] Port 502 is free before start (`lsof -nP -iTCP:502 -sTCP:LISTEN`)
- [ ] Startup log shows no `Simulator settings need operator attention` warnings
- [ ] `/simulator` UI shows 11 cards with Unit IDs 1–11
- [ ] Rollback SHA recorded
- [ ] Physical commissioning planned separately (not covered by this candidate)
