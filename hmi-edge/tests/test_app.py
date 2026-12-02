import os
import json
import math
import socket
import stat
import struct
import tempfile
import time
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
import threading
import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app


class FakeModbusHandler:
    def __init__(self, conn):
        self.conn = conn

    def run(self):
        try:
            header = app.recv_exact(self.conn, 7)
            tid, protocol, length, unit = struct.unpack(">HHHB", header)
            pdu = app.recv_exact(self.conn, length - 1)
            function, address, quantity = struct.unpack(">BHH", pdu)
            regs = [2300 + i for i in range(quantity)]
            payload = struct.pack(">" + ("H" * quantity), *regs)
            response_pdu = bytes([function, len(payload)]) + payload
            response_header = struct.pack(">HHHB", tid, 0, len(response_pdu) + 1, unit)
            self.conn.sendall(response_header + response_pdu)
        finally:
            self.conn.close()


class FakeServer(threading.Thread):
    def __init__(self):
        super().__init__(daemon=True)
        self.sock = socket.socket()
        self.sock.bind(("127.0.0.1", 0))
        self.sock.listen(5)
        self.port = self.sock.getsockname()[1]
        self.stop_event = threading.Event()

    def run(self):
        self.sock.settimeout(0.2)
        while not self.stop_event.is_set():
            try:
                conn, _ = self.sock.accept()
                threading.Thread(target=FakeModbusHandler(conn).run, daemon=True).start()
            except socket.timeout:
                continue
            except OSError:
                break

    def stop(self):
        self.stop_event.set()
        self.sock.close()


