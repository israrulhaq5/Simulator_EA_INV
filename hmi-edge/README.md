# Automatrix HMI Edge — source bundle

The complete hardware-independent HMI Edge v2.0.1 source snapshot is stored on this branch at [source-v2.0.1.tar.xz](source-v2.0.1.tar.xz).

From the repository root on the MacBook, extract the editable source tree:

```bash
tar -xJf hmi-edge/source-v2.0.1.tar.xz -C .
cd hmi-edge
bash test.sh
bash run_local.sh
```

The self-hosted Mac CI workflow extracts this same archive into its temporary workspace and runs shell syntax, Python compilation, JavaScript syntax and all 18 Python/integration/frontend-contract tests.

The module is isolated from the existing Simulator_EA_INV runtime and database. Physical Orange Pi installation, OS selection, static IP and native Haiwell tag acceptance remain separate commissioning gates.
