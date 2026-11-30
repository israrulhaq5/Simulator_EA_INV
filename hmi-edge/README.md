# Automatrix HMI Edge — source landing area

The hardware-independent HMI Edge v2.0.1 source package is delivered separately in this task as `automatrix-hmi-edge-v2.0.1.zip`.

From the repository root on the MacBook, extract the archive to materialize the source tree:

```bash
unzip -o automatrix-hmi-edge-v2.0.1.zip -d .
cd hmi-edge
bash test.sh
bash run_local.sh
```

This creates/replaces this landing file with the module's full README and source files. The module is isolated from the existing Simulator_EA_INV runtime and database. The self-hosted Mac CI workflow contains conditional checks that activate as soon as `hmi-edge/app.py` is committed.

Physical Orange Pi installation, OS selection, static IP and native Haiwell tag acceptance are not part of the software-only Mac development gate.
