# Automatrix HMI Edge — source landing area

The complete hardware-independent HMI Edge v2.0.1 source package is attached to this task as `automatrix-hmi-edge-v2.0.1.zip`.

On the MacBook, place that ZIP in the repository root and run:

```bash
unzip -o automatrix-hmi-edge-v2.0.1.zip -d .
cd hmi-edge
bash test.sh
bash run_local.sh
```

This creates the editable `hmi-edge/` source tree. The self-hosted Mac CI workflow already has conditional checks that activate once `hmi-edge/app.py` is committed.

The module is isolated from the existing Simulator_EA_INV runtime and database. Physical Orange Pi installation, OS selection, static IP and native Haiwell tag acceptance remain separate commissioning gates.
