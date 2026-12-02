[CmdletBinding()]
param(
    [string]$ApiBaseUrl = 'http://127.0.0.1:3001',
    [string]$Profile = 'solis',
    [string]$MasterPort = 'COM4',
    [ValidateRange(1,247)][int]$SlaveId = 3,
    [ValidateRange(0,65535)][int]$Address = 2999,
    [ValidateRange(1,125)][int]$Quantity = 3,
    [ValidateRange(0,65535)][int]$HoldingAddress = 3051,
    [ValidateRange(1,125)][int]$HoldingQuantity = 1,
    [ValidateRange(250,5000)][int]$ResponseTimeoutMs = 1500,
    [string]$OutputPath = ''
)
$ErrorActionPreference = 'Stop'
$BaseUrl = $ApiBaseUrl.TrimEnd('/')

function Get-ProfileState {
    param([string]$Base,[string]$Name)
    $r = Invoke-RestMethod -Uri "$Base/api/v1/simulator/rtu" -TimeoutSec 5
    if ($r.success -ne $true -or $null -eq $r.data) { throw 'RTU status API failed.' }
    $p = $r.data.PSObject.Properties[$Name]
    if ($null -eq $p -or $null -eq $p.Value) { throw "RTU profile '$Name' not found." }
    return $p.Value
}
function Get-Count {
    param([object]$Object,[string]$Name)
    if ($null -eq $Object) { return [long]0 }
    $p = $Object.PSObject.Properties[$Name]
    if ($null -eq $p -or $null -eq $p.Value) { return [long]0 }
    return [long]$p.Value
}
function Get-ModbusCrc {
    param([byte[]]$Bytes,[int]$Count)
    $crc = 65535
    for ($i=0; $i -lt $Count; $i++) {
        $crc = $crc -bxor [int]$Bytes[$i]
        for ($b=0; $b -lt 8; $b++) {
            if (($crc -band 1) -ne 0) { $crc = ($crc -shr 1) -bxor 40961 }
            else { $crc = $crc -shr 1 }
        }
    }
    return [int]($crc -band 65535)
}
function New-ReadFrame {
    param([int]$Unit,[int]$Fc,[int]$Start,[int]$Count)
    $body = [byte[]]@([byte]$Unit,[byte]$Fc,[byte](($Start -shr 8) -band 255),[byte]($Start -band 255),[byte](($Count -shr 8) -band 255),[byte]($Count -band 255))
    $crc = Get-ModbusCrc -Bytes $body -Count 6
    $frame = New-Object byte[] 8
    [Array]::Copy($body,$frame,6)
    $frame[6] = [byte]($crc -band 255)
    $frame[7] = [byte](($crc -shr 8) -band 255)
    return ,$frame
}
function Test-FrameCrc {
    param([byte[]]$Frame)
    if ($null -eq $Frame -or $Frame.Length -lt 5) { return $false }
    $crc = Get-ModbusCrc -Bytes $Frame -Count ($Frame.Length - 2)
    $got = [int]$Frame[$Frame.Length - 2] + ([int]$Frame[$Frame.Length - 1] -shl 8)
    return $crc -eq $got
}
function Read-Response {
    param([System.IO.Ports.SerialPort]$Port,[int]$Timeout)
    $list = New-Object 'System.Collections.Generic.List[byte]'
    $end = [DateTime]::UtcNow.AddMilliseconds($Timeout)
    $expected = 0
    while ([DateTime]::UtcNow -lt $end) {
        $available = $Port.BytesToRead
        if ($available -gt 0) {
            $buffer = New-Object byte[] $available
            $n = $Port.Read($buffer,0,$available)
            for ($i=0; $i -lt $n; $i++) { $list.Add($buffer[$i]) }
            if ($list.Count -ge 3 -and $expected -eq 0) {
                if (($list[1] -band 128) -ne 0) { $expected = 5 }
                else { $expected = 5 + [int]$list[2] }
            }
            if ($expected -gt 0 -and $list.Count -ge $expected) { break }
        }
        Start-Sleep -Milliseconds 10
    }
    if ($expected -gt 0 -and $list.Count -ge $expected) {
        $frame = New-Object byte[] $expected
        for ($i=0; $i -lt $expected; $i++) { $frame[$i] = $list[$i] }
        return ,$frame
    }
    return ,($list.ToArray())
}
function Format-Hex {
    param([byte[]]$Bytes)
    if ($null -eq $Bytes -or $Bytes.Length -eq 0) { return '' }
    return [BitConverter]::ToString($Bytes).Replace('-', ' ')
}
function Invoke-ReadTest {
    param([System.IO.Ports.SerialPort]$Port,[int]$Fc)
    $readAddress = if ($Fc -eq 3) { $HoldingAddress } else { $Address }
    $readQuantity = if ($Fc -eq 3) { $HoldingQuantity } else { $Quantity }
    $request = New-ReadFrame -Unit $SlaveId -Fc $Fc -Start $readAddress -Count $readQuantity
    $attempts = @()
    $directionModes = @(
        [pscustomobject]@{ Name = 'AUTO_DIRECTION'; Rts = $false; Dtr = $false; Release = 'NONE' },
        [pscustomobject]@{ Name = 'RTS_ACTIVE_HIGH'; Rts = $true; Dtr = $false; Release = 'RTS' },
        [pscustomobject]@{ Name = 'RTS_ACTIVE_LOW'; Rts = $false; Dtr = $false; Release = 'RTS' },
        [pscustomobject]@{ Name = 'DTR_ACTIVE_HIGH'; Rts = $false; Dtr = $true; Release = 'DTR' },
        [pscustomobject]@{ Name = 'DTR_ACTIVE_LOW'; Rts = $false; Dtr = $false; Release = 'DTR' },
        [pscustomobject]@{ Name = 'RTS_DTR_ACTIVE_HIGH'; Rts = $true; Dtr = $true; Release = 'BOTH' },
        [pscustomobject]@{ Name = 'RTS_DTR_ACTIVE_LOW'; Rts = $false; Dtr = $false; Release = 'BOTH' }
    )
    foreach ($mode in $directionModes) {
        $before = Get-ProfileState -Base $BaseUrl -Name $Profile
        $bd = $before.busDiagnostics
        $response = [byte[]]@()
        $err = $null
        $writeCallSucceeded = $false
        $transmitQueueDrained = $false
        try {
            $Port.DiscardInBuffer()
            $Port.DiscardOutBuffer()
            $Port.RtsEnable = [bool]$mode.Rts
            $Port.DtrEnable = [bool]$mode.Dtr
            Start-Sleep -Milliseconds 10
            $Port.Write($request,0,$request.Length)
            $writeCallSucceeded = $true
            $drainEnd = [DateTime]::UtcNow.AddSeconds(2)
            while ($Port.BytesToWrite -gt 0 -and [DateTime]::UtcNow -lt $drainEnd) { Start-Sleep -Milliseconds 5 }
            if ($Port.BytesToWrite -gt 0) { throw 'COM4 transmit buffer did not drain.' }
            $transmitQueueDrained = $true
            Start-Sleep -Milliseconds 5
            switch ($mode.Release) {
                'RTS' { $Port.RtsEnable = -not [bool]$mode.Rts }
                'DTR' { $Port.DtrEnable = -not [bool]$mode.Dtr }
                'BOTH' {
                    $Port.RtsEnable = -not [bool]$mode.Rts
                    $Port.DtrEnable = -not [bool]$mode.Dtr
                }
            }
            $response = Read-Response -Port $Port -Timeout $ResponseTimeoutMs
        } catch {
            $err = $_.Exception.Message
            try { $Port.RtsEnable = $false } catch { }
            try { $Port.DtrEnable = $false } catch { }
        }
        Start-Sleep -Milliseconds 50
        $after = Get-ProfileState -Base $BaseUrl -Name $Profile
        $ad = $after.busDiagnostics
        $crcOk = Test-FrameCrc -Frame $response
        $unitOk = $response.Length -ge 2 -and [int]$response[0] -eq $SlaveId
        $fcOk = $response.Length -ge 2 -and ([int]$response[1] -eq $Fc -or [int]$response[1] -eq ($Fc -bor 128))
        $exception = $response.Length -ge 5 -and [int]$response[1] -eq ($Fc -bor 128)
        $shapeOk = ($exception -and $response.Length -eq 5) -or (-not $exception -and $response.Length -eq (5 + 2 * $readQuantity) -and [int]$response[2] -eq (2 * $readQuantity))
        $replyDelta = (Get-Count $ad 'responses') - (Get-Count $bd 'responses')
        $pass = $shapeOk -and $crcOk -and $unitOk -and $fcOk -and $replyDelta -gt 0
        $last = $null
        if ($null -ne $ad) { $last = $ad.lastFrame }
        $attempts += [pscustomobject]@{
            Mode = $mode.Name
            RtsTransmitLevel = if ($mode.Rts) { 'HIGH' } else { 'LOW' }
            DtrTransmitLevel = if ($mode.Dtr) { 'HIGH' } else { 'LOW' }
            WriteCallSucceeded = $writeCallSucceeded
            TransmitQueueDrained = $transmitQueueDrained
            RequestHex = Format-Hex $request
            ResponseHex = Format-Hex $response
            CrcValid = $crcOk
            TransportPass = $pass
            ModbusException = $exception
            ExceptionCode = if ($exception) { [int]$response[2] } else { $null }
            RXBytesDelta = (Get-Count $ad 'rxBytes') - (Get-Count $bd 'rxBytes')
            ValidFramesDelta = (Get-Count $ad 'validFrames') - (Get-Count $bd 'validFrames')
            InvalidCrcDelta = (Get-Count $ad 'invalidCrc') - (Get-Count $bd 'invalidCrc')
            UnknownSlaveIdsDelta = (Get-Count $ad 'unknownSlaveIds') - (Get-Count $bd 'unknownSlaveIds')
            RepliesSentDelta = (Get-Count $ad 'responses') - (Get-Count $bd 'responses')
            LastFrame = $last
            Error = $err
        }
        if ($pass) { break }
    }
    $good = @($attempts | Where-Object { $_.TransportPass }).Count -gt 0
    $selected = $attempts | Where-Object { $_.TransportPass } | Select-Object -First 1
    return [pscustomobject]@{
        FunctionCode = $Fc
        Address = $readAddress
        Quantity = $readQuantity
        TransportPass = $good
        Result = if (-not $good) { 'NO_VALID_RESPONSE' } elseif ($selected.ModbusException) { 'TRANSPORT_PASS_MODBUS_EXCEPTION' } else { 'PASS' }
        DirectionMode = if ($good) { $selected.Mode } else { $null }
        RtsTransmitLevel = if ($good) { $selected.RtsTransmitLevel } else { $null }
        DtrTransmitLevel = if ($good) { $selected.DtrTransmitLevel } else { $null }
        Attempts = @($attempts)
    }
}

