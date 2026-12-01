#!/usr/bin/env python3
"""Automatrix HMI Edge v2 — lightweight HMI ingest / Modbus / SQLite historian."""
import csv
import contextlib
import hashlib
import io
import ipaddress
import json
import math
import os
import re
import secrets
import socket
import struct
import tempfile
import threading
import time
import urllib.parse
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
WEB_DIR = APP_DIR / "web"
DATA_DIR = Path(os.environ.get("AUTOMATRIX_DATA_DIR", str(APP_DIR / "data")))
CONFIG_PATH = DATA_DIR / "config.json"
DB_PATH = DATA_DIR / "history.sqlite3"
APP_VERSION = "2.0.2"

DEFAULT_REGISTERS = [
    {"name": "voltage", "label": "Voltage", "function": 4, "address": 0, "data_type": "uint16", "scale": 0.1, "offset": 0, "unit": "V", "word_order": "big"},
    {"name": "current", "label": "Current", "function": 4, "address": 1, "data_type": "uint16", "scale": 0.01, "offset": 0, "unit": "A", "word_order": "big"},
    {"name": "active_power", "label": "Active Power", "function": 4, "address": 2, "data_type": "int16", "scale": 0.1, "offset": 0, "unit": "kW", "word_order": "big"},
    {"name": "frequency", "label": "Frequency", "function": 4, "address": 3, "data_type": "uint16", "scale": 0.01, "offset": 0, "unit": "Hz", "word_order": "big"},
    {"name": "energy_import", "label": "Energy Import", "function": 4, "address": 4, "data_type": "uint32", "scale": 1, "offset": 0, "unit": "kWh", "word_order": "big"}
]
DEFAULT_CONFIG = {
    "mode": "demo", "host": "192.168.1.100", "port": 502, "unit_id": 1,
    "poll_interval": 5, "timeout": 1.5, "retention_days": 30,
    "hmi_stale_seconds": 30, "ingest_token": "", "registers": DEFAULT_REGISTERS
}
ALLOWED_TYPES = {"uint16": 1, "int16": 1, "uint32": 2, "int32": 2, "float32": 2}
NAME_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_]{0,39}$")
CONFIG_LOCK = threading.RLock()
DEMO_START = time.time()


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def parse_timestamp(value):
    if value is None:
        return time.time()
    if isinstance(value, (int, float)):
        number = float(value)
        return number / 1000.0 if number > 100000000000 else number
    text = str(value).strip()
    try:
        number = float(text)
        return number / 1000.0 if number > 100000000000 else number
    except ValueError:
        pass
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp()


def iso_from_epoch(epoch):
    return datetime.fromtimestamp(float(epoch), timezone.utc).isoformat(timespec="seconds")


def ensure_data_dir():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(str(DATA_DIR), 0o750)
    except OSError:
        pass


class ConfigManager:
    def __init__(self, path):
        self.path = Path(path)
        self.lock = threading.RLock()
        ensure_data_dir()
        if not self.path.exists():
            if os.environ.get("AUTOMATRIX_REQUIRE_CONFIG", "").strip() == "1":
                raise RuntimeError(
                    "Required persistent configuration is missing; refusing to create a DEMO configuration."
                )
            self.save(DEFAULT_CONFIG)

    def get(self):
        with self.lock:
            if not self.path.exists():
                if os.environ.get("AUTOMATRIX_REQUIRE_CONFIG", "").strip() == "1":
                    raise RuntimeError(
                        "Required persistent configuration is missing; refusing to fall back to DEMO."
                    )
                return json.loads(json.dumps(DEFAULT_CONFIG))
            try:
                with self.path.open("r", encoding="utf-8") as handle:
                    data = json.load(handle)
                merged = json.loads(json.dumps(DEFAULT_CONFIG))
                merged.update(data)
                if os.environ.get("AUTOMATRIX_REQUIRE_CONFIG", "").strip() == "1":
                    if merged.get("mode") != "hmi_push":
                        raise ValueError("This production host requires hmi_push mode; DEMO and Modbus polling are disabled.")
                    if len(str(merged.get("ingest_token", ""))) < 43:
                        raise ValueError("Production HMI Push requires an API token generated from at least 32 random bytes.")
                return merged
            except Exception as exc:
                raise RuntimeError(
                    "Unable to read application configuration %s: %s" % (self.path, exc)
                ) from exc

    def save(self, config):
        current = self.get()
        # An empty token in the UI means keep the existing secret, not erase it.
        if not config.get("ingest_token"):
            config = dict(config)
            config["ingest_token"] = current.get("ingest_token", "")
        clean = validate_config(config)
        with self.lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            temp = self.path.with_suffix(".tmp")
            with temp.open("w", encoding="utf-8") as handle:
                json.dump(clean, handle, indent=2)
                handle.flush()
                os.fsync(handle.fileno())
            try:
                os.chmod(str(temp), 0o600)
            except OSError:
                pass
            os.replace(str(temp), str(self.path))
        return clean


