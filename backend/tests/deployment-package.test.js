'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { existsSync, readFileSync } = require('node:fs');
const test = require('node:test');

const repositoryRoot = path.resolve(__dirname, '../..');
const backendRoot = path.join(repositoryRoot, 'backend');
const simulatorFarmVerifier = path.join(backendRoot, 'scripts', 'verify-simulator-farm.js');

const bashCheck = spawnSync('bash', ['--version'], { encoding: 'utf8' });
const hasBash = bashCheck.status === 0;

function runNode(source, extraEnvironment = {}) {
  return spawnSync(process.execPath, ['-e', source], {
    cwd: backendRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      ...extraEnvironment,
    },
  });
}

test('shared Modbus farm verifier has a portable, descriptive filename', () => {
  assert.equal(existsSync(simulatorFarmVerifier), true);
});

test('shared Modbus farm verifier has valid Node.js syntax', () => {
  const result = spawnSync(process.execPath, ['--check', simulatorFarmVerifier], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('portable Linux install and acceptance scripts pass bash syntax validation', { skip: !hasBash && 'bash is not installed on this host' }, () => {
  const scripts = [
    'deploy/linux/install.sh',
    'deploy/linux/acceptance.sh',
    'deploy/linux/backup.sh',
    'deploy/pi/install.sh',
    'deploy/pi/acceptance.sh',
  ];

  for (const relativePath of scripts) {
    const scriptPath = path.join(repositoryRoot, relativePath);
    const result = spawnSync('bash', ['-n', scriptPath], { encoding: 'utf8' });
    assert.equal(result.status, 0, relativePath + ': ' + (result.stderr || result.stdout));
  }
});

test('simulator TCP listener and bind address are configurable without changing the 32 Unit IDs', () => {
  const source = `
    const { config } = require('./src/config/environment');
    const { simulatorDevices } = require('./src/simulator');
    const devices = Object.values(simulatorDevices);
    process.stdout.write(JSON.stringify({
      port: config.simulator.tcpPort,
      bindAddress: config.simulator.bindAddress,
      count: devices.length,
      ports: [...new Set(devices.map((device) => device.getStatus().port))],
      hosts: [...new Set(devices.map((device) => device.getStatus().host))],
      unitIds: devices.map((device) => device.getStatus().unitId).sort((a, b) => a - b),
      unitIdSets: devices.map((device) => ({
        unitId: device.getStatus().unitId,
        unitIds: device.getStatus().unitIds,
      })),
    }));
  `;
  const result = runNode(source, {
    SIMULATOR_TCP_PORT: '1502',
    SIMULATOR_BIND_ADDRESS: '127.0.0.1',
  });

  assert.equal(result.status, 0, result.stderr);
  const value = JSON.parse(result.stdout);
  assert.equal(value.port, 1502);
  assert.equal(value.bindAddress, '127.0.0.1');
  assert.equal(value.count, 32);
  assert.deepEqual(value.ports, [1502]);
  assert.deepEqual(value.hosts, ['127.0.0.1']);
  assert.deepEqual(value.unitIds, [...Array.from({ length: 18 }, (_, index) => index + 1), 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34]);
  assert.equal(value.unitIdSets.length, 32);
  assert.ok(
    value.unitIdSets.every(({ unitId, unitIds }) =>
      Array.isArray(unitIds) && unitIds.length === 1 && unitIds[0] === unitId),
    'every profile starts with one editable primary Slave ID',
  );
});

test('invalid simulator TCP ports and bind addresses fail configuration validation', () => {
  const source = "require('./src/config/environment')";
  const badPort = runNode(source, { SIMULATOR_TCP_PORT: '65536' });
  assert.notEqual(badPort.status, 0);
  assert.match(badPort.stderr, /SIMULATOR_TCP_PORT/);

  const badAddress = runNode(source, { SIMULATOR_BIND_ADDRESS: 'not-an-ip-address' });
  assert.notEqual(badAddress.status, 0);
  assert.match(badAddress.stderr, /SIMULATOR_BIND_ADDRESS/);
});


const windowsUpgradeScript = path.join(repositoryRoot, 'deploy', 'windows', 'upgrade.ps1');
const windowsDeploymentReadme = path.join(repositoryRoot, 'deploy', 'windows', 'README.md');
const windowsRtuMasterTestScript = path.join(repositoryRoot, 'deploy', 'windows', 'test-rs485-link.ps1');

test('Windows upgrade safely captures native stdout and stderr under Windows PowerShell 5.1', () => {
  const source = readFileSync(windowsUpgradeScript, 'utf8');
  assert.ok(source.includes('function ConvertTo-WindowsCommandLineArgument'));
  assert.ok(source.includes('$startInfo.RedirectStandardOutput = $true'));
  assert.ok(source.includes('$startInfo.RedirectStandardError = $true'));
  assert.ok(source.includes('ReadToEndAsync()'));
  assert.ok(source.includes('$process.WaitForExit()'));
  assert.ok(source.includes('native stderr is not converted into terminating NativeCommandError'));
  assert.ok(source.includes("$NpmCli = Join-Path $Runtime 'node_modules\\npm\\bin\\npm-cli.js'"));
  assert.ok(source.includes("Invoke-Native -Executable $Node -Arguments @($NpmCli, 'ci'"));
  assert.ok(!source.includes('& $Executable @Arguments'));
  assert.ok(source.includes("Invoke-Native -Executable $Node -Arguments @($NpmCli, 'run', 'build') -Label 'Frontend production build'"));
  assert.ok(!source.includes("Invoke-Native -Executable $Npm"));
  assert.ok(!source.includes('$Npm, $ServiceEnv'));
  assert.ok(!source.includes("$Npm = Join-Path $Runtime 'npm.cmd'"));
});

test('Windows upgrade is pinned to the CI-verified immutable release', () => {
  assert.equal(existsSync(windowsUpgradeScript), true);
  const source = readFileSync(windowsUpgradeScript, 'utf8');
  assert.ok(source.includes("$ReleaseBranch = 'release/windows-simulator-20261202'"));
  assert.ok(source.includes("$PinnedCommit = '8e467e6d427cc39b52868e6bf299aea1ab45b3c3'"));
  assert.ok(source.includes('refs/heads/$ReleaseBranch'));
  assert.ok(source.includes('if ($TargetCommit -ne $PinnedCommit)'));
  assert.ok(source.includes('$actualCommit -ne $PinnedCommit'));
  assert.ok(source.includes('RELEASE_COMMIT'));
  assert.ok(!source.includes('$ExpectedCommit'));
  assert.ok(!source.includes('$Branch'));
});

test('Direct Windows COM4 RTU test performs CRC-valid FC03/FC04 reads without changing simulator state', () => {
  assert.equal(existsSync(windowsRtuMasterTestScript), true);
  const source = readFileSync(windowsRtuMasterTestScript, 'utf8');
  assert.ok(source.includes("http://127.0.0.1:3001"));
  assert.ok(source.includes("COM4"));
  assert.ok(source.includes("COM3"));
  assert.ok(source.includes("FunctionCode"));
  assert.ok(source.includes("foreach ($fc in @(4,3))"));
  assert.ok(source.includes("Get-ModbusCrc"));
  assert.ok(source.includes("Test-FrameCrc"));
  assert.ok(source.includes("$Port.RtsEnable"));
  assert.ok(source.includes("$Port.DtrEnable"));
  assert.ok(source.includes("AUTO_DIRECTION"));
  assert.ok(source.includes("RTS_ACTIVE_HIGH"));
  assert.ok(source.includes("RTS_ACTIVE_LOW"));
  assert.ok(source.includes("DTR_ACTIVE_HIGH"));
  assert.ok(source.includes("DTR_ACTIVE_LOW"));
  assert.ok(source.includes("RTS_DTR_ACTIVE_HIGH"));
  assert.ok(source.includes("DirectionMode = if ($good)"));
  assert.ok(source.includes("WriteCallSucceeded"));
  assert.ok(source.includes("TransmitQueueDrained"));
  assert.ok(!source.includes("System.Collections.Generic.List[object]"));
  assert.ok(source.includes("busDiagnostics"));
  assert.ok(source.includes("rxBytes"));
  assert.ok(source.includes("invalidCrc"));
  assert.ok(source.includes("unknownSlaveIds"));
  assert.ok(source.includes("responses"));
  assert.ok(source.includes("settingsChanged = $false"));
  assert.ok(source.includes("serviceRestarted = $false"));
  assert.ok(source.includes("databaseWritten = $false"));
  assert.ok(!source.includes("Stop-Service"));
  assert.ok(!source.includes("Start-Service"));
  assert.ok(!source.includes("Restart-Service"));
  assert.ok(!source.includes("-Method Post"));
  assert.ok(!source.includes("-Method Put"));
});

test('Windows upgrade protects the API, SQLite database, service, and rollback path', () => {
  const source = readFileSync(windowsUpgradeScript, 'utf8');
  assert.ok(source.includes('Backend HTTP API must bind only to 127.0.0.1'));
  assert.ok(source.includes('Expected backend API port 3001'));
  assert.ok(source.includes('Expected dashboard port 8080'));
  assert.ok(source.includes('Expected shared Modbus TCP port 502'));
  assert.ok(source.includes("$RequiredNodeVersion = 'v22.23.5'"));
  assert.ok(source.includes('Expected npm $RequiredNpmMajor or later'));
  assert.ok(source.includes('UI_BIND_ADDRESS'));
  assert.ok(source.includes('UI_BIND_ADDRESS'));
  assert.ok(source.includes("$TargetCommit -notmatch '^[0-9a-f]{40}$'"));
  assert.equal((source.match(/\$TargetCommit = Invoke-Native/g) || []).length, 1);
  assert.ok(source.includes('Assert-DeviceSnapshot'));
  assert.ok(source.includes('SIMULATOR_BIND_ADDRESS'));
  assert.ok(source.includes('CORS_ORIGINS'));
  assert.ok(source.includes('Get-LocalIPv4Addresses'));
  assert.ok(source.includes('Assert-EndpointBindings'));
  assert.ok(source.includes('Get-NetTCPConnection -State Listen -LocalPort $ApiPort'));
  assert.ok(source.includes('Get-NetTCPConnection -State Listen -LocalPort $UiPort'));
  assert.ok(source.includes('AutomatrixSimulator.exe'));
  assert.ok(source.includes('windows-host.js'));
  assert.ok(source.includes('deployment-result.json'));
  assert.ok(source.includes('OriginalEnvironment'));
  assert.ok(source.includes("SetEnvironmentVariable($name, $OriginalEnvironment[$name], 'Process')"));
  assert.ok(source.includes("externalLanClientVerification = 'PENDING'"));
  assert.ok(source.includes('SQLITE_PATH'));
  assert.ok(source.includes("'-wal'"));
  assert.ok(source.includes("'-shm'"));
  assert.ok(source.includes('app.rollback'));
  assert.ok(source.includes('Restore-DatabaseBackup'));
  assert.ok(source.includes('Wait-ForReady'));
  assert.ok(source.includes('Restart-Service'));
  assert.ok(source.includes('verify-simulator-farm.js'));
  assert.ok(source.includes('Get-SimulatorRtuPorts'));
  assert.ok(source.includes('serialPortEnumeration ='));
  assert.ok(source.includes('PRAGMA integrity_check'));
  assert.equal(existsSync(windowsDeploymentReadme), true);
});

test('Windows deployment documentation records the pinned release and LAN firewall gate', () => {
  const documentation = readFileSync(windowsDeploymentReadme, 'utf8');
  assert.ok(documentation.includes('4f1ba7c36c667aad931676672f619519bcb14947'));
  assert.ok(documentation.includes('USB-to-RS485 / Modbus RTU acceptance'));
  assert.ok(documentation.includes('192.168.100.0/24'));
  assert.ok(documentation.includes('127.0.0.1:3001'));
  assert.ok(documentation.toLowerCase().includes('all 32 profiles'));
});

const powershellAvailable = spawnSync(
  'pwsh',
  ['-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.ToString()'],
  { encoding: 'utf8' },
).status === 0;

test('Windows upgrade script passes the PowerShell AST parser when pwsh is available', {
  skip: !powershellAvailable && 'pwsh is not installed',
}, () => {
  const command = "$paths = @('deploy/windows/upgrade.ps1', 'deploy/windows/diagnose-rtu.ps1', 'deploy/windows/test-rs485-link.ps1'); foreach ($path in $paths) { $tokens = $null; $errors = $null; [System.Management.Automation.Language.Parser]::ParseFile($path, [ref]$tokens, [ref]$errors) | Out-Null; if ($errors.Count -gt 0) { $errors | ForEach-Object { Write-Error $_ }; exit 1 } }";
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], {
    cwd: repositoryRoot,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});
