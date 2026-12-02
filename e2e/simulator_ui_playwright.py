#!/usr/bin/env python3
"""Chromium + Playwright acceptance for the Smart Energy Simulator cards.

The app is served from the production Vite build. All API calls are intercepted
with deterministic fixtures, so this suite never needs a physical Modbus device,
a database, or a plant network. Set CHROMIUM_EXECUTABLE_PATH to use a system
Chromium binary (for example /usr/bin/chromium in the isolated Linux container).
"""

from __future__ import annotations

import copy
import json
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
VIEWPORTS = [
    {"width": 390, "height": 844, "label": "mobile"},
    {"width": 768, "height": 1024, "label": "tablet"},
    {"width": 1440, "height": 1000, "label": "desktop"},
]


def make_device(
    key: str,
    name: str,
    role: str,
    unit_id: int,
    unit_ids: list[int],
    *,
    state: str,
    configured: bool,
    enabled: bool,
) -> dict:
    running = state == "RUNNING" and configured and enabled
    return {
        "key": key,
        "deviceType": name,
        "state": state,
        "enabled": enabled,
        "configured": configured,
        "desiredState": "ON" if enabled else "OFF",
        "connectionState": "LISTENING" if running else "STOPPED",
        "uptimeMs": 125000 if running else 0,
        "host": "0.0.0.0",
        "port": 502,
        "unitId": unit_id,
        "unitIds": sorted(unit_ids),
        "activeUnitIds": sorted(unit_ids) if running else [],
        "respondOnAnyUnitId": False,
        "updateIntervalMs": 1000,
        "options": {
            "maxReadQuantity": 125,
            "ratingKw": 100,
            "availabilityPct": 80,
            "loadKw": 100,
        },
        "startedAt": "2026-12-01T10:00:00.000Z" if running else None,
        "lastRequestAt": "2026-12-01T10:02:00.000Z" if running else None,
        "lastTickAt": "2026-12-01T10:02:01.000Z" if running else None,
        "tickCount": 42 if running else 0,
        "lastError": None,
        "communication": {
            "totalRequests": 12 if running else 0,
            "successfulRequests": 12 if running else 0,
            "failedRequests": 0,
            "averageDurationMs": 8.4 if running else None,
            "perUnitId": {},
        },
        "registerCount": 48,
        "servedRegisterCount": 24 if running else 0,
        "readBlocks": [],
        "capabilities": {
            "role": role,
            "meterKind": "three-phase-ac" if role == "meter" else None,
            "profile": {
                "identifier": key,
                "name": name,
                "manufacturer": name.split(" ")[0],
                "model": name,
                "maxReadQuantity": 125,
            },
            "readFunctionCodes": [3, 4],
            "writeFunctionCodes": [6, 16],
            "powerControl": None,
        },
        "control": {},
    }


def build_fleet() -> dict[str, dict]:
    return {
        "huawei": make_device(
            "huawei",
            "Huawei SUN2000",
            "inverter",
            2,
            [2, 36, 4, 32],
            state="RUNNING",
            configured=True,
            enabled=True,
        ),
        "solis": make_device(
            "solis",
            "Solis inverter",
            "inverter",
            9,
            [9, 45, 43],
            state="STOPPED",
            configured=True,
            enabled=False,
        ),
        "em500": make_device(
            "em500",
            "EM500 energy meter",
            "meter",
            1,
            [1],
            state="STOPPED",
            configured=False,
            enabled=False,
        ),
    }


def response_payload(route, payload: dict, status: int = 200) -> None:
    route.fulfill(
        status=status,
        content_type="application/json",
        body=json.dumps(payload),
    )


