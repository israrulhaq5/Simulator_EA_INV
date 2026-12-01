[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$InstallRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$DataRoot = "C:\ProgramData\Automatrix\HMI-Edge\Data"
$LogRoot = "C:\ProgramData\Automatrix\HMI-Edge\Logs"
$ActiveReleaseFile = Join-Path $InstallRoot "active-release.txt"
$PythonPathFile = Join-Path $InstallRoot "python-path.txt"

New-Item -ItemType Directory -Path $LogRoot -Force | Out-Null
$LogFile = Join-Path $LogRoot "hmi-edge.log"

function Write-EdgeLog([string]$Message) {
    $line = "[{0}] {1}" -f [DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"), $Message
    Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8
}

try {
    if (-not (Test-Path -LiteralPath $ActiveReleaseFile)) { throw "Active release pointer is missing." }
    if (-not (Test-Path -LiteralPath $PythonPathFile)) { throw "Python runtime path is missing." }

    $ReleaseId = (Get-Content -LiteralPath $ActiveReleaseFile -Raw).Trim()
    if ($ReleaseId -notmatch '^[0-9a-f]{40}$') { throw "Active release ID is invalid." }

    $ReleaseRoot = Join-Path (Join-Path $InstallRoot "releases") $ReleaseId
    $AppFile = Join-Path $ReleaseRoot "app.py"
    $PythonExe = (Get-Content -LiteralPath $PythonPathFile -Raw).Trim()

    if (-not (Test-Path -LiteralPath $AppFile)) { throw "Application file is missing: $AppFile" }
    if (-not (Test-Path -LiteralPath $PythonExe)) { throw "Python executable is missing: $PythonExe" }

    $env:AUTOMATRIX_DATA_DIR = $DataRoot
    $env:AUTOMATRIX_BIND = "127.0.0.1"
    $env:AUTOMATRIX_PORT = "18080"
    $env:AUTOMATRIX_HMI_INGEST_BIND = "0.0.0.0"
    $env:AUTOMATRIX_HMI_INGEST_PORT = "8081"
    $env:AUTOMATRIX_HMI_INGEST_ALLOWED_IPS = "127.0.0.1,192.168.100.139"
    $env:AUTOMATRIX_HMI_VIEW_BIND = "0.0.0.0"
    $env:AUTOMATRIX_HMI_VIEW_PORT = "8082"
    $env:AUTOMATRIX_HMI_VIEW_ALLOWED_IPS = "127.0.0.1,192.168.100.139"
    $env:AUTOMATRIX_HMI_VIEW_FRAME_ANCESTORS = "http://192.168.100.139"
    $env:PYTHONUNBUFFERED = "1"
    $env:PYTHONUTF8 = "1"

    $logItem = Get-Item -LiteralPath $LogFile -ErrorAction SilentlyContinue
    if ($logItem -and $logItem.Length -gt 10485760) {
        $oldLog = "$LogFile.1"
        Remove-Item -LiteralPath $oldLog -Force -ErrorAction SilentlyContinue
        Move-Item -LiteralPath $LogFile -Destination $oldLog -Force
    }

    Write-EdgeLog "Supervisor started. Release=$ReleaseId"
    while ($true) {
        try {
            Push-Location -LiteralPath $ReleaseRoot
            Write-EdgeLog "Starting Automatrix HMI Edge."
            & $PythonExe -u $AppFile 2>&1 | ForEach-Object {
                Add-Content -LiteralPath $LogFile -Value ("[{0}] {1}" -f [DateTime]::UtcNow.ToString("HH:mm:ss.fff"), [string]$_) -Encoding UTF8
            }
            $exitCode = $LASTEXITCODE
            Pop-Location
            Write-EdgeLog "Application exited with code $exitCode; restarting in 5 seconds."
        }
        catch {
            try { Pop-Location } catch {}
            Write-EdgeLog ("Supervisor error: " + $_.Exception.Message)
        }
        Start-Sleep -Seconds 5
    }
}
catch {
    try { Write-EdgeLog ("Fatal supervisor error: " + $_.Exception.Message) } catch {}
    exit 1
}