def validate_config(data):
    if not isinstance(data, dict):
        raise ValueError("Configuration must be a JSON object.")
    mode = data.get("mode", "demo")
    if mode not in ("demo", "modbus", "hmi_push"):
        raise ValueError("Mode must be demo, hmi_push or modbus.")
    host = str(data.get("host", DEFAULT_CONFIG["host"])).strip()
    if len(host) > 253 or any(ch.isspace() for ch in host):
        raise ValueError("Invalid Modbus host.")
    port = int(data.get("port", 502))
    unit_id = int(data.get("unit_id", 1))
    poll_interval = float(data.get("poll_interval", 5))
    timeout = float(data.get("timeout", 1.5))
    retention_days = int(data.get("retention_days", 30))
    hmi_stale_seconds = int(data.get("hmi_stale_seconds", 30))
    ingest_token = str(data.get("ingest_token", "")).strip()
    if not (1 <= port <= 65535):
        raise ValueError("Port must be between 1 and 65535.")
    if not (0 <= unit_id <= 247):
        raise ValueError("Slave/Unit ID must be between 0 and 247.")
    if not (1 <= poll_interval <= 3600):
        raise ValueError("Poll interval must be between 1 and 3600 seconds.")
    if not (0.2 <= timeout <= 10):
        raise ValueError("Timeout must be between 0.2 and 10 seconds.")
    if not (1 <= retention_days <= 365):
        raise ValueError("Retention must be between 1 and 365 days.")
    if not (5 <= hmi_stale_seconds <= 3600):
        raise ValueError("HMI stale timeout must be between 5 and 3600 seconds.")
    if len(ingest_token) > 128:
        raise ValueError("Ingest token must be 128 characters or fewer.")
    if os.environ.get("AUTOMATRIX_REQUIRE_CONFIG", "").strip() == "1":
        if mode != "hmi_push":
            raise ValueError("This production host requires hmi_push mode; DEMO and Modbus polling are disabled.")
        if len(ingest_token) < 43:
            raise ValueError("Production HMI Push requires an API token generated from at least 32 random bytes.")
    if mode == "hmi_push" and len(ingest_token) < 16:
        raise ValueError("Set an HMI API token of at least 16 characters before enabling HMI Push mode.")
    regs = data.get("registers", DEFAULT_REGISTERS)
    if not isinstance(regs, list) or not regs or len(regs) > 100:
        raise ValueError("Provide between 1 and 100 register definitions.")
    cleaned_regs, seen = [], set()
    for item in regs:
        if not isinstance(item, dict):
            raise ValueError("Each register definition must be an object.")
        name = str(item.get("name", "")).strip()
        if not NAME_RE.match(name):
            raise ValueError("Register name must start with a letter and contain only letters, numbers and underscores.")
        if name in seen:
            raise ValueError("Register names must be unique.")
        seen.add(name)
        function = int(item.get("function", 4))
        address = int(item.get("address", 0))
        data_type = str(item.get("data_type", "uint16"))
        if function not in (3, 4):
            raise ValueError("Only Modbus function 3 and 4 reads are supported.")
        if not (0 <= address <= 65535):
            raise ValueError("Register address must be between 0 and 65535.")
        if data_type not in ALLOWED_TYPES:
            raise ValueError("Unsupported data type: " + data_type)
        if address + ALLOWED_TYPES[data_type] > 65536:
            raise ValueError("Register address range is out of bounds.")
        scale, offset = float(item.get("scale", 1)), float(item.get("offset", 0))
        if not math.isfinite(scale) or not math.isfinite(offset):
            raise ValueError("Scale and offset must be finite numbers.")
        word_order = str(item.get("word_order", "big"))
        if word_order not in ("big", "little"):
            raise ValueError("word_order must be big or little.")
        cleaned_regs.append({
            "name": name, "label": str(item.get("label", name))[:48],
            "function": function, "address": address, "data_type": data_type,
            "scale": scale, "offset": offset, "unit": str(item.get("unit", ""))[:12],
            "word_order": word_order
        })
    return {
        "mode": mode, "host": host, "port": port, "unit_id": unit_id,
        "poll_interval": poll_interval, "timeout": timeout,
        "retention_days": retention_days, "hmi_stale_seconds": hmi_stale_seconds,
        "ingest_token": ingest_token, "registers": cleaned_regs
    }


def public_config(config):
    result = dict(config)
    result["ingest_token_configured"] = bool(result.pop("ingest_token", ""))
    return result


def recv_exact(sock, count):
    chunks, remaining = [], count
    while remaining:
        chunk = sock.recv(remaining)
        if not chunk:
            raise ConnectionError("Modbus TCP connection closed unexpectedly.")
        chunks.append(chunk)
        remaining -= len(chunk)
    return b"".join(chunks)


class ModbusTCPClient:
    def __init__(self, host, port=502, unit_id=1, timeout=1.5):
        self.host, self.port = host, int(port)
        self.unit_id, self.timeout = int(unit_id), float(timeout)
        self.transaction_id = int(time.time() * 1000) & 0xFFFF

    def read_registers(self, function, address, quantity):
        if function not in (3, 4):
            raise ValueError("Only function 3 and 4 are supported.")
        if not (1 <= quantity <= 125):
            raise ValueError("Modbus register quantity must be 1..125.")
        self.transaction_id = (self.transaction_id + 1) & 0xFFFF
        tid = self.transaction_id
        header = struct.pack(">HHHB", tid, 0, 6, self.unit_id)
        pdu = struct.pack(">BHH", function, int(address), int(quantity))
        with socket.create_connection((self.host, self.port), timeout=self.timeout) as sock:
            sock.settimeout(self.timeout)
            sock.sendall(header + pdu)
            response_header = recv_exact(sock, 7)
            response_tid, protocol_id, length, unit_id = struct.unpack(">HHHB", response_header)
            if response_tid != tid or protocol_id != 0 or unit_id != self.unit_id:
                raise ValueError("Invalid Modbus TCP response header.")
            if length < 3 or length > 260:
                raise ValueError("Invalid Modbus TCP response length.")
            response_pdu = recv_exact(sock, length - 1)
        response_function = response_pdu[0]
        if response_function == (function | 0x80):
            exception_code = response_pdu[1] if len(response_pdu) > 1 else -1
            raise RuntimeError("Modbus exception code " + str(exception_code))
        if response_function != function:
            raise ValueError("Unexpected Modbus function in response.")
        byte_count, payload = response_pdu[1], response_pdu[2:]
        if byte_count != quantity * 2 or len(payload) != byte_count:
            raise ValueError("Modbus response register count mismatch.")
        return list(struct.unpack(">" + ("H" * quantity), payload))


def decode_registers(registers, data_type, word_order="big"):
    words = list(registers)
    if word_order == "little" and len(words) > 1:
        words.reverse()
    raw = b"".join(struct.pack(">H", int(word) & 0xFFFF) for word in words)
    formats = {"uint16": ">H", "int16": ">h", "uint32": ">I", "int32": ">i", "float32": ">f"}
    if data_type not in formats:
        raise ValueError("Unsupported data type: " + str(data_type))
    return struct.unpack(formats[data_type], raw[:struct.calcsize(formats[data_type])])[0]