def install_api_mocks(page, fleet: dict[str, dict]) -> dict[str, dict]:
    rtu_status = {
        "huawei": {
            "configured": True, "enabled": True, "state": "RUNNING",
            "settings": {"path": "COM3", "baudRate": 9600, "parity": "even", "stopBits": 1, "maxReadQuantity": 125, "unitIds": [2, 4, 32, 36]},
            "activeUnitIds": [2, 4, 32, 36], "error": None,
            "communication": {"totalRequests": 4, "failedRequests": 0},
            "busDiagnostics": {
                "rxBytes": 24, "txBytes": 17, "pendingBytes": 0,
                "framesReceived": 3, "validFrames": 3, "invalidFrames": 0,
                "invalidCrc": 0, "unknownSlaveIds": 0, "noResponse": 0,
                "responses": 3, "exceptions": 0, "writeErrors": 0,
                "lastRxAt": "2026-12-01T10:02:00.000Z",
                "lastTxAt": "2026-12-01T10:02:00.010Z",
                "lastFrame": {
                    "unitId": 2, "functionCode": 4, "address": 2999, "quantity": 3,
                    "frameBytes": 8, "crcValid": True, "profileKey": "huawei",
                    "responseBytes": 11, "exceptionCode": None, "outcome": "RESPONSE_SENT",
                },
                "lastError": None, "portOpen": True,
            },
        },
        "solis": {
            "configured": False, "enabled": False, "state": "STOPPED",
            "settings": None,
            "activeUnitIds": [], "error": None, "communication": None,
            "busDiagnostics": None,
        },
        "em500": {
            "configured": False, "enabled": False, "state": "STOPPED",
            "settings": None, "activeUnitIds": [], "error": None, "communication": None,
        },
    }

    def handle(route) -> None:
        request = route.request
        path = urlsplit(request.url).path
        method = request.method.upper()

        if path == "/health" and method == "GET":
            response_payload(route, {
                "success": True,
                "data": {
                    "database": {"engine": "sqlite", "connected": True},
                    "uptime": 1200,
                },
            })
            return

        if path == "/api/v1/devices" and method == "GET":
            response_payload(route, {"success": True, "data": []})
            return

        if path == "/api/v1/register-profiles" and method == "GET":
            response_payload(route, {"success": True, "data": []})
            return

        if path == "/api/v1/polling/status" and method == "GET":
            response_payload(route, {
                "success": True,
                "data": {"running": False, "activePolls": 0},
            })
            return

        if path == "/api/v1/simulator" and method == "GET":
            response_payload(route, {
                "success": True,
                "data": {"devices": copy.deepcopy(fleet)},
            })
            return

        if path == "/api/v1/simulator/rtu/ports" and method == "GET":
            response_payload(route, {
                "success": True,
                "data": [{
                    "path": "COM3",
                    "manufacturer": "FTDI",
                    "friendlyName": "FT232R USB UART",
                    "serialNumber": "SIM-USB-001",
                    "vendorId": "0403",
                    "productId": "6001",
                    "pnpId": "USB\\VID_0403&PID_6001\\SIM-USB-001",
                    "locationId": "Port_#0001.Hub_#0002",
                }],
            })
            return

        if path.startswith("/api/v1/simulator/rtu/devices/") and path.endswith("/values") and method == "GET":
            response_payload(route, {"success": True, "data": []})
            return

        if path == "/api/v1/simulator/rtu" and method == "GET":
            response_payload(route, {"success": True, "data": copy.deepcopy(rtu_status)})
            return

        if path == "/api/v1/simulator/rtu/configuration" and method == "PUT":
            payload = request.post_data_json or {}
            for key, settings in payload.get("devices", {}).items():
                current = rtu_status.get(key)
                if current is None:
                    response_payload(route, {"success": False, "error": {"message": f"Unknown RTU profile: {key}"}}, status=422)
                    return
                was_running = current["state"] == "RUNNING"
                desired_enabled = current["enabled"]
                current["settings"] = {**copy.deepcopy(settings), "enabled": desired_enabled}
                current["configured"] = True
                current["enabled"] = desired_enabled
                current["state"] = "RUNNING" if was_running else "STOPPED"
                current["activeUnitIds"] = list(settings["unitIds"]) if was_running else []
                current["error"] = None
            response_payload(route, {"success": True, "data": copy.deepcopy(rtu_status)})
            return

        if path == "/api/v1/simulator/values" and method == "GET":
            response_payload(route, {"success": True, "data": []})
            return

        prefix = "/api/v1/simulator/devices/"
        if path.startswith(prefix) and method == "PUT":
            key = path[len(prefix):]
            if key in fleet:
                payload = request.post_data_json or {}
                device = fleet[key]
                device["unitId"] = payload.get("unitId", device["unitId"])
                device["unitIds"] = sorted(payload.get("unitIds", device["unitIds"]))
                device["updateIntervalMs"] = payload.get("updateIntervalMs", device["updateIntervalMs"])
                if "options" in payload:
                    device["options"] = copy.deepcopy(payload["options"])
                device["configured"] = True
                if device["state"] == "RUNNING":
                    device["activeUnitIds"] = list(device["unitIds"])
                response_payload(route, {"success": True, "data": copy.deepcopy(device)})
                return

        if path.startswith(prefix) and method == "POST":
            tail = path[len(prefix):].split("/")
            if len(tail) == 2 and tail[0] in fleet and tail[1] in {"start", "stop"}:
                key, action = tail
                device = fleet[key]
                if action == "start":
                    device["state"] = "RUNNING"
                    device["enabled"] = True
                    device["configured"] = True
                    device["desiredState"] = "ON"
                    device["connectionState"] = "LISTENING"
                    device["activeUnitIds"] = list(device["unitIds"])
                    device["uptimeMs"] = 1000
                    device["startedAt"] = "2026-12-01T10:05:00.000Z"
                else:
                    device["state"] = "STOPPED"
                    device["enabled"] = False
                    device["desiredState"] = "OFF"
                    device["connectionState"] = "STOPPED"
                    device["activeUnitIds"] = []
                    device["uptimeMs"] = 0
                    device["startedAt"] = None
                response_payload(route, {
                    "success": True,
                    "data": copy.deepcopy(device),
                })
                return

        response_payload(route, {
            "success": False,
            "error": {"message": f"Unexpected E2E API request: {method} {path}"},
        }, status=404)

    page.route("**/api/v1/**", handle)
    page.route("**/health", handle)
    return rtu_status


