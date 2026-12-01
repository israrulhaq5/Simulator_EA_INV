#requires -Version 5.1
#requires -RunAsAdministrator
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$ServiceName = 'AutomatrixHmiEdge'
$ServiceSid = 'NT SERVICE\AutomatrixHmiEdge'
$FirewallGroup = 'Automatrix HMI Edge'
$ProgramDataRoot = 'C:\ProgramData\Automatrix'
$InstallRoot = 'C:\ProgramData\Automatrix\HMI-Edge'
$DataDirectory = 'C:\ProgramData\Automatrix\HMI-Edge\Data'
$StageRoot = Join-Path $ProgramDataRoot 'HMI-Edge.__staging'
$BackupRoot = Join-Path $ProgramDataRoot 'HMI-Edge.__backup'
$SourceRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$HadService = $false
$OldService = $null
$OldServiceWasRunning = $false
$LegacyTaskName = 'Automatrix HMI Edge'
$LegacyTaskExisted = $false
$LegacyTaskWasEnabled = $false
$LegacyTaskWasRunning = $false
$LegacyTokenPath = Join-Path $DataDirectory 'hmi-ingest-token.txt'
$LegacyTokenExisted = $false
$LegacyTokenBytes = $null
$PreviousConfigMode = 'demo'
$PreviousConfigTokenLength = 0
$InvalidConfigPath = $null
$OldConfigExisted = $false
$OldConfigBytes = $null
$OldEnvironmentExisted = $false
$OldEnvironmentBytes = $null
$ServiceCreated = $false
$CodeSwapped = $false
$PythonExe = $null
$Token = $null

function Invoke-Sc {
    param([string[]]$ScArgs)
    & (Join-Path $env:WINDIR 'System32\sc.exe') @ScArgs | Out-Host
    if ($LASTEXITCODE -ne 0) {
        throw ('sc.exe failed ({0}): {1}' -f $LASTEXITCODE, ($ScArgs -join ' '))
    }
}

function Invoke-Icacls {
    param([string[]]$IcaclsArgs)
    & (Join-Path $env:WINDIR 'System32\icacls.exe') @IcaclsArgs | Out-Host
    if ($LASTEXITCODE -ne 0) {
        throw ('icacls.exe failed ({0}): {1}' -f $LASTEXITCODE, ($IcaclsArgs -join ' '))
    }
}

function New-HmiToken {
    $bytes = New-Object byte[] 48
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $generator.GetBytes($bytes)
    }
    finally {
        $generator.Dispose()
    }
    return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Get-SuitablePython {
    $candidate = $null
    $launcher = Get-Command 'py.exe' -ErrorAction SilentlyContinue
    if ($launcher) {
        $candidate = (& $launcher.Source -3 -c 'import sys; print(sys.executable)' 2>$null | Select-Object -Last 1)
        if ($candidate) { $candidate = $candidate.Trim() }
    }
    if (-not $candidate -or -not (Test-Path -LiteralPath $candidate)) {
        $python = Get-Command 'python.exe' -ErrorAction SilentlyContinue
        if ($python) { $candidate = $python.Source }
    }
    if (-not $candidate -or -not (Test-Path -LiteralPath $candidate)) {
        throw 'Python 3.9 or newer is required. Install a machine-accessible Python 3 runtime, then rerun this installer.'
    }
    if ($candidate -match '\\WindowsApps\\') {
        throw 'The Windows Store execution alias is not a suitable service interpreter. Use a real Python installation.'
    }
    $version = (& $candidate -c 'import sys; print("%d.%d" % (sys.version_info[0], sys.version_info[1]))' 2>$null | Select-Object -Last 1)
    if (-not $version) {
        throw 'The selected Python interpreter could not be started.'
    }
    $parts = $version.Trim().Split('.')
    if ([int]$parts[0] -lt 3 -or ([int]$parts[0] -eq 3 -and [int]$parts[1] -lt 9)) {
        throw ('Python 3.9 or newer is required; found {0}.' -f $version.Trim())
    }
    & $candidate -c 'import sqlite3, ssl, json, http.server' 
    if ($LASTEXITCODE -ne 0) {
        throw 'The selected Python runtime is missing required standard-library modules.'
    }
    return $candidate
}

function Wait-ForHmiHealth {
    $deadline = (Get-Date).AddSeconds(45)
    do {
        try {
            $health = Invoke-RestMethod -UseBasicParsing -Uri 'http://127.0.0.1:18080/api/health' -TimeoutSec 2
            if ($health.ok -eq $true) { return }
        }
        catch {
            Start-Sleep -Seconds 1
        }
    } while ((Get-Date) -lt $deadline)
    throw 'Historian administration health endpoint did not become ready within 45 seconds.'
}

function Restore-Bytes {
    param([string]$Path, [byte[]]$Bytes, [bool]$Existed)
    if ($Existed) {
        [System.IO.File]::WriteAllBytes($Path, $Bytes)
    }
    elseif (Test-Path -LiteralPath $Path) {
        Remove-Item -LiteralPath $Path -Force
    }
}