class HistoryStore:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self):
        conn = __import__("sqlite3").connect(str(self.path), timeout=10)
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("PRAGMA busy_timeout=10000")
        return conn

    @contextlib.contextmanager
    def _connection(self):
        conn = self._connect()
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def _init_db(self):
        with self._connection() as conn:
            conn.execute("""CREATE TABLE IF NOT EXISTS samples (
                id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL,
                epoch REAL NOT NULL, source TEXT NOT NULL, quality TEXT NOT NULL,
                values_json TEXT NOT NULL, error TEXT, dedupe_key TEXT)""")
            columns = [row[1] for row in conn.execute("PRAGMA table_info(samples)").fetchall()]
            if "dedupe_key" not in columns:
                conn.execute("ALTER TABLE samples ADD COLUMN dedupe_key TEXT")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_samples_epoch ON samples(epoch)")
            conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_samples_dedupe ON samples(dedupe_key) WHERE dedupe_key IS NOT NULL")
            conn.execute("""CREATE TABLE IF NOT EXISTS measurements (
                sample_id INTEGER NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
                metric TEXT NOT NULL, value REAL NOT NULL, unit TEXT NOT NULL DEFAULT '',
                label TEXT NOT NULL DEFAULT '', PRIMARY KEY(sample_id, metric))""")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_measurements_metric_sample ON measurements(metric, sample_id)")
            # Backfill normalized measurements from pilot v1 sample JSON once.
            rows = conn.execute("SELECT id, values_json FROM samples WHERE id NOT IN (SELECT DISTINCT sample_id FROM measurements)").fetchall()
            for sample_id, values_json in rows:
                try:
                    values = json.loads(values_json)
                    for metric, item in values.items():
                        value = float(item.get("value"))
                        if math.isfinite(value):
                            conn.execute("INSERT OR IGNORE INTO measurements(sample_id,metric,value,unit,label) VALUES(?,?,?,?,?)",
                                         (sample_id, metric, value, str(item.get("unit", "")), str(item.get("label", metric))))
                except Exception:
                    continue

    def add_sample(self, source, quality, values, error=None, epoch=None, dedupe_key=None):
        epoch = float(epoch if epoch is not None else time.time())
        ts = iso_from_epoch(epoch)
        with self._connection() as conn:
            cur = conn.execute(
                "INSERT OR IGNORE INTO samples(ts,epoch,source,quality,values_json,error,dedupe_key) VALUES(?,?,?,?,?,?,?)",
                (ts, epoch, source, quality, json.dumps(values, separators=(",", ":")), error, dedupe_key)
            )
            if cur.rowcount == 0:
                return False
            sample_id = cur.lastrowid
            for metric, item in values.items():
                conn.execute("INSERT INTO measurements(sample_id,metric,value,unit,label) VALUES(?,?,?,?,?)",
                             (sample_id, metric, float(item["value"]), str(item.get("unit", "")), str(item.get("label", metric))))
        return True

    def latest(self):
        with self._connection() as conn:
            row = conn.execute("SELECT id,ts,epoch,source,quality,values_json,error FROM samples ORDER BY id DESC LIMIT 1").fetchone()
        return self._row_to_dict(row) if row else None

    def history(self, limit=120, start_epoch=None, end_epoch=None):
        limit = max(1, min(int(limit), 20000))
        clauses, args = [], []
        if start_epoch is not None:
            clauses.append("epoch >= ?"); args.append(float(start_epoch))
        if end_epoch is not None:
            clauses.append("epoch <= ?"); args.append(float(end_epoch))
        where = (" WHERE " + " AND ".join(clauses)) if clauses else ""
        args.append(limit)
        with self._connection() as conn:
            rows = conn.execute("SELECT id,ts,epoch,source,quality,values_json,error FROM samples" + where + " ORDER BY id DESC LIMIT ?", args).fetchall()
        rows.reverse()
        return [self._row_to_dict(row) for row in rows]

    def _row_to_dict(self, row):
        return {"id": row[0], "ts": row[1], "epoch": row[2], "source": row[3],
                "quality": row[4], "values": json.loads(row[5]), "error": row[6]}

    def metrics(self):
        with self._connection() as conn:
            rows = conn.execute("SELECT metric,MAX(label),MAX(unit),COUNT(*) FROM measurements GROUP BY metric ORDER BY metric").fetchall()
        return [{"key": r[0], "label": r[1], "unit": r[2], "count": r[3]} for r in rows]

    def analytics(self, metric, start_epoch, end_epoch, bucket_seconds):
        duration = max(1.0, float(end_epoch) - float(start_epoch))
        with self._connection() as conn:
            base = "FROM measurements m JOIN samples s ON s.id=m.sample_id WHERE m.metric=? AND s.epoch>=? AND s.epoch<=?"
            params = (metric, float(start_epoch), float(end_epoch))
            aggregate = conn.execute("SELECT COUNT(*),AVG(m.value),MIN(m.value),MAX(m.value) " + base, params).fetchone()
            count, avg, minimum, maximum = aggregate
            first = conn.execute("SELECT s.epoch,m.value,m.unit,m.label,s.quality FROM measurements m JOIN samples s ON s.id=m.sample_id WHERE m.metric=? AND s.epoch>=? AND s.epoch<=? ORDER BY s.epoch ASC,s.id ASC LIMIT 1", params).fetchone()
            last = conn.execute("SELECT s.epoch,m.value,m.unit,m.label,s.quality FROM measurements m JOIN samples s ON s.id=m.sample_id WHERE m.metric=? AND s.epoch>=? AND s.epoch<=? ORDER BY s.epoch DESC,s.id DESC LIMIT 1", params).fetchone()
            bucket = max(1, int(bucket_seconds))
            rows = conn.execute("""SELECT CAST(s.epoch / ? AS INTEGER) * ? AS bucket_epoch,
                AVG(m.value),MIN(m.value),MAX(m.value),COUNT(*),
                (SELECT m2.value FROM measurements m2 JOIN samples s2 ON s2.id=m2.sample_id
                 WHERE m2.metric=? AND s2.epoch>=? AND s2.epoch<=?
                   AND CAST(s2.epoch / ? AS INTEGER) * ? = CAST(s.epoch / ? AS INTEGER) * ?
                 ORDER BY s2.epoch DESC,s2.id DESC LIMIT 1)
                """ + base + " GROUP BY bucket_epoch ORDER BY bucket_epoch",
                (bucket,bucket,metric,float(start_epoch),float(end_epoch),bucket,bucket,bucket,bucket,
                 metric,float(start_epoch),float(end_epoch))).fetchall()
            quality_rows = conn.execute("SELECT s.quality,COUNT(*) FROM samples s JOIN measurements m ON m.sample_id=s.id WHERE m.metric=? AND s.epoch>=? AND s.epoch<=? GROUP BY s.quality", params).fetchall()
            previous_start = float(start_epoch) - duration
            previous = conn.execute("SELECT COUNT(*),AVG(m.value),MIN(m.value),MAX(m.value) "
                                    "FROM measurements m JOIN samples s ON s.id=m.sample_id "
                                    "WHERE m.metric=? AND s.epoch>=? AND s.epoch<?",
                                    (metric, previous_start, float(start_epoch))).fetchone()
        if not count:
            return {"metric": metric, "range": {"from": start_epoch, "to": end_epoch}, "unit": "", "label": metric,
                    "summary": None, "comparison": None, "buckets": [], "quality": {}}
        first_value, last_value = float(first[1]), float(last[1])
        delta = last_value - first_value
        percent = (delta / abs(first_value) * 100.0) if abs(first_value) > 1e-12 else None
        direction = "rising" if delta > max(1e-9, abs(first_value) * 0.001) else ("falling" if delta < -max(1e-9, abs(first_value) * 0.001) else "stable")
        prev_count, prev_avg, prev_min, prev_max = previous
        comparison = None
        if prev_count:
            avg_change = float(avg) - float(prev_avg)
            avg_pct = (avg_change / abs(float(prev_avg)) * 100.0) if abs(float(prev_avg)) > 1e-12 else None
            comparison = {"count": prev_count, "average": prev_avg, "average_change": avg_change, "average_change_percent": avg_pct}
        unit = str(last[2] or "")
        is_energy_counter = unit.strip().lower() in ("wh", "kwh", "mwh", "gwh")
        return {
            "metric": metric, "range": {"from": start_epoch, "to": end_epoch},
            "unit": unit, "label": last[3],
            "summary": {"count": count, "average": float(avg), "min": float(minimum), "max": float(maximum),
                        "first": first_value, "last": last_value, "delta": delta, "change_percent": percent,
                        "direction": direction, "first_ts": first[0], "last_ts": last[0],
                        "counter_reset": bool(is_energy_counter and delta < 0)},
            "comparison": comparison,
            "buckets": [{"epoch": int(r[0]), "average": float(r[1]), "min": float(r[2]), "max": float(r[3]), "count": int(r[4]), "last": float(r[5])} for r in rows],
            "quality": {r[0]: r[1] for r in quality_rows}
        }

    def iter_export_rows(self, start_epoch=None, end_epoch=None, metric=None, batch_size=5000):
        clauses, args = [], []
        if start_epoch is not None:
            clauses.append("s.epoch>=?"); args.append(float(start_epoch))
        if end_epoch is not None:
            clauses.append("s.epoch<=?"); args.append(float(end_epoch))
        if metric:
            clauses.append("m.metric=?"); args.append(metric)
        where = (" WHERE " + " AND ".join(clauses)) if clauses else ""
        with self._connection() as conn:
            cursor = conn.execute("SELECT s.ts,s.source,s.quality,m.metric,m.value,m.unit,s.error FROM samples s LEFT JOIN measurements m ON m.sample_id=s.id" + where + " ORDER BY s.epoch ASC", args)
            while True:
                batch = cursor.fetchmany(max(100, min(int(batch_size), 20000)))
                if not batch:
                    break
                for row in batch:
                    yield row

    def cleanup(self, retention_days):
        cutoff = time.time() - int(retention_days) * 86400
        with self._connection() as conn:
            conn.execute("DELETE FROM samples WHERE epoch < ?", (cutoff,))

    def stats(self):
        with self._connection() as conn:
            count = conn.execute("SELECT COUNT(*) FROM samples").fetchone()[0]
            first = conn.execute("SELECT MIN(epoch) FROM samples").fetchone()[0]
            last = conn.execute("SELECT MAX(epoch) FROM samples").fetchone()[0]
        return {"samples": count, "oldest_epoch": first, "newest_epoch": last}


