# Portable Linux installation — EMS simulator

This package is not tied to Orange Pi. The managed installer supports Debian/Ubuntu-compatible Linux with systemd on:

- ARMv7 / 32-bit ARM (armhf)
- ARM64 / AArch64
- x86-64 / AMD64

The installer downloads the matching official Node.js 22.23.5 binary and verifies it against Node's published SHA-256 manifest. It builds the backend and React frontend on the target host, then installs a non-root systemd service, Nginx reverse proxy and persistent SQLite database. No MongoDB server is required. The runtime uses Node's built-in `node:sqlite`.

## Supported deployment boundary

The managed installer requires Linux, systemd, apt-get, Nginx-compatible Debian packages and at least 1.8 GB free disk. It is designed for Debian/Ubuntu and compatible distributions. Other operating systems can run the application manually anywhere Node.js 22.13+ with built-in SQLite is available; see [the cross-platform manual run guide](../manual/README.md). This installer does not configure Windows, macOS, Alpine, Fedora, Kubernetes or cloud-specific services.

## Fresh install

Clone the release branch on the target host:

```bash
git clone --branch deploy/simulator-page-20261130 --single-branch https://github.com/israrulhaq5/Simulator_EA_INV.git /tmp/automatrix-simulator
cd /tmp/automatrix-simulator
```

Loopback-only defaults (safe starting point; local browser access only):

```bash
sudo bash deploy/linux/install.sh
```

To make the UI available on a trusted private LAN and the Modbus farm available to a local PLC/SCADA client, bind the simulator to the host's private interface address and set the allowed LAN CIDR:

```bash
sudo env \
  SIMULATOR_BIND_ADDRESS=192.168.100.50 \
  SIMULATOR_LAN_CIDR=192.168.100.0/24 \
  SIMULATOR_TCP_PORT=502 \
  HTTP_PORT=8080 \
  API_PORT=3001 \
  bash deploy/linux/install.sh
```

Replace `192.168.100.50` with an IPv4 address actually assigned to the target host. The installer refuses public bind addresses and requires the Modbus bind address to belong to the configured private LAN. The default bind address is `127.0.0.1`; no Modbus listener is exposed to the LAN unless an explicit private address is supplied.

The UI has no application login. Keep the Nginx allow-list restricted to a trusted management LAN and do not port-forward the UI or Modbus port to the public internet. The backend API binds to loopback only. The Modbus listener binds only to the configured simulator address. For a public/cloud server, place it behind a private VPN or private network; do not expose this industrial simulator directly to the internet.

## Configurable installation paths and ports

| Variable | Default | Purpose |
|---|---|---|
| `APP_DIR` | `/opt/automatrix/zero-export` | Application files |
| `STATE_DIR` | `/var/lib/automatrix/zero-export` | Persistent SQLite database |
| `RUNTIME_DIR` | `/opt/automatrix/node-v22` | Verified Node runtime |
| `SERVICE_NAME` | `automatrix-simulator` | systemd service and dedicated Linux account |
| `ENV_FILE` | `/etc/automatrix-simulator.env` | Runtime configuration |
| `NGINX_CONF` | `/etc/nginx/conf.d/automatrix-simulator.conf` | UI/API reverse proxy |
| `HTTP_PORT` | `8080` | Nginx UI/API entry |
| `API_PORT` | `3001` | Loopback-only Express API |
| `SIMULATOR_TCP_PORT` | `502` | Shared Modbus TCP listener for all 32 devices |
| `SIMULATOR_BIND_ADDRESS` | `127.0.0.1` | Modbus listener address |
| `SIMULATOR_LAN_CIDR` | `127.0.0.1/32` | Nginx source allow-list |

Paths must be absolute and contain no spaces. The three TCP ports must be distinct. Ports below 1024 are granted only the systemd `CAP_NET_BIND_SERVICE` capability; the application never runs as root. For custom directories or ports, pass the same variable values to the acceptance script when running it manually.

## Device farm

All 32 documented profiles use one shared Modbus TCP listener by default. Each profile can own multiple explicitly selected Slave IDs (1–247), unique across all profiles on that endpoint. The default allocation is:

| Default primary Slave ID | Device |
|---:|---|
| 1 | EM500 |
| 2 | Huawei SUN2000 |
| 3 | Solis |
| 4 | Sungrow |
| 5 | SOFAR 110KTL |
| 6 | Growatt MAX |
| 7 | Deye / NITROX |
| 8 | FoxESS |
| 9 | GoodWe Hybrid |
| 10 | ESINV-33000ID |
| 11 | Knox / AISWEI |
| 12 | CN310 |
| 13 | Carlo Gavazzi WM15 |
| 14 | DJSF1352-RN |
| 15 | GoodWe XS G3 |
| 16 | Growatt RTU II V1.05 |
| 17 | Iskra MC3x0x |
| 18 | SMA CORE1 STP 50-40 |
| 21 | KLEA 220P / POWYS 3121 / 3122 |
| 22 | Solis grid-tied 3-phase legacy protocol |
| 23 | SICES MC200 generator controller (read-only) |
| 24 | Janitza UMG 96-S2 energy analyzer (61 read-only FLOAT32 measurements) |
| 25 | Janitza UMG 96RM energy analyzer |
| 26 | Janitza UMG 96RM-E energy analyzer |
| 27 | Janitza UMG 96-PA / UMG 96-PAMID+ energy analyzer |
| 28 | Janitza UMG 96RM-PN with extension measured values |
| 29 | Lovato DMG210 digital multimeter |
| 30 | Lovato DMED330 digital energy meter |


The default Modbus port is 502. Set `SIMULATOR_TCP_PORT` to another free port to move the entire farm together. Every simulator profile can have one or more selected Slave IDs (1–247); requests on any selected ID are routed to that profile's own register map and simulated values. IDs must not overlap between profiles on the shared endpoint. The linked EMS polling record uses the profile's primary selected ID. IDs 19 and 20 are not assigned by default but remain selectable for any existing profile; no undocumented AOTAI device map is inferred. Legacy per-device hosts/ports and Any Slave ID flags are normalized to the shared endpoint on startup.

## Acceptance and operations

The installer runs the backend regression suite and frontend production build on the target, starts the service, checks readiness and SQLite integrity, and performs real Modbus TCP reads only against profiles explicitly configured and enabled by the operator. A fresh install keeps all 32 profiles OFF. The acceptance script then restarts the service and verifies that the same enabled set is recovered from SQLite.

Useful checks:

```bash
systemctl status automatrix-simulator --no-pager
journalctl -u automatrix-simulator -n 100 --no-pager
curl -fsS http://127.0.0.1:8080/ready
sqlite3 /var/lib/automatrix/zero-export/zero-export.sqlite 'PRAGMA quick_check;'
```

For custom paths, pass the shared port to `deploy/linux/acceptance.sh`. The script verifies all 32 profile definitions, unique Slave IDs across the shared endpoint, and that only configured/enabled profiles are running and reachable. It also checks SQLite integrity and that gateway/zero-export physical-control services remain disabled.

Fresh-install only: the installer refuses to overwrite an existing app, state directory, runtime, environment file or service. It does not perform in-place upgrades or delete existing data. Create a consistent online backup before maintenance with `sudo bash deploy/linux/backup.sh`; it uses SQLite's backup API and verifies the resulting database. Physical commissioning, Modbus RTU tests and live equipment control are separate activities and are not performed by this package installer.

## Device documentation boundary

The 32 profiles in `docs/manual-device-coverage.md` are implemented. AOTAI ASP-500/630KTL, KPM37, Axpert VM IV and Solis S6 remain evidence-gated because the available manuals do not establish a complete usable register map and decoding contract. No registers or scaling are guessed. The INV1–INV6 aggregation map remains a separate candidate: the latest corrected Library workbook defines six 200-register blocks and excludes SW/STS, but FLOAT32 word order is unspecified, source Unit ID 1 conflicts with EM500, and an alternative 128-register proposed layout must not be mixed into it. This does not prevent deployment of the 32-device software package.