Write-Host ''
Write-Host '===== DIRECT COM4 -> SIMULATOR COM3 RTU TEST =====' -ForegroundColor Cyan
Write-Host 'Read-only FC04 and FC03 tests; tests auto-direction plus RTS/DTR active-high and active-low. No COM3 handle, service restart, config change or SQLite write.'
$initial = Get-ProfileState -Base $BaseUrl -Name $Profile
if ($initial.state -ne 'RUNNING') { throw "RTU profile '$Profile' is not RUNNING." }
if ($null -eq $initial.settings) { throw "RTU profile '$Profile' has no saved settings." }
if ([string]$initial.settings.path -ne 'COM3') { throw "Expected simulator COM3; found $($initial.settings.path)." }
if (@($initial.activeUnitIds) -notcontains $SlaveId) { throw "Slave ID $SlaveId is not active." }

$s = $initial.settings
$parity = [System.Enum]::Parse([System.IO.Ports.Parity],[string]$s.parity,$true)
$stop = [System.IO.Ports.StopBits]::One
if ([int]$s.stopBits -eq 2) { $stop = [System.IO.Ports.StopBits]::Two }
[pscustomobject]@{
    SimulatorPort = $s.path
    MasterPort = $MasterPort
    BaudRate = $s.baudRate
    Format = "8$($s.parity.Substring(0,1).ToUpper())$($s.stopBits)"
    ActiveSlaveIDs = @($initial.activeUnitIds) -join ','
    SlaveId = $SlaveId
    Address = $Address
    Quantity = $Quantity
} | Format-List

