#requires -Version 5.1
#requires -RunAsAdministrator
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$ServiceName = 'AutomatrixHmiEdge'
$InstallRoot = 'C:\ProgramData\Automatrix\HMI-Edge'
$BackupRoot = 'C:\ProgramData\Automatrix\HMI-Edge.__backup'

if (-not (Test-Path -LiteralPath $BackupRoot)) {
    throw 'No previous HMI Edge code backup is available.'
}
$backupItems = @(Get-ChildItem -LiteralPath $BackupRoot -Force)
if ($backupItems.Count -eq 0) {
    throw 'The backup directory is empty; this appears to be the first installation, so there is no previous code version to restore.'
}

Stop-Service -Name $ServiceName -Force
(Get-Service -Name $ServiceName).WaitForStatus('Stopped', [TimeSpan]::FromSeconds(30))
Get-ChildItem -LiteralPath $InstallRoot -Force | Where-Object { $_.Name -ne 'Data' } | ForEach-Object {
    Remove-Item -LiteralPath $_.FullName -Recurse -Force
}
foreach ($item in $backupItems) {
    Copy-Item -LiteralPath $item.FullName -Destination $InstallRoot -Recurse -Force
}
Start-Service -Name $ServiceName
(Get-Service -Name $ServiceName).WaitForStatus('Running', [TimeSpan]::FromSeconds(30))

$deadline = (Get-Date).AddSeconds(45)
do {
    try {
        $health = Invoke-RestMethod -UseBasicParsing -Uri 'http://127.0.0.1:18080/api/health' -TimeoutSec 2
        if ($health.ok -eq $true) {
            Write-Host 'HMI Edge code rollback: PASS'
            Write-Host ('Restored code from: ' + $BackupRoot)
            Write-Host 'Persistent Data directory and SQLite database were not replaced.'
            exit 0
        }
    }
    catch { Start-Sleep -Seconds 1 }
} while ((Get-Date) -lt $deadline)
throw 'Previous HMI Edge code was restored, but the health endpoint did not recover.'