class EdgeTests(unittest.TestCase):
    def test_decode_register_types(self):
        self.assertEqual(app.decode_registers([1234], "uint16"), 1234)
        self.assertEqual(app.decode_registers([0xFFFF], "int16"), -1)
        self.assertEqual(app.decode_registers([0x0001, 0x0002], "uint32"), 65538)
        self.assertAlmostEqual(app.decode_registers([0x42F6, 0xE979], "float32"), 123.456, places=2)

    def test_little_word_order(self):
        self.assertEqual(app.decode_registers([0x0002, 0x0001], "uint32", "little"), 65538)

    def test_config_validation_and_hmi_token_gate(self):
        cfg = app.validate_config(app.DEFAULT_CONFIG)
        self.assertEqual(cfg["mode"], "demo")
        bad = dict(app.DEFAULT_CONFIG)
        bad["unit_id"] = 300
        with self.assertRaises(ValueError):
            app.validate_config(bad)
        hmi = dict(app.DEFAULT_CONFIG)
        hmi.update({"mode": "hmi_push", "ingest_token": "short"})
        with self.assertRaises(ValueError):
            app.validate_config(hmi)
        hmi["ingest_token"] = "edge-token-123456789"
        self.assertEqual(app.validate_config(hmi)["mode"], "hmi_push")

    def test_modbus_tcp_read(self):
        server = FakeServer()
        server.start()
        try:
            client = app.ModbusTCPClient("127.0.0.1", server.port, 7, 1)
            self.assertEqual(client.read_registers(4, 0, 2), [2300, 2301])
        finally:
            server.stop()

    def test_sqlite_history_and_normalized_metrics(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = app.HistoryStore(Path(tmp) / "test.sqlite3")
            store.add_sample("demo", "good", {"voltage": {"value": 230.1, "unit": "V", "label": "Voltage"}})
            latest = store.latest()
            self.assertEqual(latest["quality"], "good")
            self.assertAlmostEqual(latest["values"]["voltage"]["value"], 230.1)
            self.assertEqual(len(store.history(10)), 1)
            self.assertEqual(store.metrics()[0]["key"], "voltage")

    def test_legacy_v1_database_migration_backfills_measurements(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "legacy.sqlite3"
            import sqlite3
            conn = sqlite3.connect(str(path))
            conn.execute("CREATE TABLE samples (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, epoch REAL NOT NULL, source TEXT NOT NULL, quality TEXT NOT NULL, values_json TEXT NOT NULL, error TEXT)")
            conn.execute("INSERT INTO samples(ts,epoch,source,quality,values_json,error) VALUES(?,?,?,?,?,?)",
                         ("2026-11-30T00:00:00+00:00", time.time(), "demo", "good",
                          json.dumps({"voltage": {"value": 229.5, "unit": "V", "label": "Voltage"}}), None))
            conn.commit(); conn.close()
            store = app.HistoryStore(path)
            self.assertEqual(store.metrics()[0]["key"], "voltage")
            self.assertAlmostEqual(store.analytics("voltage", time.time()-60, time.time()+60, 10)["summary"]["last"], 229.5)

    def test_retention_cleanup_removes_normalized_rows(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = app.HistoryStore(Path(tmp) / "history.sqlite3")
            store.add_sample("demo", "good", {"voltage": {"value": 230.0, "unit": "V"}}, epoch=time.time()-3*86400)
            store.cleanup(1)
            self.assertEqual(store.history(10), [])
            self.assertEqual(store.metrics(), [])

    def test_hmi_ingest_dedupe_and_freshness(self):
        with tempfile.TemporaryDirectory() as tmp:
            config = app.ConfigManager(Path(tmp) / "config.json")
            cfg = dict(config.get())
            cfg.update({"mode": "hmi_push", "ingest_token": "edge-token-123456789"})
            config.save(cfg)
            config_path = Path(tmp) / "config.json"
            if os.name == "posix":
                self.assertEqual(stat.S_IMODE(config_path.stat().st_mode), 0o600)
            else:
                # Windows does not expose POSIX 0600 mode bits through st_mode.
                # The Windows installer enforces a SYSTEM/Administrators-only
                # NTFS ACL on the persistent historian data directory.
                self.assertTrue(config_path.is_file())
                self.assertEqual(config.get()["ingest_token"], "edge-token-123456789")
            store = app.HistoryStore(Path(tmp) / "history.sqlite3")
            poller = app.Poller(config, store)
            payload = {"site": "Test", "source": "Haiwell-HMI", "timestamp": int(time.time() * 1000),
                       "event_id": "sample-1", "values": {"grid_voltage": {"value": 231.2, "unit": "V"}}}
            first = poller.ingest(payload)
            second = poller.ingest(payload)
            self.assertTrue(first["accepted"])
            self.assertTrue(second["duplicate"])
            self.assertEqual(len(store.history(10)), 1)
            state = poller.get_state()
            self.assertEqual(state["mode"], "hmi_push")
            self.assertTrue(state["online"])
            self.assertEqual(state["site"], "Test")

    def test_analytics_buckets_and_period_comparison(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = app.HistoryStore(Path(tmp) / "history.sqlite3")
            base = 1796040000.0
            for i, value in enumerate([10.0, 12.0, 14.0, 16.0]):
                store.add_sample("demo", "good", {"power": {"value": value, "unit": "kW", "label": "Power"}}, epoch=base + i * 10)
            # Prior-period data, equal length to the selected range.
            for i, value in enumerate([8.0, 8.0, 9.0]):
                store.add_sample("demo", "partial", {"power": {"value": value, "unit": "kW", "label": "Power"}}, epoch=base - 40 + i * 10)
            result = store.analytics("power", base, base + 30, 10)
            self.assertEqual(result["summary"]["count"], 4)
            self.assertAlmostEqual(result["summary"]["average"], 13.0)
            self.assertEqual(result["summary"]["direction"], "rising")
            self.assertTrue(result["buckets"])
            self.assertIsNotNone(result["comparison"])


    def test_analytics_bucket_last_respects_requested_window(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = app.HistoryStore(Path(tmp) / "history.sqlite3")
            base = 1796040000.0
            base -= base % 60
            for offset, value in ((1, 10.0), (10, 12.0), (29, 14.0)):
                store.add_sample("demo", "good", {"power": {"value": value, "unit": "kW"}}, epoch=base + offset)
            result = store.analytics("power", base + 5, base + 20, 60)
            self.assertEqual(result["summary"]["count"], 1)
            self.assertEqual(len(result["buckets"]), 1)
            self.assertAlmostEqual(result["buckets"][0]["last"], 12.0)

    def test_counter_reset_only_applies_to_energy_units(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = app.HistoryStore(Path(tmp) / "history.sqlite3")
            base = 1796040000.0
            store.add_sample("hmi", "good", {"energy_import": {"value": 100.0, "unit": "kWh"}}, epoch=base)
            store.add_sample("hmi", "good", {"energy_import": {"value": 2.0, "unit": "kWh"}}, epoch=base + 10)
            energy = store.analytics("energy_import", base, base + 10, 10)
            self.assertTrue(energy["summary"]["counter_reset"])
            store.add_sample("hmi", "good", {"active_power": {"value": 20.0, "unit": "kW"}}, epoch=base)
            store.add_sample("hmi", "good", {"active_power": {"value": 10.0, "unit": "kW"}}, epoch=base + 10)
            power = store.analytics("active_power", base, base + 10, 10)
            self.assertFalse(power["summary"]["counter_reset"])
            self.assertEqual(power["summary"]["direction"], "falling")

    def test_ingest_rejects_non_finite_and_invalid_keys(self):
        with self.assertRaises(ValueError):
            app.normalize_ingest({"values": {"voltage": float("nan")}})
        with self.assertRaises(ValueError):
            app.normalize_ingest({"values": {"bad key": 10}})

    def test_http_hmi_ingest_analytics_and_token_redaction(self):
        with tempfile.TemporaryDirectory() as tmp:
            old = (app.CONFIG, app.HISTORY, app.POLLER, app.DB_PATH, app.DATA_DIR)
            try:
                data_dir = Path(tmp)
                app.DATA_DIR = data_dir
                app.DB_PATH = data_dir / "history.sqlite3"
                app.CONFIG = app.ConfigManager(data_dir / "config.json")
                cfg = dict(app.CONFIG.get())
                cfg.update({"mode": "hmi_push", "ingest_token": "edge-token-123456789"})
                app.CONFIG.save(cfg)
                app.HISTORY = app.HistoryStore(app.DB_PATH)
                app.POLLER = app.Poller(app.CONFIG, app.HISTORY)
                server = ThreadingHTTPServer(("127.0.0.1", 0), app.RequestHandler)
                server.daemon_threads = True
                thread = threading.Thread(target=server.serve_forever, daemon=True)
                thread.start()
                base = "http://127.0.0.1:%s" % server.server_port

                # A chunked request must be decoded before authentication, but
                # must still be rejected without the token and never be ingested.
                chunked_payload = json.dumps({
                    "site": "Chunked Probe",
                    "timestamp": int(time.time() * 1000),
                    "values": {}
                }).encode("utf-8")
                chunked_request = (
                    b"POST /api/ingest HTTP/1.1\\r\\n"
                    b"Host: 127.0.0.1\\r\\n"
                    b"Content-Type: application/json\\r\\n"
                    b"Transfer-Encoding: chunked\\r\\n"
                    b"Connection: close\\r\\n\\r\\n"
                    + ("%X\\r\\n" % len(chunked_payload)).encode("ascii")
                    + chunked_payload + b"\\r\\n0\\r\\n\\r\\n"
                )
                probe_socket = socket.create_connection(("127.0.0.1", server.server_port), timeout=3)
                try:
                    probe_socket.sendall(chunked_request)
                    probe_response = bytearray()
                    while True:
                        part = probe_socket.recv(4096)
                        if not part:
                            break
                        probe_response.extend(part)
                finally:
                    probe_socket.close()
                self.assertIn(b" 401 ", bytes(probe_response).split(b"\\r\\n", 1)[0])
                self.assertIn(b"Invalid HMI API token.", bytes(probe_response))
                self.assertEqual(len(app.HISTORY.history(10)), 0)

                payload = json.dumps({"site": "API Test", "timestamp": int(time.time() * 1000),
                                       "values": {"voltage": {"value": 230.8, "unit": "V"}}}).encode("utf-8")
                request = urllib.request.Request(base + "/api/ingest", data=payload, method="POST",
                                                 headers={"Content-Type": "application/json"})
                with self.assertRaises(urllib.error.HTTPError) as denied:
                    urllib.request.urlopen(request, timeout=3)
                self.assertEqual(denied.exception.code, 401)
                request = urllib.request.Request(base + "/api/ingest", data=payload, method="POST",
                                                 headers={"Content-Type": "application/json", "X-API-Key": "edge-token-123456789",
                                                          "Origin": "http://haiwell-panel.local"})
                with urllib.request.urlopen(request, timeout=3) as response:
                    result = json.loads(response.read().decode("utf-8"))
                    self.assertEqual(response.status, 200)
                    self.assertTrue(result["accepted"])
                with urllib.request.urlopen(base + "/api/analytics?metric=voltage&range=1h", timeout=3) as response:
                    analytics = json.loads(response.read().decode("utf-8"))
                    self.assertEqual(analytics["summary"]["count"], 1)
                with urllib.request.urlopen(base + "/api/export.csv?metric=voltage&range=1h", timeout=3) as response:
                    exported = response.read().decode("utf-8")
                    self.assertIn("voltage", exported.lower())
                    self.assertIn("230.8", exported)
                with urllib.request.urlopen(base + "/HAIWELL_AJAX_INTEGRATION.js", timeout=3) as response:
                    integration_script = response.read().decode("utf-8")
                    self.assertIn("Common.Ajax(options)", integration_script)
                with urllib.request.urlopen(base + "/api/status", timeout=3) as response:
                    status = json.loads(response.read().decode("utf-8"))
                    self.assertTrue(status["config"]["ingest_token_configured"])
                    self.assertNotIn("ingest_token", status["config"])
                    self.assertEqual(response.headers.get("X-Frame-Options"), "DENY")
                    self.assertEqual(response.headers.get("X-Content-Type-Options"), "nosniff")
                    self.assertIn("frame-ancestors 'none'", response.headers.get("Content-Security-Policy", ""))
                admin_payload = json.dumps({"mode": "demo", "ingest_token": ""}).encode("utf-8")
                cross_origin_config = urllib.request.Request(
                    base + "/api/config", data=admin_payload, method="POST",
                    headers={"Content-Type": "application/json", "Origin": "http://attacker.example"})
                with self.assertRaises(urllib.error.HTTPError) as denied_admin:
                    urllib.request.urlopen(cross_origin_config, timeout=3)
                self.assertEqual(denied_admin.exception.code, 403)
                self.assertEqual(app.CONFIG.get()["mode"], "hmi_push")
                cross_origin_poll = urllib.request.Request(
                    base + "/api/poll", data=b"{}", method="POST",
                    headers={"Content-Type": "application/json", "Origin": "http://attacker.example"})
                with self.assertRaises(urllib.error.HTTPError) as denied_poll:
                    urllib.request.urlopen(cross_origin_poll, timeout=3)
                self.assertEqual(denied_poll.exception.code, 403)
                with self.assertRaises(urllib.error.HTTPError) as denied_preflight:
                    urllib.request.urlopen(urllib.request.Request(base + "/api/config", method="OPTIONS"), timeout=3)
                self.assertEqual(denied_preflight.exception.code, 404)
                self.assertIsNone(denied_preflight.exception.headers.get("Access-Control-Allow-Origin"))
                with urllib.request.urlopen(urllib.request.Request(base + "/api/ingest", method="OPTIONS"), timeout=3) as response:
                    self.assertEqual(response.status, 204)
                    self.assertEqual(response.headers.get("Access-Control-Allow-Origin"), "*")
                server.shutdown()
                server.server_close()
                thread.join(timeout=2)
            finally:
                app.CONFIG, app.HISTORY, app.POLLER, app.DB_PATH, app.DATA_DIR = old

    def test_demo_metrics_cover_power_flow_and_electrical_health(self):
        values = app.demo_values()
        for key in ("voltage", "current", "frequency", "power_factor", "grid_power", "solar_power",
                    "generator_power", "load_power", "energy_import", "energy_export"):
            self.assertIn(key, values)
            self.assertTrue(math.isfinite(values[key]["value"]))
        self.assertGreaterEqual(values["voltage"]["value"], 360.0)
        self.assertLessEqual(values["voltage"]["value"], 460.0)


    def test_hmi_view_listener_is_allowlisted_read_only_and_frameable(self):
        old_ips = os.environ.get("AUTOMATRIX_HMI_VIEW_ALLOWED_IPS")
        old_frames = os.environ.get("AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS")
        try:
            os.environ["AUTOMATRIX_HMI_VIEW_ALLOWED_IPS"] = "192.168.100.139,127.0.0.1"
            os.environ["AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS"] = "http://192.168.100.139"
            handler = object.__new__(app.HMIViewHandler)
            handler.client_address = ("192.168.100.139", 12345)
            self.assertTrue(handler._client_allowed())
            handler.client_address = ("192.168.100.140", 12345)
            self.assertFalse(handler._client_allowed())
            handler.path = "/"
            self.assertTrue(handler._view_path_allowed())
            handler.path = "/app.js"
            self.assertTrue(handler._view_path_allowed())
            handler.path = "/api/analytics?metric=voltage&range=1h"
            self.assertTrue(handler._view_path_allowed())
            handler.path = "/api/export.csv"
            self.assertTrue(handler._view_path_allowed())
            for denied in ("/api/config", "/api/poll", "/api/ingest", "/api/unknown"):
                handler.path = denied
                self.assertFalse(handler._view_path_allowed())
            self.assertTrue(handler.allow_hmi_view_frame)
            self.assertIn("do_POST", app.HMIViewHandler.__dict__)
            self.assertIn("do_OPTIONS", app.HMIViewHandler.__dict__)
        finally:
            if old_ips is None:
                os.environ.pop("AUTOMATRIX_HMI_VIEW_ALLOWED_IPS", None)
            else:
                os.environ["AUTOMATRIX_HMI_VIEW_ALLOWED_IPS"] = old_ips
            if old_frames is None:
                os.environ.pop("AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS", None)
            else:
                os.environ["AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS"] = old_frames

    def test_hmi_ingest_listener_requires_allowlisted_source_and_limits_routes(self):
        old = os.environ.get("AUTOMATRIX_HMI_INGEST_ALLOWED_IPS")
        try:
            os.environ["AUTOMATRIX_HMI_INGEST_ALLOWED_IPS"] = "192.168.100.139"
            handler = object.__new__(app.HMIIngestHandler)
            handler.client_address = ("192.168.100.139", 12345)
            self.assertTrue(handler._client_allowed())
            handler.client_address = ("192.168.100.140", 12345)
            self.assertFalse(handler._client_allowed())
            os.environ["AUTOMATRIX_HMI_INGEST_ALLOWED_IPS"] = ""
            self.assertFalse(handler._client_allowed())
            handler.path = "/api/ingest"
            self.assertTrue(handler._is_ingest_path())
            handler.path = "/api/status"
            self.assertFalse(handler._is_ingest_path())
            handler.path = "/api/config"
            self.assertFalse(handler._is_ingest_path())
        finally:
            if old is None:
                os.environ.pop("AUTOMATRIX_HMI_INGEST_ALLOWED_IPS", None)
            else:
                os.environ["AUTOMATRIX_HMI_INGEST_ALLOWED_IPS"] = old


if __name__ == "__main__":
    unittest.main(verbosity=2)