$busy = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match '(?i)modbus|mbpoll' })
if ($busy.Count -gt 0) {
    Write-Host 'Close Modbus Poll so this test can exclusively open COM4.' -ForegroundColor Yellow
    Read-Host 'After closing Modbus Poll, press ENTER'
}

$serial = [System.IO.Ports.SerialPort]::new($MasterPort,[int]$s.baudRate,$parity,8,$stop)
$serial.Handshake = [System.IO.Ports.Handshake]::None
$serial.ReadTimeout = 100
$serial.WriteTimeout = 2000
$serial.DtrEnable = $false
$serial.RtsEnable = $false
$results = @()
try {
    try { $serial.Open() }
    catch { throw "Cannot open $MasterPort. Close Modbus Poll/serial terminals. $($_.Exception.Message)" }
    Write-Host 'COM4 OPEN: PASS' -ForegroundColor Green

    foreach ($fc in @(4,3)) {
        $r = Invoke-ReadTest -Port $serial -Fc $fc
        $results += $r
        if ($r.TransportPass) {
            Write-Host "FC$fc TRANSPORT PASS (direction mode $($r.DirectionMode))" -ForegroundColor Green
            $a = $r.Attempts | Where-Object { $_.TransportPass } | Select-Object -First 1
            Write-Host "  TX $($a.RequestHex)"
            Write-Host "  RX $($a.ResponseHex)"
        } else {
            Write-Host "FC$fc NO VALID RESPONSE" -ForegroundColor Red
            foreach ($a in $r.Attempts) {
                Write-Host "  $($a.Mode): Write=$($a.WriteCallSucceeded), queueDrained=$($a.TransmitQueueDrained), COM3 RX +$($a.RXBytesDelta), valid +$($a.ValidFramesDelta), CRC +$($a.InvalidCrcDelta), replies +$($a.RepliesSentDelta), response [$($a.ResponseHex)]"
                if ($a.LastFrame) { Write-Host "  Last frame: $($a.LastFrame.outcome)" }
                if ($a.Error) { Write-Host "  Error: $($a.Error)" }
            }
        }
    }
} finally {
    if ($serial.IsOpen) {
        try { $serial.RtsEnable = $false } catch { }
        try { $serial.DtrEnable = $false } catch { }
        $serial.Close()
    }
    $serial.Dispose()
}

