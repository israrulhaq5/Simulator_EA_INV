import os
import unittest
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.pop("AUTOMATRIX_REQUIRE_CONFIG", None)
import app


class WindowsDeploymentContractTests(unittest.TestCase):
    def _environment(self):
        return {
            "AUTOMATRIX_BIND": "127.0.0.1",
            "AUTOMATRIX_PORT": "18080",
            "AUTOMATRIX_HMI_INGEST_BIND": "0.0.0.0",
            "AUTOMATRIX_HMI_INGEST_PORT": "8081",
            "AUTOMATRIX_HMI_INGEST_ALLOWED_IPS": "127.0.0.1,192.168.100.139",
            "AUTOMATRIX_HMI_VIEW_BIND": "0.0.0.0",
            "AUTOMATRIX_HMI_VIEW_PORT": "8082",
            "AUTOMATRIX_HMI_VIEW_ALLOWED_IPS": "127.0.0.1,192.168.100.139",
            "AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS": "http://192.168.100.139",
        }

    def test_required_windows_listener_topology(self):
        settings = app.listener_settings(self._environment())
        self.assertEqual(settings["admin_bind"], "127.0.0.1")
        self.assertEqual(settings["admin_port"], 18080)
        self.assertEqual(settings["ingest_bind"], "0.0.0.0")
        self.assertEqual(settings["ingest_port"], 8081)
        self.assertEqual(settings["view_bind"], "0.0.0.0")
        self.assertEqual(settings["view_port"], 8082)
        self.assertEqual(settings["view_frame_ancestors"], "http://192.168.100.139")

    def test_administration_refuses_non_loopback_binding(self):
        environment = self._environment()
        environment["AUTOMATRIX_BIND"] = "0.0.0.0"
        with self.assertRaises(RuntimeError):
            app.listener_settings(environment)

    def test_active_listener_ports_must_be_distinct(self):
        environment = self._environment()
        environment["AUTOMATRIX_HMI_VIEW_PORT"] = "18080"
        with self.assertRaises(RuntimeError):
            app.listener_settings(environment)

    def test_allowlists_accept_only_explicit_ip_addresses(self):
        environment = self._environment()
        environment["AUTOMATRIX_HMI_VIEW_ALLOWED_IPS"] = "192.168.100.0/24"
        with self.assertRaises(RuntimeError):
            app.listener_settings(environment)

    def test_production_config_cannot_fall_back_to_demo_or_short_tokens(self):
        previous = os.environ.get("AUTOMATRIX_REQUIRE_CONFIG")
        os.environ["AUTOMATRIX_REQUIRE_CONFIG"] = "1"
        try:
            demo = dict(app.DEFAULT_CONFIG)
            demo["mode"] = "demo"
            demo["ingest_token"] = "x" * 64
            with self.assertRaises(ValueError):
                app.validate_config(demo)
            short_token = dict(app.DEFAULT_CONFIG)
            short_token["mode"] = "hmi_push"
            short_token["ingest_token"] = "short-token"
            with self.assertRaises(ValueError):
                app.validate_config(short_token)
        finally:
            if previous is None:
                os.environ.pop("AUTOMATRIX_REQUIRE_CONFIG", None)
            else:
                os.environ["AUTOMATRIX_REQUIRE_CONFIG"] = previous

    def test_windows_installer_uses_dedicated_service_and_scoped_ports(self):
        installer = (ROOT / "windows" / "Install-HmiEdge.ps1").read_text(encoding="utf-8")
        self.assertIn("NT SERVICE\\AutomatrixHmiEdge", installer)
        self.assertIn("sc.exe", installer)
        self.assertIn("AUTOMATRIX_PORT=18080", installer)
        self.assertIn("AUTOMATRIX_HMI_INGEST_PORT=8081", installer)
        self.assertIn("AUTOMATRIX_HMI_VIEW_PORT=8082", installer)
        self.assertIn("AUTOMATRIX_REQUIRE_CONFIG=1", installer)
        self.assertIn("config.json.invalid.", installer)
        self.assertIn("The old service is stopped now", installer)
        self.assertIn("UTF8.GetString($LegacyTokenBytes)", installer)
        self.assertIn("/XD data Data", installer)
        self.assertIn("192.168.100.139", installer)
        self.assertIn("Disable-ScheduledTask", installer)
        self.assertNotIn("Register-ScheduledTask", installer)
        self.assertNotIn("Stop-Process", installer)
        self.assertNotIn("Start-Process", installer)
        self.assertNotRegex(installer, r"(?<!\d)8080(?!\d)")
        self.assertNotRegex(installer, r"(?<!\d)502(?!\d)")

    def test_windows_service_host_supervises_and_rotates_logs(self):
        service_host = (ROOT / "windows" / "service-host.cs").read_text(encoding="utf-8")
        self.assertIn("ServiceBase", service_host)
        self.assertIn("WaitForExit", service_host)
        self.assertIn("restart", service_host.lower())
        self.assertIn("5 * 1024 * 1024", service_host)
        self.assertIn("service.log", service_host)
        self.assertIn("IsApplicationHealthy", service_host)
        self.assertIn("/api/health", service_host)

    def test_mac_deployment_token_is_not_written_to_github_logs(self):
        deploy = (ROOT / "windows" / "deploy_from_mac.sh").read_text(encoding="utf-8")
        workflow = (ROOT.parent / ".github" / "workflows" / "hmi-edge-browser.yml").read_text(encoding="utf-8")
        self.assertIn("HMI_EDGE_TOKEN_FILE", deploy)
        self.assertIn("Refusing to print the HMI Push token into GitHub Actions logs", deploy)
        self.assertIn("chmod 600", deploy)
        self.assertIn("HMI_PUSH_TOKEN=[redacted]", deploy)
        self.assertIn("43,128", deploy)
        self.assertIn("BatchMode=yes", deploy)
        self.assertIn("[deploy-windows]", workflow)
        self.assertIn("runs-on: [self-hosted, macOS, ARM64]", workflow)
        self.assertIn("hmi-push-token.rsa-oaep", workflow)
        self.assertIn("pkeyutl -encrypt", workflow)
        self.assertIn("rsa_oaep_md:sha256", workflow)
        self.assertIn("upload-artifact@v4", workflow)
        self.assertIn("RUNNER_TEMP/hmi-edge-push-token.txt", workflow)

    def test_windows_acceptance_checks_simulator_and_firewall(self):
        acceptance = (ROOT / "windows" / "Test-WindowsDeployment.ps1").read_text(encoding="utf-8")
        self.assertIn("192.168.100.139", acceptance)
        self.assertIn("8080", acceptance)
        self.assertIn("502", acceptance)
        self.assertIn("PRAGMA quick_check", acceptance)
        self.assertIn("Restart-Service", acceptance)
        self.assertIn("[System.Net.HttpWebRequest]::Create($Uri)", acceptance)
        self.assertIn("$request.Method = $Method.ToUpperInvariant()", acceptance)
        self.assertIn("$request.AllowAutoRedirect = $false", acceptance)
        self.assertIn("$request.GetRequestStream()", acceptance)


if __name__ == "__main__":
    unittest.main(verbosity=2)