def demo_values():
    t = time.time()
    day = (t % 86400) / 86400.0
    solar_curve = max(0.0, math.sin(math.pi * max(0.0, min(1.0, (day - 0.23) / 0.54))))
    solar = 18.0 * solar_curve
    load = 23.0 + 4.2 * math.sin(t / 71.0) + 2.5 * math.sin(t / 19.0)
    generator = 0.0 if solar > 3 else max(0.0, 5.5 + 1.5 * math.sin(t / 53.0))
    grid = max(-8.0, load - solar - generator)
    voltage = 400.0 + 3.0 * math.sin(t / 17.0) + 0.8 * math.sin(t / 5.0)
    current = max(0.0, load * 1000 / max(1, voltage * 1.732 * 0.92))
    power_factor = min(0.999, max(0.82, 0.94 + 0.025 * math.sin(t / 29.0)))
    frequency = 50.0 + 0.035 * math.sin(t / 23.0)
    # Counters advance slowly and monotonically in demo mode.
    elapsed = max(0.0, t - DEMO_START)
    energy_import = 1250.0 + elapsed * 0.0018
    energy_export = 382.0 + elapsed * 0.00045
    values = {
        "voltage": (voltage, "V", "Average Grid Line Voltage (L-L)"),
        "current": (current, "A", "Grid Current"),
        "active_power": (load, "kW", "Load Power"),
        "frequency": (frequency, "Hz", "Frequency"),
        "power_factor": (power_factor, "PF", "Power Factor"),
        "grid_power": (grid, "kW", "Grid Power"),
        "solar_power": (solar, "kW", "Solar Power"),
        "generator_power": (generator, "kW", "Generator Power"),
        "load_power": (load, "kW", "Load Power"),
        "reactive_power": (load * math.tan(math.acos(power_factor)), "kVAR", "Reactive Power"),
        "apparent_power": (load / power_factor, "kVA", "Apparent Power"),
        "energy_import": (energy_import, "kWh", "Grid Import"),
        "energy_export": (energy_export, "kWh", "Grid Export")
    }
    return {key: {"value": round(float(value), 5), "unit": unit, "label": label} for key, (value, unit, label) in values.items()}