$final = Get-ProfileState -Base $BaseUrl -Name $Profile
$summary = [ordered]@{
    completedAt = (Get-Date).ToString('o')
    profile = $Profile
    simulatorPort = [string]$s.path
    masterPort = $MasterPort
    baudRate = [int]$s.baudRate
    parity = [string]$s.parity
    stopBits = [int]$s.stopBits
    slaveId = $SlaveId
    address = $Address
    quantity = $Quantity
    fc04 = $results | Where-Object { $_.FunctionCode -eq 4 } | Select-Object -First 1
    fc03 = $results | Where-Object { $_.FunctionCode -eq 3 } | Select-Object -First 1
    finalBusDiagnostics = $final.busDiagnostics
    simulatorState = $final.state
    overallPass = @($results | Where-Object { $_.Result -eq 'PASS' }).Count -eq 2
    settingsChanged = $false
    serviceRestarted = $false
    databaseWritten = $false
}
if ([string]::IsNullOrWhiteSpace($OutputPath)) {
    $OutputPath = Join-Path $env:TEMP ("automatrix-rs485-direct-test-" + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.json')
}
$summary | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $OutputPath -Encoding UTF8

Write-Host ''
Write-Host '===== FINAL RESULT =====' -ForegroundColor Cyan
Write-Host "FC04: $($summary.fc04.Result)"
Write-Host "FC03: $($summary.fc03.Result)"
Write-Host "Simulator state: $($final.state)"
Write-Host 'Saved settings changed: NO | Service restarted: NO | SQLite written: NO'
Write-Host "Evidence: $OutputPath"
if ($summary.overallPass) {
    Write-Host 'BOTH FC03 AND FC04 RECEIVED CRC-VALID RESPONSES.' -ForegroundColor Green
} else {
    $d = $final.busDiagnostics
    if ((Get-Count $d 'rxBytes') -eq 0) {
        Write-Warning 'COM3 RX remains zero: fault is before the simulator parser (COM4 transmit/RTS, RS485 wiring or adapter hardware).'
    } elseif ((Get-Count $d 'invalidCrc') -gt 0) {
        Write-Warning 'Bytes reached COM3 but CRC failed: serial signal/framing or adapter direction is wrong.'
    } elseif ((Get-Count $d 'unknownSlaveIds') -gt 0) {
        Write-Warning 'Valid requests reached COM3 but targeted an inactive Slave ID.'
    } elseif ((Get-Count $d 'responses') -gt 0) {
        Write-Warning 'Simulator wrote responses but COM4 did not receive them: inspect master receive direction or COM3 transmitter direction.'
    } elseif ($d.lastFrame) {
        Write-Warning "Last received frame outcome: $($d.lastFrame.outcome)"
    } else {
        Write-Warning 'No valid Modbus response. Use the JSON evidence; no persistent settings were changed.'
    }
}
