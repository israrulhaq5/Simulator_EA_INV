#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export AUTOMATRIX_BIND="${AUTOMATRIX_BIND:-127.0.0.1}"
export AUTOMATRIX_DATA_DIR="${AUTOMATRIX_DATA_DIR:-$PWD/data-bench}"
python3 - <<'PY'
import json, os, pathlib
p=pathlib.Path(os.environ['AUTOMATRIX_DATA_DIR'])/'config.json'
p.parent.mkdir(parents=True,exist_ok=True)
if p.exists():
    raise SystemExit('Bench configuration already exists; use run_local.sh with its data directory.')
cfg=json.loads(pathlib.Path('config.example.json').read_text())
cfg.update(mode='modbus',host='127.0.0.1',port=1502,unit_id=1)
p.write_text(json.dumps(cfg,indent=2));p.chmod(0o600)
PY
exec python3 app.py
