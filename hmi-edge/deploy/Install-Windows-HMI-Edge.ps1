#requires -Version 5.1
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$target = Join-Path (Split-Path -Parent $PSScriptRoot) 'windows\Install-HmiEdge.ps1'
if (-not (Test-Path -LiteralPath $target)) {
    throw 'The legacy standalone installer has been retired. Copy the complete hmi-edge package and run windows\Install-HmiEdge.ps1 from an elevated SSH session.'
}
Write-Warning 'This compatibility entry point now installs the native AutomatrixHmiEdge Windows service.'
& $target
