'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { existsSync } = require('node:fs');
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
      SIMULATOR_AUTO_START: 'false',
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
