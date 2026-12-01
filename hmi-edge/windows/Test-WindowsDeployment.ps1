#requires -Version 5.1
#requires -RunAsAdministrator
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$PythonExe,
    [Parameter(Mandatory = $true)][string]$DataDirectory,
    [string]$ServiceName = 'AutomatrixHmiEdge'
)

$ErrorActionPreference = 'Stop'
$FirewallGroup = 'Automatrix HMI Edge'

function Assert-True {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) { throw $Message }
}

function Wait-ForHealth {
    $deadline = (Get-Date).AddSeconds(45)
    do {
        try {
            $health = Invoke-RestMethod -UseBasicParsing -Uri 'http://127.0.0.1:18080/api/health' -TimeoutSec 2
            if ($health.ok -eq $true) { return }
        }
        catch { Start-Sleep -Seconds 1 }
    } while ((Get-Date) -lt $deadline)
    throw 'Administration health did not return after service start/restart.'
}

function Assert-HttpStatus {
    param([string]$Uri, [int]$Expected, [string]$Method = 'GET', [string]$Body = $null)

    $request = [System.Net.HttpWebRequest]::Create($Uri)
    $request.Method = $Method.ToUpperInvariant()
    $request.Timeout = 8000
    $request.ReadWriteTimeout = 8000
    # Preserve the exact HTTP method; never follow redirects that could rewrite POST.
    $request.AllowAutoRedirect = $false

    if ($null -ne $Body) {
        if (@('POST', 'PUT', 'PATCH') -notcontains $request.Method) {
            throw "An HTTP request body is not valid for method $($request.Method)."
        }
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($Body)
        $request.ContentType = 'application/json; charset=utf-8'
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
            $actual = [int]$response.StatusCode
        }
        finally {
            $response.Close()
        }
    }
    catch [System.Net.WebException] {
        $response = $_.Exception.Response
        if ($response -is [System.Net.HttpWebResponse]) {
            try {
                $actual = [int]$response.StatusCode
            }
            finally {
                $response.Close()
            }
        }
        else {
            throw
        }
    }
    Assert-True ($actual -eq $Expected) ('{0} {1}: expected HTTP {2}, received {3}.' -f $Method, $Uri, $Expected, $actual)
}
function Get-Listeners {
    param([int]$Port)
    return @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}

Write-Host 'Checking Windows service identity, startup mode and recovery actions...'
$service = Get-CimInstance Win32_Service -Filter ("Name='{0}'" -f $ServiceName)
Assert-True ($null -ne $service) 'Automatrix HMI Edge service is not installed.'
Assert-True ($service.State -eq 'Running') 'Automatrix HMI Edge service is not running.'
Assert-True ($service.StartMode -eq 'Auto') 'Automatrix HMI Edge is not configured for automatic startup.'
Assert-True ($service.StartName -eq 'NT SERVICE\AutomatrixHmiEdge') 'Automatrix HMI Edge is not running as its dedicated virtual service account.'
$legacyTask = Get-ScheduledTask -TaskName 'Automatrix HMI Edge' -ErrorAction SilentlyContinue
if ($legacyTask) {
    Assert-True ($legacyTask.State -eq 'Disabled') 'Legacy Task Scheduler runner must remain disabled; the Windows service owns startup.'
}
$failureConfig = (& (Join-Path $env:WINDIR 'System32\sc.exe') qfailure $ServiceName 2>&1 | Out-String)
Assert-True ($failureConfig -match 'RESTART') 'Windows service recovery actions are not configured to restart the service.'

Write-Host 'Checking target IP, listener addresses and HTTP surfaces...'
Assert-True ($DataDirectory -eq 'C:\ProgramData\Automatrix\HMI-Edge\Data') 'Historian Data directory does not match the required persistent path.'
$targetAddress = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -eq '192.168.100.189' })
Assert-True ($targetAddress.Count -gt 0) 'Windows PC no longer owns 192.168.100.189.'
$admin = Get-Listeners 18080
$ingest = Get-Listeners 8081
$view = Get-Listeners 8082
Assert-True ($admin.Count -gt 0) 'Administration listener is missing.'
Assert-True (($admin | Where-Object { $_.LocalAddress -ne '127.0.0.1' }).Count -eq 0) 'Administration port 18080 is not loopback-only.'
Assert-True (($ingest | Where-Object { $_.LocalAddress -eq '0.0.0.0' }).Count -gt 0) 'HMI Push listener is not bound to 0.0.0.0:8081.'
Assert-True (($view | Where-Object { $_.LocalAddress -eq '0.0.0.0' }).Count -gt 0) 'Read-only WebView listener is not bound to 0.0.0.0:8082.'