def normalize_ingest(payload):
    if not isinstance(payload, dict):
        raise ValueError("Payload must be a JSON object.")
    raw_values = payload.get("values")
    if not isinstance(raw_values, dict) or not raw_values or len(raw_values) > 100:
        raise ValueError("Provide between 1 and 100 named values.")
    values = {}
    for key, raw in raw_values.items():
        name = str(key)
        if not NAME_RE.match(name):
            raise ValueError("Invalid measurement key: " + name[:50])
        if isinstance(raw, dict):
            if isinstance(raw.get("value"), bool):
                raise ValueError("Boolean values are not valid measurements.")
            value = float(raw.get("value"))
            unit = str(raw.get("unit", ""))[:12]
            label = str(raw.get("label", name))[:48]
        else:
            if isinstance(raw, bool):
                raise ValueError("Boolean values are not valid measurements.")
            value, unit, label = float(raw), "", name
        if not math.isfinite(value):
            raise ValueError("Measurement values must be finite numbers.")
        values[name] = {"value": round(value, 6), "unit": unit, "label": label}
    epoch = parse_timestamp(payload.get("timestamp"))
    if not math.isfinite(epoch):
        raise ValueError("Timestamp must be a finite Unix or ISO-8601 value.")
    if epoch < time.time() - 366 * 86400 or epoch > time.time() + 86400:
        raise ValueError("Timestamp is outside the accepted 366-day past / 24-hour future window.")
    source = str(payload.get("source", "haiwell-hmi"))[:48]
    site = str(payload.get("site", "default"))[:64]
    quality = str(payload.get("quality", "good"))
    if quality not in ("good", "partial", "bad"):
        quality = "partial"
    identity = str(payload.get("event_id", ""))[:100]
    canonical = json.dumps({"site": site, "source": source, "epoch": epoch, "values": values, "event_id": identity}, sort_keys=True, separators=(",", ":"))
    dedupe_key = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    return source + " · " + site, site, quality, values, epoch, dedupe_key


class Poller:
    def __init__(self, config_manager, history_store):
        self.config_manager, self.history_store = config_manager, history_store
        self.lock = threading.Lock()
        self.state_lock = threading.RLock()
        self.state = {"online": False, "mode": "demo", "last_poll": None, "last_success": None,
                      "last_success_epoch": None, "last_error": None, "values": {}, "quality": "waiting", "source": "demo", "site": "Main Site"}
        latest = self.history_store.latest()
        if latest:
            self.state.update({"last_poll": latest["ts"], "last_success": latest["ts"],
                               "last_success_epoch": latest["epoch"], "values": latest["values"],
                               "quality": latest["quality"], "source": latest["source"],
                               "site": latest["source"].split(" · ", 1)[-1] if " · " in latest["source"] else "Main Site"})
        self.last_cleanup = 0

    def ingest(self, payload):
        config = self.config_manager.get()
        label, site, quality, values, epoch, dedupe_key = normalize_ingest(payload)
        inserted = self.history_store.add_sample(label, quality, values, None, epoch, dedupe_key)
        if inserted:
            if time.time() - self.last_cleanup > 3600:
                self.history_store.cleanup(config["retention_days"])
                self.last_cleanup = time.time()
            with self.state_lock:
                received_at = time.time()
                self.state.update({"online": True, "mode": "hmi_push", "last_poll": utc_now(),
                                   "last_success": iso_from_epoch(epoch), "last_success_epoch": received_at,
                                   "last_error": None, "values": values, "quality": quality,
                                   "source": "haiwell-hmi", "site": site})
        return {"accepted": inserted, "duplicate": not inserted, "timestamp": iso_from_epoch(epoch), "metrics": len(values)}

    def poll_once(self):
        if not self.lock.acquire(False):
            return self.get_state()
        try:
            config = self.config_manager.get()
            if config["mode"] == "hmi_push":
                return self.get_state()
            values, errors = {}, []
            source = config["mode"]
            if source == "demo":
                values, quality, online = demo_values(), "good", True
            else:
                client = ModbusTCPClient(config["host"], config["port"], config["unit_id"], config["timeout"])
                for reg in config["registers"]:
                    try:
                        quantity = ALLOWED_TYPES[reg["data_type"]]
                        raw_regs = client.read_registers(reg["function"], reg["address"], quantity)
                        raw_value = decode_registers(raw_regs, reg["data_type"], reg["word_order"])
                        value = raw_value * reg["scale"] + reg["offset"]
                        if not math.isfinite(float(value)):
                            raise ValueError("Decoded value is not finite.")
                        values[reg["name"]] = {"value": round(float(value), 6), "unit": reg["unit"], "label": reg["label"]}
                    except Exception as exc:
                        errors.append(reg["name"] + ": " + str(exc))
                online = len(values) > 0
                quality = "good" if not errors else ("partial" if online else "bad")
            error_text = "; ".join(errors)[:500] if errors else None
            self.history_store.add_sample(source, quality, values, error_text)
            now, epoch = utc_now(), time.time()
            with self.state_lock:
                self.state.update({"online": online, "mode": config["mode"], "last_poll": now,
                                   "last_success": now if online else self.state.get("last_success"),
                                   "last_success_epoch": epoch if online else self.state.get("last_success_epoch"),
                                   "last_error": error_text, "values": values,
                                   "quality": quality, "source": source})
            if time.time() - self.last_cleanup > 3600:
                self.history_store.cleanup(config["retention_days"])
                self.last_cleanup = time.time()
            return self.get_state()
        except Exception as exc:
            message = str(exc)[:500]
            try:
                config = self.config_manager.get()
                self.history_store.add_sample(config.get("mode", "unknown"), "bad", {}, message)
            except Exception:
                pass
            with self.state_lock:
                self.state.update({"online": False, "last_poll": utc_now(), "last_error": message, "quality": "bad"})
            return self.get_state()
        finally:
            self.lock.release()

    def get_state(self):
        with self.state_lock:
            state = json.loads(json.dumps(self.state))
        config = self.config_manager.get()
        if config["mode"] == "hmi_push":
            age = time.time() - (state.get("last_success_epoch") or 0)
            online = bool(state.get("last_success_epoch") and age <= config["hmi_stale_seconds"])
            state["online"] = online
            state["mode"] = "hmi_push"
            if state.get("last_success_epoch") and not online:
                state["quality"] = "stale"
                state["last_error"] = "No HMI payload received within %s seconds." % config["hmi_stale_seconds"]
            elif not state.get("last_success_epoch"):
                state["quality"] = "waiting"
                state["last_error"] = "Waiting for the first Haiwell HMI payload."
        return state


