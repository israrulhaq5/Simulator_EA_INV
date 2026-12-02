[CmdletBinding()]
param(
    [string]$ApiBaseUrl = 'http://127.0.0.1:3001',
    [string]$Profile = 'solis',
    [string[]]$Ports = @('COM3', 'COM4'),
    [ValidateRange(5, 120)]
    [int]$Seconds = 15
)

$ErrorActionPreference = 'Stop'
$BaseUrl = $ApiBaseUrl.TrimEnd('/')

function Get-RtuProfileState {
    param(
        [string]$Base,
        [string]$ProfileName
    )

    $response = Invoke-RestMethod -Uri "$Base/api/v1/simulator/rtu" -Method Get -TimeoutSec 5
    if ($response.success -ne $true -or $null -eq $response.data) {
        throw 'RTU status API did not return its profile collection.'
    }

    $property = $response.data.PSObject.Properties[$ProfileName]
    if ($null -eq $property -or $null -eq $property.Value) {
        throw "RTU profile '$ProfileName' was not found in the API response."
    }
    return $property.Value
}

function Get-NumberValue {
    param(
        [object]$Object,
        [string]$Name
    )

    if ($null -eq $Object) { return [long]0 }
    $value = $Object.$Name
    if ($null -eq $value) { return [long]0 }
    return [long]$value
}

Write-Host ''
Write-Host '===== 1. WINDOWS SERIAL PORT HARDWARE IDENTITY =====' -ForegroundColor Cyan
$wmiPorts = @(
    Get-CimInstance -ClassName Win32_SerialPort -ErrorAction SilentlyContinue |
        Where-Object { $Ports -contains $_.DeviceID }
)
if ($wmiPorts.Count -gt 0) {
    $wmiPorts |
        Select-Object DeviceID, Name, PNPDeviceID, Status |
        Format-Table -AutoSize
} else {
    Write-Warning 'Win32_SerialPort did not return COM3/COM4. Checking Plug and Play inventory next.'
}

$escapedPorts = @($Ports | ForEach-Object { [regex]::Escape($_) })
$portPattern = '\((' + ($escapedPorts -join '|') + ')\)'
$pnpPorts = @(
    Get-CimInstance -ClassName Win32_PnPEntity -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match $portPattern }
)
if ($pnpPorts.Count -gt 0) {
    $pnpPorts |
        Select-Object Name, Manufacturer, PNPDeviceID, Status |
        Format-Table -AutoSize
} else {
    Write-Warning 'No matching COM-port Plug and Play entries were returned.'
}

$wmiIdentityByPort = @{}
foreach ($pnp in $pnpPorts) {
    foreach ($portName in $Ports) {
        if ($pnp.Name -like ('*(' + $portName + ')')) {
            $wmiIdentityByPort[$portName] = [string]$pnp.PNPDeviceID
        }
    }
}

Write-Host ''
Write-Host '===== 2. SERIALPORT RUNTIME ENUMERATION =====' -ForegroundColor Cyan
$portResponse = Invoke-RestMethod -Uri "$BaseUrl/api/v1/simulator/rtu/ports" -Method Get -TimeoutSec 5
if ($portResponse.success -ne $true) {
    throw 'Serial-port enumeration API did not return success.'
}
$apiPorts = @($portResponse.data)
$matchingPorts = @($apiPorts | Where-Object { $Ports -contains $_.path })
if ($matchingPorts.Count -gt 0) {
    $matchingPorts |
        Select-Object path, manufacturer, friendlyName, vendorId, productId, serialNumber, pnpId, locationId |
        Format-List
} else {
    Write-Warning 'The application serialport runtime did not enumerate COM3 or COM4.'
}