Assert-HttpStatus 'http://127.0.0.1:18080/api/health' 200
Assert-HttpStatus 'http://127.0.0.1:8082/api/health' 200
Assert-HttpStatus 'http://127.0.0.1:8082/api/status' 200
Assert-HttpStatus 'http://127.0.0.1:8082/api/latest' 200
Assert-HttpStatus 'http://127.0.0.1:8082/api/history' 200
Assert-HttpStatus 'http://127.0.0.1:8082/api/analytics' 200
Assert-HttpStatus 'http://127.0.0.1:8082/api/export.csv' 200
Assert-HttpStatus 'http://127.0.0.1:8082/' 200
Assert-HttpStatus 'http://127.0.0.1:8082/index.html' 200
Assert-HttpStatus 'http://127.0.0.1:8082/app.js' 200
Assert-HttpStatus 'http://127.0.0.1:8082/style.css' 200
Assert-HttpStatus 'http://127.0.0.1:8081/api/health' 404
Assert-HttpStatus 'http://127.0.0.1:8082/api/config' 404
Assert-HttpStatus 'http://127.0.0.1:8082/api/config' 405 'POST' '{}'
Assert-HttpStatus 'http://127.0.0.1:8082/api/config' 405 'OPTIONS'
Assert-HttpStatus 'http://127.0.0.1:8082/api/ingest' 405 'POST' '{}'
Assert-HttpStatus 'http://127.0.0.1:8081/api/ingest' 401 'POST' '{"values":{"unauthorized_probe":1}}'

$status = Invoke-RestMethod -UseBasicParsing -Uri 'http://127.0.0.1:18080/api/status' -TimeoutSec 8
Assert-True ($status.config.mode -eq 'hmi_push') 'Production Historian is not in hmi_push mode.'
Assert-True ($status.config.ingest_token_configured -eq $true) 'HMI Push API token is not configured.'
$beforeSamples = [int]$status.database.samples
if ($beforeSamples -eq 0) {
    Assert-True ($status.quality -eq 'waiting') 'Fresh HMI Push database should report waiting for the first HMI payload.'
    Assert-True ($status.last_error -like '*Waiting for the first Haiwell HMI payload*') 'Waiting-for-first-payload status message is missing.'
}

Write-Host 'Checking exact Windows Firewall source restrictions...'
$rules = @(Get-NetFirewallRule -Group $FirewallGroup -ErrorAction Stop)
Assert-True ($rules.Count -eq 2) 'Expected exactly two HMI Edge inbound firewall rules; admin port must have no LAN allow rule.'
foreach ($expected in @(
    @{ Name = 'Automatrix HMI Edge - HMI Push 8081'; Port = '8081' },
    @{ Name = 'Automatrix HMI Edge - Read-only WebView 8082'; Port = '8082' }
)) {
    $rule = $rules | Where-Object { $_.DisplayName -eq $expected.Name }
    Assert-True ($null -ne $rule) ('Missing firewall rule: ' + $expected.Name)
    Assert-True ($rule.Direction -eq 'Inbound' -and $rule.Action -eq 'Allow') ('Incorrect firewall action/direction: ' + $expected.Name)
    $portFilter = $rule | Get-NetFirewallPortFilter
    $addressFilter = $rule | Get-NetFirewallAddressFilter
    Assert-True ([string]$portFilter.LocalPort -eq $expected.Port) ('Incorrect local port in firewall rule: ' + $expected.Name)
    Assert-True (@($addressFilter.RemoteAddress) -contains '192.168.100.139') ('Firewall rule does not allow the HMI source IP: ' + $expected.Name)
    Assert-True (@($addressFilter.RemoteAddress).Count -eq 1) ('Firewall rule allows an unexpected additional source IP: ' + $expected.Name)
}

Write-Host 'Checking SQLite integrity and service-restart persistence...'
$dbPath = Join-Path $DataDirectory 'history.sqlite3'
Assert-True (Test-Path -LiteralPath $dbPath) 'Persistent SQLite database was not created.'
$sqliteCheck = "import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); print(c.execute('PRAGMA quick_check').fetchone()[0]); print(c.execute('SELECT COUNT(*) FROM samples').fetchone()[0]); c.close()"
$dbResult = @(& $PythonExe -c $sqliteCheck $dbPath)
if ($LASTEXITCODE -ne 0) { throw 'SQLite integrity query failed.' }
Assert-True ($dbResult[0] -eq 'ok') 'SQLite PRAGMA quick_check did not return ok.'
$beforeDbCount = [int]$dbResult[1]