class PollWorker(threading.Thread):
    def __init__(self, poller, config_manager):
        super().__init__(daemon=True)
        self.poller, self.config_manager = poller, config_manager
        self.stop_event = threading.Event()

    def run(self):
        while not self.stop_event.is_set():
            started = time.time()
            self.poller.poll_once()
            interval = self.config_manager.get().get("poll_interval", 5)
            wait = max(0.2, float(interval) - (time.time() - started))
            self.stop_event.wait(min(wait, 2.0) if self.config_manager.get().get("mode") == "hmi_push" else wait)

    def stop(self):
        self.stop_event.set()


ensure_data_dir()
CONFIG = ConfigManager(CONFIG_PATH)
HISTORY = HistoryStore(DB_PATH)
POLLER = Poller(CONFIG, HISTORY)
WORKER = None


def parse_range(params):
    ranges = {"1h": 3600, "6h": 21600, "24h": 86400, "7d": 604800, "30d": 2592000, "90d": 7776000}
    name = params.get("range", ["24h"])[0]
    if name not in ranges:
        raise ValueError("Range must be 1h, 6h, 24h, 7d, 30d or 90d.")
    end_epoch = time.time()
    start_epoch = end_epoch - ranges[name]
    if "from" in params:
        start_epoch = parse_timestamp(params["from"][0])
    if "to" in params:
        end_epoch = parse_timestamp(params["to"][0])
    if end_epoch <= start_epoch:
        raise ValueError("End time must be later than start time.")
    if end_epoch - start_epoch > 366 * 86400:
        raise ValueError("Analytics range cannot exceed 366 days.")
    return name, start_epoch, end_epoch


def default_bucket(duration):
    if duration <= 3600: return 30
    if duration <= 21600: return 120
    if duration <= 86400: return 300
    if duration <= 604800: return 1800
    if duration <= 2592000: return 7200
    return 21600


