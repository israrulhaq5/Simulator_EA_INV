[CmdletBinding()]
param(
    [string]$ServerIP = "192.168.100.189",
    [string]$HmiIP = "192.168.100.139",
    [string]$TaskName = "Automatrix HMI Edge"
)

$ErrorActionPreference = "Stop"
$SourceCommit = "c168b705aad063d791f35d4e8078270db485a211"
$Repository = "israrulhaq5/Simulator_EA_INV"
$InstallRoot = Join-Path $env:ProgramFiles "Automatrix\HMI Edge"
$DataRoot = "C:\ProgramData\Automatrix\HMI-Edge\Data"
$LogRoot = "C:\ProgramData\Automatrix\HMI-Edge\Logs"
$ReleaseRoot = Join-Path $InstallRoot "releases"
$ActiveReleaseFile = Join-Path $InstallRoot "active-release.txt"
$PythonPathFile = Join-Path $InstallRoot "python-path.txt"
$StartScriptPath = Join-Path $InstallRoot "Start-Windows-HMI-Edge.ps1"
$FirewallIngest = "Automatrix HMI Edge Ingest 8081"
$FirewallView = "Automatrix HMI Edge Read-only WebView 8082"
$StagingRoot = Join-Path $env:TEMP ("automatrix-hmi-edge-" + [guid]::NewGuid().ToString("N"))
$PreviousRelease = $null
$TaskWasPresent = $false
$InstallCommitted = $false
$Token = $null
$PythonExe = $null

function Write-Step([string]$Message) {
    Write-Host ("[HMI EDGE] " + $Message) -ForegroundColor Cyan
}

function Test-IsAdministrator {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-IsAdministrator)) {
    if ([string]::IsNullOrWhiteSpace($PSCommandPath)) {
        throw "Run this installer from a saved .ps1 file so it can request Administrator access."
    }
    $windowsPowerShell = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
    $argumentLine = '-NoProfile -ExecutionPolicy Bypass -File "' + $PSCommandPath + '"'
    Start-Process -FilePath $windowsPowerShell -ArgumentList $argumentLine -Verb RunAs -Wait
    exit
}

function Get-ListeningOwner([int]$Port) {
    $connection = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($null -eq $connection) { return $null }
    return [int]$connection.OwningProcess
}

function Test-PortListening([int]$Port) {
    return ($null -ne (Get-ListeningOwner -Port $Port))
}