def start_static_server():
    dist_candidates = [ROOT / "frontend" / "dist", ROOT / "frontend-dist"]
    dist = next((candidate for candidate in dist_candidates if (candidate / "index.html").is_file()), None)
    if dist is None:
        raise RuntimeError(
            "Frontend production build not found. Run npm run build --prefix frontend first."
        )

    class SpaHandler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(dist), **kwargs)

        def do_GET(self):
            requested = urlsplit(self.path).path.lstrip("/")
            candidate = dist / requested
            if not requested or not candidate.is_file():
                self.path = "/index.html"
            super().do_GET()

        def log_message(self, _format, *_args):
            return

    server = ThreadingHTTPServer(("127.0.0.1", 0), SpaHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{server.server_port}"


def assert_card_ids(page, key: str, active_ids: str) -> None:
    card = page.locator(f'[data-testid="simulator-card-{key}"]')
    ids = card.locator(f'[data-testid="active-slave-ids-{key}"]')
    ids.wait_for(state="visible")
    actual = ids.get_attribute("data-active-slave-ids")
    assert actual == active_ids, (
        f"{key}: expected active Slave IDs {active_ids!r}, got {actual!r}"
    )


def main() -> None:
    fleet = build_fleet()
    external_base = os.environ.get("SIMULATOR_UI_BASE_URL")
    server = None
    if external_base:
        base_url = external_base.rstrip("/")
    else:
        server, base_url = start_static_server()

    console_errors: list[str] = []
    page_errors: list[str] = []
    artifact_dir = ROOT / "e2e-artifacts"
    artifact_dir.mkdir(parents=True, exist_ok=True)

    try:
        with sync_playwright() as playwright:
            chromium_path = os.environ.get("CHROMIUM_EXECUTABLE_PATH")
            launch_options = {
                "headless": True,
                "args": ["--no-sandbox", "--disable-dev-shm-usage"],
            }
            if chromium_path:
                launch_options["executable_path"] = chromium_path

            browser = playwright.chromium.launch(**launch_options)
            context = browser.new_context(
                viewport={"width": 1440, "height": 1000},
                device_scale_factor=1,
            )
            page = context.new_page()
            page.on("console", lambda message: console_errors.append(message.text) if message.type == "error" else None)
            page.on("pageerror", lambda error: page_errors.append(str(error)))
            rtu_state = install_api_mocks(page, fleet)

            page.goto(f"{base_url}/simulator", wait_until="networkidle", timeout=30000)
            page.locator('[data-testid="simulator-card-huawei"]').wait_for(state="visible", timeout=15000)
            page.locator('[data-testid="simulator-card-solis"]').wait_for(state="visible", timeout=15000)

            assert_card_ids(page, "huawei", "2,4,32,36")
            assert_card_ids(page, "solis", "")
            huawei_rtu_ids = page.locator('[data-testid="rtu-active-slave-ids-huawei"]')
            assert "Active RTU Slave IDs: 2, 4, 32, 36" in huawei_rtu_ids.inner_text()

            # A fresh Solis RTU setup must default to the documented 9600 8N1
            # line. The scan also exposes USB adapter VID/PID and serial identity.
            solis_card = page.locator('[data-testid="simulator-card-solis"]')
            solis_card.get_by_role("button", name="RTU setup / live").click()
            parity_select = page.get_by_label("Parity")
            assert parity_select.input_value() == "none"
            page.locator('[data-testid="rtu-detected-ports-solis"]').get_by_text("VID:PID 0403:6001").wait_for(state="visible", timeout=10000)
            page.keyboard.press("Escape")

            # Rehydrate a previously saved, stopped Solis RTU profile for the
            # selected-vs-active and backup/restore acceptance below.
            rtu_state["solis"].update({
                "configured": True,
                "enabled": False,
                "state": "STOPPED",
                "settings": {
                    "path": "COM3", "baudRate": 9600, "parity": "none",
                    "stopBits": 1, "maxReadQuantity": 125, "unitIds": [9, 43, 45],
                },
                "activeUnitIds": [],
                "error": None,
                "communication": None,
                "busDiagnostics": None,
            })
            page.reload(wait_until="networkidle")
            page.locator('[data-testid="simulator-card-solis"]').wait_for(state="visible", timeout=15000)

            solis_card.get_by_text("COM3 · 9600 8N1 · Desired OFF").wait_for(timeout=10000)
            solis_rtu_ids = page.locator('[data-testid="rtu-active-slave-ids-solis"]')
            assert "Configured RTU Slave IDs: 9, 43, 45" in solis_rtu_ids.inner_text()

            # The live RTU modal shows received/transmitted wire counters.
            page.locator('[data-testid="simulator-card-huawei"]').get_by_role(
                "button", name="RTU setup / live"
            ).click()
            wire_diagnostics = page.locator('[data-testid="rtu-wire-diagnostics-huawei"]')
            wire_diagnostics.get_by_text("RX 24 B").wait_for(state="visible", timeout=10000)
            wire_diagnostics.get_by_text("CRC errors 0").wait_for(state="visible", timeout=10000)
            wire_diagnostics.get_by_text("Unknown IDs 0").wait_for(state="visible", timeout=10000)
            page.keyboard.press("Escape")

            solis_ids = page.locator('[data-testid="active-slave-ids-solis"]')
            assert "None active" in solis_ids.inner_text()
            assert "Selected: 9, 43, 45" in solis_ids.inner_text()

            # Start and stop must immediately change the card's active-ID state.
            solis_card.get_by_role("button", name="Start", exact=True).click()
            page.wait_for_function(
                "() => document.querySelector('[data-testid=\"active-slave-ids-solis\"]')?.getAttribute('data-active-slave-ids') === '9,43,45'",
                timeout=10000,
            )
            assert_card_ids(page, "solis", "9,43,45")

            solis_card.get_by_role("button", name="Stop", exact=True).click()
            page.wait_for_function(
                "() => document.querySelector('[data-testid=\"active-slave-ids-solis\"]')?.getAttribute('data-active-slave-ids') === ''",
                timeout=10000,
            )
            assert_card_ids(page, "solis", "")

            # Search by a secondary Slave ID must find its owning profile.
            search = page.get_by_label("Search simulator devices")
            search.fill("36")
            page.locator('[data-testid="simulator-card-huawei"]').wait_for(state="visible")
            assert page.locator('[data-testid="simulator-card-solis"]').count() == 0
            search.fill("")

            # Schema-v2 export includes RTU serial configuration, but desired
            # ON/OFF is informational and is never imported to the destination.
            with page.expect_download() as download_info:
                page.get_by_role("button", name="Export config").click()
            download = download_info.value
            backup = json.loads(Path(download.path()).read_text(encoding="utf-8"))
            assert backup["schemaVersion"] == 2
            assert backup["rtu"]["huawei"]["path"] == "COM3"
            assert backup["rtu"]["huawei"]["unitIds"] == [2, 4, 32, 36]
            assert backup["rtu"]["huawei"]["desiredEnabled"] is True
            assert backup["rtu"]["solis"]["desiredEnabled"] is False
            assert "em500" not in backup["rtu"]

            backup["rtu"]["huawei"].update({
                "path": "COM4", "baudRate": 19200, "parity": "none",
                "stopBits": 2, "maxReadQuantity": 64, "unitIds": [40, 41],
                "desiredEnabled": False,
            })
            backup["rtu"]["solis"].update({
                "path": "COM4", "baudRate": 19200, "parity": "none",
                "stopBits": 2, "maxReadQuantity": 125, "unitIds": [42],
                "desiredEnabled": True,
            })
            page.locator('input[aria-label="Import simulator configuration JSON"]').set_input_files({
                "name": "simulator-config-v2.json",
                "mimeType": "application/json",
                "buffer": json.dumps(backup).encode("utf-8"),
            })
            page.locator('[data-testid="rtu-controls-huawei"]').get_by_text(
                "COM4 · 19200 8N2 · Desired ON"
            ).wait_for(timeout=10000)
            page.locator('[data-testid="rtu-controls-solis"]').get_by_text(
                "COM4 · 19200 8N2 · Desired OFF"
            ).wait_for(timeout=10000)
            assert "Active RTU Slave IDs: 40, 41" in page.locator(
                '[data-testid="rtu-active-slave-ids-huawei"]'
            ).inner_text()
            assert "Configured RTU Slave IDs: 42" in page.locator(
                '[data-testid="rtu-active-slave-ids-solis"]'
            ).inner_text()
            assert rtu_state["huawei"]["enabled"] is True
            assert rtu_state["solis"]["enabled"] is False
            assert rtu_state["huawei"]["activeUnitIds"] == [40, 41]
            assert rtu_state["solis"]["activeUnitIds"] == []
            assert rtu_state["huawei"]["settings"]["maxReadQuantity"] == 64
            assert rtu_state["huawei"]["settings"]["parity"] == "none"
            assert rtu_state["huawei"]["settings"]["stopBits"] == 2

            # Legacy schema-v1 TCP-only backups remain importable and leave
            # every destination RTU setting untouched.
            legacy_backup = {
                "application": "Automatrix Simulator",
                "schemaVersion": 1,
                "exportedAt": backup["exportedAt"],
                "devices": backup["devices"],
            }
            page.locator('input[aria-label="Import simulator configuration JSON"]').set_input_files({
                "name": "simulator-config-v1.json",
                "mimeType": "application/json",
                "buffer": json.dumps(legacy_backup).encode("utf-8"),
            })
            page.locator('[data-testid="rtu-controls-huawei"]').get_by_text(
                "COM4 · 19200 8N2 · Desired ON"
            ).wait_for(timeout=10000)
            assert rtu_state["huawei"]["settings"]["path"] == "COM4"
            assert rtu_state["solis"]["settings"]["unitIds"] == [42]

            # Verify no horizontal overflow and that cards remain inside the
            # viewport at phone, tablet and desktop widths.
            for viewport in VIEWPORTS:
                page.set_viewport_size({
                    "width": viewport["width"],
                    "height": viewport["height"],
                })
                page.wait_for_timeout(150)
                dimensions = page.evaluate(
                    """() => ({
                      width: window.innerWidth,
                      documentWidth: document.documentElement.scrollWidth,
                      bodyWidth: document.body.scrollWidth
                    })"""
                )
                assert dimensions["documentWidth"] <= dimensions["width"] + 1, (
                    f"{viewport['label']} layout overflows horizontally: {dimensions}"
                )
                page.screenshot(
                    path=str(artifact_dir / f"simulator-ui-{viewport['label']}-{viewport['width']}.png"),
                    full_page=True,
                )
                card = page.locator('[data-testid="simulator-card-huawei"]')
                bounds = card.bounding_box()
                assert bounds is not None, f"{viewport['label']} card is not visible"
                assert bounds["x"] >= -1 and bounds["x"] + bounds["width"] <= viewport["width"] + 1, (
                    f"{viewport['label']} card extends outside viewport: {bounds}"
                )

            assert not page_errors, f"Uncaught browser errors: {page_errors}"
            assert not console_errors, f"Browser console errors: {console_errors}"

            print("PASS Chromium launched and loaded the production Simulator UI.")
            print("PASS Active Slave IDs and configured/selected IDs are distinguished.")
            print("PASS Start/Stop transitions add and clear active Slave IDs.")
            print("PASS Search by a secondary Slave ID finds the correct device card.")
            print("PASS Schema-v2 configuration export/import includes RTU serial settings and preserves destination ON/OFF intent.")
            print("PASS Legacy schema-v1 TCP-only backups remain importable without changing RTU settings.")
            print("PASS Mobile (390px), tablet (768px), and desktop (1440px) have no horizontal overflow.")
            print("PASS No uncaught page errors or browser console errors.")
            browser.close()
    except Exception:
        # Per-breakpoint screenshots are captured before layout assertions so
        # the latest viewport evidence remains available when an assertion fails.
        raise
    finally:
        if server is not None:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    main()