class RequestHandler(BaseHTTPRequestHandler):
    server_version = "AutomatrixEdge/2.0.2"
    sys_version = ""

    def end_headers(self):
        # Apply browser hardening to every response. Cross-origin access is
        # enabled only for the token-protected HMI ingest endpoint.
        self.send_header("X-Content-Type-Options", "nosniff")
        is_hmi_view = bool(getattr(self, "allow_hmi_view_frame", False))
        if not is_hmi_view:
            self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        frame_ancestors = (
            os.environ.get("AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS", "'none'").strip() or "'none'"
            if is_hmi_view else "'none'"
        )
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors " + frame_ancestors)
        if getattr(self, "_cors_enabled", False):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-API-Key")
            self.send_header("Access-Control-Max-Age", "600")
        super().end_headers()

    def _same_origin_admin_request(self):
        origin = self.headers.get("Origin")
        fetch_site = self.headers.get("Sec-Fetch-Site", "").lower()
        if fetch_site and fetch_site not in ("same-origin", "none"):
            return False
        if not origin:
            return True  # CLI/service clients without browser Origin headers.
        parsed = urllib.parse.urlparse(origin)
        host = self.headers.get("Host", "").lower()
        return parsed.scheme in ("http", "https") and bool(parsed.netloc) and parsed.netloc.lower() == host

    def log_message(self, fmt, *args):
        print("[%s] %s" % (self.log_date_time_string(), fmt % args))

    def _send(self, status, body, content_type="application/json; charset=utf-8"):
        payload = body.encode("utf-8") if isinstance(body, str) else body
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(payload)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _json(self, status, obj):
        return self._send(status, json.dumps(obj, ensure_ascii=False, allow_nan=False).encode("utf-8"))

    def _read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length < 1 or length > 65536:
            raise ValueError("Request body must be between 1 and 65536 bytes.")
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_OPTIONS(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != "/api/ingest":
            return self._json(404, {"error": "CORS is not enabled for this endpoint."})
        self._cors_enabled = True
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)
        path = parsed.path
        try:
            if path == "/api/health":
                return self._json(200, {"ok": True, "app": "Automatrix HMI Edge", "version": APP_VERSION})
            if path == "/api/status":
                state = POLLER.get_state()
                state["config"] = public_config(CONFIG.get())
                state["database_bytes"] = sum(p.stat().st_size for p in DATA_DIR.glob("history.sqlite3*") if p.is_file())
                state["database"] = HISTORY.stats()
                state["metrics"] = HISTORY.metrics()
                return self._json(200, state)
            if path == "/api/latest":
                return self._json(200, HISTORY.latest() or {})
            if path == "/api/history":
                limit = int(params.get("limit", ["500"])[0])
                return self._json(200, {"samples": HISTORY.history(limit)})
            if path == "/api/analytics":
                metric = params.get("metric", [""])[0]
                if not NAME_RE.match(metric):
                    raise ValueError("Select a valid metric.")
                range_name, start_epoch, end_epoch = parse_range(params)
                duration = end_epoch - start_epoch
                bucket = int(params.get("bucket", [str(default_bucket(duration))])[0])
                if not (1 <= bucket <= 86400):
                    raise ValueError("Bucket must be between 1 and 86400 seconds.")
                result = HISTORY.analytics(metric, start_epoch, end_epoch, bucket)
                result["range_name"] = range_name
                return self._json(200, result)
            if path == "/api/export.csv":
                return self._export_csv(params)
            if path.startswith("/api/"):
                return self._json(404, {"error": "API endpoint not found."})
            return self._serve_static(path)
        except (ValueError, TypeError, OverflowError) as exc:
            return self._json(400, {"error": str(exc)})
        except Exception as exc:
            return self._json(500, {"error": "Internal server error: " + str(exc)[:200]})

    def _serve_static(self, url_path):
        if url_path == "/":
            url_path = "/index.html"
        relative = urllib.parse.unquote(url_path.lstrip("/"))
        target = (WEB_DIR / relative).resolve()
        try:
            target.relative_to(WEB_DIR.resolve())
        except ValueError:
            return self._send(403, "Forbidden", "text/plain; charset=utf-8")
        if not target.is_file():
            return self._send(404, "Not found", "text/plain; charset=utf-8")
        content_types = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
                         ".js": "application/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
                         ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon"}
        try:
            return self._send(200, target.read_bytes(), content_types.get(target.suffix.lower(), "application/octet-stream"))
        except OSError:
            return self._send(500, "Unable to read file.", "text/plain; charset=utf-8")

    def _export_csv(self, params):
        metric = params.get("metric", [""])[0] or None
        if metric and not NAME_RE.match(metric):
            raise ValueError("Invalid metric name.")
        _, start_epoch, end_epoch = parse_range(params) if "range" in params or "from" in params or "to" in params else ("all", None, None)
        # Build on the data volume rather than RAM; stream the finished file to the client.
        with tempfile.TemporaryFile(dir=str(DATA_DIR)) as temp:
            text_stream = io.TextIOWrapper(temp, encoding="utf-8", newline="")
            try:
                writer = csv.writer(text_stream)
                writer.writerow(["timestamp_utc", "source", "quality", "metric", "value", "unit", "error"])
                for row in HISTORY.iter_export_rows(start_epoch, end_epoch, metric):
                    writer.writerow(row)
                text_stream.flush()
                size = os.fstat(temp.fileno()).st_size
                temp.seek(0)
                self.send_response(200)
                self.send_header("Content-Type", "text/csv; charset=utf-8")
                self.send_header("Content-Disposition", 'attachment; filename="automatrix-hmi-edge-history.csv"')
                self.send_header("Content-Length", str(size))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                try:
                    while True:
                        chunk = temp.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    pass
            finally:
                text_stream.detach()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        try:
            if parsed.path in ("/api/config", "/api/poll") and not self._same_origin_admin_request():
                return self._json(403, {"ok": False, "error": "Cross-origin administrative requests are not allowed."})
            if parsed.path == "/api/config":
                payload = self._read_json()
                saved = CONFIG.save(payload)
                return self._json(200, {"ok": True, "config": public_config(saved), "message": "Configuration saved."})
            if parsed.path == "/api/poll":
                state = POLLER.poll_once()
                return self._json(200, {"ok": True, "state": state})
            if parsed.path == "/api/ingest":
                self._cors_enabled = True
                payload = self._read_json()
                config = CONFIG.get()
                expected = config.get("ingest_token", "")
                supplied = self.headers.get("X-API-Key", "") or str(payload.get("token", ""))
                if config.get("mode") != "hmi_push":
                    return self._json(409, {"ok": False, "error": "Select Haiwell HMI Push mode before accepting HMI payloads."})
                if not expected:
                    return self._json(403, {"ok": False, "error": "Configure an HMI API token before accepting data."})
                if not secrets.compare_digest(str(supplied), str(expected)):
                    return self._json(401, {"ok": False, "error": "Invalid HMI API token."})
                result = POLLER.ingest(payload)
                return self._json(200, {"ok": True, **result})
            return self._json(404, {"error": "API endpoint not found."})
        except (ValueError, TypeError, OverflowError, KeyError) as exc:
            return self._json(400, {"ok": False, "error": str(exc)})
        except Exception as exc:
            return self._json(500, {"ok": False, "error": "Internal server error: " + str(exc)[:200]})



class HMIIngestHandler(RequestHandler):
    """LAN-facing, ingest-only listener. Never exposes dashboard or admin APIs."""

    def _client_allowed(self):
        allowed = _configured_allowed_ips("AUTOMATRIX_HMI_INGEST_ALLOWED_IPS")
        try:
            peer = str(ipaddress.ip_address(self.client_address[0]))
        except ValueError:
            return False
        return bool(allowed) and peer in allowed

    def _is_ingest_path(self):
        return urllib.parse.urlparse(self.path).path == "/api/ingest"

    def do_GET(self):
        return self._json(404, {"error": "Only the HMI ingest endpoint is exposed on this listener."})

    def do_POST(self):
        if not self._client_allowed():
            return self._json(403, {"ok": False, "error": "HMI source IP is not allowed."})
        if not self._is_ingest_path():
            return self._json(404, {"ok": False, "error": "Only /api/ingest is exposed on this listener."})
        return super().do_POST()

    def do_OPTIONS(self):
        if not self._client_allowed():
            return self._json(403, {"error": "HMI source IP is not allowed."})
        if not self._is_ingest_path():
            return self._json(404, {"error": "CORS is not enabled for this endpoint."})
        return super().do_OPTIONS()



class HMIViewHandler(RequestHandler):
    """LAN-facing read-only dashboard for the Haiwell HTML/WebView object."""
    allow_hmi_view_frame = True
    STATIC_PATHS = {"/", "/index.html", "/app.js", "/style.css"}
    API_PATHS = {
        "/api/health", "/api/status", "/api/latest", "/api/history",
        "/api/analytics", "/api/export.csv"
    }

    def _client_allowed(self):
        allowed = _configured_allowed_ips("AUTOMATRIX_HMI_VIEW_ALLOWED_IPS")
        try:
            peer = str(ipaddress.ip_address(self.client_address[0]))
        except ValueError:
            return False
        return bool(allowed) and peer in allowed

    def _view_path_allowed(self):
        path = urllib.parse.urlparse(self.path).path
        return path in self.STATIC_PATHS or path in self.API_PATHS

    def do_GET(self):
        if not self._client_allowed():
            return self._json(403, {"error": "HMI WebView source IP is not allowed."})
        if not self._view_path_allowed():
            return self._json(404, {"error": "This route is not exposed on the read-only HMI WebView."})
        return super().do_GET()

    def do_POST(self):
        if not self._client_allowed():
            return self._json(403, {"error": "HMI WebView source IP is not allowed."})
        return self._json(405, {"error": "The HMI WebView listener is read-only."})

    def do_OPTIONS(self):
        if not self._client_allowed():
            return self._json(403, {"error": "HMI WebView source IP is not allowed."})
        return self._json(405, {"error": "Cross-origin requests are not enabled on the read-only HMI WebView."})