$apiByPort = @{}
foreach ($port in $matchingPorts) {
    $apiByPort[[string]$port.path] = $port
}
$serial3 = ''
$serial4 = ''
$pnp3 = ''
$pnp4 = ''
if ($apiByPort.ContainsKey('COM3')) {
    $serial3 = [string]$apiByPort['COM3'].serialNumber
    $pnp3 = [string]$apiByPort['COM3'].pnpId
}
if ($apiByPort.ContainsKey('COM4')) {
    $serial4 = [string]$apiByPort['COM4'].serialNumber
    $pnp4 = [string]$apiByPort['COM4'].pnpId
}
if (-not $pnp3 -and $wmiIdentityByPort.ContainsKey('COM3')) { $pnp3 = $wmiIdentityByPort['COM3'] }
if (-not $pnp4 -and $wmiIdentityByPort.ContainsKey('COM4')) { $pnp4 = $wmiIdentityByPort['COM4'] }

if ($serial3 -and $serial4) {
    if ($serial3 -ne $serial4) {
        Write-Host 'COM3 and COM4 expose different USB serial numbers: separate adapters are strongly indicated.' -ForegroundColor Green
    } else {
        Write-Warning 'COM3 and COM4 expose the same USB serial number; they may be interfaces on one multi-port adapter or have duplicated serial data.'
    }
} else {
    $parent3 = $pnp3 -replace '&MI_[0-9A-F]{2}', ''
    $parent4 = $pnp4 -replace '&MI_[0-9A-F]{2}', ''
    if ($parent3 -and $parent4 -and $parent3 -ne $parent4) {
        Write-Host 'COM3 and COM4 have different parent PnP instance IDs; separate adapters are likely, but a unique USB serial number is the stronger proof.' -ForegroundColor Green
    } else {
        Write-Warning 'USB serial numbers are unavailable or PnP parent identities match. Separate physical adapters cannot be confirmed from the available metadata.'
    }
}

Write-Host ''
Write-Host '===== 3. SAVED RTU SETTINGS (READ ONLY) =====' -ForegroundColor Cyan
$before = Get-RtuProfileState -Base $BaseUrl -ProfileName $Profile
if ($null -eq $before.settings) {
    throw "RTU profile '$Profile' has no saved serial settings. No changes were made."
}
$settings = $before.settings
$parityCode = '?'
switch ([string]$settings.parity) {
    'none' { $parityCode = 'N' }
    'even' { $parityCode = 'E' }
    'odd'  { $parityCode = 'O' }
}
$lineFormat = "8$parityCode$($settings.stopBits)"
$initialTotalRequests = Get-NumberValue -Object $before.communication -Name 'totalRequests'
$initialFailedRequests = Get-NumberValue -Object $before.communication -Name 'failedRequests'
[pscustomobject]@{
    Profile = $Profile
    State = $before.state
    DesiredEnabled = $before.enabled
    SerialPort = $settings.path
    BaudRate = $settings.baudRate
    LineFormat = $lineFormat
    Parity = $settings.parity
    StopBits = $settings.stopBits
    ConfiguredSlaveIDs = (@($settings.unitIds) -join ',')
    ActiveSlaveIDs = (@($before.activeUnitIds) -join ',')
    TotalRequests = $initialTotalRequests
    FailedRequests = $initialFailedRequests
} | Format-List

if ($Profile -eq 'solis' -and [string]$settings.parity -ne 'none') {
    Write-Warning 'Solis should use 9600 8N1 (Parity None). This diagnostic does not change the saved configuration.'
}
if ($before.state -ne 'RUNNING') {
    Write-Warning "RTU profile '$Profile' is not RUNNING. Start it from the dashboard before measuring live requests."
}

Write-Host ''
Write-Host "===== 4. LIVE MONITOR ($Seconds seconds) =====" -ForegroundColor Cyan
Write-Host 'Keep Modbus Poll transmitting continuously on COM4 during this window.'
Write-Host 'Run once with FC04 (address 2999, quantity 3), then run again with FC03.'
$beforeTotal = Get-NumberValue -Object $before.communication -Name 'totalRequests'
$beforeFailed = Get-NumberValue -Object $before.communication -Name 'failedRequests'
$latest = $before