function Resolve-Python {
    # Windows PowerShell 5.1 can promote native stderr from py.exe into a
    # terminating NativeCommandError when the caller uses ErrorActionPreference=Stop.
    # Keep failed runtime probes non-terminating so the installer can reach winget.
    $previousErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
    $launcher = Get-Command "py.exe" -ErrorAction SilentlyContinue
    if ($launcher) {
        foreach ($selector in @("-3.14", "-3.13", "-3.12", "-3.11", "-3")) {
            $resolved = & $launcher.Source $selector -c "import sys; print(sys.executable); print(sys.version_info[0] * 100 + sys.version_info[1])" 2>$null
            if ($LASTEXITCODE -eq 0 -and $resolved) {
                $lines = @($resolved)
                if ($lines.Count -ge 2 -and [int]$lines[-1] -ge 309) {
                    $candidate = ([string]$lines[0]).Trim()
                    if (Test-Path -LiteralPath $candidate) { return $candidate }
                }
            }
        }
    }

    $python = Get-Command "python.exe" -ErrorAction SilentlyContinue
    if ($python) {
        $resolved = & $python.Source -c "import sys; print(sys.executable); print(sys.version_info[0] * 100 + sys.version_info[1])" 2>$null
        if ($LASTEXITCODE -eq 0 -and $resolved) {
            $lines = @($resolved)
            if ($lines.Count -ge 2 -and [int]$lines[-1] -ge 309) {
                $candidate = ([string]$lines[0]).Trim()
                if (Test-Path -LiteralPath $candidate) { return $candidate }
            }
        }
    }

    $knownPaths = @(
        (Join-Path $env:ProgramFiles "Python314\python.exe"),
        (Join-Path $env:ProgramFiles "Python313\python.exe"),
        (Join-Path $env:ProgramFiles "Python312\python.exe"),
        (Join-Path $env:ProgramFiles "Python311\python.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Python\Python314\python.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Python\Python313\python.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\python.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Python\Python311\python.exe")
    )
    foreach ($candidate in $knownPaths) {
        if (Test-Path -LiteralPath $candidate) {
            $version = & $candidate -c "import sys; print(sys.version_info[0] * 100 + sys.version_info[1])" 2>$null
            if ($LASTEXITCODE -eq 0 -and [int]$version -ge 309) { return $candidate }
        }
    }

    $winget = Get-Command "winget.exe" -ErrorAction SilentlyContinue
    if ($winget) {
        Write-Step "Python 3.9+ was not found. Installing Python 3.13 with Windows Package Manager..."
        & $winget.Source install --id Python.Python.3.13 --exact --scope machine --silent --accept-package-agreements --accept-source-agreements
        if ($LASTEXITCODE -ne 0) {
            throw "Automatic Python installation failed. Install Python 3.9+ and rerun this installer."
        }
        $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
        $launcher = Get-Command "py.exe" -ErrorAction SilentlyContinue
        if ($launcher) {
            foreach ($selector in @("-3.13", "-3")) {
                $resolved = & $launcher.Source $selector -c "import sys; print(sys.executable); print(sys.version_info[0] * 100 + sys.version_info[1])" 2>$null
                if ($LASTEXITCODE -eq 0 -and $resolved) {
                    $lines = @($resolved)
                    if ($lines.Count -ge 2 -and [int]$lines[-1] -ge 309) {
                        $candidate = ([string]$lines[0]).Trim()
                        if (Test-Path -LiteralPath $candidate) { return $candidate }
                    }
                }
            }
        }
        $python = Get-Command "python.exe" -ErrorAction SilentlyContinue
        if ($python) {
            $resolved = & $python.Source -c "import sys; print(sys.executable); print(sys.version_info[0] * 100 + sys.version_info[1])" 2>$null
            if ($LASTEXITCODE -eq 0 -and $resolved) {
                $lines = @($resolved)
                if ($lines.Count -ge 2 -and [int]$lines[-1] -ge 309) {
                    $candidate = ([string]$lines[0]).Trim()
                    if (Test-Path -LiteralPath $candidate) { return $candidate }
                }
            }
        }
    }

    throw "Python 3.9+ is required. Install Python 3.9 or newer and rerun this installer."
    }
    finally {
        $ErrorActionPreference = $previousErrorActionPreference
    }
}

function Set-JsonProperty($Object, [string]$Name, $Value) {
    if ($Object.PSObject.Properties[$Name]) {
        $Object.$Name = $Value
    }
    else {
        $Object | Add-Member -NotePropertyName $Name -NotePropertyValue $Value
    }
}

function New-StrongToken {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [Convert]::ToBase64String($bytes).TrimEnd("=").Replace("+", "-").Replace("/", "_")
}

function Get-HttpStatus {
    param(
        [string]$Uri,
        [string]$Method = "Get",
        [string]$Body = $null
    )

    $request = [System.Net.HttpWebRequest]::Create($Uri)
    $request.Method = $Method.ToUpperInvariant()
    $request.Timeout = 5000
    $request.ReadWriteTimeout = 5000
    # Do not let an intermediary redirect silently change a POST into a GET.
    $request.AllowAutoRedirect = $false

    if ($null -ne $Body) {
        if (@("POST", "PUT", "PATCH") -notcontains $request.Method) {
            throw "An HTTP request body is not valid for method $($request.Method)."
        }
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($Body)
        $request.ContentType = "application/json; charset=utf-8"
        $request.ContentLength = $bytes.Length
        $requestStream = $request.GetRequestStream()
        try {
            $requestStream.Write($bytes, 0, $bytes.Length)
        }
        finally {
            $requestStream.Dispose()
        }
    }

    try {
        $response = [System.Net.HttpWebResponse]$request.GetResponse()
        try {
            return [int]$response.StatusCode
        }
        finally {
            $response.Close()
        }
    }
    catch [System.Net.WebException] {
        $response = $_.Exception.Response
        if ($response -is [System.Net.HttpWebResponse]) {
            try {
                return [int]$response.StatusCode
            }
            finally {
                $response.Close()
            }
        }
        throw
    }
}

