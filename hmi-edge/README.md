# Automatrix HMI Edge — v2.0.1 recovery candidate

Recovered from the damaged v2.0.1 archive via Actions run 46568228837. Backend, configuration, HMI template and original tests are retained; missing frontend JS/CSS and damaged HTML tail are reconstructed, not byte-identical original files. The bench simulator and installer are adapted from the earlier pilot. No Simulator Node.js application or database changes.

## Local development

`bash test.sh` then `bash run_local.sh` (Python 3, local port 8080). Demo mode uses synthetic readings. No device writes are implemented. Default Modbus registers are an illustrative bench map only. HMI Push requires a token of at least 16 characters and actual verified HMI tag mapping before enabling the supplied script. Do not expose the service to an untrusted network: administrative endpoints are intended for a trusted network, not public internet access.

## Release restrictions

Native Haiwell acceptance, physical register mapping, target board/OS, static IP, systemd deployment and hardware acceptance remain pending. The Linux installer is not executed during local software qualification. Separate HMI Edge SQLite database; never replace native Haiwell or Simulator databases.
