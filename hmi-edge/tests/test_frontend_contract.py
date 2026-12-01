import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class FrontendContractTests(unittest.TestCase):
    def test_all_literal_javascript_element_ids_exist(self):
        html = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
        script = (ROOT / "web" / "app.js").read_text(encoding="utf-8")
        html_ids = set(re.findall(r'\bid="([^"]+)"', html))
        js_ids = set(re.findall(r"\$\('([^']+)'\)", script))
        self.assertFalse(js_ids - html_ids, "Missing HTML ids: " + ", ".join(sorted(js_ids - html_ids)))

    def test_dashboard_has_no_external_runtime_dependencies(self):
        html = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
        css = (ROOT / "web" / "style.css").read_text(encoding="utf-8")
        self.assertNotRegex(html, r"https?://.*(?:cdn|fonts\.googleapis|unpkg|jsdelivr)")
        self.assertNotRegex(css, r"https?://.*(?:fonts\.googleapis|fonts\.gstatic|unpkg|jsdelivr)")

    def test_local_development_binds_loopback_by_default(self):
        app = (ROOT / "app.py").read_text(encoding="utf-8")
        run_local = (ROOT / "run_local.sh").read_text(encoding="utf-8")
        bench = (ROOT / "run_modbus_bench.sh").read_text(encoding="utf-8")
        installer = (ROOT / "install.sh").read_text(encoding="utf-8")
        self.assertIn('environment.get("AUTOMATRIX_BIND", "127.0.0.1")', app)
        self.assertIn('def listener_settings(environment=None)', app)
        self.assertIn('_listener_port(environment, "AUTOMATRIX_PORT", 8080)', app)
        self.assertIn('${AUTOMATRIX_BIND:-127.0.0.1}', run_local)
        self.assertIn('${AUTOMATRIX_BIND:-127.0.0.1}', bench)
        self.assertIn('Environment=AUTOMATRIX_BIND=0.0.0.0', installer)

    def test_hmi_webview_uses_read_only_navigation_on_port_8082(self):
        script = (ROOT / "web" / "app.js").read_text(encoding="utf-8")
        self.assertIn("const readOnlyView = location.port === '8082';", script)
        self.assertIn('data-nav="configuration"', script)
        self.assertIn("readOnlyView?['overview','trends','analytics','history']", script)

    def test_haiwell_integration_download_matches_documented_source(self):
        public_script = (ROOT / "web" / "HAIWELL_AJAX_INTEGRATION.js").read_bytes()
        documented_script = (ROOT / "docs" / "HAIWELL_AJAX_INTEGRATION.js").read_bytes()
        html = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
        self.assertEqual(public_script, documented_script)
        self.assertIn('href="/HAIWELL_AJAX_INTEGRATION.js"', html)
        self.assertIn("Common.Ajax(options)", public_script.decode("utf-8"))
        self.assertIn("HMI_MAPPING_CONFIRMED = false", public_script.decode("utf-8"))
        self.assertIn("http://192.168.100.189:8081/api/ingest", public_script.decode("utf-8"))

    def test_windows_host_deployment_isolated_from_simulator(self):
        installer = (ROOT / "windows" / "Install-HmiEdge.ps1").read_text(encoding="utf-8")
        service_host = (ROOT / "windows" / "service-host.cs").read_text(encoding="utf-8")
        acceptance = (ROOT / "windows" / "Test-WindowsDeployment.ps1").read_text(encoding="utf-8")
        for value in ("192.168.100.189", "192.168.100.139", "18080", "8081", "8082", "C:\\ProgramData\\Automatrix\\HMI-Edge", "NT SERVICE\\AutomatrixHmiEdge"):
            self.assertIn(value, installer)
        self.assertIn("AUTOMATRIX_REQUIRE_CONFIG=1", installer)
        self.assertIn("Disable-ScheduledTask", installer)
        self.assertNotIn("Register-ScheduledTask", installer)
        self.assertNotIn("Start-Process", installer)
        self.assertIn("WaitForExit", service_host)
        self.assertIn("5 * 1024 * 1024", service_host)
        self.assertIn("8080", acceptance)
        self.assertIn("502", acceptance)
        self.assertIn("PRAGMA quick_check", acceptance)


if __name__ == "__main__":
    unittest.main(verbosity=2)
