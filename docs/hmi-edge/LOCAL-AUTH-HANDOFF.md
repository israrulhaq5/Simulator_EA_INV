# HMI AIO — local authentication handoff and field acceptance

Date: 2026-12-02. This is an owner-local operation, not a deployment or token rotation.

## Verified source of the existing credential

The Windows installer sets DataRoot to C:\ProgramData\Automatrix\HMI-Edge\Data, writes the existing ingest_token to config.json and mirrors it in hmi-ingest-token.txt. The server authenticates X-API-Key against config.json ingest_token. The mirror is not authoritative if the two files differ.

On Windows .189, the authorized operator can run the following in a private elevated PowerShell session. It checks the two files and copies the matching existing credential to the local clipboard without printing it. It does not change config, database, listeners, services or firewall.

```powershell
$ErrorActionPreference = 'Stop'
$root = 'C:\ProgramData\Automatrix\HMI-Edge\Data'
$config = Get-Content -LiteralPath (Join-Path $root 'config.json') -Raw | ConvertFrom-Json
$token = [string]$config.ingest_token
$mirror = (Get-Content -LiteralPath (Join-Path $root 'hmi-ingest-token.txt') -Raw).Trim()
if ($config.mode -ne 'hmi_push') { throw 'Edge is not in HMI Push mode' }
if ($token.Length -lt 16 -or $token.Length -gt 128 -or $token -cne $mirror) { throw 'Token configuration needs owner-local review; no changes made' }
Set-Clipboard -Value $token
Remove-Variable token,mirror,config
Write-Host 'Existing matching token copied locally. No configuration changed.'
```

Use only on a trusted local desktop; disable clipboard sync/history first. Paste into the EDGE_API_TOKEN placeholder in the existing local Haiwell script, then clear clipboard (Set-Clipboard -Value ' '). Never paste into Git, chat, screenshots, logs or shared Drive artifacts. If the native project is synced/shared, do not save a plaintext production token there: first use an owner-controlled private local commissioning copy or a qualified secure credential facility. The deployed HTTP endpoint is plaintext LAN transport; do not expose it to untrusted networks.

## Field acceptance

- Existing local script has demonstrated native EDGE_TEST.TestValue reads of 65.76, 369.25 and 7452.55, JSON payload generation and HTTP 200 health. This is test-only evidence, not a production metric map.
- Do not repeat tokenless probes or inject synthetic measurements into the deployed historian.
- Confirm native compile and actual production tag names/types/units. Bind those tags only.
- With the scheduler disabled, temporarily authorize the two gates on the generic script (or EDGE_PUSH_ENABLED alone on the already installed local test harness, after replacing test mapping with real mapping). Trigger once manually. Restore disabled gates if any result is uncertain.
- Require accepted acknowledgement and matching new genuine sample in dashboard/history; capture sanitized timestamp, source, metric count and values. Never capture the token.
- Approve recurring push separately after field acceptance. If HTTP 401, stop; verify local credential without rotating it. No service restart is needed for this handoff.
- Host firewall enforcement and least privilege remain separate open gates. No native Historian work until Edge acceptance.

The installer source presently prints the token at the end of installation; this is an existing source-level exposure risk. Do not rerun the installer to retrieve credentials. Remove plaintext output in a future installer-only hardening change, with regression coverage and no deployment until approved.
