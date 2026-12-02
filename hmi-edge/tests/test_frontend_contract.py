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
        self.assertIn('os.environ.get("AUTOMATRIX_BIND", "127.0.0.1")', app)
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
        script = public_script.decode("utf-8")
        self.assertIn("Common.Ajax(options)", script)
        self.assertIn("EDGE_PUSH_ENABLED = false", script)
        self.assertIn("EDGE_MAPPING_CONFIRMED = false", script)
        self.assertIn("HMI_AIO_NATIVE_ADAPTER", script)
        self.assertIn('payload.schema_version = "1.0"', script)
        self.assertIn("http://192.168.100.189:8081/api/ingest", script)
        self.assertNotRegex(script, r"\$(?:CONFIG|Wapda|Gen|GRID|GEN|INV\d|INV_DATA)")
        self.assertNotRegex(script, r"\b(?:TARIFF_STATUS|GEN1_STS|GRID_STS)\b")

    def test_windows_host_deployment_isolated_from_simulator(self):
        installer = (ROOT / "deploy" / "Install-Windows-HMI-Edge.ps1").read_text(encoding="utf-8")
        supervisor = (ROOT / "deploy" / "Start-Windows-HMI-Edge.ps1").read_text(encoding="utf-8")
        for value in ("192.168.100.189", "192.168.100.139", "18080", "8081", "8082", "8080", "502", "PRAGMA quick_check"):
            self.assertIn(value, installer)
        self.assertIn("C:\\ProgramData\\Automatrix\\HMI-Edge\\Data", installer)
        self.assertIn("AUTOMATRIX_DATA_DIR", supervisor)
        self.assertIn("AUTOMATRIX_PORT = \"18080\"", supervisor)
        self.assertIn("AUTOMATRIX_HMI_VIEW_PORT = \"8082\"", supervisor)
        self.assertIn('AUTOMATRIX_HMI_VIEW_ALLOWED_IPS = "127.0.0.1,192.168.100.139"', supervisor)
        self.assertIn("AUTOMATRIX_HMI_INGEST_PORT = \"8081\"", supervisor)
        acl_reset = '& icacls.exe $DataRoot /reset /T /C'
        acl_command = '& icacls.exe $DataRoot /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" /T /C'
        self.assertIn(acl_reset, installer)
        self.assertIn(acl_command, installer)
        self.assertLess(installer.index(acl_reset), installer.index(acl_command))
        self.assertLess(installer.index(acl_command), installer.index('[System.IO.File]::WriteAllText($configTemp'))


    def test_windows_installer_stops_service_and_repairs_data_ownership_before_acl(self):
        installer = (ROOT / "deploy" / "Install-Windows-HMI-Edge.ps1").read_text(encoding="utf-8")
        stop = installer.index('Stop-ScheduledTask -TaskName $TaskName')
        ownership = installer.index('& takeown.exe /F $DataRoot /R /A /D Y')
        acl_reset = installer.index('& icacls.exe $DataRoot /reset /T /C')
        acl = installer.index('& icacls.exe $DataRoot /inheritance:r')
        quarantine = installer.index('[System.IO.File]::Copy($configPath, $quarantinePath, $false)')
        self.assertLess(stop, ownership)
        self.assertLess(ownership, acl_reset)
        self.assertLess(acl_reset, acl)
        self.assertLess(acl, quarantine)
        self.assertIn('The service was not stopped; no data ACL was changed.', installer)
        self.assertIn('No historian files were deleted.', installer)


    def test_windows_installer_repairs_and_probes_each_existing_data_file(self):
        installer = (ROOT / "deploy" / "Install-Windows-HMI-Edge.ps1").read_text(encoding="utf-8")
        self.assertIn("function Repair-ExistingDataFileAccess([string]$Path)", installer)
        self.assertIn("& takeown.exe /F $Path /A", installer)
        self.assertIn("& icacls.exe $Path /reset /C", installer)
        self.assertIn('& icacls.exe $Path /inheritance:r /grant:r "*S-1-5-18:F" "*S-1-5-32-544:F" /C', installer)
        self.assertIn("[System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, $share)", installer)
        self.assertIn("[System.IO.FileAttributes]::ReparsePoint", installer)
        self.assertIn("[System.IO.FileAttributes]::Encrypted", installer)
        config_repair = installer.index("Repair-ExistingDataFileAccess -Path $configPath")
        token_repair = installer.index("Repair-ExistingDataFileAccess -Path $tokenPath")
        config_read = installer.index('Get-Content -LiteralPath $configPath -Raw')
        token_read = installer.index('Get-Content -LiteralPath $tokenPath -Raw')
        self.assertLess(config_repair, config_read)
        self.assertLess(token_repair, token_read)

    def test_windows_installer_repairs_sqlite_database_and_sidecar_acls(self):
        installer = (ROOT / "deploy" / "Install-Windows-HMI-Edge.ps1").read_text(encoding="utf-8")
        stop = installer.index('Stop-ScheduledTask -TaskName $TaskName')
        history_list = installer.index('$historyFiles = @(')
        history_repair = installer.index('Repair-ExistingDataFileAccess -Path $historyFile')
        config_repair = installer.index('Repair-ExistingDataFileAccess -Path $configPath')
        task_start = installer.index('Start-ScheduledTask -TaskName $TaskName')
        for name in (
            'history.sqlite3',
            'history.sqlite3-wal',
            'history.sqlite3-shm',
            'history.sqlite3-journal',
        ):
            self.assertIn(name, installer)
        self.assertLess(stop, history_list)
        self.assertLess(history_list, history_repair)
        self.assertLess(history_repair, config_repair)
        self.assertLess(config_repair, task_start)
        self.assertIn('Repair-ExistingDataFileAccess -Path $tokenPath', installer)

    def test_windows_installer_quarantines_invalid_config_and_preserves_token(self):
        installer = (ROOT / "deploy" / "Install-Windows-HMI-Edge.ps1").read_text(encoding="utf-8")
        self.assertIn('ConvertFrom-Json -ErrorAction Stop', installer)
        self.assertIn('$quarantinePath = "$configPath.invalid.', installer)
        self.assertIn('[System.IO.File]::Copy($configPath, $quarantinePath, $false)', installer)
        self.assertIn('Get-FileHash -LiteralPath $configPath -Algorithm SHA256', installer)
        self.assertIn('Get-FileHash -LiteralPath $quarantinePath -Algorithm SHA256', installer)
        self.assertIn('Invalid config preserved and SHA-256 verified as ', installer)
        self.assertNotIn('Move-Item -LiteralPath $configPath -Destination $quarantinePath', installer)
        self.assertIn('if (Test-Path -LiteralPath $tokenPath)', installer)
        self.assertIn('hmi-ingest-token.txt', installer)
        self.assertIn('Original config was not overwritten.', installer)


    def test_windows_http_verification_preserves_explicit_http_method(self):
        installer = (ROOT / "deploy" / "Install-Windows-HMI-Edge.ps1").read_text(encoding="utf-8")
        start = installer.index("function Get-HttpStatus {")
        end = installer.index("\n}\n\ntry {", start)
        probe = installer[start:end]
        self.assertIn("[System.Net.HttpWebRequest]::Create($Uri)", probe)
        self.assertIn("$request.Method = $Method.ToUpperInvariant()", probe)
        self.assertIn("$request.AllowAutoRedirect = $false", probe)
        self.assertIn("$request.GetRequestStream()", probe)
        self.assertIn('if (@("POST", "PUT", "PATCH") -notcontains $request.Method)', probe)
        self.assertNotIn("Invoke-WebRequest", probe)


    def test_windows_http_probes_are_body_explicit_and_http10_compatible(self):
        installer = (ROOT / "deploy" / "Install-Windows-HMI-Edge.ps1").read_text(encoding="utf-8")
        start = installer.index("function Get-HttpStatus {")
        end = installer.index("\n}\n\ntry {", start)
        probe = installer[start:end]
        self.assertIn("[switch]$SendBody", probe)
        self.assertIn("if ($SendBody)", probe)
        self.assertNotIn("if ($null -ne $Body)", probe)
        self.assertIn("$request.KeepAlive = $false", probe)
        self.assertIn("$request.ServicePoint.Expect100Continue = $false", probe)
        self.assertIn('$postStatus = Get-HttpStatus -Uri "http://127.0.0.1:8082/api/config" -Method Post', installer)
        self.assertNotIn('$postStatus = Get-HttpStatus -Uri "http://127.0.0.1:8082/api/config" -Method Post -Body', installer)
        self.assertIn('$ingestStatus = Get-HttpStatus -Uri "http://127.0.0.1:8081/api/ingest" -Method Post -Body $ingestBody -SendBody', installer)

    def test_windows_python_probe_falls_through_when_launcher_has_no_runtime(self):
        installer = (ROOT / "deploy" / "Install-Windows-HMI-Edge.ps1").read_text(encoding="utf-8")
        start = installer.index("function Resolve-Python {")
        end = installer.index("function Set-JsonProperty", start)
        probe = installer[start:end]
        self.assertIn("$previousErrorActionPreference = $ErrorActionPreference", probe)
        self.assertIn("$ErrorActionPreference = 'Continue'", probe)
        self.assertIn("$ErrorActionPreference = $previousErrorActionPreference", probe)
        self.assertIn('Get-Command "winget.exe"', probe)
        self.assertIn("Python.Python.3.13", probe)


    def test_repository_readme_maintains_hmi_edge_source_context_plan_and_todo(self):
        root_readme = (ROOT.parent / "README.md").read_text(encoding="utf-8")
        context = (ROOT.parent / "docs" / "hmi-edge" / "PROJECT_CONTEXT.md").read_text(encoding="utf-8")
        plan = (ROOT.parent / "docs" / "hmi-edge" / "PLAN.md").read_text(encoding="utf-8")
        todo = (ROOT.parent / "docs" / "hmi-edge" / "TODO.md").read_text(encoding="utf-8")
        drive_assets = (ROOT.parent / "docs" / "hmi-edge" / "DRIVE_ASSETS.md").read_text(encoding="utf-8")
        for required in (
            "israrulhaq5/Simulator_EA_INV",
            "docs/hmi-edge/PROJECT_CONTEXT.md",
            "docs/hmi-edge/PLAN.md",
            "docs/hmi-edge/TODO.md",
            "docs/hmi-edge/DRIVE_ASSETS.md",
            "192.168.100.189:8081",
            "192.168.100.189:8082",
            "127.0.0.1:18080",
        ):
            self.assertIn(required, root_readme)
        self.assertIn("Windows Firewall", context)
        self.assertIn("least-privilege", plan)
        self.assertIn("first real hmi push payload", todo.lower())
        self.assertIn("HMI ONLY UNIVERSAL", drive_assets)
        self.assertIn("HMI AIO.hwdev", drive_assets)


    def test_webview_browser_authorization_helper_is_scoped_and_reversible(self):
        helper = (ROOT / "deploy" / "Authorize-HMI-WebView-Client.ps1").read_text(encoding="utf-8")
        self.assertIn("192.168.100.1-254", helper)
        self.assertIn("192.168.100.139", helper)
        self.assertIn("192.168.100.189", helper)
        self.assertIn("AUTOMATRIX_HMI_VIEW_ALLOWED_IPS", helper)
        self.assertIn("Automatrix HMI Edge Read-only WebView 8082", helper)
        self.assertIn("Set-NetFirewallAddressFilter -RemoteAddress", helper)
        self.assertIn("Start-ScheduledTask -TaskName $TaskName", helper)
        self.assertIn("http://127.0.0.1:8082/", helper)
        self.assertIn("Supervisor backup:", helper)
        self.assertIn("Ingest allowlist and HMI API token were not changed.", helper)
        self.assertNotIn("AUTOMATRIX_HMI_INGEST_ALLOWED_IPS =", helper)
        self.assertNotIn("Enable-NetFirewallProfile", helper)

    def test_haiwell_push_template_matches_generic_hmi_aio_contract(self):
        script = (ROOT / "web" / "HAIWELL_AJAX_INTEGRATION.js").read_text(encoding="utf-8")
        documented = (ROOT / "docs" / "HAIWELL_AJAX_INTEGRATION.js").read_text(encoding="utf-8")
        mapping = (ROOT / "docs" / "HAIWELL-TAG-MAPPING.md").read_text(encoding="utf-8")
        module_readme = (ROOT / "README.md").read_text(encoding="utf-8")
        contract = (ROOT / "docs" / "HMI-AIO-EDGE-CONTRACT.md").read_text(encoding="utf-8")
        self.assertEqual(script, documented)
        self.assertIn("127.0.0.1:8082", module_readme)
        self.assertIn("192.168.100.139", module_readme)
        self.assertIn("HMI AIO integration (contract v1.0)", module_readme)
        for required in (
            "var EDGE_PUSH_ENABLED = false;",
            "var EDGE_MAPPING_CONFIRMED = false;",
            'payload.schema_version = "1.0";',
            "var HMI_AIO_NATIVE_ADAPTER = {",
            "readSnapshot: function ()",
            "return null;",
            "EDGE_MAX_RETRIES = 2",
            "payload.values = values;",
            "Common.Ajax(options)",
            '"Content-Length": String(edgeUtf8ByteLength(body))',
            "options.data = body",
        ):
            self.assertIn(required, script)
        for forbidden in ("$CONFIG", "$Wapda", "$Gen", "$GRID", "$GEN", "$INV1", "$INV_DATA",
                          "TARIFF_STATUS", "GEN1_STS", "GRID_STS"):
            self.assertNotIn(forbidden, script)
        self.assertIn("LEGACY REFERENCE ONLY", mapping)
        self.assertIn("Do not use this mapping in the blank HMI AIO project", mapping)
        self.assertIn("schema_version", contract)
        self.assertIn("HMI_AIO_NATIVE_ADAPTER.readSnapshot()", contract)

    def test_haiwell_combined_diagnostic_posts_raw_json_with_explicit_content_length(self):
        diagnostic = (ROOT / "web" / "HAIWELL_CONNECTIVITY_DIAGNOSTIC.js").read_text(encoding="utf-8")
        self.assertIn("http://192.168.100.189:8082/api/health", diagnostic)
        self.assertIn("http://192.168.100.189:8081/api/ingest", diagnostic)
        self.assertIn('options.method = "get"', diagnostic)
        self.assertIn('options.method = "POST"', diagnostic)
        self.assertIn("options.data = jsonCheck", diagnostic)
        self.assertIn('"Content-Length": String(jsonBytes)', diagnostic)
        self.assertIn("jsonBytes = edgeDiagUtf8Length(jsonCheck)", diagnostic)
        self.assertIn('"Content-Type": "application/json; charset=UTF-8"', diagnostic)
        self.assertIn("payload.values = {};", diagnostic)
        self.assertIn('status === "401"', diagnostic)
        self.assertIn('status === "403"', diagnostic)
        self.assertIn('status === "409"', diagnostic)
        self.assertIn('status === "400"', diagnostic)
        self.assertIn("edgeDiagHealthCallback", diagnostic)
        self.assertIn("edgeDiagPostCallback", diagnostic)
        self.assertNotIn("X-API-Key", diagnostic)
        self.assertNotIn("API_TOKEN", diagnostic)
        self.assertNotIn("$CONFIG", diagnostic)
        self.assertNotIn("$Wapda", diagnostic)
        self.assertNotIn("$GRID", diagnostic)
        self.assertNotIn("$INV_DATA", diagnostic)
        self.assertNotIn("setInterval", diagnostic)




if __name__ == "__main__":
    unittest.main(verbosity=2)
