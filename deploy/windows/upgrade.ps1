[CmdletBinding()]
param(
    [string]$Root = 'C:\ProgramData\Automatrix\Simulator',
    [string]$Repository = 'https://github.com/israrulhaq5/Simulator_EA_INV.git'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$ServiceName = 'AutomatrixSimulator'
$ReleaseBranch = 'release/windows-simulator-20261130'
$PinnedCommit = 'd1fdc0e6bfebe32017b0a108815b9f15f42e051c'
$RequiredNodeVersion = 'v22.23.5'
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$App = Join-Path $Root 'app'
$Runtime = Join-Path $Root 'runtime'
$Node = Join-Path $Runtime 'node.exe'
$Npm = Join-Path $Runtime 'npm.cmd'
$ServiceEnv = Join-Path $Root 'service.env'
$Stage = Join-Path $Root "app.next.$Stamp"
$RollbackApp = Join-Path $Root "app.rollback.$Stamp"
$FailedApp = Join-Path $Root "app.failed.$Stamp"
$BackupDir = Join-Path $Root "backups\upgrade-$Stamp"
$DatabasePath = $null
$BackupDatabasePath = $null
$OldAppMoved = $false
$NewAppInstalled = $false
$TargetCommit = $null
$ApiUrl = $null
$WasRunning = $false
$ServiceStopRequested = $false

function Invoke-Native {
    param([string]$Executable, [string[]]$Arguments, [string]$Label)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Label failed with exit code $LASTEXITCODE." }
}
function Read-ServiceEnvironment {
    param([string]$Path)
    $values = @{}
    foreach ($line in Get-Content -LiteralPath $Path) {
        if ($line -match '^\s*([^#=]+?)\s*=(.*)$') {
            $key = $matches[1].Trim()
            $value = $matches[2].Trim()
            if ($value.Length -ge 2 -and $value.StartsWith('"') -and $value.EndsWith('"')) {
                $value = $value.Substring(1, $value.Length - 2)
            }
            $values[$key] = $value
        }
    }
    return $values
}
function Wait-ForService {
    param([string]$DesiredState, [int]$TimeoutSeconds = 60)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    do {
        if ((Get-Service -Name $ServiceName).Status.ToString() -eq $DesiredState) { return }
        Start-Sleep -Seconds 1
    } while ((Get-Date) -lt $deadline)
    throw "Windows service $ServiceName did not reach $DesiredState within $TimeoutSeconds seconds."
}
function Wait-ForReady {
    param([string]$Url, [int]$TimeoutSeconds = 90)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    do {
        try {
            $response = Invoke-RestMethod -Uri $Url -Method Get -TimeoutSec 5
            if ($response.success -eq $true -and $response.data.database.engine -eq 'sqlite' -and $response.data.database.connected -eq $true) {
                return $response
            }
        } catch {}
        Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $deadline)
    throw "Simulator readiness failed at $Url. Check $Root\logs."
}
function Get-SimulatorDevices {
    $response = Invoke-RestMethod -Uri "$ApiUrl/api/v1/simulator" -Method Get -TimeoutSec 15
    if ($response.success -ne $true -or $null -eq $response.data.devices) {
        throw 'Simulator status API did not return its device collection.'
    }
    $devices = $response.data.devices
    $properties = @($devices.PSObject.Properties)
    if ($properties.Count -ne 32) { throw "Expected 32 simulator profiles; API returned $($properties.Count)." }
    foreach ($property in $properties) {
        $device = $property.Value
        if ($null -eq $device.configured -or $null -eq $device.enabled) {
            throw "Device $($property.Name) is missing persisted configured/enabled state."
        }
        $shouldRun = ($device.configured -eq $true -and $device.enabled -eq $true)
        $expectedState = if ($shouldRun) { 'RUNNING' } else { 'STOPPED' }
        if ($device.state -ne $expectedState) {
            throw "Device $($property.Name) state mismatch: desired=$($device.enabled), configured=$($device.configured), runtime=$($device.state), expected=$expectedState."
        }
    }
    return $devices
}
function Test-SqliteIntegrity {
    param([string]$Path)
    $scriptPath = Join-Path $env:TEMP ("automatrix-sqlite-integrity-" + [guid]::NewGuid().ToString('N') + '.cjs')
    $previousSqlitePath = $env:SQLITE_PATH
    $source = @'
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.SQLITE_PATH, { readOnly: true });
try {
    const result = db.prepare('PRAGMA integrity_check').all();
    if (result.length !== 1 || result[0].integrity_check !== 'ok') {
        console.error(result);
        process.exitCode = 1;
    } else {
        console.log('SQLite integrity PASS');
    }
} finally {
    db.close();
}
'@
    try {
        $env:SQLITE_PATH = $Path
        [System.IO.File]::WriteAllText($scriptPath, $source, [System.Text.UTF8Encoding]::new($false))
        Invoke-Native -Executable $Node -Arguments @($scriptPath) -Label 'SQLite integrity check'
    } finally {
        if ($null -eq $previousSqlitePath) {
            Remove-Item Env:SQLITE_PATH -ErrorAction SilentlyContinue
        } else {
            $env:SQLITE_PATH = $previousSqlitePath
        }
        if (Test-Path -LiteralPath $scriptPath) {
            Remove-Item -LiteralPath $scriptPath -Force -ErrorAction SilentlyContinue
        }
    }
}
function Restore-DatabaseBackup {
    if (-not $BackupDatabasePath -or -not (Test-Path -LiteralPath $BackupDatabasePath)) { return }
    $failedDatabase = Join-Path $BackupDir 'failed-runtime'
    New-Item -ItemType Directory -Path $failedDatabase | Out-Null
    foreach ($suffix in @('', '-wal', '-shm')) {
        $destination = "$DatabasePath$suffix"
        if (Test-Path -LiteralPath $destination) { Move-Item -LiteralPath $destination -Destination $failedDatabase }
        $source = "$BackupDatabasePath$suffix"
        if (Test-Path -LiteralPath $source) { Copy-Item -LiteralPath $source -Destination $destination -Force }
    }
}