Restart-Service -Name $ServiceName -Force
(Get-Service -Name $ServiceName).WaitForStatus('Running', [TimeSpan]::FromSeconds(30))
Wait-ForHealth
$afterStatus = Invoke-RestMethod -UseBasicParsing -Uri 'http://127.0.0.1:18080/api/status' -TimeoutSec 8
Assert-True ([int]$afterStatus.database.samples -ge $beforeSamples) 'SQLite history count decreased after service restart.'
$dbResultAfter = @(& $PythonExe -c $sqliteCheck $dbPath)
if ($LASTEXITCODE -ne 0) { throw 'SQLite integrity query failed after service restart.' }
Assert-True ($dbResultAfter[0] -eq 'ok') 'SQLite integrity failed after service restart.'
Assert-True ([int]$dbResultAfter[1] -ge $beforeDbCount) 'SQLite samples did not persist across service restart.'

$config = Get-Content -LiteralPath (Join-Path $DataDirectory 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$token = [string]$config.ingest_token
Assert-True ($token.Length -ge 43 -and $token.Length -le 128) 'HMI Push token must contain at least 32 random bytes and fit the application token limit.'
$environmentText = Get-Content -LiteralPath (Join-Path $DataDirectory 'service.env') -Raw -Encoding ASCII
foreach ($requiredSetting in @(
    'AUTOMATRIX_BIND=127.0.0.1',
    'AUTOMATRIX_PORT=18080',
    'AUTOMATRIX_HMI_INGEST_BIND=0.0.0.0',
    'AUTOMATRIX_HMI_INGEST_PORT=8081',
    'AUTOMATRIX_HMI_INGEST_ALLOWED_IPS=127.0.0.1,192.168.100.139',
    'AUTOMATRIX_HMI_VIEW_BIND=0.0.0.0',
    'AUTOMATRIX_HMI_VIEW_PORT=8082',
    'AUTOMATRIX_HMI_VIEW_ALLOWED_IPS=127.0.0.1,192.168.100.139',
    'AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS=http://192.168.100.139',
    'AUTOMATRIX_REQUIRE_CONFIG=1'
)) {
    Assert-True ($environmentText.Contains($requiredSetting)) ('Missing required service environment setting: ' + $requiredSetting)
}
Assert-True ($environmentText -notlike ('*' + $token + '*')) 'HMI Push token must not be stored in the service environment file.'
Assert-True (-not (Test-Path -LiteralPath (Join-Path $DataDirectory 'hmi-ingest-token.txt'))) 'Legacy duplicate HMI token file should be removed after migration.'
$logPath = Join-Path $DataDirectory 'Logs\service.log'
if (Test-Path -LiteralPath $logPath) {
    Assert-True (-not (Select-String -LiteralPath $logPath -SimpleMatch $token -Quiet)) 'HMI Push token was found in service logs.'
}

Write-Host 'Checking existing Simulator web and Modbus TCP listeners without modifying them...'
$simulator = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8080/' -TimeoutSec 8
Assert-True ([int]$simulator.StatusCode -ge 200 -and [int]$simulator.StatusCode -lt 400) 'Existing Simulator web UI on TCP 8080 is not responding.'
$modbus = New-Object System.Net.Sockets.TcpClient
try {
    $modbus.Connect('127.0.0.1', 502)
    Assert-True ($modbus.Connected) 'Existing Modbus TCP listener on port 502 is not accepting connections.'
}
finally {
    $modbus.Close()
}

Write-Host 'WINDOWS SERVICE / AUTO-START / RECOVERY: PASS'
Write-Host 'ADMIN LOOPBACK / HMI PUSH 8081 / WEBVIEW 8082: PASS'
Write-Host 'WEBVIEW GET / POST DENIAL / INGEST AUTH DENIAL: PASS'
Write-Host 'FIREWALL 8081 + 8082 SOURCE 192.168.100.139 ONLY: PASS'
Write-Host 'SQLITE QUICK_CHECK / SERVICE RESTART PERSISTENCE: PASS'
Write-Host 'SIMULATOR HTTP 8080 / MODBUS TCP 502 PRESERVED: PASS'
Write-Host 'Actual Haiwell panel WebView acceptance: must be confirmed on HMI 192.168.100.139.'