function Restore-PreviousCode {
    if (-not (Test-Path -LiteralPath $InstallRoot)) {
        New-Item -ItemType Directory -Path $InstallRoot -Force | Out-Null
    }
    Get-ChildItem -LiteralPath $InstallRoot -Force | Where-Object { $_.Name -ne 'Data' } | ForEach-Object {
        Remove-Item -LiteralPath $_.FullName -Recurse -Force
    }
    if (Test-Path -LiteralPath $BackupRoot) {
        Get-ChildItem -LiteralPath $BackupRoot -Force | ForEach-Object {
            Copy-Item -LiteralPath $_.FullName -Destination $InstallRoot -Recurse -Force
        }
    }
}

try {
    Write-Host '[1/9] Checking target PC address, source and existing Python runtime...'
    $TargetAddressPresent = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -eq '192.168.100.189' })
    if ($TargetAddressPresent.Count -eq 0) {
        throw 'This PC does not currently own 192.168.100.189; the installer will not change its network configuration.'
    }
    foreach ($required in @('app.py', 'web\index.html', 'web\app.js', 'web\style.css', 'config.example.json', 'tests', 'windows\service-host.cs', 'windows\smoke_test.py')) {
        if (-not (Test-Path -LiteralPath (Join-Path $SourceRoot $required))) {
            throw ('Required HMI Edge source is missing: {0}' -f $required)
        }
    }
    $PythonExe = Get-SuitablePython

    Write-Host '[2/9] Running existing and Windows-specific Python tests...'
    Push-Location $SourceRoot
    try {
        & $PythonExe -m py_compile app.py tests\test_app.py tests\test_frontend_contract.py tests\test_windows_deployment_contract.py windows\smoke_test.py
        if ($LASTEXITCODE -ne 0) { throw 'Python compilation failed.' }
        & $PythonExe -m unittest discover -s tests -v
        if ($LASTEXITCODE -ne 0) { throw 'HMI Edge unit tests failed.' }
        & $PythonExe windows\smoke_test.py
        if ($LASTEXITCODE -ne 0) { throw 'Disposable Windows HTTP/SQLite smoke test failed.' }
    }
    finally {
        Pop-Location
    }

    Write-Host '[3/9] Preparing a staged release and compiling the native Windows service host...'
    if (Test-Path -LiteralPath $StageRoot) { Remove-Item -LiteralPath $StageRoot -Recurse -Force }
    New-Item -ItemType Directory -Path $StageRoot -Force | Out-Null
    & (Join-Path $env:WINDIR 'System32\robocopy.exe') $SourceRoot $StageRoot /E /R:2 /W:1 /XD data Data tests __pycache__ .git /XF *.pyc | Out-Host
    if ($LASTEXITCODE -ge 8) { throw ('Robocopy staging failed with exit code {0}.' -f $LASTEXITCODE) }
    & $PythonExe -m py_compile (Join-Path $StageRoot 'app.py')
    if ($LASTEXITCODE -ne 0) { throw 'Staged application compilation failed.' }

    $CompilerCandidates = @(
        (Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'),
        (Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe')
    )
    $Compiler = $CompilerCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $Compiler) {
        throw '.NET Framework C# compiler was not found; the built-in Windows service host cannot be compiled.'
    }
    $CompilerDirectory = Split-Path -Parent $Compiler
    $ServiceExe = Join-Path $StageRoot 'windows\service-host.exe'
    & $Compiler /nologo /target:exe ('/out:' + $ServiceExe) ('/reference:' + (Join-Path $CompilerDirectory 'System.ServiceProcess.dll')) (Join-Path $StageRoot 'windows\service-host.cs')
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $ServiceExe)) {
        throw 'Native Windows service host compilation failed.'
    }

    Write-Host '[4/9] Capturing rollback state and preparing persistent HMI Push configuration...'
    New-Item -ItemType Directory -Path $ProgramDataRoot -Force | Out-Null
    New-Item -ItemType Directory -Path $DataDirectory -Force | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $DataDirectory 'Logs') -Force | Out-Null

    $ConfigPath = Join-Path $DataDirectory 'config.json'
    $EnvironmentPath = Join-Path $DataDirectory 'service.env'
    $OldConfigExisted = Test-Path -LiteralPath $ConfigPath
    if ($OldConfigExisted) { $OldConfigBytes = [System.IO.File]::ReadAllBytes($ConfigPath) }
    $OldEnvironmentExisted = Test-Path -LiteralPath $EnvironmentPath
    if ($OldEnvironmentExisted) { $OldEnvironmentBytes = [System.IO.File]::ReadAllBytes($EnvironmentPath) }

    $OldService = Get-CimInstance Win32_Service -Filter ("Name='{0}'" -f $ServiceName) -ErrorAction SilentlyContinue
    $HadService = $null -ne $OldService
    $LegacyTask = Get-ScheduledTask -TaskName $LegacyTaskName -ErrorAction SilentlyContinue
    $LegacyTaskExisted = $null -ne $LegacyTask
    if ($LegacyTaskExisted) {
        $LegacyTaskWasEnabled = $LegacyTask.State -ne 'Disabled'
        $LegacyTaskWasRunning = $LegacyTask.State -eq 'Running'
    }
    $LegacyTokenExisted = Test-Path -LiteralPath $LegacyTokenPath
    if ($LegacyTokenExisted) { $LegacyTokenBytes = [System.IO.File]::ReadAllBytes($LegacyTokenPath) }
    if ($HadService) {
        if ($OldService.PathName.IndexOf($InstallRoot, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
            throw 'A service with the AutomatrixHmiEdge name exists outside the requested installation path; refusing to replace it.'
        }
        if ($OldService.StartName -notin @($ServiceSid, 'LocalSystem')) {
            throw ('Existing HMI Edge service uses an unexpected identity ({0}); refusing an unsafe account change.' -f $OldService.StartName)
        }
        $OldServiceWasRunning = $OldService.State -eq 'Running'
    }

    if ($OldConfigExisted) {
        try {
            $Config = Get-Content -LiteralPath $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json -ErrorAction Stop
            if (-not $Config) { throw 'Existing HMI Edge configuration is empty.' }
        }
        catch {
            $InvalidConfigPath = Join-Path $DataDirectory ('config.json.invalid.' + (Get-Date -Format 'yyyyMMddHHmmssfff'))
            Copy-Item -LiteralPath $ConfigPath -Destination $InvalidConfigPath
            Write-Warning ('Existing HMI Edge config was malformed and copied to ' + $InvalidConfigPath + '; the original will be replaced only after the old service is stopped.')
            $Config = Get-Content -LiteralPath (Join-Path $SourceRoot 'config.example.json') -Raw -Encoding UTF8 | ConvertFrom-Json -ErrorAction Stop
        }
    }
    else {
        $Config = Get-Content -LiteralPath (Join-Path $SourceRoot 'config.example.json') -Raw -Encoding UTF8 | ConvertFrom-Json -ErrorAction Stop
    }
    if (-not $Config) { throw 'HMI Edge configuration could not be parsed.' }
    $PreviousConfigMode = [string]$Config.mode
    $PreviousConfigTokenLength = ([string]$Config.ingest_token).Length
    $Token = [string]$Config.ingest_token
    if (($Token.Length -lt 43 -or $Token.Length -gt 128) -and $LegacyTokenExisted) {
        $LegacyToken = [System.Text.Encoding]::UTF8.GetString($LegacyTokenBytes).Trim()
        if ($LegacyToken -match '^[A-Za-z0-9_-]{43,128}
    $Config.mode = 'hmi_push'
    $Config.ingest_token = $Token
    $ConfigJson = $Config | ConvertTo-Json -Depth 30
    $EnvironmentLines = @(
        'AUTOMATRIX_BIND=127.0.0.1',
        'AUTOMATRIX_PORT=18080',
        'AUTOMATRIX_HMI_INGEST_BIND=0.0.0.0',
        'AUTOMATRIX_HMI_INGEST_PORT=8081',
        'AUTOMATRIX_HMI_INGEST_ALLOWED_IPS=127.0.0.1,192.168.100.139',
        'AUTOMATRIX_HMI_VIEW_BIND=0.0.0.0',
        'AUTOMATRIX_HMI_VIEW_PORT=8082',
        'AUTOMATRIX_HMI_VIEW_ALLOWED_IPS=127.0.0.1,192.168.100.139',
        'AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS=http://192.168.100.139',
        ('AUTOMATRIX_DATA_DIR=' + $DataDirectory),
        'AUTOMATRIX_REQUIRE_CONFIG=1',
        'PYTHONUNBUFFERED=1',
        'PYTHONDONTWRITEBYTECODE=1'
    )
    Write-Host '[5/9] Backing up current application code and stopping only the HMI Edge service...'
    if (Test-Path -LiteralPath $BackupRoot) { Remove-Item -LiteralPath $BackupRoot -Recurse -Force }
    New-Item -ItemType Directory -Path $BackupRoot -Force | Out-Null
    if (Test-Path -LiteralPath $InstallRoot) {
        Get-ChildItem -LiteralPath $InstallRoot -Force | Where-Object { $_.Name -ne 'Data' } | ForEach-Object {
            Copy-Item -LiteralPath $_.FullName -Destination $BackupRoot -Recurse -Force
        }
    }
    if ($LegacyTaskExisted) {
        Write-Host 'Disabling the previous Task Scheduler supervisor; the native Windows service will own startup.'
        if ($LegacyTaskWasRunning) {
            Stop-ScheduledTask -TaskName $LegacyTaskName -ErrorAction SilentlyContinue
        }
        if ($LegacyTaskWasEnabled) {
            Disable-ScheduledTask -TaskName $LegacyTaskName | Out-Null
        }
        $legacyDeadline = (Get-Date).AddSeconds(30)
        while ((Get-Date) -lt $legacyDeadline) {
            $legacyPorts = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(18080, 8081, 8082) })
            if ($legacyPorts.Count -eq 0) { break }
            Start-Sleep -Seconds 1
        }
    }
    if ($HadService -and $OldServiceWasRunning) {
        Stop-Service -Name $ServiceName -Force
        (Get-Service -Name $ServiceName).WaitForStatus('Stopped', [TimeSpan]::FromSeconds(30))
    }

    $Occupied = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(18080, 8081, 8082) })
    if ($Occupied.Count -gt 0) {
        $summary = ($Occupied | ForEach-Object { '{0}:{1} PID {2}' -f $_.LocalAddress, $_.LocalPort, $_.OwningProcess }) -join '; '
        throw ('A required Historian port is already occupied by another process: ' + $summary)
    }

    # The old HMI Edge service is stopped before switching away from DEMO.
    if ($InvalidConfigPath -and (Test-Path -LiteralPath $ConfigPath)) {
        # The old service is stopped now. Keep the quarantined original in Data,
        # then replace only the malformed active config with the clean HMI Push config.
        Remove-Item -LiteralPath $ConfigPath -Force
    }
    [System.IO.File]::WriteAllText($ConfigPath, $ConfigJson, ([System.Text.UTF8Encoding]::new($false)))
    [System.IO.File]::WriteAllLines($EnvironmentPath, [string[]]$EnvironmentLines, [System.Text.Encoding]::ASCII)

    Write-Host '[6/9] Installing application files without replacing the persistent Data directory...'
    if (-not (Test-Path -LiteralPath $InstallRoot)) { New-Item -ItemType Directory -Path $InstallRoot -Force | Out-Null }
    $CodeSwapped = $true
    Get-ChildItem -LiteralPath $InstallRoot -Force | Where-Object { $_.Name -ne 'Data' } | ForEach-Object {
        Remove-Item -LiteralPath $_.FullName -Recurse -Force
    }
    Copy-Item -Path (Join-Path $StageRoot '*') -Destination $InstallRoot -Recurse -Force

    $InstalledServiceExe = Join-Path $InstallRoot 'windows\service-host.exe'
    $InstalledApp = Join-Path $InstallRoot 'app.py'
    $InstalledEnvironment = Join-Path $DataDirectory 'service.env'
    $LogDirectory = Join-Path $DataDirectory 'Logs'
    $BinaryPath = '"' + $InstalledServiceExe + '" "' + $PythonExe + '" "' + $InstalledApp + '" "' + $InstalledEnvironment + '" "' + $LogDirectory + '"'

    if ($HadService) {
        Invoke-Sc @('config', $ServiceName, ('binPath= ' + $BinaryPath), 'start= auto', ('obj= ' + $ServiceSid), 'password= ""')
    }
    else {
        Invoke-Sc @('create', $ServiceName, ('binPath= ' + $BinaryPath), 'start= auto', ('obj= ' + $ServiceSid), 'password= ""')
        $ServiceCreated = $true
    }
    Invoke-Sc @('sidtype', $ServiceName, 'unrestricted')
    Invoke-Sc @('failure', $ServiceName, 'reset= 86400', 'actions= restart/5000/restart/10000/restart/30000')
    Invoke-Sc @('failureflag', $ServiceName, '1')
    Invoke-Sc @('description', $ServiceName, 'Automatrix HMI Edge historian with isolated HMI Push and read-only WebView listeners.')

    Write-Host '[7/9] Applying least-privilege filesystem permissions and scoped firewall rules...'
    Invoke-Icacls @($InstallRoot, '/inheritance:r')
    $ReadAce = $ServiceSid + ':(OI)(CI)(RX)'
    Invoke-Icacls @($InstallRoot, '/grant:r', '*S-1-5-18:(OI)(CI)(F)', '*S-1-5-32-544:(OI)(CI)(F)', $ReadAce, '/T', '/C')
    Invoke-Icacls @($DataDirectory, '/inheritance:r')
    $ModifyAce = $ServiceSid + ':(OI)(CI)(M)'
    Invoke-Icacls @($DataDirectory, '/grant:r', '*S-1-5-18:(OI)(CI)(F)', '*S-1-5-32-544:(OI)(CI)(F)', $ModifyAce, '/T', '/C')

    $PythonHome = Split-Path -Parent $PythonExe
    if ($PythonHome -notlike ($env:WINDIR + '*')) {
        # A per-user Python install may sit below a profile path. Grant only
        # traverse rights on its ancestors and read/execute on the Python tree.
        $PythonAncestor = Split-Path -Parent $PythonHome
        while ($PythonAncestor -and $PythonAncestor -ne [System.IO.Path]::GetPathRoot($PythonAncestor)) {
            Invoke-Icacls @($PythonAncestor, '/grant', ($ServiceSid + ':(X)'))
            $PythonAncestor = Split-Path -Parent $PythonAncestor
        }
        $PythonAce = $ServiceSid + ':(OI)(CI)(RX)'
        Invoke-Icacls @($PythonHome, '/grant', $PythonAce, '/T', '/C')
    }

    if (-not (Get-Command 'New-NetFirewallRule' -ErrorAction SilentlyContinue)) {
        throw 'Windows Firewall PowerShell cmdlets are unavailable; refusing to expose the HMI listeners without scoped rules.'
    }
    Get-NetFirewallRule -Group $FirewallGroup -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    New-NetFirewallRule -DisplayName 'Automatrix HMI Edge - HMI Push 8081' -Group $FirewallGroup -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8081 -RemoteAddress '192.168.100.139' -Profile Any | Out-Null
    New-NetFirewallRule -DisplayName 'Automatrix HMI Edge - Read-only WebView 8082' -Group $FirewallGroup -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8082 -RemoteAddress '192.168.100.139' -Profile Any | Out-Null

    Write-Host '[8/9] Enabling and starting the automatic Windows service...'
    Set-Service -Name $ServiceName -StartupType Automatic
    Start-Service -Name $ServiceName
    (Get-Service -Name $ServiceName).WaitForStatus('Running', [TimeSpan]::FromSeconds(30))
    Wait-ForHmiHealth

    Write-Host '[9/9] Running live listener, firewall, SQLite and Simulator-preservation acceptance...'
    # Remove the legacy duplicate before acceptance; the catch path restores it if any check fails.
    if (Test-Path -LiteralPath $LegacyTokenPath) { Remove-Item -LiteralPath $LegacyTokenPath -Force }
    & (Join-Path $PSScriptRoot 'Test-WindowsDeployment.ps1') -PythonExe $PythonExe -DataDirectory $DataDirectory -ServiceName $ServiceName

    if (Test-Path -LiteralPath $StageRoot) { Remove-Item -LiteralPath $StageRoot -Recurse -Force }
    Write-Host 'Legacy Task Scheduler supervisor is disabled; AutomatrixHmiEdge Windows service owns startup.'
    Write-Host ''
    Write-Host 'WINDOWS_HMI_EDGE_INSTALL=PASS'
    Write-Host ('INSTALL_PATH=' + $InstallRoot)
    Write-Host ('DATA_PATH=' + $DataDirectory)
    Write-Host ('SERVICE=' + $ServiceName + ' (Automatic, NT SERVICE virtual account)')
    Write-Host 'HMI_WEBVIEW_URL=http://192.168.100.189:8082/'
    Write-Host ('HMI_PUSH_TOKEN=' + $Token)
    Write-Host 'The token is printed only to this interactive deployment output; it is not written to service logs or Git.'
    Write-Host 'The actual Haiwell WebView must still be opened on the HMI for final panel acceptance.'
}
catch {
    $Failure = $_
    Write-Warning ('Installation failed; attempting rollback: ' + $Failure.Exception.Message)
    try {
        if (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue) {
            Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue
        }
        if ($HadService) {
            if ($CodeSwapped) { Restore-PreviousCode }
            Restore-Bytes -Path (Join-Path $DataDirectory 'config.json') -Bytes $OldConfigBytes -Existed $OldConfigExisted
            Restore-Bytes -Path (Join-Path $DataDirectory 'service.env') -Bytes $OldEnvironmentBytes -Existed $OldEnvironmentExisted
            Restore-Bytes -Path $LegacyTokenPath -Bytes $LegacyTokenBytes -Existed $LegacyTokenExisted
            $OldStartArg = switch ($OldService.StartMode) {
                'Auto' { 'auto' }
                'Manual' { 'demand' }
                'Disabled' { 'disabled' }
                default { 'auto' }
            }
            Invoke-Sc @('config', $ServiceName, ('binPath= ' + $OldService.PathName), ('start= ' + $OldStartArg), ('obj= ' + $OldService.StartName), 'password= ""')
            if ($OldServiceWasRunning) {
                Start-Service -Name $ServiceName
                (Get-Service -Name $ServiceName).WaitForStatus('Running', [TimeSpan]::FromSeconds(30))
            }
        }
        else {
            if ($ServiceCreated) {
                Invoke-Sc @('delete', $ServiceName)
            }
            if ($CodeSwapped) {
                $PreviousFiles = @(Get-ChildItem -LiteralPath $BackupRoot -Force -ErrorAction SilentlyContinue)
                if ($PreviousFiles.Count -gt 0) {
                    Restore-PreviousCode
                }
                else {
                    Get-ChildItem -LiteralPath $InstallRoot -Force | Where-Object { $_.Name -ne 'Data' } | ForEach-Object {
                        Remove-Item -LiteralPath $_.FullName -Recurse -Force
                    }
                }
            }
            Restore-Bytes -Path (Join-Path $DataDirectory 'config.json') -Bytes $OldConfigBytes -Existed $OldConfigExisted
            Restore-Bytes -Path (Join-Path $DataDirectory 'service.env') -Bytes $OldEnvironmentBytes -Existed $OldEnvironmentExisted
            Restore-Bytes -Path $LegacyTokenPath -Bytes $LegacyTokenBytes -Existed $LegacyTokenExisted
            Get-NetFirewallRule -Group $FirewallGroup -ErrorAction SilentlyContinue | Remove-NetFirewallRule
        }
        if ($LegacyTaskExisted) {
            $restoredPorts = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(18080, 8081, 8082) })
            if (-not $HadService -and $restoredPorts.Count -eq 0 -and $PreviousConfigMode -eq 'hmi_push' -and $PreviousConfigTokenLength -ge 43) {
                if ($LegacyTaskWasEnabled) { Enable-ScheduledTask -TaskName $LegacyTaskName | Out-Null }
                if ($LegacyTaskWasRunning) {
                    $restoredTask = Get-ScheduledTask -TaskName $LegacyTaskName -ErrorAction SilentlyContinue
                    if ($restoredTask -and $restoredTask.State -ne 'Running') {
                        Start-ScheduledTask -TaskName $LegacyTaskName
                    }
                }
            }
            else {
                Disable-ScheduledTask -TaskName $LegacyTaskName -ErrorAction SilentlyContinue | Out-Null
                Write-Warning 'The previous task was left disabled because rollback would risk duplicate listeners or DEMO samples; the native service or a manual safe recovery must be used.'
            }
        }
    }
    catch {
        Write-Warning ('Automatic rollback encountered an additional error: ' + $_.Exception.Message)
    }
    if (Test-Path -LiteralPath $StageRoot) { Remove-Item -LiteralPath $StageRoot -Recurse -Force -ErrorAction SilentlyContinue }
    throw $Failure
}
) { $Token = $LegacyToken }
    }
    if ($Token.Length -lt 43 -or $Token.Length -gt 128) { $Token = New-HmiToken }
    $Config.mode = 'hmi_push'
    $Config.ingest_token = $Token
    $ConfigJson = $Config | ConvertTo-Json -Depth 30
    $EnvironmentLines = @(
        'AUTOMATRIX_BIND=127.0.0.1',
        'AUTOMATRIX_PORT=18080',
        'AUTOMATRIX_HMI_INGEST_BIND=0.0.0.0',
        'AUTOMATRIX_HMI_INGEST_PORT=8081',
        'AUTOMATRIX_HMI_INGEST_ALLOWED_IPS=127.0.0.1,192.168.100.139',
        'AUTOMATRIX_HMI_VIEW_BIND=0.0.0.0',
        'AUTOMATRIX_HMI_VIEW_PORT=8082',
        'AUTOMATRIX_HMI_VIEW_ALLOWED_IPS=127.0.0.1,192.168.100.139',
        'AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS=http://192.168.100.139',
        ('AUTOMATRIX_DATA_DIR=' + $DataDirectory),
        'AUTOMATRIX_REQUIRE_CONFIG=1',
        'PYTHONUNBUFFERED=1',
        'PYTHONDONTWRITEBYTECODE=1'
    )
    Write-Host '[5/9] Backing up current application code and stopping only the HMI Edge service...'
    if (Test-Path -LiteralPath $BackupRoot) { Remove-Item -LiteralPath $BackupRoot -Recurse -Force }
    New-Item -ItemType Directory -Path $BackupRoot -Force | Out-Null
    if (Test-Path -LiteralPath $InstallRoot) {
        Get-ChildItem -LiteralPath $InstallRoot -Force | Where-Object { $_.Name -ne 'Data' } | ForEach-Object {
            Copy-Item -LiteralPath $_.FullName -Destination $BackupRoot -Recurse -Force
        }
    }
    if ($LegacyTaskExisted) {
        Write-Host 'Disabling the previous Task Scheduler supervisor; the native Windows service will own startup.'
        if ($LegacyTaskWasRunning) {
            Stop-ScheduledTask -TaskName $LegacyTaskName -ErrorAction SilentlyContinue
        }
        if ($LegacyTaskWasEnabled) {
            Disable-ScheduledTask -TaskName $LegacyTaskName | Out-Null
        }
        $legacyDeadline = (Get-Date).AddSeconds(30)
        while ((Get-Date) -lt $legacyDeadline) {
            $legacyPorts = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(18080, 8081, 8082) })
            if ($legacyPorts.Count -eq 0) { break }
            Start-Sleep -Seconds 1
        }
    }
    if ($HadService -and $OldServiceWasRunning) {
        Stop-Service -Name $ServiceName -Force
        (Get-Service -Name $ServiceName).WaitForStatus('Stopped', [TimeSpan]::FromSeconds(30))
    }

    $Occupied = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(18080, 8081, 8082) })
    if ($Occupied.Count -gt 0) {
        $summary = ($Occupied | ForEach-Object { '{0}:{1} PID {2}' -f $_.LocalAddress, $_.LocalPort, $_.OwningProcess }) -join '; '
        throw ('A required Historian port is already occupied by another process: ' + $summary)
    }

    # The old HMI Edge service is stopped before switching away from DEMO.
    [System.IO.File]::WriteAllText($ConfigPath, $ConfigJson, ([System.Text.UTF8Encoding]::new($false)))
    [System.IO.File]::WriteAllLines($EnvironmentPath, [string[]]$EnvironmentLines, [System.Text.Encoding]::ASCII)

    Write-Host '[6/9] Installing application files without replacing the persistent Data directory...'
    if (-not (Test-Path -LiteralPath $InstallRoot)) { New-Item -ItemType Directory -Path $InstallRoot -Force | Out-Null }
    $CodeSwapped = $true
    Get-ChildItem -LiteralPath $InstallRoot -Force | Where-Object { $_.Name -ne 'Data' } | ForEach-Object {
        Remove-Item -LiteralPath $_.FullName -Recurse -Force
    }
    Copy-Item -Path (Join-Path $StageRoot '*') -Destination $InstallRoot -Recurse -Force

    $InstalledServiceExe = Join-Path $InstallRoot 'windows\service-host.exe'
    $InstalledApp = Join-Path $InstallRoot 'app.py'
    $InstalledEnvironment = Join-Path $DataDirectory 'service.env'
    $LogDirectory = Join-Path $DataDirectory 'Logs'
    $BinaryPath = '"' + $InstalledServiceExe + '" "' + $PythonExe + '" "' + $InstalledApp + '" "' + $InstalledEnvironment + '" "' + $LogDirectory + '"'

    if ($HadService) {
        Invoke-Sc @('config', $ServiceName, ('binPath= ' + $BinaryPath), 'start= auto', ('obj= ' + $ServiceSid), 'password= ""')
    }
    else {
        Invoke-Sc @('create', $ServiceName, ('binPath= ' + $BinaryPath), 'start= auto', ('obj= ' + $ServiceSid), 'password= ""')
        $ServiceCreated = $true
    }
    Invoke-Sc @('sidtype', $ServiceName, 'unrestricted')
    Invoke-Sc @('failure', $ServiceName, 'reset= 86400', 'actions= restart/5000/restart/10000/restart/30000')
    Invoke-Sc @('failureflag', $ServiceName, '1')
    Invoke-Sc @('description', $ServiceName, 'Automatrix HMI Edge historian with isolated HMI Push and read-only WebView listeners.')

    Write-Host '[7/9] Applying least-privilege filesystem permissions and scoped firewall rules...'
    Invoke-Icacls @($InstallRoot, '/inheritance:r')
    $ReadAce = $ServiceSid + ':(OI)(CI)(RX)'
    Invoke-Icacls @($InstallRoot, '/grant:r', '*S-1-5-18:(OI)(CI)(F)', '*S-1-5-32-544:(OI)(CI)(F)', $ReadAce, '/T', '/C')
    Invoke-Icacls @($DataDirectory, '/inheritance:r')
    $ModifyAce = $ServiceSid + ':(OI)(CI)(M)'
    Invoke-Icacls @($DataDirectory, '/grant:r', '*S-1-5-18:(OI)(CI)(F)', '*S-1-5-32-544:(OI)(CI)(F)', $ModifyAce, '/T', '/C')

    $PythonHome = Split-Path -Parent $PythonExe
    if ($PythonHome -notlike ($env:WINDIR + '*')) {
        # A per-user Python install may sit below a profile path. Grant only
        # traverse rights on its ancestors and read/execute on the Python tree.
        $PythonAncestor = Split-Path -Parent $PythonHome
        while ($PythonAncestor -and $PythonAncestor -ne [System.IO.Path]::GetPathRoot($PythonAncestor)) {
            Invoke-Icacls @($PythonAncestor, '/grant', ($ServiceSid + ':(X)'))
            $PythonAncestor = Split-Path -Parent $PythonAncestor
        }
        $PythonAce = $ServiceSid + ':(OI)(CI)(RX)'
        Invoke-Icacls @($PythonHome, '/grant', $PythonAce, '/T', '/C')
    }

    if (-not (Get-Command 'New-NetFirewallRule' -ErrorAction SilentlyContinue)) {
        throw 'Windows Firewall PowerShell cmdlets are unavailable; refusing to expose the HMI listeners without scoped rules.'
    }
    Get-NetFirewallRule -Group $FirewallGroup -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    New-NetFirewallRule -DisplayName 'Automatrix HMI Edge - HMI Push 8081' -Group $FirewallGroup -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8081 -RemoteAddress '192.168.100.139' -Profile Any | Out-Null
    New-NetFirewallRule -DisplayName 'Automatrix HMI Edge - Read-only WebView 8082' -Group $FirewallGroup -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8082 -RemoteAddress '192.168.100.139' -Profile Any | Out-Null

    Write-Host '[8/9] Enabling and starting the automatic Windows service...'
    Set-Service -Name $ServiceName -StartupType Automatic
    Start-Service -Name $ServiceName
    (Get-Service -Name $ServiceName).WaitForStatus('Running', [TimeSpan]::FromSeconds(30))
    Wait-ForHmiHealth

    Write-Host '[9/9] Running live listener, firewall, SQLite and Simulator-preservation acceptance...'
    # Remove the legacy duplicate before acceptance; the catch path restores it if any check fails.
    if (Test-Path -LiteralPath $LegacyTokenPath) { Remove-Item -LiteralPath $LegacyTokenPath -Force }
    & (Join-Path $PSScriptRoot 'Test-WindowsDeployment.ps1') -PythonExe $PythonExe -DataDirectory $DataDirectory -ServiceName $ServiceName

    if (Test-Path -LiteralPath $StageRoot) { Remove-Item -LiteralPath $StageRoot -Recurse -Force }
    Write-Host 'Legacy Task Scheduler supervisor is disabled; AutomatrixHmiEdge Windows service owns startup.'
    Write-Host ''
    Write-Host 'WINDOWS_HMI_EDGE_INSTALL=PASS'
    Write-Host ('INSTALL_PATH=' + $InstallRoot)
    Write-Host ('DATA_PATH=' + $DataDirectory)
    Write-Host ('SERVICE=' + $ServiceName + ' (Automatic, NT SERVICE virtual account)')
    Write-Host 'HMI_WEBVIEW_URL=http://192.168.100.189:8082/'
    Write-Host ('HMI_PUSH_TOKEN=' + $Token)
    Write-Host 'The token is printed only to this interactive deployment output; it is not written to service logs or Git.'
    Write-Host 'The actual Haiwell WebView must still be opened on the HMI for final panel acceptance.'
}
catch {
    $Failure = $_
    Write-Warning ('Installation failed; attempting rollback: ' + $Failure.Exception.Message)
    try {
        if (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue) {
            Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue
        }
        if ($HadService) {
            if ($CodeSwapped) { Restore-PreviousCode }
            Restore-Bytes -Path (Join-Path $DataDirectory 'config.json') -Bytes $OldConfigBytes -Existed $OldConfigExisted
            Restore-Bytes -Path (Join-Path $DataDirectory 'service.env') -Bytes $OldEnvironmentBytes -Existed $OldEnvironmentExisted
            Restore-Bytes -Path $LegacyTokenPath -Bytes $LegacyTokenBytes -Existed $LegacyTokenExisted
            $OldStartArg = switch ($OldService.StartMode) {
                'Auto' { 'auto' }
                'Manual' { 'demand' }
                'Disabled' { 'disabled' }
                default { 'auto' }
            }
            Invoke-Sc @('config', $ServiceName, ('binPath= ' + $OldService.PathName), ('start= ' + $OldStartArg), ('obj= ' + $OldService.StartName), 'password= ""')
            if ($OldServiceWasRunning) {
                Start-Service -Name $ServiceName
                (Get-Service -Name $ServiceName).WaitForStatus('Running', [TimeSpan]::FromSeconds(30))
            }
        }
        else {
            if ($ServiceCreated) {
                Invoke-Sc @('delete', $ServiceName)
            }
            if ($CodeSwapped) {
                $PreviousFiles = @(Get-ChildItem -LiteralPath $BackupRoot -Force -ErrorAction SilentlyContinue)
                if ($PreviousFiles.Count -gt 0) {
                    Restore-PreviousCode
                }
                else {
                    Get-ChildItem -LiteralPath $InstallRoot -Force | Where-Object { $_.Name -ne 'Data' } | ForEach-Object {
                        Remove-Item -LiteralPath $_.FullName -Recurse -Force
                    }
                }
            }
            Restore-Bytes -Path (Join-Path $DataDirectory 'config.json') -Bytes $OldConfigBytes -Existed $OldConfigExisted
            Restore-Bytes -Path (Join-Path $DataDirectory 'service.env') -Bytes $OldEnvironmentBytes -Existed $OldEnvironmentExisted
            Restore-Bytes -Path $LegacyTokenPath -Bytes $LegacyTokenBytes -Existed $LegacyTokenExisted
            Get-NetFirewallRule -Group $FirewallGroup -ErrorAction SilentlyContinue | Remove-NetFirewallRule
        }
        if ($LegacyTaskExisted) {
            $restoredPorts = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(18080, 8081, 8082) })
            if (-not $HadService -and $restoredPorts.Count -eq 0 -and $PreviousConfigMode -eq 'hmi_push' -and $PreviousConfigTokenLength -ge 43) {
                if ($LegacyTaskWasEnabled) { Enable-ScheduledTask -TaskName $LegacyTaskName | Out-Null }
                if ($LegacyTaskWasRunning) {
                    $restoredTask = Get-ScheduledTask -TaskName $LegacyTaskName -ErrorAction SilentlyContinue
                    if ($restoredTask -and $restoredTask.State -ne 'Running') {
                        Start-ScheduledTask -TaskName $LegacyTaskName
                    }
                }
            }
            else {
                Disable-ScheduledTask -TaskName $LegacyTaskName -ErrorAction SilentlyContinue | Out-Null
                Write-Warning 'The previous task was left disabled because rollback would risk duplicate listeners or DEMO samples; the native service or a manual safe recovery must be used.'
            }
        }
    }
    catch {
        Write-Warning ('Automatic rollback encountered an additional error: ' + $_.Exception.Message)
    }
    if (Test-Path -LiteralPath $StageRoot) { Remove-Item -LiteralPath $StageRoot -Recurse -Force -ErrorAction SilentlyContinue }
    throw $Failure
}