try {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw 'Run this upgrade from an elevated PowerShell window (Run as Administrator).'
    }
    if (-not (Test-Path -LiteralPath $App -PathType Container)) { throw "Existing application directory not found: $App" }
    if (-not (Test-Path -LiteralPath $Node -PathType Leaf)) { throw "Bundled Node runtime not found: $Node" }
    if (-not (Test-Path -LiteralPath $Npm -PathType Leaf)) { throw "Bundled npm command not found: $Npm" }
    if (-not (Test-Path -LiteralPath $ServiceEnv -PathType Leaf)) { throw "Existing service environment not found: $ServiceEnv" }

    $service = Get-Service -Name $ServiceName -ErrorAction Stop
    $WasRunning = $service.Status -eq 'Running'
    if (-not $WasRunning) { throw "Expected $ServiceName to be running; current state is $($service.Status)." }

    $environment = Read-ServiceEnvironment -Path $ServiceEnv
    if (-not $environment.ContainsKey('SQLITE_PATH')) { throw 'service.env has no SQLITE_PATH; refusing to guess the database location.' }
    $ApiBindAddress = if ($environment.ContainsKey('HOST')) { $environment['HOST'] } else { '0.0.0.0' }
    if ($ApiBindAddress -ne '127.0.0.1') {
        throw "Backend HTTP API must bind only to 127.0.0.1; service.env HOST is '$ApiBindAddress'. Refusing to expose the API."
    }
    $DatabasePath = $environment['SQLITE_PATH']
    if (-not [System.IO.Path]::IsPathRooted($DatabasePath)) { $DatabasePath = Join-Path $Root $DatabasePath }
    $DatabasePath = [System.IO.Path]::GetFullPath($DatabasePath)
    if (-not (Test-Path -LiteralPath $DatabasePath -PathType Leaf)) { throw "Persistent SQLite database not found: $DatabasePath" }

    $ApiPort = if ($environment.ContainsKey('PORT')) { [int]$environment['PORT'] } else { 3001 }
    $UiPort = if ($environment.ContainsKey('UI_PORT')) { [int]$environment['UI_PORT'] } else { 8080 }
    if ($ApiPort -ne 3001) { throw "Expected backend API port 3001; service.env PORT is $ApiPort." }
    if ($UiPort -ne 8080) { throw "Expected dashboard port 8080; service.env UI_PORT is $UiPort." }
    if (-not $environment.ContainsKey('UI_BIND_ADDRESS')) {
        throw 'service.env must define UI_BIND_ADDRESS as the Windows LAN IP or 0.0.0.0.'
    }
    $ConfiguredUiBind = $environment['UI_BIND_ADDRESS']
    if ($ConfiguredUiBind -in @('127.0.0.1', '::1', 'localhost')) {
        throw "Dashboard UI must bind to a LAN address or wildcard; service.env UI_BIND_ADDRESS is '$ConfiguredUiBind'."
    }
    $UiHost = if ($ConfiguredUiBind -in @('0.0.0.0', '::', '')) { '127.0.0.1' } else { $ConfiguredUiBind }
    $ApiUrl = "http://127.0.0.1:$ApiPort"
    $UiUrl = 'http://{0}:{1}/simulator' -f $UiHost, $UiPort

    $nodeVersion = (& $Node --version).Trim()
    if ($LASTEXITCODE -ne 0 -or $nodeVersion -ne $RequiredNodeVersion) {
        throw "Expected bundled Node.js $RequiredNodeVersion; found $nodeVersion."
    }
    $npmVersion = (& $Npm --version).Trim()
    if ($LASTEXITCODE -ne 0) { throw "Unable to read bundled npm version: $npmVersion." }
    $npmMajor = [int]($npmVersion.Split('.')[0])
    if ($npmMajor -lt 10) { throw "Expected npm 10 or later; found $npmVersion." }
    $git = Get-Command git.exe -ErrorAction Stop
    New-Item -ItemType Directory -Force -Path $Root, (Split-Path -Parent $DatabasePath), (Split-Path -Parent $BackupDir) | Out-Null

    Write-Host "Fetching pinned release branch $ReleaseBranch..." -ForegroundColor Cyan
    New-Item -ItemType Directory -Force -Path $Stage | Out-Null
    Invoke-Native -Executable $git.Source -Arguments @('-C', $Stage, 'init') -Label 'Git init'
    Invoke-Native -Executable $git.Source -Arguments @('-C', $Stage, 'remote', 'add', 'origin', $Repository) -Label 'Git remote setup'
    Invoke-Native -Executable $git.Source -Arguments @('-C', $Stage, 'fetch', '--depth', '1', 'origin', "refs/heads/$ReleaseBranch") -Label 'Fetch pinned release branch'
    $TargetCommit = (& $git.Source -C $Stage rev-parse FETCH_HEAD).Trim()
    if ($LASTEXITCODE -ne 0 -or $TargetCommit -notmatch '^[0-9a-f]{40}

    $env:PATH = "$Runtime;$env:PATH"
    $env:NODE_OPTIONS = '--max-old-space-size=384'

    Write-Host 'Installing production backend dependencies...' -ForegroundColor Cyan
    Push-Location (Join-Path $Stage 'backend')
    try { Invoke-Native -Executable $Npm -Arguments @('ci', '--omit=dev', '--no-audit', '--no-fund') -Label 'Backend npm ci' }
    finally { Pop-Location }

    Write-Host 'Building the React production UI...' -ForegroundColor Cyan
    Push-Location (Join-Path $Stage 'frontend')
    try {
        Invoke-Native -Executable $Npm -Arguments @('ci', '--no-audit', '--no-fund') -Label 'Frontend npm ci'
        Invoke-Native -Executable $Npm -Arguments @('run', 'build') -Label 'Frontend production build'
    } finally { Pop-Location }
    if (-not (Test-Path -LiteralPath (Join-Path $Stage 'frontend\dist\index.html') -PathType Leaf)) { throw 'Frontend production output is missing.' }
    $frontendModules = Join-Path $Stage 'frontend\node_modules'
    if (Test-Path -LiteralPath $frontendModules) { Remove-Item -LiteralPath $frontendModules -Recurse -Force }

    Write-Host "Stopping $ServiceName for a consistent SQLite backup and app swap..." -ForegroundColor Cyan
    $ServiceStopRequested = $true
    Stop-Service -Name $ServiceName
    Wait-ForService -DesiredState 'Stopped' -TimeoutSeconds 60

    New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
    $BackupDatabasePath = Join-Path $BackupDir (Split-Path -Leaf $DatabasePath)
    foreach ($suffix in @('', '-wal', '-shm')) {
        $source = "$DatabasePath$suffix"
        if (Test-Path -LiteralPath $source) { Copy-Item -LiteralPath $source -Destination "$BackupDatabasePath$suffix" -Force }
    }
    Copy-Item -LiteralPath $ServiceEnv -Destination (Join-Path $BackupDir 'service.env') -Force
    if (-not (Test-Path -LiteralPath $BackupDatabasePath -PathType Leaf)) { throw 'SQLite backup file was not created.' }
    Test-SqliteIntegrity -Path $BackupDatabasePath

    Write-Host "Activating exact commit $TargetCommit..." -ForegroundColor Cyan
    Move-Item -LiteralPath $App -Destination $RollbackApp
    $OldAppMoved = $true
    Move-Item -LiteralPath $Stage -Destination $App
    $NewAppInstalled = $true
    $InstalledCommit = (Get-Content -LiteralPath (Join-Path $App 'RELEASE_COMMIT') -Raw).Trim()
    if ($InstalledCommit -ne $PinnedCommit) { throw "Installed release marker mismatch. Expected $PinnedCommit; got $InstalledCommit." }

    Start-Service -Name $ServiceName
    Wait-ForService -DesiredState 'Running' -TimeoutSeconds 60
    Wait-ForReady -Url "$ApiUrl/ready" | Out-Null

    $beforeRestart = Get-SimulatorDevices
    $expected = @{}
    foreach ($property in $beforeRestart.PSObject.Properties) {
        $expected[$property.Name] = @{ configured = [bool]$property.Value.configured; enabled = [bool]$property.Value.enabled }
    }
    $ui = Invoke-WebRequest -Uri $UiUrl -UseBasicParsing -TimeoutSec 20
    if ($ui.StatusCode -ne 200) { throw "Simulator UI returned HTTP $($ui.StatusCode)." }

    Write-Host 'Restarting the Windows service to verify SQLite state recovery...' -ForegroundColor Cyan
    Restart-Service -Name $ServiceName
    Wait-ForService -DesiredState 'Running' -TimeoutSeconds 60
    Wait-ForReady -Url "$ApiUrl/ready" | Out-Null
    $afterRestart = Get-SimulatorDevices
    foreach ($property in $afterRestart.PSObject.Properties) {
        $saved = $expected[$property.Name]
        if ($property.Value.configured -ne $saved.configured -or $property.Value.enabled -ne $saved.enabled) {
            throw "SQLite restart recovery changed desired state for $($property.Name)."
        }
    }

    $firstDevice = $afterRestart.PSObject.Properties | Select-Object -First 1
    if ([int]$firstDevice.Value.port -ne 502) { throw "Expected shared Modbus TCP port 502; simulator API reports $($firstDevice.Value.port)." }
    $env:SIMULATOR_API = $ApiUrl
    $env:SIMULATOR_TCP_PORT = '502'
    $env:SIMULATOR_HOST = '127.0.0.1'
    Push-Location (Join-Path $App 'backend')
    try { Invoke-Native -Executable $Node -Arguments @('scripts\verify-simulator-farm.js') -Label '32-profile Modbus farm acceptance' }
    finally { Pop-Location }

    Test-SqliteIntegrity -Path $DatabasePath
    Write-Host ''
    Write-Host 'WINDOWS SIMULATOR UPGRADE PASS' -ForegroundColor Green
    Write-Host "Release branch: $ReleaseBranch"
    Write-Host "Commit: $PinnedCommit"
    Write-Host "Dashboard: $UiUrl"
    Write-Host "SQLite: $DatabasePath"
    Write-Host "Database backup: $BackupDatabasePath"
    Write-Host "Previous application: $RollbackApp"
    Write-Host 'Service restart recovery: PASS'
    Write-Host 'Only configured + enabled profiles run.'
    Write-Host 'No PC reboot, service reinstallation, service.env rewrite, or database deletion was performed.'
}
catch {
    $failure = $_.Exception.Message
    Write-Warning "Simulator upgrade failed: $failure"
    if (-not $ServiceStopRequested) { throw }
    try {
        $currentService = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
        if ($currentService -and $currentService.Status -ne 'Stopped') {
            Stop-Service -Name $ServiceName
            Wait-ForService -DesiredState 'Stopped' -TimeoutSeconds 60
        }
        if ($OldAppMoved -and (Test-Path -LiteralPath $RollbackApp)) {
            if (Test-Path -LiteralPath $App) { Move-Item -LiteralPath $App -Destination $FailedApp }
            Move-Item -LiteralPath $RollbackApp -Destination $App
        }
        if ($NewAppInstalled -and $BackupDatabasePath) { Restore-DatabaseBackup }
        if ($WasRunning) {
            Start-Service -Name $ServiceName
            Wait-ForService -DesiredState 'Running' -TimeoutSeconds 60
            if ($ApiUrl) { Wait-ForReady -Url "$ApiUrl/ready" | Out-Null }
        }
        Write-Warning 'Rollback completed or previous application restored. Backup and rollback folders were retained.'
    } catch {
        Write-Warning "Automatic rollback needs attention: $($_.Exception.Message)"
        Write-Warning "Do not delete $BackupDir or $RollbackApp."
    }
    throw
}
finally {
    if (Test-Path -LiteralPath $Stage) {
        Remove-Item -LiteralPath $Stage -Recurse -Force -ErrorAction SilentlyContinue
    }
}
) { throw 'Unable to resolve the exact deployment commit.' }
    if ($TargetCommit -ne $PinnedCommit) { throw "Pinned release mismatch. Expected $PinnedCommit; fetched $TargetCommit. No service or database changes have been made." }
    Invoke-Native -Executable $git.Source -Arguments @('-C', $Stage, 'checkout', '--detach', $PinnedCommit) -Label 'Checkout pinned release commit'
    $actualCommit = (& $git.Source -C $Stage rev-parse HEAD).Trim()
    if ($LASTEXITCODE -ne 0 -or $actualCommit -ne $PinnedCommit) { throw "Staged source SHA mismatch. Expected $PinnedCommit; got $actualCommit." }
    [System.IO.File]::WriteAllText((Join-Path $Stage 'RELEASE_COMMIT'), $PinnedCommit + [Environment]::NewLine, [System.Text.Encoding]::ASCII)
    Remove-Item -LiteralPath (Join-Path $Stage '.git') -Recurse -Force

    $env:PATH = "$Runtime;$env:PATH"
    $env:NODE_OPTIONS = '--max-old-space-size=384'

    Write-Host 'Installing production backend dependencies...' -ForegroundColor Cyan
    Push-Location (Join-Path $Stage 'backend')
    try { Invoke-Native -Executable $Npm -Arguments @('ci', '--omit=dev', '--no-audit', '--no-fund') -Label 'Backend npm ci' }
    finally { Pop-Location }

    Write-Host 'Building the React production UI...' -ForegroundColor Cyan
    Push-Location (Join-Path $Stage 'frontend')
    try {
        Invoke-Native -Executable $Npm -Arguments @('ci', '--no-audit', '--no-fund') -Label 'Frontend npm ci'
        Invoke-Native -Executable $Npm -Arguments @('run', 'build') -Label 'Frontend production build'
    } finally { Pop-Location }
    if (-not (Test-Path -LiteralPath (Join-Path $Stage 'frontend\dist\index.html') -PathType Leaf)) { throw 'Frontend production output is missing.' }
    $frontendModules = Join-Path $Stage 'frontend\node_modules'
    if (Test-Path -LiteralPath $frontendModules) { Remove-Item -LiteralPath $frontendModules -Recurse -Force }

    Write-Host "Stopping $ServiceName for a consistent SQLite backup and app swap..." -ForegroundColor Cyan
    $ServiceStopRequested = $true
    Stop-Service -Name $ServiceName
    Wait-ForService -DesiredState 'Stopped' -TimeoutSeconds 60

    New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
    $BackupDatabasePath = Join-Path $BackupDir (Split-Path -Leaf $DatabasePath)
    foreach ($suffix in @('', '-wal', '-shm')) {
        $source = "$DatabasePath$suffix"
        if (Test-Path -LiteralPath $source) { Copy-Item -LiteralPath $source -Destination "$BackupDatabasePath$suffix" -Force }
    }
    Copy-Item -LiteralPath $ServiceEnv -Destination (Join-Path $BackupDir 'service.env') -Force
    if (-not (Test-Path -LiteralPath $BackupDatabasePath -PathType Leaf)) { throw 'SQLite backup file was not created.' }
    Test-SqliteIntegrity -Path $BackupDatabasePath

    Write-Host "Activating exact commit $TargetCommit..." -ForegroundColor Cyan
    Move-Item -LiteralPath $App -Destination $RollbackApp
    $OldAppMoved = $true
    Move-Item -LiteralPath $Stage -Destination $App
    $NewAppInstalled = $true

    Start-Service -Name $ServiceName
    Wait-ForService -DesiredState 'Running' -TimeoutSeconds 60
    Wait-ForReady -Url "$ApiUrl/ready" | Out-Null

    $beforeRestart = Get-SimulatorDevices
    $expected = @{}
    foreach ($property in $beforeRestart.PSObject.Properties) {
        $expected[$property.Name] = @{ configured = [bool]$property.Value.configured; enabled = [bool]$property.Value.enabled }
    }
    $ui = Invoke-WebRequest -Uri $UiUrl -UseBasicParsing -TimeoutSec 20
    if ($ui.StatusCode -ne 200) { throw "Simulator UI returned HTTP $($ui.StatusCode)." }

    Write-Host 'Restarting the Windows service to verify SQLite state recovery...' -ForegroundColor Cyan
    Restart-Service -Name $ServiceName
    Wait-ForService -DesiredState 'Running' -TimeoutSeconds 60
    Wait-ForReady -Url "$ApiUrl/ready" | Out-Null
    $afterRestart = Get-SimulatorDevices
    foreach ($property in $afterRestart.PSObject.Properties) {
        $saved = $expected[$property.Name]
        if ($property.Value.configured -ne $saved.configured -or $property.Value.enabled -ne $saved.enabled) {
            throw "SQLite restart recovery changed desired state for $($property.Name)."
        }
    }

    $firstDevice = $afterRestart.PSObject.Properties | Select-Object -First 1
    $env:SIMULATOR_API = $ApiUrl
    $env:SIMULATOR_TCP_PORT = [string]$firstDevice.Value.port
    $env:SIMULATOR_HOST = '127.0.0.1'
    Push-Location (Join-Path $App 'backend')
    try { Invoke-Native -Executable $Node -Arguments @('scripts\verify-simulator-farm.js') -Label '32-profile Modbus farm acceptance' }
    finally { Pop-Location }

    Test-SqliteIntegrity -Path $DatabasePath
    Write-Host ''
    Write-Host 'WINDOWS SIMULATOR UPGRADE PASS' -ForegroundColor Green
    Write-Host "Commit: $TargetCommit"
    Write-Host "Dashboard: $UiUrl"
    Write-Host "SQLite: $DatabasePath"
    Write-Host "Database backup: $BackupDatabasePath"
    Write-Host "Previous application: $RollbackApp"
    Write-Host 'Service restart recovery: PASS'
    Write-Host 'Only configured + enabled profiles run.'
    Write-Host 'No PC reboot, service reinstallation, service.env rewrite, or database deletion was performed.'
}
catch {
    $failure = $_.Exception.Message
    Write-Warning "Simulator upgrade failed: $failure"
    if (-not $ServiceStopRequested) { throw }
    try {
        $currentService = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
        if ($currentService -and $currentService.Status -ne 'Stopped') {
            Stop-Service -Name $ServiceName
            Wait-ForService -DesiredState 'Stopped' -TimeoutSeconds 60
        }
        if ($OldAppMoved -and (Test-Path -LiteralPath $RollbackApp)) {
            if (Test-Path -LiteralPath $App) { Move-Item -LiteralPath $App -Destination $FailedApp }
            Move-Item -LiteralPath $RollbackApp -Destination $App
        }
        if ($NewAppInstalled -and $BackupDatabasePath) { Restore-DatabaseBackup }
        if ($WasRunning) {
            Start-Service -Name $ServiceName
            Wait-ForService -DesiredState 'Running' -TimeoutSeconds 60
            if ($ApiUrl) { Wait-ForReady -Url "$ApiUrl/ready" | Out-Null }
        }
        Write-Warning 'Rollback completed or previous application restored. Backup and rollback folders were retained.'
    } catch {
        Write-Warning "Automatic rollback needs attention: $($_.Exception.Message)"
        Write-Warning "Do not delete $BackupDir or $RollbackApp."
    }
    throw
}
finally {
    if (Test-Path -LiteralPath $Stage) {
        Remove-Item -LiteralPath $Stage -Recurse -Force -ErrorAction SilentlyContinue
    }
}
