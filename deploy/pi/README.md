# Orange Pi installation — SQLite

Target: Orange Pi Zero LTS (ARMv7 / armhf, 512 MB nominal RAM), Armbian Debian or Ubuntu. The installer also accepts ARM64 and x86-64 Linux for qualification. It installs a checksum-verified official Node 22 ARM binary, tests the backend, builds React, uses SQLite locally, and installs a dedicated non-root systemd service and Nginx on port 8080. It stops on test or readiness failure. No existing installation is overwritten.

## Fresh install (trusted isolated lab LAN only)

```bash
git clone --branch orange-pi/sqlite --single-branch https://github.com/israrulhaq5/Simulator_EA_INV.git /tmp/zero-export-pi-src
cd /tmp/zero-export-pi-src
sudo SIMULATOR_LAN_CIDR=192.168.100.0/24 bash deploy/pi/install.sh
```

Default access is loopback only; for a trusted LAN explicitly set the CIDR above. The UI has no application authentication. Do not expose any API or Modbus ports to the internet, and do not connect real equipment during qualification. All 18 simulators share Modbus TCP port 502 with Unit IDs 1–18. Port 502 is bound by the service-scoped CAP_NET_BIND_SERVICE capability; the API remains loopback-only. Forwarding port default 1502. Gateway and zero-export controls remain disabled on a fresh database. The HTTP server listens on 127.0.0.1:3001; Nginx serves UI on 8080.

The persistent database is /var/lib/zero-export-pi/zero-export.sqlite. Configuration is /etc/zero-export-pi.env. Default polling concurrency is 2 and communication log retention 7 days. Temporary build swap is cleaned up; no permanent swap is configured. Existing MongoDB data is not imported. Node runtime is pinned for reproducibility; review security updates separately.

## Device allocation\n\n| Unit ID | Profile |\n|---:|---|\n| 1 | EM500 |\n| 2 | Huawei SUN2000 |\n| 3 | Solis |\n| 4 | Sungrow |\n| 5 | SOFAR 110KTL |\n| 6 | Growatt MAX |\n| 7 | Deye / NITROX |\n| 8 | FoxESS |\n| 9 | GoodWe Hybrid |\n| 10 | ESINV-33000ID |\n| 11 | Knox / AISWEI |\n| 12 | CN310 |\n| 13 | Carlo Gavazzi WM15 |\n| 14 | DJSF1352-RN |\n| 15 | GoodWe XS G3 |\n| 16 | Growatt RTU II V1.05 |\n| 17 | Iskra MC3x0x |\n| 18 | SMA CORE1 STP 50-40 |\n\nAll devices share one listener. Unit IDs must remain unique. The acceptance command reads one documented register block from every profile and fails on missing devices, wrong Unit IDs, wrong port, stopped state or Modbus exceptions.\n\n## Device allocation

| Unit ID | Profile |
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

All devices share one listener. Unit IDs must remain unique. The acceptance command reads one documented register block from every profile and fails on missing devices, wrong Unit IDs, wrong port, stopped state or Modbus exceptions.

## Verify and operate

```bash
systemctl status zero-export-pi --no-pager
curl -fsS http://127.0.0.1:8080/ready
journalctl -u zero-export-pi -n 80 --no-pager
sqlite3 /var/lib/zero-export-pi/zero-export.sqlite 'PRAGMA quick_check;'
free -h
```

Use SQLite's online backup rather than copying its live WAL database file:
```bash
umask 077
sqlite3 /var/lib/zero-export-pi/zero-export.sqlite ".backup '/root/zero-export-pi-backup.sqlite'"
```

## Acceptance boundary

The installer runs deploy/pi/acceptance.sh before and after restarting the service: checks SQLite, all 18 seeded profiles, every simulator's live Modbus read on shared TCP port 502, and disabled physical control. The installer must report INSTALL PASS on the target; this is not proof of Modbus RTU, live equipment control, or sustained-load/power-loss acceptance. Hardware checks must be conducted on an isolated test bench. Do not use production controller outputs until commissioned. If installation fails after creating the deployment directory, inspect the logs and preserve any state before manually cleaning up; the installer deliberately does not delete existing data.

## Optional management console

See [Cockpit installation, security, measurement, and rollback](COCKPIT.md).
