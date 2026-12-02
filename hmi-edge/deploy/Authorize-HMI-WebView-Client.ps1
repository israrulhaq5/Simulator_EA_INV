[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$ClientIP,
    [string]$TaskName = "Automatrix HMI Edge"
)

$ErrorActionPreference = "Stop"
$ClientIP = $ClientIP.Trim()

try {
    $parsedIP = [System.Net.IPAddress]::Parse($ClientIP)
}
catch {
    throw "ClientIP must be a valid IPv4 address."
}

$octets = $parsedIP.GetAddressBytes()
if ($parsedIP.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork -or
    $octets.Length -ne 4 -or
    $octets[0] -ne 192 -or $octets[1] -ne 168 -or $octets[2] -ne 100 -or
    $octets[3] -lt 1 -or $octets[3] -gt 254) {
    throw "For safety, only a client IP inside 192.168.100.1-254 is accepted."
}
if ($ClientIP -in @("192.168.100.139", "192.168.100.189")) {
    throw "The HMI and HMI Edge host IPs are already reserved; provide the browser client IP."
}

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    if ([string]::IsNullOrWhiteSpace($PSCommandPath)) {
        throw "Run this saved script from an elevated PowerShell session."
    }
    $powerShellExe = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
    $argumentLine = '-NoProfile -ExecutionPolicy Bypass -File "' + $PSCommandPath + '" -ClientIP "' + $ClientIP + '" -TaskName "' + $TaskName + '"'
    Start-Process -FilePath $powerShellExe -ArgumentList $argumentLine -Verb RunAs -Wait
    exit
}

$installRoot = Join-Path $env:ProgramFiles "Automatrix\HMI Edge"
$startScript = Join-Path $installRoot "Start-Windows-HMI-Edge.ps1"
if (-not (Test-Path -LiteralPath $startScript -PathType Leaf)) {
    throw "Installed HMI Edge supervisor was not found: $startScript"
}
$null = Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop

$content = Get-Content -LiteralPath $startScript -Raw
$pattern = '(?m)^\s*\$env:AUTOMATRIX_HMI_VIEW_ALLOWED_IPS\s*=\s*"([^"]*)"\s*$'
$lineMatches = [regex]::Matches($content, $pattern)
if ($lineMatches.Count -ne 1) {
    throw "Expected exactly one WebView allowlist assignment in the installed supervisor; no changes were made."
}

$currentIPs = @(
    $lineMatches[0].Groups[1].Value.Split(",") |
        ForEach-Object { $_.Trim() } |
        Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
)
$allowedIPs = @($currentIPs + "127.0.0.1" + "192.168.100.139" + $ClientIP) |
    Select-Object -Unique
$replacementLine = '$env:AUTOMATRIX_HMI_VIEW_ALLOWED_IPS = "' + ($allowedIPs -join ",") + '"'
$evaluator = [System.Text.RegularExpressions.MatchEvaluator]{
    param($match)
    return $replacementLine
}
$updatedContent = [regex]::Replace($content, $pattern, $evaluator, 1)
if (-not $updatedContent.Contains($ClientIP)) {
    throw "The WebView allowlist update could not be verified; no changes were made."
}

$backupPath = $startScript + ".pre-browser-access-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".bak"
Copy-Item -LiteralPath $startScript -Destination $backupPath -ErrorAction Stop
$firewallRuleName = "Automatrix HMI Edge Read-only WebView 8082"
$firewallRule = Get-NetFirewallRule -DisplayName $firewallRuleName -ErrorAction SilentlyContinue |
    Select-Object -First 1
$firewallOriginalRemote = $null
$firewallChanged = $false
$firewallCreated = $false
$scriptChanged = $false

try {
    Set-Content -LiteralPath $startScript -Value $updatedContent -Encoding UTF8
    $scriptChanged = $true

    if ($firewallRule) {
        $portFilter = $firewallRule | Get-NetFirewallPortFilter
        $localPorts = @($portFilter.LocalPort | ForEach-Object { [string]$_ })
        if ($localPorts -notcontains "8082") {
            throw "The existing WebView firewall rule does not target TCP/8082; refusing to alter it."
        }

        $addressFilter = $firewallRule | Get-NetFirewallAddressFilter
        $firewallOriginalRemote = @($addressFilter.RemoteAddress)
        if ($firewallOriginalRemote -notcontains "Any" -and
            $firewallOriginalRemote -notcontains $ClientIP) {
            $newRemote = @($firewallOriginalRemote + $ClientIP) | Select-Object -Unique
            $addressFilter | Set-NetFirewallAddressFilter -RemoteAddress $newRemote
            $firewallChanged = $true
        }
    }
    else {
        New-NetFirewallRule -DisplayName $firewallRuleName -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8082 -RemoteAddress @("192.168.100.139", $ClientIP) -Profile Any | Out-Null
        $firewallCreated = $true
    }

    try { Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue } catch {}
    Start-ScheduledTask -TaskName $TaskName

    $ready = $false
    for ($attempt = 1; $attempt -le 15; $attempt++) {
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:8082/" -TimeoutSec 2
            if ($response.StatusCode -eq 200 -and $response.Content -match "<html") {
                $ready = $true
                break
            }
        }
        catch {}
        Start-Sleep -Seconds 1
    }
    if (-not $ready) {
        throw "HMI Edge did not return HTTP 200 on its local read-only WebView after restart."
    }

    Write-Host "HMI EDGE WEBVIEW ACCESS: PASS" -ForegroundColor Green
    Write-Host ("Authorized browser client: " + $ClientIP)
    Write-Host "Existing HMI client preserved: 192.168.100.139"
    Write-Host "Ingest allowlist and HMI API token were not changed."
    Write-Host "Windows Firewall profile was not enabled or changed."
    Write-Host ("Supervisor backup: " + $backupPath)
    Write-Host "Refresh: http://192.168.100.189:8082/"
}
catch {
    $failure = $_
    if ($firewallCreated) {
        Get-NetFirewallRule -DisplayName $firewallRuleName -ErrorAction SilentlyContinue |
            Remove-NetFirewallRule -ErrorAction SilentlyContinue
    }
    elseif ($firewallChanged -and $firewallOriginalRemote) {
        Get-NetFirewallRule -DisplayName $firewallRuleName -ErrorAction SilentlyContinue |
            Get-NetFirewallAddressFilter |
            Set-NetFirewallAddressFilter -RemoteAddress $firewallOriginalRemote
    }

    if ($scriptChanged -and (Test-Path -LiteralPath $backupPath)) {
        Copy-Item -LiteralPath $backupPath -Destination $startScript -Force
        try { Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue } catch {}
        try { Start-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue } catch {}
    }
    throw $failure
}