def _configured_allowed_ips(environment_name, environment=None):
    environment = os.environ if environment is None else environment
    raw = environment.get(environment_name, "")
    allowed = set()
    for item in raw.split(","):
        item = item.strip()
        if not item:
            continue
        try:
            allowed.add(str(ipaddress.ip_address(item)))
        except ValueError as exc:
            raise RuntimeError("%s must contain comma-separated IP addresses, not CIDR ranges or hostnames." % environment_name) from exc
    return allowed


def _listener_port(environment, name, default):
    try:
        value = int(environment.get(name, str(default)))
    except (TypeError, ValueError) as exc:
        raise RuntimeError("%s must be an integer TCP port." % name) from exc
    if not (1 <= value <= 65535):
        raise RuntimeError("%s must be between 1 and 65535." % name)
    return value


def listener_settings(environment=None):
    """Validate listener bindings before opening sockets; admin must remain loopback-only."""
    environment = os.environ if environment is None else environment
    admin_bind = str(environment.get("AUTOMATRIX_BIND", "127.0.0.1")).strip()
    try:
        admin_ip = ipaddress.ip_address(admin_bind)
    except ValueError as exc:
        raise RuntimeError("AUTOMATRIX_BIND must be a loopback IP address.") from exc
    if not admin_ip.is_loopback or admin_ip.version != 4:
        raise RuntimeError("Historian administration must bind to IPv4 loopback only (127.0.0.1).")

    admin_port = _listener_port(environment, "AUTOMATRIX_PORT", 8080)
    ingest_bind = str(environment.get("AUTOMATRIX_HMI_INGEST_BIND", "")).strip()
    ingest_port = _listener_port(environment, "AUTOMATRIX_HMI_INGEST_PORT", 8081)
    view_bind = str(environment.get("AUTOMATRIX_HMI_VIEW_BIND", "")).strip()
    view_port = _listener_port(environment, "AUTOMATRIX_HMI_VIEW_PORT", 8082)

    for name, bind in (
        ("AUTOMATRIX_HMI_INGEST_BIND", ingest_bind),
        ("AUTOMATRIX_HMI_VIEW_BIND", view_bind),
    ):
        if bind:
            try:
                ipaddress.ip_address(bind)
            except ValueError as exc:
                raise RuntimeError("%s must be an IP address." % name) from exc

    if ingest_bind:
        if not _configured_allowed_ips("AUTOMATRIX_HMI_INGEST_ALLOWED_IPS", environment):
            raise RuntimeError("HMI ingest listener requires an explicit source-IP allowlist.")
        if ingest_port == admin_port:
            raise RuntimeError("HMI ingest port must differ from the administration port.")
    if view_bind:
        if not _configured_allowed_ips("AUTOMATRIX_HMI_VIEW_ALLOWED_IPS", environment):
            raise RuntimeError("HMI WebView requires an explicit source-IP allowlist.")
        if view_port == admin_port or (ingest_bind and view_port == ingest_port):
            raise RuntimeError("HMI WebView port must differ from administration and ingest ports.")

    return {
        "admin_bind": admin_bind,
        "admin_port": admin_port,
        "ingest_bind": ingest_bind,
        "ingest_port": ingest_port,
        "view_bind": view_bind,
        "view_port": view_port,
        "view_frame_ancestors": str(environment.get("AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS", "'none'")).strip() or "'none'",
    }


def main():
    global WORKER
    settings = listener_settings()
    CONFIG.get()  # Fail closed before opening listeners if production config is missing, corrupt or not HMI Push.
    host = settings["admin_bind"]
    port = settings["admin_port"]
    ingest_bind = settings["ingest_bind"]
    ingest_port = settings["ingest_port"]
    view_bind = settings["view_bind"]
    view_port = settings["view_port"]
    WORKER = PollWorker(POLLER, CONFIG)
    WORKER.start()
    server = None
    ingest_server = None
    view_server = None
    try:
        server = ThreadingHTTPServer((host, port), RequestHandler)
        server.daemon_threads = True
        if ingest_bind:
            ingest_server = ThreadingHTTPServer((ingest_bind, ingest_port), HMIIngestHandler)
            ingest_server.daemon_threads = True
            ingest_thread = threading.Thread(target=ingest_server.serve_forever, name="hmi-ingest", daemon=True)
            ingest_thread.start()
            print("HMI ingest-only listener on http://%s:%s; allowed peers: %s" % (
                ingest_bind, ingest_port, os.environ.get("AUTOMATRIX_HMI_INGEST_ALLOWED_IPS", "")))
        if view_bind:
            view_server = ThreadingHTTPServer((view_bind, view_port), HMIViewHandler)
            view_server.daemon_threads = True
            view_thread = threading.Thread(target=view_server.serve_forever, name="hmi-view", daemon=True)
            view_thread.start()
            print("HMI read-only WebView on http://%s:%s; allowed peers: %s" % (
                view_bind, view_port, os.environ.get("AUTOMATRIX_HMI_VIEW_ALLOWED_IPS", "")))
        print("Automatrix HMI Edge v%s running on http://%s:%s" % (APP_VERSION, host, port))
        print("Mode: %s | Data: %s" % (CONFIG.get()["mode"], DATA_DIR))
        server.serve_forever()
    except KeyboardInterrupt:
        print("Stopping...")
    finally:
        if view_server is not None:
            view_server.shutdown()
            view_server.server_close()
        if ingest_server is not None:
            ingest_server.shutdown()
            ingest_server.server_close()
        if server is not None:
            server.server_close()
        WORKER.stop()


if __name__ == "__main__":
    main()