try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

    Write-Step "Checking Windows host IP..."
    $localAddress = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
        Where-Object { $_.IPAddress -eq $ServerIP -and $_.IPAddress -ne "127.0.0.1" } |
        Select-Object -First 1
    if (-not $localAddress) {
        throw "This PC does not currently own $ServerIP. Connect it to the correct LAN and assign that IP first."
    }

    $simulatorBefore = @{
        8080 = (Test-PortListening -Port 8080)
        502  = (Test-PortListening -Port 502)
    }

    Write-Step "Locating Python 3..."
    $PythonExe = Resolve-Python
    $pythonVersion = & $PythonExe -c "import sys; print('%d.%d.%d' % sys.version_info[:3])"
    if ($LASTEXITCODE -ne 0) { throw "Python could not start." }
    $versionParts = $pythonVersion.Trim().Split(".") | ForEach-Object { [int]$_ }
    if ($versionParts[0] -lt 3 -or ($versionParts[0] -eq 3 -and $versionParts[1] -lt 9)) {
        throw "Python 3.9 or newer is required. Found $pythonVersion."
    }

    Write-Step "Downloading the pinned HMI Edge release..."
    New-Item -ItemType Directory -Path $StagingRoot -Force | Out-Null
    $files = @(
        "app.py",
        "config.example.json",
        "install.sh",
        "run_local.sh",
        "run_modbus_bench.sh",
        "test.sh",
        "README.md",
        "web/index.html",
        "web/app.js",
        "web/style.css",
        "web/HAIWELL_AJAX_INTEGRATION.js",
        "docs/HAIWELL_AJAX_INTEGRATION.js",
        "tests/test_app.py",
        "tests/test_frontend_contract.py",
        "deploy/Start-Windows-HMI-Edge.ps1",
        "deploy/Install-Windows-HMI-Edge.ps1"
    )
    foreach ($relative in $files) {
        $destination = Join-Path $StagingRoot $relative
        $parent = Split-Path -Parent $destination
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
        $url = "https://raw.githubusercontent.com/$Repository/$SourceCommit/hmi-edge/$relative"
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $destination -TimeoutSec 45
        if (-not (Test-Path -LiteralPath $destination) -or (Get-Item -LiteralPath $destination).Length -lt 20) {
            throw "Downloaded source file is missing or unexpectedly small: $relative"
        }
    }

    Write-Step "Checking Python syntax and running the complete HMI Edge test suite..."
    & $PythonExe -m py_compile (Join-Path $StagingRoot "app.py")
    if ($LASTEXITCODE -ne 0) { throw "Python compilation failed." }
    Push-Location -LiteralPath $StagingRoot
    try {
        & $PythonExe -m unittest discover -s tests -v
        $testExit = $LASTEXITCODE
    }
    finally {
        Pop-Location
    }
    if ($testExit -ne 0) { throw "HMI Edge unit/API tests failed. No deployment was started." }

    Write-Step "Preparing persistent application and historian folders..."
    New-Item -ItemType Directory -Path $InstallRoot, $ReleaseRoot, $DataRoot, $LogRoot -Force | Out-Null

    if (Test-Path -LiteralPath $ActiveReleaseFile) {
        $PreviousRelease = (Get-Content -LiteralPath $ActiveReleaseFile -Raw).Trim()
        if ($PreviousRelease -notmatch '^[0-9a-f]{40}    $configPath = Join-Path $DataRoot "config.json"
    $tokenPath = Join-Path $DataRoot "hmi-ingest-token.txt"
    if (Test-Path -LiteralPath $configPath) {
        try {
            $config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json -ErrorAction Stop
            if ($config -isnot [System.Management.Automation.PSCustomObject]) {
                throw "Configuration root must be a JSON object."
            }
        }
        catch {
            # Preserve malformed configuration for diagnosis; never destroy the only
            # copy. HMI Push mode does not depend on the old Modbus register map.
            $quarantinePath = "$configPath.invalid.$(Get-Date -Format 'yyyyMMdd-HHmmss-fff')"
            try {
                Move-Item -LiteralPath $configPath -Destination $quarantinePath -ErrorAction Stop
            }
            catch {
                throw "Existing HMI Edge config.json is invalid and could not be preserved. No config was overwritten."
            }
            Write-Step ("Invalid config preserved as " + (Split-Path -Leaf $quarantinePath) + "; creating a clean HMI Push config.")
            $config = Get-Content -LiteralPath (Join-Path $StagingRoot "config.example.json") -Raw | ConvertFrom-Json -ErrorAction Stop
        }
    }
    else {
        $config = Get-Content -LiteralPath (Join-Path $StagingRoot "config.example.json") -Raw | ConvertFrom-Json -ErrorAction Stop
    }

    $Token = [string]$config.ingest_token
    if ([string]::IsNullOrWhiteSpace($Token) -or $Token.Length -lt 32) {
        # If the JSON file was damaged, reuse the separately protected token file
        # so the Haiwell script does not need to be reconfigured unnecessarily.
        if (Test-Path -LiteralPath $tokenPath) {
            $storedToken = ""
            try { $storedToken = [string](Get-Content -LiteralPath $tokenPath -Raw -ErrorAction Stop) } catch {}
            $storedToken = $storedToken.Trim()
            if ($storedToken.Length -ge 32 -and $storedToken.Length -le 128) {
                $Token = $storedToken
            }
        }
    }
    if ([string]::IsNullOrWhiteSpace($Token) -or $Token.Length -lt 32) {
        $Token = New-StrongToken
    }
    Set-JsonProperty -Object $config -Name "mode" -Value "hmi_push"
    Set-JsonProperty -Object $config -Name "ingest_token" -Value $Token
    Set-JsonProperty -Object $config -Name "hmi_stale_seconds" -Value 30
    $configTemp = "$configPath.new"
    $configJson = $config | ConvertTo-Json -Depth 20
    $utf8NoBom = New-Object System.Text.UTF8Encoding -ArgumentList $false
    [System.IO.File]::WriteAllText($configTemp, $configJson, $utf8NoBom)
    Move-Item -LiteralPath $configTemp -Destination $configPath -Force
    Set-Content -LiteralPath $tokenPath -Value $Token -Encoding ASCII -NoNewline

    Write-Step "Installing a versioned release. Existing SQLite history is preserved..."
    $releasePath = Join-Path $ReleaseRoot $SourceCommit
    if (Test-Path -LiteralPath $releasePath) {
        Remove-Item -LiteralPath $releasePath -Recurse -Force
    }
    New-Item -ItemType Directory -Path $releasePath -Force | Out-Null
    Copy-Item -Path (Join-Path $StagingRoot "*") -Destination $releasePath -Recurse -Force

    $startScriptSource = Join-Path $releasePath "deploy\Start-Windows-HMI-Edge.ps1"
    Copy-Item -LiteralPath $startScriptSource -Destination $StartScriptPath -Force
    $parseTokens = $null
    $parseErrors = $null
    [System.Management.Automation.Language.Parser]::ParseFile($StartScriptPath, [ref]$parseTokens, [ref]$parseErrors) | Out-Null
    if ($parseErrors.Count -gt 0) {
        $parseMessages = ($parseErrors | ForEach-Object { $_.Message }) -join "; "
        throw "Windows startup supervisor PowerShell syntax is invalid: $parseMessages"
    }
    Set-Content -LiteralPath $PythonPathFile -Value $PythonExe -Encoding UTF8

    foreach ($port in @(18080, 8081, 8082)) {
        if (Test-PortListening -Port $port) {
            $owner = Get-ListeningOwner -Port $port
            throw "Required Historian port $port is already in use by PID $owner. No unrelated process was stopped."
        }
    }

    Write-Step "Configuring HMI-only firewall access..."
    Get-NetFirewallRule -DisplayName $FirewallIngest -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    Get-NetFirewallRule -DisplayName $FirewallView -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    New-NetFirewallRule -DisplayName $FirewallIngest -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8081 -RemoteAddress $HmiIP -Profile Any | Out-Null
    New-NetFirewallRule -DisplayName $FirewallView -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8082 -RemoteAddress $HmiIP -Profile Any | Out-Null

    Write-Step "Registering automatic startup and crash-restart task..."
    Set-Content -LiteralPath $ActiveReleaseFile -Value $SourceCommit -Encoding ASCII
    $powerShellExe = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
    $actionArgs = '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $StartScriptPath + '"'
    $action = New-ScheduledTaskAction -Execute $powerShellExe -Argument $actionArgs -WorkingDirectory $InstallRoot
    $trigger = New-ScheduledTaskTrigger -AtStartup
    $principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description "Automatrix HMI Edge historian; LAN listeners restricted to the Haiwell HMI." -Force | Out-Null
    Start-ScheduledTask -TaskName $TaskName

    Write-Step "Waiting for the three listeners and checking the read-only dashboard..."
    $ready = $false
    $deadline = (Get-Date).AddSeconds(45)
    while ((Get-Date) -lt $deadline) {
        try {
            $health = Invoke-RestMethod -Uri "http://127.0.0.1:8082/api/health" -TimeoutSec 3
            if ($health.ok -eq $true) { $ready = $true; break }
        }
        catch {}
        Start-Sleep -Seconds 2
    }
    if (-not $ready) { throw "Historian WebView did not become healthy. Check the log under $LogRoot." }

    $viewStatus = Get-HttpStatus -Uri "http://127.0.0.1:8082/" -Method Get
    if ($viewStatus -ne 200) { throw "Read-only WebView page returned HTTP $viewStatus." }
    $status = Invoke-RestMethod -Uri "http://127.0.0.1:8082/api/status" -TimeoutSec 5
    if ($status.mode -ne "hmi_push") { throw "Historian did not start in HMI Push mode." }

    $readOnlyStatus = Get-HttpStatus -Uri "http://127.0.0.1:8082/api/config" -Method Get
    if ($readOnlyStatus -ne 404) { throw "Read-only WebView unexpectedly exposed configuration (HTTP $readOnlyStatus)." }
    $postStatus = Get-HttpStatus -Uri "http://127.0.0.1:8082/api/config" -Method Post -Body "{}"
    if ($postStatus -ne 405) { throw "Read-only WebView accepted a POST request (HTTP $postStatus)." }

    $ingestBody = '{"timestamp":' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + ',"values":{"deployment_probe":1}}'
    $ingestStatus = Get-HttpStatus -Uri "http://127.0.0.1:8081/api/ingest" -Method Post -Body $ingestBody
    if ($ingestStatus -ne 401) { throw "HMI ingest endpoint did not reject a request without its token (HTTP $ingestStatus)." }

    $dbPath = Join-Path $DataRoot "history.sqlite3"
    $dbCheck = "import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); r=c.execute('PRAGMA quick_check').fetchone()[0]; c.close(); print(r); sys.exit(0 if r=='ok' else 1)"
    & $PythonExe -c $dbCheck $dbPath
    if ($LASTEXITCODE -ne 0) { throw "SQLite PRAGMA quick_check failed." }

    foreach ($port in @(8081, 8082)) {
        if (-not (Test-PortListening -Port $port)) { throw "Historian listener $port is not active." }
    }
    if (-not (Test-PortListening -Port 18080)) { throw "Local-only administration listener 18080 is not active." }

    foreach ($port in @(8080, 502)) {
        if ($simulatorBefore[$port] -and -not (Test-PortListening -Port $port)) {
            throw "Existing Simulator listener $port was active before deployment but is no longer listening. Investigate before using the system."
        }
    }

    $InstallCommitted = $true
    Write-Host ""
    Write-Host "AUTOMATRIX HMI EDGE: READY" -ForegroundColor Green
    Write-Host ("WebView:   http://" + $ServerIP + ":8082/")
    Write-Host ("HMI Push:  http://" + $ServerIP + ":8081/api/ingest")
    Write-Host "Admin:     http://127.0.0.1:18080/ (this PC only)"
    Write-Host "SQLite:    PRAGMA quick_check PASS"
    Write-Host "Mode:      HMI Push; waiting for first real HMI payload"
    Write-Host "Simulator: existing ports 8080 and 502 were not changed"
    Write-Host "HMI API token (copy for the Haiwell script):" -ForegroundColor Yellow
    Write-Host $Token -ForegroundColor Yellow
    Write-Host ""
    Write-Host ("Log: " + $LogRoot + "\hmi-edge.log")
}
catch {
    Write-Host ("INSTALLATION FAILED: " + $_.Exception.Message) -ForegroundColor Red
    if (-not $InstallCommitted) {
        if ($PreviousRelease) {
            Set-Content -LiteralPath $ActiveReleaseFile -Value $PreviousRelease -Encoding ASCII
            if ($TaskWasPresent) {
                try {
                    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
                    Start-Sleep -Seconds 2
                    Start-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
                } catch {}
            }
        }
        elseif (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
            Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
            Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        }
    }
    throw
}
finally {
    Remove-Item -LiteralPath $StagingRoot -Recurse -Force -ErrorAction SilentlyContinue
}
) { $PreviousRelease = $null }
    }

    # Stop our own service before changing data-file ownership or ACLs. SQLite
    # must be closed before the installer repairs permissions on its database.
    Write-Step "Stopping only the previous Automatrix HMI Edge scheduled task before data repair..."
    $existingTask = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($existingTask) {
        $TaskWasPresent = $true
        Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
        $deadline = (Get-Date).AddSeconds(30)
        while ((Get-Date) -lt $deadline -and ((Test-PortListening -Port 18080) -or (Test-PortListening -Port 8081) -or (Test-PortListening -Port 8082))) {
            Start-Sleep -Milliseconds 500
        }
    }

    foreach ($port in @(18080, 8081, 8082)) {
        if (Test-PortListening -Port $port) {
            $owner = Get-ListeningOwner -Port $port
            throw "HMI Edge port $port is still owned by PID $owner. The service was not stopped; no data ACL was changed."
        }
    }

    # The earlier failed run may have left files owned by SYSTEM with no
    # Administrators access. Take ownership of this dedicated HMI Edge data
    # directory only, then grant full access exclusively to SYSTEM and local
    # Administrators. This changes metadata, not SQLite contents.
    Write-Step "Repairing ownership of the existing HMI Edge data files..."
    & takeown.exe /F $DataRoot /R /A /D Y | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not take ownership of the HMI Edge data directory. No historian files were deleted." }

    Write-Step "Securing historian data directory ACL before writing secrets..."
    & icacls.exe $DataRoot /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" /T /C | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not set secure permissions on the historian data folder." }

    $configPath = Join-Path $DataRoot "config.json"
    $tokenPath = Join-Path $DataRoot "hmi-ingest-token.txt"
    if (Test-Path -LiteralPath $configPath) {
        try {
            $config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json -ErrorAction Stop
            if ($config -isnot [System.Management.Automation.PSCustomObject]) {
                throw "Configuration root must be a JSON object."
            }
        }
        catch {
            # Preserve malformed configuration for diagnosis; never destroy the only
            # copy. HMI Push mode does not depend on the old Modbus register map.
            $quarantinePath = "$configPath.invalid.$(Get-Date -Format 'yyyyMMdd-HHmmss-fff')"
            try {
                Move-Item -LiteralPath $configPath -Destination $quarantinePath -ErrorAction Stop
            }
            catch {
                throw "Existing HMI Edge config.json is invalid and could not be preserved. No config was overwritten."
            }
            Write-Step ("Invalid config preserved as " + (Split-Path -Leaf $quarantinePath) + "; creating a clean HMI Push config.")
            $config = Get-Content -LiteralPath (Join-Path $StagingRoot "config.example.json") -Raw | ConvertFrom-Json -ErrorAction Stop
        }
    }
    else {
        $config = Get-Content -LiteralPath (Join-Path $StagingRoot "config.example.json") -Raw | ConvertFrom-Json -ErrorAction Stop
    }

    $Token = [string]$config.ingest_token
    if ([string]::IsNullOrWhiteSpace($Token) -or $Token.Length -lt 32) {
        # If the JSON file was damaged, reuse the separately protected token file
        # so the Haiwell script does not need to be reconfigured unnecessarily.
        if (Test-Path -LiteralPath $tokenPath) {
            $storedToken = ""
            try { $storedToken = [string](Get-Content -LiteralPath $tokenPath -Raw -ErrorAction Stop) } catch {}
            $storedToken = $storedToken.Trim()
            if ($storedToken.Length -ge 32 -and $storedToken.Length -le 128) {
                $Token = $storedToken
            }
        }
    }
    if ([string]::IsNullOrWhiteSpace($Token) -or $Token.Length -lt 32) {
        $Token = New-StrongToken
    }
    Set-JsonProperty -Object $config -Name "mode" -Value "hmi_push"
    Set-JsonProperty -Object $config -Name "ingest_token" -Value $Token
    Set-JsonProperty -Object $config -Name "hmi_stale_seconds" -Value 30
    $configTemp = "$configPath.new"
    $configJson = $config | ConvertTo-Json -Depth 20
    $utf8NoBom = New-Object System.Text.UTF8Encoding -ArgumentList $false
    [System.IO.File]::WriteAllText($configTemp, $configJson, $utf8NoBom)
    Move-Item -LiteralPath $configTemp -Destination $configPath -Force
    Set-Content -LiteralPath $tokenPath -Value $Token -Encoding ASCII -NoNewline

    Write-Step "Installing a versioned release. Existing SQLite history is preserved..."
    $releasePath = Join-Path $ReleaseRoot $SourceCommit
    if (Test-Path -LiteralPath $releasePath) {
        Remove-Item -LiteralPath $releasePath -Recurse -Force
    }
    New-Item -ItemType Directory -Path $releasePath -Force | Out-Null
    Copy-Item -Path (Join-Path $StagingRoot "*") -Destination $releasePath -Recurse -Force

    $startScriptSource = Join-Path $releasePath "deploy\Start-Windows-HMI-Edge.ps1"
    Copy-Item -LiteralPath $startScriptSource -Destination $StartScriptPath -Force
    $parseTokens = $null
    $parseErrors = $null
    [System.Management.Automation.Language.Parser]::ParseFile($StartScriptPath, [ref]$parseTokens, [ref]$parseErrors) | Out-Null
    if ($parseErrors.Count -gt 0) {
        $parseMessages = ($parseErrors | ForEach-Object { $_.Message }) -join "; "
        throw "Windows startup supervisor PowerShell syntax is invalid: $parseMessages"
    }
    Set-Content -LiteralPath $PythonPathFile -Value $PythonExe -Encoding UTF8

    Write-Step "Stopping only the previous Automatrix HMI Edge scheduled task, if present..."
    $existingTask = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($existingTask) {
        $TaskWasPresent = $true
        Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
        $deadline = (Get-Date).AddSeconds(20)
        while ((Get-Date) -lt $deadline -and ((Test-PortListening -Port 18080) -or (Test-PortListening -Port 8081) -or (Test-PortListening -Port 8082))) {
            Start-Sleep -Milliseconds 500
        }
    }

    foreach ($port in @(18080, 8081, 8082)) {
        if (Test-PortListening -Port $port) {
            $owner = Get-ListeningOwner -Port $port
            throw "Required Historian port $port is already in use by PID $owner. No unrelated process was stopped."
        }
    }

    Write-Step "Configuring HMI-only firewall access..."
    Get-NetFirewallRule -DisplayName $FirewallIngest -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    Get-NetFirewallRule -DisplayName $FirewallView -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    New-NetFirewallRule -DisplayName $FirewallIngest -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8081 -RemoteAddress $HmiIP -Profile Any | Out-Null
    New-NetFirewallRule -DisplayName $FirewallView -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8082 -RemoteAddress $HmiIP -Profile Any | Out-Null

    Write-Step "Registering automatic startup and crash-restart task..."
    Set-Content -LiteralPath $ActiveReleaseFile -Value $SourceCommit -Encoding ASCII
    $powerShellExe = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
    $actionArgs = '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $StartScriptPath + '"'
    $action = New-ScheduledTaskAction -Execute $powerShellExe -Argument $actionArgs -WorkingDirectory $InstallRoot
    $trigger = New-ScheduledTaskTrigger -AtStartup
    $principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description "Automatrix HMI Edge historian; LAN listeners restricted to the Haiwell HMI." -Force | Out-Null
    Start-ScheduledTask -TaskName $TaskName

    Write-Step "Waiting for the three listeners and checking the read-only dashboard..."
    $ready = $false
    $deadline = (Get-Date).AddSeconds(45)
    while ((Get-Date) -lt $deadline) {
        try {
            $health = Invoke-RestMethod -Uri "http://127.0.0.1:8082/api/health" -TimeoutSec 3
            if ($health.ok -eq $true) { $ready = $true; break }
        }
        catch {}
        Start-Sleep -Seconds 2
    }
    if (-not $ready) { throw "Historian WebView did not become healthy. Check the log under $LogRoot." }

    $viewStatus = Get-HttpStatus -Uri "http://127.0.0.1:8082/" -Method Get
    if ($viewStatus -ne 200) { throw "Read-only WebView page returned HTTP $viewStatus." }
    $status = Invoke-RestMethod -Uri "http://127.0.0.1:8082/api/status" -TimeoutSec 5
    if ($status.mode -ne "hmi_push") { throw "Historian did not start in HMI Push mode." }

    $readOnlyStatus = Get-HttpStatus -Uri "http://127.0.0.1:8082/api/config" -Method Get
    if ($readOnlyStatus -ne 404) { throw "Read-only WebView unexpectedly exposed configuration (HTTP $readOnlyStatus)." }
    $postStatus = Get-HttpStatus -Uri "http://127.0.0.1:8082/api/config" -Method Post -Body "{}"
    if ($postStatus -ne 405) { throw "Read-only WebView accepted a POST request (HTTP $postStatus)." }

    $ingestBody = '{"timestamp":' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + ',"values":{"deployment_probe":1}}'
    $ingestStatus = Get-HttpStatus -Uri "http://127.0.0.1:8081/api/ingest" -Method Post -Body $ingestBody
    if ($ingestStatus -ne 401) { throw "HMI ingest endpoint did not reject a request without its token (HTTP $ingestStatus)." }

    $dbPath = Join-Path $DataRoot "history.sqlite3"
    $dbCheck = "import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); r=c.execute('PRAGMA quick_check').fetchone()[0]; c.close(); print(r); sys.exit(0 if r=='ok' else 1)"
    & $PythonExe -c $dbCheck $dbPath
    if ($LASTEXITCODE -ne 0) { throw "SQLite PRAGMA quick_check failed." }

    foreach ($port in @(8081, 8082)) {
        if (-not (Test-PortListening -Port $port)) { throw "Historian listener $port is not active." }
    }
    if (-not (Test-PortListening -Port 18080)) { throw "Local-only administration listener 18080 is not active." }

    foreach ($port in @(8080, 502)) {
        if ($simulatorBefore[$port] -and -not (Test-PortListening -Port $port)) {
            throw "Existing Simulator listener $port was active before deployment but is no longer listening. Investigate before using the system."
        }
    }

    $InstallCommitted = $true
    Write-Host ""
    Write-Host "AUTOMATRIX HMI EDGE: READY" -ForegroundColor Green
    Write-Host ("WebView:   http://" + $ServerIP + ":8082/")
    Write-Host ("HMI Push:  http://" + $ServerIP + ":8081/api/ingest")
    Write-Host "Admin:     http://127.0.0.1:18080/ (this PC only)"
    Write-Host "SQLite:    PRAGMA quick_check PASS"
    Write-Host "Mode:      HMI Push; waiting for first real HMI payload"
    Write-Host "Simulator: existing ports 8080 and 502 were not changed"
    Write-Host "HMI API token (copy for the Haiwell script):" -ForegroundColor Yellow
    Write-Host $Token -ForegroundColor Yellow
    Write-Host ""
    Write-Host ("Log: " + $LogRoot + "\hmi-edge.log")
}
catch {
    Write-Host ("INSTALLATION FAILED: " + $_.Exception.Message) -ForegroundColor Red
    if (-not $InstallCommitted) {
        if ($PreviousRelease) {
            Set-Content -LiteralPath $ActiveReleaseFile -Value $PreviousRelease -Encoding ASCII
            if ($TaskWasPresent) {
                try {
                    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
                    Start-Sleep -Seconds 2
                    Start-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
                } catch {}
            }
        }
        elseif (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
            Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
            Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        }
    }
    throw
}
finally {
    Remove-Item -LiteralPath $StagingRoot -Recurse -Force -ErrorAction SilentlyContinue
}