for ($i = 0; $i -lt $Seconds; $i++) {
    Start-Sleep -Seconds 1
    try {
        $latest = Get-RtuProfileState -Base $BaseUrl -ProfileName $Profile
    } catch {
        Write-Warning "RTU status polling stopped: $($_.Exception.Message)"
        break
    }
}

$afterTotal = Get-NumberValue -Object $latest.communication -Name 'totalRequests'
$afterFailed = Get-NumberValue -Object $latest.communication -Name 'failedRequests'
[pscustomobject]@{
    TotalRequestsBefore = $beforeTotal
    TotalRequestsAfter = $afterTotal
    RequestDelta = ($afterTotal - $beforeTotal)
    FailedBefore = $beforeFailed
    FailedAfter = $afterFailed
    FailedDelta = ($afterFailed - $beforeFailed)
} | Format-List

Write-Host ''
Write-Host '===== 5. WIRE-LEVEL RESULT =====' -ForegroundColor Cyan
$diagnostics = $latest.busDiagnostics
if ($null -eq $diagnostics) {
    Write-Warning 'Wire-level RX/CRC/Slave-ID counters are not available in the installed application release.'
} else {
    $lastFrameText = 'No complete RTU frame received.'
    if ($null -ne $diagnostics.lastFrame) {
        $frame = $diagnostics.lastFrame
        $lastFrameText = "ID $($frame.unitId) FC$($frame.functionCode) address $($frame.address) quantity $($frame.quantity) outcome $($frame.outcome)"
    }
    [pscustomobject]@{
        PortOpen = $diagnostics.portOpen
        RXBytes = $diagnostics.rxBytes
        TXBytes = $diagnostics.txBytes
        PendingBytes = $diagnostics.pendingBytes
        FramesReceived = $diagnostics.framesReceived
        ValidFrames = $diagnostics.validFrames
        InvalidFrames = $diagnostics.invalidFrames
        InvalidCRC = $diagnostics.invalidCrc
        UnknownSlaveIDs = $diagnostics.unknownSlaveIds
        NoResponse = $diagnostics.noResponse
        RepliesSent = $diagnostics.responses
        ModbusExceptions = $diagnostics.exceptions
        WriteErrors = $diagnostics.writeErrors
        LastRX = $diagnostics.lastRxAt
        LastTX = $diagnostics.lastTxAt
        LastFrame = $lastFrameText
        LastError = $diagnostics.lastError
    } | Format-List

    if ((Get-NumberValue -Object $diagnostics -Name 'rxBytes') -eq 0) {
        Write-Warning 'No bytes reached the simulator COM port. Check Modbus Poll transmit, COM4 selection, RS485 A/B wiring and adapter direction.'
    } elseif ((Get-NumberValue -Object $diagnostics -Name 'invalidCrc') -gt 0) {
        Write-Warning 'Bytes arrived but CRC failed. Compare baud rate, parity, stop bits and signal quality on both adapters.'
    } elseif ((Get-NumberValue -Object $diagnostics -Name 'unknownSlaveIds') -gt 0) {
        Write-Warning 'Valid frames arrived for Slave IDs that are not active on the simulator RTU bus.'
    } elseif ((Get-NumberValue -Object $diagnostics -Name 'responses') -gt 0) {
        Write-Host 'The simulator transmitted RTU responses. If Modbus Poll still times out, inspect COM4 receive wiring/direction and the master port selection.' -ForegroundColor Green
    } elseif ((Get-NumberValue -Object $diagnostics -Name 'framesReceived') -gt 0) {
        Write-Warning 'Frames reached the simulator, but no response was transmitted. Inspect LastFrame and Modbus exception/error counters.'
    } else {
        Write-Warning 'Bytes arrived but no complete Modbus request frame was classified. Check request framing and serial line settings.'
    }
}

Write-Host ''
Write-Host 'Diagnostic finished. No serial settings, simulator state, service or database were changed.' -ForegroundColor Green
