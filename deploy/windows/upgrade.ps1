[CmdletBinding()]
param(
    [string]$Root = 'C:\ProgramData\Automatrix\Simulator',
    [string]$Repository = 'https://github.com/israrulhaq5/Simulator_EA_INV.git'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$ServiceName = 'AutomatrixSimulator'
$ReleaseBranch = 'release/windows-simulator-20261202'
$PinnedCommit = '8e467e6d427cc39b52868e6bf299aea1ab45b3c3'
$RequiredNodeVersion = 'v22.23.5'
$RequiredNpmMajor = 10
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'

$App = Join-Path $Root 'app'
$Runtime = Join-Path $Root 'runtime'
$Node = Join-Path $Runtime 'node.exe'
$NpmCli = Join-Path $Runtime 'node_modules\npm\bin\npm-cli.js'
$ServiceEnv = Join-Path $Root 'service.env'
$WrapperExe = Join-Path $Root 'AutomatrixSimulator.exe'
$WrapperXml = Join-Path $Root 'AutomatrixSimulator.xml'
$WindowsHostScript = Join-Path $Root 'windows-host.js'
$Stage = Join-Path $Root "app.next.$Stamp"
$RollbackApp = Join-Path $Root "app.rollback.$Stamp"
$FailedApp = Join-Path $Root "app.failed.$Stamp"
$BackupDir = Join-Path $Root "backups\upgrade-$Stamp"

$DatabasePath = $null
$BackupDatabasePath = $null
$TargetCommit = $null
$ApiUrl = $null
$UiUrl = $null
$SimulatorPort = 502
$SimulatorBindAddress = $null
$NodeVersion = $null
$NpmVersion = $null
$BeforeSnapshot = @{}
$BeforeRtuSnapshot = @{ supported = $false; profiles = @{} }
$WasRunning = $false
$ServiceStopRequested = $false
$OldAppMoved = $false
$NewAppInstalled = $false
$OriginalEnvironment = @{
    PATH = [System.Environment]::GetEnvironmentVariable('PATH', 'Process')
    NODE_OPTIONS = [System.Environment]::GetEnvironmentVariable('NODE_OPTIONS', 'Process')
    SQLITE_PATH = [System.Environment]::GetEnvironmentVariable('SQLITE_PATH', 'Process')
    SIMULATOR_API = [System.Environment]::GetEnvironmentVariable('SIMULATOR_API', 'Process')
    SIMULATOR_TCP_PORT = [System.Environment]::GetEnvironmentVariable('SIMULATOR_TCP_PORT', 'Process')
    SIMULATOR_HOST = [System.Environment]::GetEnvironmentVariable('SIMULATOR_HOST', 'Process')
}

function ConvertTo-WindowsCommandLineArgument {
    param([AllowEmptyString()][string]$Value)

    if ($null -eq $Value) {
        $Value = ''
    }
    if ($Value.Length -gt 0 -and $Value -notmatch '[\s"]') {
        return $Value
    }

    $builder = New-Object System.Text.StringBuilder
    [void]$builder.Append('"')
    $backslashes = 0

    foreach ($character in $Value.ToCharArray()) {
        if ($character -eq [char]92) {
            $backslashes++
            continue
        }
        if ($character -eq [char]34) {
            if ($backslashes -gt 0) {
                [void]$builder.Append(('\' * ($backslashes * 2)))
            }
            [void]$builder.Append('\"')
            $backslashes = 0
            continue
        }
        if ($backslashes -gt 0) {
            [void]$builder.Append(('\' * $backslashes))
            $backslashes = 0
        }
        [void]$builder.Append($character)
    }

    if ($backslashes -gt 0) {
        [void]$builder.Append(('\' * ($backslashes * 2)))
    }
    [void]$builder.Append('"')
    return $builder.ToString()
}

function Invoke-Native {
    param(
        [string]$Executable,
        [string[]]$Arguments,
        [string]$Label,
        [switch]$CaptureOutput
    )

    $quotedArguments = @($Arguments | ForEach-Object {
        ConvertTo-WindowsCommandLineArgument -Value $_
    })
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $Executable
    $startInfo.Arguments = [string]::Join(' ', [string[]]$quotedArguments)
    $startInfo.WorkingDirectory = (Get-Location).Path
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true

    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $startInfo

    try {
        if (-not $process.Start()) {
            throw "$Label could not be started."
        }

        # Drain both streams asynchronously so verbose npm/git output cannot deadlock
        # and native stderr is not converted into terminating NativeCommandError records
        # by Windows PowerShell 5.1 when ErrorActionPreference is Stop.
        $stdoutTask = $process.StandardOutput.ReadToEndAsync()
        $stderrTask = $process.StandardError.ReadToEndAsync()
        $process.WaitForExit()
        $stdout = $stdoutTask.GetAwaiter().GetResult()
        $stderr = $stderrTask.GetAwaiter().GetResult()

        if (-not $CaptureOutput -and $stdout.Length -gt 0) {
            Write-Host $stdout -NoNewline
        }
        if ($stderr.Length -gt 0) {
            Write-Host $stderr -ForegroundColor DarkYellow -NoNewline
        }
        if ($process.ExitCode -ne 0) {
            throw ("$Label failed with exit code $($process.ExitCode)." + [Environment]::NewLine + $stderr)
        }

        if ($CaptureOutput) {
            return $stdout.TrimEnd([char]13, [char]10)
        }
    } finally {
        $process.Dispose()
    }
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

function Get-LocalIPv4Addresses {
    $addresses = @()

    foreach ($adapter in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
        if ($adapter.OperationalStatus -ne [System.Net.NetworkInformation.OperationalStatus]::Up) {
            continue
        }

        foreach ($unicast in $adapter.GetIPProperties().UnicastAddresses) {
            if ($unicast.Address.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) {
                continue
            }

            $address = $unicast.Address.IPAddressToString
            if ($address -ne '127.0.0.1' -and -not $address.StartsWith('169.254.')) {
                $addresses += $address
            }
        }
    }

    return @($addresses | Sort-Object -Unique)
}

function Wait-ForService {
    param(
        [string]$DesiredState,
        [int]$TimeoutSeconds = 60
    )

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    do {
        $service = Get-Service -Name $ServiceName -ErrorAction Stop
        if ($service.Status.ToString() -eq $DesiredState) {
            return
        }
        Start-Sleep -Seconds 1
    } while ((Get-Date) -lt $deadline)

    throw "Windows service $ServiceName did not reach $DesiredState within $TimeoutSeconds seconds."
}

function Wait-ForReady {
    param(
        [string]$Url,
        [int]$TimeoutSeconds = 90
    )

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    do {
        try {
            $response = Invoke-RestMethod -Uri $Url -Method Get -TimeoutSec 5
            if (
                $response.success -eq $true -and
                $response.data.database.engine -eq 'sqlite' -and
                $response.data.database.connected -eq $true
            ) {
                return $response
            }
        } catch {
            # The service may still be starting; retry until the deadline.
        }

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
    if ($properties.Count -ne 32) {
        throw "Expected 32 simulator profiles; API returned $($properties.Count)."
    }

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

        if ([int]$device.port -ne $SimulatorPort) {
            throw "Device $($property.Name) is not configured for shared Modbus TCP port $SimulatorPort."
        }

        if ($device.host -ne $SimulatorBindAddress) {
            throw "Device $($property.Name) bind address '$($device.host)' does not match service.env SIMULATOR_BIND_ADDRESS '$SimulatorBindAddress'."
        }
    }

    return $devices
}

function Get-SimulatorRtuSnapshot {
    try {
        $response = Invoke-RestMethod -Uri "$ApiUrl/api/v1/simulator/rtu" -Method Get -TimeoutSec 15
    } catch {
        $statusCode = 0
        if ($_.Exception.Response) {
            try { $statusCode = [int]$_.Exception.Response.StatusCode } catch {}
        }
        if ($statusCode -eq 404) {
            return @{ supported = $false; profiles = @{} }
        }
        throw
    }

    if ($response.success -ne $true -or $null -eq $response.data) {
        throw 'RTU settings API did not return its profile collection.'
    }
    $properties = @($response.data.PSObject.Properties)
    if ($properties.Count -ne 32) {
        throw "Expected 32 RTU profile states; API returned $($properties.Count)."
    }

    $profiles = @{}
    foreach ($property in $properties) {
        $state = $property.Value
        $settings = $state.settings
        if ($state.configured -eq $true -and $null -eq $settings) {
            throw "RTU profile $($property.Name) is configured but has no saved serial settings."
        }
        $unitIds = @()
        $path = ''
        $baudRate = 0
        $parity = ''
        $stopBits = 0
        $maxReadQuantity = 0
        if ($settings) {
            $unitIds = @($settings.unitIds | ForEach-Object { [int]$_ })
            $path = [string]$settings.path
            $baudRate = [int]$settings.baudRate
            $parity = [string]$settings.parity
            $stopBits = [int]$settings.stopBits
            $maxReadQuantity = [int]$settings.maxReadQuantity
        }
        $profiles[$property.Name] = @{
            configured = [bool]$state.configured
            enabled = [bool]$state.enabled
            path = $path
            baudRate = $baudRate
            parity = $parity
            stopBits = $stopBits
            maxReadQuantity = $maxReadQuantity
            unitIds = ($unitIds -join ',')
        }
    }
    return @{ supported = $true; profiles = $profiles }
}

function Assert-RtuSnapshot {
    param(
        [hashtable]$Expected,
        [string]$Phase
    )

    $actual = Get-SimulatorRtuSnapshot
    if (-not $actual.supported) {
        throw "${Phase}: the upgraded release does not expose the RTU settings API."
    }

    if (-not $Expected.supported) {
        foreach ($rtuProfile in $actual.profiles.Values) {
            if ($rtuProfile.configured -or $rtuProfile.enabled -or $rtuProfile.path) {
                throw "$Phase unexpectedly found RTU configuration although the previous release did not expose RTU settings."
            }
        }
        return
    }

    if ($actual.profiles.Count -ne $Expected.profiles.Count) {
        throw "$Phase changed the number of RTU profile settings."
    }
    foreach ($key in $Expected.profiles.Keys) {
        if (-not $actual.profiles.ContainsKey($key)) {
            throw "$Phase lost RTU profile '$key'."
        }
        $saved = $Expected.profiles[$key]
        $current = $actual.profiles[$key]
        if (
            $current.configured -ne $saved.configured -or
            $current.enabled -ne $saved.enabled -or
            $current.path -ne $saved.path -or
            $current.baudRate -ne $saved.baudRate -or
            $current.parity -ne $saved.parity -or
            $current.stopBits -ne $saved.stopBits -or
            $current.maxReadQuantity -ne $saved.maxReadQuantity -or
            $current.unitIds -ne $saved.unitIds
        ) {
            throw "$Phase changed saved RTU serial configuration or desired ON/OFF state for '$key'."
        }
    }
}

function New-DeviceSnapshot {
    param([object]$Devices)

    $snapshot = @{}
    foreach ($property in $Devices.PSObject.Properties) {
        $device = $property.Value
        $unitIds = @($device.unitIds)
        if ($unitIds.Count -eq 0) {
            $unitIds = @([int]$device.unitId)
        }

        $snapshot[$property.Name] = @{
            configured = [bool]$device.configured
            enabled = [bool]$device.enabled
            host = [string]$device.host
            port = [int]$device.port
            unitId = [int]$device.unitId
            unitIds = (($unitIds | ForEach-Object { [int]$_ }) -join ',')
        }
    }

    return $snapshot
}

function Assert-DeviceSnapshot {
    param(
        [hashtable]$Expected,
        [object]$Actual,
        [string]$Phase
    )

    $properties = @($Actual.PSObject.Properties)
    if ($properties.Count -ne $Expected.Count) {
        throw "$Phase changed the number of simulator profiles. Expected $($Expected.Count); found $($properties.Count)."
    }

    foreach ($property in $properties) {
        if (-not $Expected.ContainsKey($property.Name)) {
            throw "$Phase introduced unexpected simulator profile '$($property.Name)'."
        }

        $saved = $Expected[$property.Name]
        $device = $property.Value
        $unitIds = @($device.unitIds)
        if ($unitIds.Count -eq 0) {
            $unitIds = @([int]$device.unitId)
        }
        $actualUnitIds = ($unitIds | ForEach-Object { [int]$_ }) -join ','

        if (
            [bool]$device.configured -ne $saved.configured -or
            [bool]$device.enabled -ne $saved.enabled -or
            [string]$device.host -ne $saved.host -or
            [int]$device.port -ne $saved.port -or
            [int]$device.unitId -ne $saved.unitId -or
            $actualUnitIds -ne $saved.unitIds
        ) {
            throw "$Phase changed saved configuration for '$($property.Name)' (host/port/Slave IDs/configured/enabled)."
        }
    }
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
    if (-not $BackupDatabasePath -or -not (Test-Path -LiteralPath $BackupDatabasePath)) {
        return
    }

    $failedDatabase = Join-Path $BackupDir 'failed-runtime'
    New-Item -ItemType Directory -Force -Path $failedDatabase | Out-Null

    foreach ($suffix in @('', '-wal', '-shm')) {
        $destination = "$DatabasePath$suffix"
        if (Test-Path -LiteralPath $destination) {
            Move-Item -LiteralPath $destination -Destination $failedDatabase
        }

        $source = "$BackupDatabasePath$suffix"
        if (Test-Path -LiteralPath $source) {
            Copy-Item -LiteralPath $source -Destination $destination -Force
        }
    }
}

function Test-Dashboard {
    $response = Invoke-WebRequest -Uri $UiUrl -UseBasicParsing -TimeoutSec 20
    if ($response.StatusCode -ne 200) {
        throw "Simulator dashboard returned HTTP $($response.StatusCode) at $UiUrl."
    }
}

function Get-SimulatorRtuPorts {
    $response = Invoke-RestMethod -Uri "$ApiUrl/api/v1/simulator/rtu/ports" -Method Get -TimeoutSec 20
    if ($response.success -ne $true -or $null -eq $response.data) {
        throw 'RTU serial-port discovery API did not return its port list.'
    }

    $ports = @($response.data)
    foreach ($port in $ports) {
        if ([string]::IsNullOrWhiteSpace([string]$port.path)) {
            throw 'RTU serial-port discovery returned a port without a device path.'
        }
    }
    return @($ports | ForEach-Object { [string]$_.path })
}

function Assert-EndpointBindings {
    $apiListeners = @(Get-NetTCPConnection -State Listen -LocalPort $ApiPort -ErrorAction SilentlyContinue)
    if ($apiListeners.Count -eq 0) {
        throw "No backend API listener was found on TCP $ApiPort."
    }
    if (@($apiListeners | Where-Object { $_.LocalAddress -ne '127.0.0.1' }).Count -gt 0) {
        throw "Backend API TCP $ApiPort is listening beyond 127.0.0.1; refusing to expose the API."
    }

    $uiListeners = @(Get-NetTCPConnection -State Listen -LocalPort $UiPort -ErrorAction SilentlyContinue)
    if ($uiListeners.Count -eq 0) {
        throw "No dashboard listener was found on TCP $UiPort."
    }
    $allowedUiAddresses = if ($ConfiguredUiBind -in @('0.0.0.0', '::')) {
        @('0.0.0.0', '::')
    } else {
        @($ConfiguredUiBind)
    }
    if (-not ($uiListeners | Where-Object { $allowedUiAddresses -contains $_.LocalAddress })) {
        throw "Dashboard TCP $UiPort is not listening on configured address $ConfiguredUiBind."
    }
}

try {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = [Security.Principal.WindowsPrincipal]::new($identity)
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw 'Run this upgrade from an elevated PowerShell window (Run as Administrator).'
    }

    foreach ($requiredPath in @($App, $Node, $ServiceEnv, $WrapperExe, $WrapperXml, $WindowsHostScript)) {
        if (-not (Test-Path -LiteralPath $requiredPath -PathType Leaf) -and $requiredPath -ne $App) {
            throw "Required existing Windows installation file not found: $requiredPath"
        }
        if ($requiredPath -eq $App -and -not (Test-Path -LiteralPath $App -PathType Container)) {
            throw "Existing application directory not found: $App"
        }
    }

    $wrapperXmlText = [System.IO.File]::ReadAllText($WrapperXml)
    if ($wrapperXmlText -notmatch '(?i)windows-host\.js' -or $wrapperXmlText -notmatch '(?i)service\.env') {
        throw 'AutomatrixSimulator.xml must continue to launch windows-host.js and load service.env.'
    }

    $service = Get-Service -Name $ServiceName -ErrorAction Stop
    $WasRunning = $service.Status -eq 'Running'
    if (-not $WasRunning) {
        throw "Expected $ServiceName to be running; current state is $($service.Status)."
    }

    $environment = Read-ServiceEnvironment -Path $ServiceEnv
    foreach ($requiredKey in @('APP_DIR', 'HOST', 'PORT', 'SQLITE_PATH', 'SIMULATOR_BIND_ADDRESS', 'SIMULATOR_TCP_PORT', 'UI_BIND_ADDRESS', 'UI_PORT')) {
        if (-not $environment.ContainsKey($requiredKey)) {
            throw "service.env is missing required setting $requiredKey."
        }
    }

    $configuredAppDir = [System.IO.Path]::GetFullPath($environment['APP_DIR'])
    $expectedAppDir = [System.IO.Path]::GetFullPath($App)
    if (-not [string]::Equals($configuredAppDir, $expectedAppDir, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "service.env APP_DIR must point to $expectedAppDir; found $configuredAppDir."
    }

    if ($environment['HOST'] -ne '127.0.0.1') {
        throw "Backend HTTP API must bind only to 127.0.0.1; service.env HOST is '$($environment['HOST'])'."
    }

    $DatabasePath = $environment['SQLITE_PATH']
    if (-not [System.IO.Path]::IsPathRooted($DatabasePath)) {
        $DatabasePath = Join-Path $Root $DatabasePath
    }
    $DatabasePath = [System.IO.Path]::GetFullPath($DatabasePath)
    if (-not (Test-Path -LiteralPath $DatabasePath -PathType Leaf)) {
        throw "Persistent SQLite database not found: $DatabasePath"
    }

    $ApiPort = [int]$environment['PORT']
    $UiPort = [int]$environment['UI_PORT']
    $SimulatorPort = [int]$environment['SIMULATOR_TCP_PORT']
    if ($ApiPort -ne 3001) {
        throw "Expected backend API port 3001; service.env PORT is $ApiPort."
    }
    if ($UiPort -ne 8080) {
        throw "Expected dashboard port 8080; service.env UI_PORT is $UiPort."
    }
    if ($SimulatorPort -ne 502) {
        throw "Expected shared Modbus TCP port 502; service.env SIMULATOR_TCP_PORT is $SimulatorPort."
    }

    $localAddresses = @(Get-LocalIPv4Addresses)
    if ($localAddresses.Count -eq 0) {
        throw 'No active non-loopback IPv4 address is available. Reconnect the Windows PC to its LAN before upgrading.'
    }

    $ConfiguredUiBind = $environment['UI_BIND_ADDRESS']
    if ($ConfiguredUiBind -notin @('0.0.0.0', '::') -and $ConfiguredUiBind -notin $localAddresses) {
        throw "UI_BIND_ADDRESS '$ConfiguredUiBind' is not assigned to an active local network interface."
    }

    $SimulatorBindAddress = $environment['SIMULATOR_BIND_ADDRESS']
    if ($SimulatorBindAddress -notin @('0.0.0.0', '::') -and $SimulatorBindAddress -notin $localAddresses) {
        throw "SIMULATOR_BIND_ADDRESS '$SimulatorBindAddress' is not assigned to an active local network interface."
    }

    $rawCorsOrigins = if ($environment.ContainsKey('CORS_ORIGINS')) {
        $environment['CORS_ORIGINS']
    } elseif ($environment.ContainsKey('CORS_ORIGIN')) {
        $environment['CORS_ORIGIN']
    } else {
        ''
    }
    $allowedOrigins = @($rawCorsOrigins -split ',' | ForEach-Object { $_.Trim().TrimEnd('/') } | Where-Object { $_ })
    $expectedUiOrigins = @()
    if ($ConfiguredUiBind -in @('0.0.0.0', '::')) {
        foreach ($address in $localAddresses) {
            $expectedUiOrigins += ("http://" + $address + ":" + $UiPort)
        }
    } else {
        $expectedUiOrigins += ("http://" + $ConfiguredUiBind + ":" + $UiPort)
    }
    if (-not ($expectedUiOrigins | Where-Object { $allowedOrigins -contains $_ })) {
        throw "CORS_ORIGINS/CORS_ORIGIN must allow the dashboard origin. Expected one of: $($expectedUiOrigins -join ', ')."
    }

    $UiHost = if ($ConfiguredUiBind -in @('0.0.0.0', '::')) { '127.0.0.1' } else { $ConfiguredUiBind }
    $ApiUrl = "http://127.0.0.1:$ApiPort"
    $UiUrl = 'http://{0}:{1}/simulator' -f $UiHost, $UiPort

    $NodeVersion = Invoke-Native -Executable $Node -Arguments @('--version') -Label 'Node.js version check' -CaptureOutput
    if ($NodeVersion -ne $RequiredNodeVersion) {
        throw "Expected bundled Node.js $RequiredNodeVersion; found $NodeVersion."
    }

    if (-not (Test-Path -LiteralPath $NpmCli -PathType Leaf)) {
        throw "Bundled npm CLI is missing: $NpmCli."
    }
    $NpmVersion = Invoke-Native -Executable $Node -Arguments @($NpmCli, '--version') -Label 'npm version check' -CaptureOutput
    $npmMajor = [int]($NpmVersion.Split('.')[0])
    if ($npmMajor -lt $RequiredNpmMajor) {
        throw "Expected npm $RequiredNpmMajor or later; found $NpmVersion."
    }

    $git = Get-Command git.exe -ErrorAction Stop
    New-Item -ItemType Directory -Force -Path $Root, (Split-Path -Parent $DatabasePath), (Split-Path -Parent $BackupDir) | Out-Null

    # Confirm the existing application and capture every saved simulator setting before building or stopping it.
    Wait-ForReady -Url "$ApiUrl/ready" | Out-Null
    $BeforeDevices = Get-SimulatorDevices
    $BeforeSnapshot = New-DeviceSnapshot -Devices $BeforeDevices
    $BeforeRtuSnapshot = Get-SimulatorRtuSnapshot

    Write-Host "Fetching pinned release branch $ReleaseBranch..." -ForegroundColor Cyan
    New-Item -ItemType Directory -Force -Path $Stage | Out-Null
    Invoke-Native -Executable $git.Source -Arguments @('-C', $Stage, 'init') -Label 'Git init'
    Invoke-Native -Executable $git.Source -Arguments @('-C', $Stage, 'remote', 'add', 'origin', $Repository) -Label 'Git remote setup'
    Invoke-Native -Executable $git.Source -Arguments @('-C', $Stage, 'fetch', '--depth', '1', '--no-tags', 'origin', "refs/heads/$ReleaseBranch") -Label 'Fetch pinned release branch'

    $TargetCommit = Invoke-Native -Executable $git.Source -Arguments @('-C', $Stage, 'rev-parse', 'FETCH_HEAD') -Label 'Read fetched release commit' -CaptureOutput
    if ($TargetCommit -notmatch '^[0-9a-f]{40}$') {
        throw 'Unable to resolve the exact deployment commit.'
    }
    if ($TargetCommit -ne $PinnedCommit) {
        throw "Pinned release mismatch. Expected $PinnedCommit; fetched $TargetCommit. No service or database changes have been made."
    }

    Invoke-Native -Executable $git.Source -Arguments @('-C', $Stage, 'checkout', '--detach', $PinnedCommit) -Label 'Checkout pinned release commit'
    $actualCommit = Invoke-Native -Executable $git.Source -Arguments @('-C', $Stage, 'rev-parse', 'HEAD') -Label 'Read checked-out release commit' -CaptureOutput
    if ($actualCommit -ne $PinnedCommit) {
        throw "Staged source SHA mismatch. Expected $PinnedCommit; got $actualCommit."
    }

    [System.IO.File]::WriteAllText(
        (Join-Path $Stage 'RELEASE_COMMIT'),
        $PinnedCommit + [Environment]::NewLine,
        [System.Text.Encoding]::ASCII
    )
    Remove-Item -LiteralPath (Join-Path $Stage '.git') -Recurse -Force

    $env:PATH = "$Runtime;$env:PATH"
    $env:NODE_OPTIONS = '--max-old-space-size=384'

    Write-Host 'Installing production backend dependencies...' -ForegroundColor Cyan
    Push-Location (Join-Path $Stage 'backend')
    try {
        Invoke-Native -Executable $Node -Arguments @($NpmCli, 'ci', '--omit=dev', '--no-audit', '--no-fund') -Label 'Backend npm ci'
    } finally {
        Pop-Location
    }

    Write-Host 'Verifying the Windows USB serial runtime...' -ForegroundColor Cyan
    Push-Location (Join-Path $Stage 'backend')
    try {
        $serialProbe = "const { SerialPort } = require('serialport'); if (typeof SerialPort.list !== 'function') throw new Error('SerialPort.list is unavailable'); SerialPort.list().then(ports => console.log('SerialPort runtime PASS; ports=' + ports.length)).catch(error => { console.error(error); process.exitCode = 1; });"
        Invoke-Native -Executable $Node -Arguments @('-e', $serialProbe) -Label 'Windows USB serial runtime check'
    } finally {
        Pop-Location
    }

    Write-Host 'Building the React production UI...' -ForegroundColor Cyan
    Push-Location (Join-Path $Stage 'frontend')
    try {
        Invoke-Native -Executable $Node -Arguments @($NpmCli, 'ci', '--no-audit', '--no-fund') -Label 'Frontend npm install'
        Invoke-Native -Executable $Node -Arguments @($NpmCli, 'run', 'build') -Label 'Frontend production build'
    } finally {
        Pop-Location
    }

    if (-not (Test-Path -LiteralPath (Join-Path $Stage 'frontend\dist\index.html') -PathType Leaf)) {
        throw 'Frontend production output is missing.'
    }

    $frontendModules = Join-Path $Stage 'frontend\node_modules'
    if (Test-Path -LiteralPath $frontendModules) {
        Remove-Item -LiteralPath $frontendModules -Recurse -Force
    }

    Write-Host "Stopping $ServiceName for a consistent SQLite backup and app swap..." -ForegroundColor Cyan
    $ServiceStopRequested = $true
    Stop-Service -Name $ServiceName
    Wait-ForService -DesiredState 'Stopped' -TimeoutSeconds 60

    New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
    $BackupDatabasePath = Join-Path $BackupDir (Split-Path -Leaf $DatabasePath)
    foreach ($suffix in @('', '-wal', '-shm')) {
        $source = "$DatabasePath$suffix"
        if (Test-Path -LiteralPath $source) {
            Copy-Item -LiteralPath $source -Destination "$BackupDatabasePath$suffix" -Force
        }
    }

    Copy-Item -LiteralPath $ServiceEnv -Destination (Join-Path $BackupDir 'service.env') -Force
    Copy-Item -LiteralPath $WrapperXml -Destination (Join-Path $BackupDir 'AutomatrixSimulator.xml') -Force
    Copy-Item -LiteralPath $WindowsHostScript -Destination (Join-Path $BackupDir 'windows-host.js') -Force
    if (-not (Test-Path -LiteralPath $BackupDatabasePath -PathType Leaf)) {
        throw 'SQLite backup file was not created.'
    }
    Test-SqliteIntegrity -Path $BackupDatabasePath

    Write-Host "Activating exact commit $PinnedCommit..." -ForegroundColor Cyan
    Move-Item -LiteralPath $App -Destination $RollbackApp
    $OldAppMoved = $true
    Move-Item -LiteralPath $Stage -Destination $App
    $NewAppInstalled = $true

    $InstalledCommit = (Get-Content -LiteralPath (Join-Path $App 'RELEASE_COMMIT') -Raw).Trim()
    if ($InstalledCommit -ne $PinnedCommit) {
        throw "Installed release marker mismatch. Expected $PinnedCommit; got $InstalledCommit."
    }

    Start-Service -Name $ServiceName
    Wait-ForService -DesiredState 'Running' -TimeoutSeconds 60
    Wait-ForReady -Url "$ApiUrl/ready" | Out-Null
    Assert-EndpointBindings

    $AfterInstallDevices = Get-SimulatorDevices
    Assert-DeviceSnapshot -Expected $BeforeSnapshot -Actual $AfterInstallDevices -Phase 'Application upgrade'
    Assert-RtuSnapshot -Expected $BeforeRtuSnapshot -Phase 'Application upgrade'
    $AfterInstallSerialPorts = Get-SimulatorRtuPorts
    Test-Dashboard

    Write-Host 'Restarting the Windows service to verify SQLite state recovery...' -ForegroundColor Cyan
    Restart-Service -Name $ServiceName
    Wait-ForService -DesiredState 'Running' -TimeoutSeconds 60
    Wait-ForReady -Url "$ApiUrl/ready" | Out-Null
    Assert-EndpointBindings

    $AfterRestartDevices = Get-SimulatorDevices
    Assert-DeviceSnapshot -Expected $BeforeSnapshot -Actual $AfterRestartDevices -Phase 'Service restart recovery'
    Assert-RtuSnapshot -Expected $BeforeRtuSnapshot -Phase 'Service restart recovery'
    $AfterRestartSerialPorts = Get-SimulatorRtuPorts
    Test-Dashboard

    $env:SIMULATOR_API = $ApiUrl
    $env:SIMULATOR_TCP_PORT = [string]$SimulatorPort
    $env:SIMULATOR_HOST = '127.0.0.1'
    Push-Location (Join-Path $App 'backend')
    try {
        Invoke-Native -Executable $Node -Arguments @('scripts\verify-simulator-farm.js') -Label '32-profile Modbus farm acceptance'
    } finally {
        Pop-Location
    }

    Test-SqliteIntegrity -Path $DatabasePath

    $activeProfiles = @($AfterRestartDevices.PSObject.Properties | Where-Object {
        $_.Value.configured -eq $true -and $_.Value.enabled -eq $true
    }).Count
    $rtuRecoveryResult = if ($BeforeRtuSnapshot.supported) {
        'PASS'
    } else {
        'PASS - no RTU settings existed in the previous release'
    }

    $deploymentResult = [ordered]@{
        completedAt = (Get-Date).ToString('o')
        releaseBranch = $ReleaseBranch
        releaseCommit = $PinnedCommit
        serviceName = $ServiceName
        nodeVersion = $NodeVersion
        npmVersion = $NpmVersion
        apiUrl = $ApiUrl
        dashboardUrl = $UiUrl
        simulatorBindAddress = $SimulatorBindAddress
        simulatorPort = $SimulatorPort
        profileCount = 32
        activeProfileCount = $activeProfiles
        savedConfigurationRecovery = 'PASS'
        rtuConfigurationRecovery = $rtuRecoveryResult
        serialPortRuntime = 'PASS'
        serialPortEnumeration = 'PASS'
        detectedSerialPorts = @($AfterRestartSerialPorts)
        serviceRestartRecovery = 'PASS'
        dashboardHttp = 200
        sqliteIntegrity = 'PASS'
        databasePath = $DatabasePath
        databaseBackup = $BackupDatabasePath
        previousApplication = $RollbackApp
        externalLanClientVerification = 'PENDING'
        firewallScopeVerification = 'PENDING'
    }

    [System.IO.File]::WriteAllText(
        (Join-Path $BackupDir 'deployment-result.json'),
        ($deploymentResult | ConvertTo-Json -Depth 5),
        [System.Text.UTF8Encoding]::new($false)
    )

    Write-Host ''
    Write-Host 'WINDOWS SIMULATOR LOCAL ACCEPTANCE PASS' -ForegroundColor Green
    Write-Host "Release branch: $ReleaseBranch"
    Write-Host "Commit: $PinnedCommit"
    Write-Host "Dashboard: $UiUrl"
    Write-Host "SQLite: $DatabasePath"
    Write-Host "Database backup: $BackupDatabasePath"
    Write-Host "Previous application: $RollbackApp"
    Write-Host '32 profiles and saved host/port/Slave ID/configured/enabled settings: PASS'
    Write-Host 'Service restart recovery: PASS'
    Write-Host 'RTU serial settings and destination ON/OFF intent recovery: PASS'
    Write-Host 'Windows USB serial runtime and COM-port enumeration: PASS'
    if ($AfterRestartSerialPorts.Count -gt 0) {
        Write-Host "Detected serial ports: $($AfterRestartSerialPorts -join ', ')"
    } else {
        Write-Host 'Detected serial ports: none (adapter not attached or Windows driver not ready)'
    }
    Write-Host "Enabled profiles: $activeProfiles"
    Write-Host 'External LAN client and firewall scope still require separate verification.'
    Write-Host 'No PC reboot, service reinstallation, service.env rewrite, or database deletion was performed.'
}
catch {
    $failure = $_.Exception.Message
    Write-Warning "Simulator upgrade failed: $failure"

    if (-not $ServiceStopRequested) {
        throw
    }

    try {
        $currentService = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
        if ($currentService -and $currentService.Status -ne 'Stopped') {
            Stop-Service -Name $ServiceName
            Wait-ForService -DesiredState 'Stopped' -TimeoutSeconds 60
        }

        if ($OldAppMoved -and (Test-Path -LiteralPath $RollbackApp)) {
            if (Test-Path -LiteralPath $App) {
                Move-Item -LiteralPath $App -Destination $FailedApp
            }
            Move-Item -LiteralPath $RollbackApp -Destination $App
        }

        if ($NewAppInstalled -and $BackupDatabasePath) {
            Restore-DatabaseBackup
        }

        if ($WasRunning) {
            Start-Service -Name $ServiceName
            Wait-ForService -DesiredState 'Running' -TimeoutSeconds 60
            if ($ApiUrl) {
                Wait-ForReady -Url "$ApiUrl/ready" | Out-Null
            }
        }

        Write-Warning 'Rollback completed or previous application restored. Backup and rollback folders were retained.'
    } catch {
        Write-Warning "Automatic rollback needs attention: $($_.Exception.Message)"
        Write-Warning "Do not delete $BackupDir or $RollbackApp."
    }

    throw
}
finally {
    foreach ($name in $OriginalEnvironment.Keys) {
        [System.Environment]::SetEnvironmentVariable($name, $OriginalEnvironment[$name], 'Process')
    }

    if (Test-Path -LiteralPath $Stage) {
        Remove-Item -LiteralPath $Stage -Recurse -Force -ErrorAction SilentlyContinue
    }
}
