#!/usr/bin/env python3
"""Disposable HTTP/SQLite smoke test; never opens the production Data directory."""
import json
import os
import secrets
import sqlite3
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path


def request(url, method="GET", payload=None, token=None):
    body = None if payload is None else json.dumps(payload).encode("utf-8")
    headers = {}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if token:
        headers["X-API-Key"] = token
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


def main():
    with tempfile.TemporaryDirectory(prefix="automatrix-hmi-edge-smoke-") as temp:
        os.environ["AUTOMATRIX_DATA_DIR"] = temp
        os.environ.pop("AUTOMATRIX_REQUIRE_CONFIG", None)
        os.environ["AUTOMATRIX_HMI_INGEST_ALLOWED_IPS"] = "127.0.0.1"
        os.environ["AUTOMATRIX_HMI_VIEW_ALLOWED_IPS"] = "127.0.0.1"
        os.environ["AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS"] = "http://192.168.100.139"
        sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
        import app

        token = secrets.token_urlsafe(48)
        config = app.CONFIG.get()
        config.update({"mode": "hmi_push", "ingest_token": token})
        app.CONFIG.save(config)
        before = app.HISTORY.stats()["samples"]
        app.POLLER.poll_once()
        assert app.HISTORY.stats()["samples"] == before == 0, "HMI Push mode must not synthesize samples"

        ingest = ThreadingHTTPServer(("127.0.0.1", 0), app.HMIIngestHandler)
        view = ThreadingHTTPServer(("127.0.0.1", 0), app.HMIViewHandler)
        ingest.daemon_threads = True
        view.daemon_threads = True
        threads = [
            threading.Thread(target=ingest.serve_forever, daemon=True),
            threading.Thread(target=view.serve_forever, daemon=True),
        ]
        for thread in threads:
            thread.start()
        ingest_url = "http://127.0.0.1:%s" % ingest.server_port
        view_url = "http://127.0.0.1:%s" % view.server_port
        payload = {
            "site": "Windows disposable smoke",
            "source": "smoke-test",
            "timestamp": int(time.time() * 1000),
            "event_id": "windows-smoke-001",
            "values": {"probe_voltage": {"value": 230.5, "unit": "V", "label": "Probe Voltage"}},
        }
        try:
            status, _ = request(ingest_url + "/api/ingest", "POST", payload)
            assert status == 401, "ingest must reject a missing token"
            status, body = request(ingest_url + "/api/ingest", "POST", payload, token)
            assert status == 200 and json.loads(body.decode("utf-8"))["accepted"] is True
            status, body = request(ingest_url + "/api/ingest", "POST", payload, token)
            assert status == 200 and json.loads(body.decode("utf-8"))["duplicate"] is True
            status, _ = request(ingest_url + "/api/health")
            assert status == 404, "ingest listener must not expose read APIs"

            for path in ("/", "/app.js", "/style.css", "/api/health", "/api/status", "/api/latest", "/api/history", "/api/analytics?metric=voltage", "/api/export.csv"):
                status, _ = request(view_url + path)
                assert status == 200, "WebView GET failed for " + path
            status, _ = request(view_url + "/api/config", "POST", {"mode": "demo"})
            assert status == 405, "WebView must reject POST/configuration"
            status, _ = request(view_url + "/api/ingest", "POST", payload, token)
            assert status == 405, "WebView must reject ingest writes"

            assert "ingest_token" not in app.public_config(app.CONFIG.get())
            assert app.HISTORY.stats()["samples"] == 1
            check = sqlite3.connect(str(app.DB_PATH))
            try:
                assert check.execute("PRAGMA quick_check").fetchone()[0] == "ok"
            finally:
                check.close()
            reopened = app.HistoryStore(app.DB_PATH)
            assert reopened.stats()["samples"] == 1, "SQLite sample did not persist after reopen"
            print("WINDOWS DISPOSABLE SMOKE: PASS")
            print("INGEST AUTH / DUPLICATE PROTECTION: PASS")
            print("WEBVIEW GET / READ-ONLY POST: PASS")
            print("SQLITE QUICK_CHECK / REOPEN PERSISTENCE: PASS")
            print("DISPOSABLE SAMPLES: 1 (production Data directory untouched)")
        finally:
            for server in (view, ingest):
                server.shutdown()
                server.server_close()
            for thread in threads:
                thread.join(timeout=3)


if __name__ == "__main__":
    main()
