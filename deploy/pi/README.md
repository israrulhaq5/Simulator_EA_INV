# Orange Pi compatibility entry point

The EMS simulator package is portable and is no longer limited to Orange Pi. Use the generic Linux installer and deployment guide:

- [Portable Linux deployment guide](../linux/README.md)
- [Portable Linux installer](../linux/install.sh)
- [Manual device coverage](../../docs/manual-device-coverage.md)

This legacy path is retained for existing workflows. Its wrapper supplies the historical Orange Pi directory and service names, then delegates to the generic installer. It remains a fresh-install-only entry point.

For new installations on any supported Linux host, prefer `deploy/linux/install.sh` directly. The generic installer supports ARMv7, ARM64 and x86-64 Debian/Ubuntu-compatible Linux with systemd. It does not deploy anything automatically; an operator must run it on the chosen target.
