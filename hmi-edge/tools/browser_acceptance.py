import json
import os
import pathlib
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]


def wait_until(page, predicate, label, timeout=12):
    deadline = time.monotonic() + timeout
    last_error = None
    while time.monotonic() < deadline:
        try:
            if predicate():
                return
        except Exception as error:
            last_error = error
        page.wait_for_timeout(100)
    detail = ": " + str(last_error) if last_error else ""
    raise AssertionError("Timed out waiting for " + label + detail)


workspace = tempfile.TemporaryDirectory(prefix="hmi-edge-browser-")
preview_dir = pathlib.Path(
    os.environ.get("HMI_EDGE_PREVIEW_DIR") or pathlib.Path(workspace.name) / "preview"
)
preview_dir.mkdir(parents=True, exist_ok=True)

with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]

env = dict(
    os.environ,
    AUTOMATRIX_DATA_DIR=str(pathlib.Path(workspace.name) / "data"),
    AUTOMATRIX_PORT=str(port),
    AUTOMATRIX_BIND="127.0.0.1",
    PYTHONUNBUFFERED="1",
)
log = open(preview_dir / "server.log", "w", encoding="utf-8")
server = subprocess.Popen(
    [sys.executable, "app.py"],
    cwd=ROOT,
    env=env,
    stdout=log,
    stderr=log,
)
url = "http://127.0.0.1:" + str(port)


def api(path, body=None, headers=None):
    request = urllib.request.Request(
        url + path,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Content-Type": "application/json", **(headers or {})},
    )
    with urllib.request.urlopen(request, timeout=5) as response:
        return json.load(response)


try:
    for _ in range(50):
        try:
            api("/api/health")
            break
        except Exception:
            if server.poll() is not None:
                raise RuntimeError("Isolated demo server exited; inspect server.log")
            time.sleep(0.1)
    else:
        raise RuntimeError("Isolated demo server did not become healthy")

    api("/api/poll", {})

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            **(
                {"executable_path": os.environ["CHROMIUM_EXECUTABLE"]}
                if os.environ.get("CHROMIUM_EXECUTABLE")
                else {}
            )
        )
        try:
            page = browser.new_page(
                viewport={"width": 1440, "height": 1000},
                accept_downloads=True,
                locale="en-US",
            )
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))

            page.goto(url)
            wait_until(
                page,
                lambda: "kW" in page.locator("#summaryPower").inner_text()
                and page.locator("#summaryPower").inner_text().strip() != "— kW",
                "overview live power",
            )
            wait_until(
                page,
                lambda: "bucket averages" in page.locator("#flowRangeText").inner_text(),
                "overview chart",
            )
            print("PASS desktop overview and live chart")
            page.screenshot(path=str(preview_dir / "dashboard.png"), full_page=True)

            page.locator("[data-nav=trends]").click()
            wait_until(
                page,
                lambda: page.locator("#trendAvg").inner_text().strip() != "—",
                "trend average",
            )
            page.select_option("#trendRange", "90d")
            page.select_option("#trendStyle", "bar")
            page.click("#refreshTrend")
            wait_until(
                page,
                lambda: "90d" in (page.locator("#trendExport").get_attribute("href") or ""),
                "90-day trend export URL",
            )
            print("PASS trend navigation, 90d range and column chart")

            with page.expect_download() as download_info:
                page.click("#trendExport")
            assert download_info.value.suggested_filename.endswith(".csv")
            print("PASS CSV export")

            page.locator("[data-nav=analytics]").click()
            wait_until(
                page,
                lambda: int(page.locator("#analysisCount").inner_text()) > 0,
                "analytics sample count",
            )
            assert "100" in page.locator("#qualityScore").inner_text()
            print("PASS analytics and quality summary")

            page.locator("[data-nav=history]").click()
            page.wait_for_selector("#historyRows tr")
            print("PASS historian table")

            page.locator("[data-nav=configuration]").click()
            page.select_option("#cfgMode", "hmi_push")
            page.fill("#cfgToken", "test-only-hmi-token-12345")
            page.fill("#cfgStale", "5")
            page.click("#configForm button[type=submit]")
            wait_until(
                page,
                lambda: page.locator("#configMessage").inner_text().strip()
                == "Configuration saved.",
                "configuration save",
            )
            print("PASS configuration save")

            payload = {
                "timestamp": time.time(),
                "site": "Browser bench",
                "source": "haiwell-hmi",
                "quality": "good",
                "values": {
                    "load_power": {"value": 31.25, "unit": "kW", "label": "Load"},
                    "voltage": {"value": 233.4, "unit": "V", "label": "Voltage"},
                },
            }
            result = api(
                "/api/ingest",
                payload,
                {"X-API-Key": "test-only-hmi-token-12345"},
            )
            assert result["accepted"]
            page.locator("[data-nav=overview]").click()
            wait_until(
                page,
                lambda: "31.25" in page.locator("#summaryPower").inner_text(),
                "pushed HMI value on overview",
                timeout=12,
            )
            print("PASS simulated HMI Push live display")

            wait_until(
                page,
                lambda: "stale" in page.locator("#connectionBadge").inner_text().lower()
                and page.locator("#summaryPower").inner_text().strip() == "—",
                "stale readings removed",
                timeout=17,
            )
            print("PASS stale readings removed")

            page.set_viewport_size({"width": 390, "height": 844})
            page.reload()
            page.wait_for_timeout(1000)
            cdp = page.context.new_cdp_session(page)
            metrics = cdp.send("Page.getLayoutMetrics")
            content_width = metrics["contentSize"]["width"]
            assert content_width <= 390, "mobile content width overflow: " + str(content_width)
            page.screenshot(path=str(preview_dir / "mobile.png"), full_page=True)
            print("PASS mobile viewport no horizontal overflow")

            assert not errors, errors
            print("PASS no browser JavaScript errors")
        finally:
            browser.close()
finally:
    if server.poll() is None:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()
            server.wait(timeout=5)
    log.close()
    workspace.cleanup()
