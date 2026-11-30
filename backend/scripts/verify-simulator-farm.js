'use strict';

const assert = require('node:assert/strict');
const ModbusRTU = require('modbus-serial');
const { simulatorDevices } = require('../src/simulator');

const EXPECTED_KEYS = Object.freeze([
  'em500', 'huawei', 'solis', 'sungrow', 'sofar', 'growatt', 'deye', 'foxess',
  'goodwe', 'esinv', 'knox', 'cn310', 'wm15', 'djsf1352rn', 'goodwe-grid',
  'growattrtu', 'iskra-mc3x0x', 'sma-core1', 'solis-grid', 'klea-powys',
  'sices-mc200', 'janitza-umg96-s2', 'janitza-umg96-rm', 'janitza-umg96-rm-e',
  'janitza-umg96-pa', 'janitza-umg96-rm-pn', 'lovato-dmg210', 'lovato-dmed330',
  'chint-dtsu666', 'eastron-sdm630-modbus', 'eastron-sdm630mct', 'eastron-sdm630mct-tcp',
]);
const HOST_OVERRIDE = process.env.SIMULATOR_HOST;
const PORT = Number(process.env.SIMULATOR_TCP_PORT || 502);
const API = process.env.SIMULATOR_API || 'http://127.0.0.1:3001';
const WILDCARD_HOSTS = ['0.0.0.0', '::'];

function connectHostFor(status) {
  if (WILDCARD_HOSTS.includes(status.host)) return HOST_OVERRIDE || '127.0.0.1';
  return status.host;
}

function selectedUnitIds(key, status) {
  const ids = Array.isArray(status.unitIds) && status.unitIds.length > 0
    ? status.unitIds
    : [status.unitId];
  assert.ok(ids.length > 0, key + ' must have at least one selected Slave ID');
  assert.equal(new Set(ids).size, ids.length, key + ' selected IDs must be unique');
  assert.ok(ids.includes(status.unitId), key + ' primary EMS Slave ID must be selected');
  for (const unitId of ids) {
    assert.ok(Number.isInteger(unitId) && unitId >= 1 && unitId <= 247, key + ' valid Slave ID ' + unitId);
  }
  return ids;
}

async function main() {
  const response = await fetch(API + '/api/v1/simulator');
  assert.equal(response.status, 200, 'Simulator API must be ready');
  const payload = await response.json();
  assert.equal(payload.success, true);
  const live = payload.data.devices;
  assert.deepEqual(Object.keys(live).sort(), [...EXPECTED_KEYS].sort(), '32 device keys');
  assert.deepEqual(Object.keys(simulatorDevices).sort(), [...EXPECTED_KEYS].sort(), '32 source profiles');

  const entries = Object.entries(live);
  const sharedHost = entries[0][1].host;
  const activeEntries = [];
  for (let index = 0; index < entries.length; index += 1) {
    const [key, status] = entries[index];
    assert.equal(status.host, sharedHost, key + ' shared bind address');
    assert.equal(status.port, PORT, key + ' shared TCP port');
    const ids = selectedUnitIds(key, status);
    assert.equal(typeof status.configured, 'boolean', key + ' configured flag');
    assert.equal(typeof status.enabled, 'boolean', key + ' desired ON/OFF flag');
    assert.ok(!status.enabled || status.configured, key + ' cannot be enabled before configuration');
    const shouldRun = status.configured && status.enabled;
    assert.equal(status.state, shouldRun ? 'RUNNING' : 'STOPPED', key + ' runtime must match saved desired state');
    if (shouldRun) activeEntries.push([key, status]);
    for (const [otherKey, other] of entries.slice(index + 1)) {
      const overlap = ids.filter((unitId) => selectedUnitIds(otherKey, other).includes(unitId));
      assert.deepEqual(overlap, [], key + ' / ' + otherKey + ' duplicate Slave IDs');
    }
  }

  if (activeEntries.length === 0) {
    process.stdout.write('PASS 32 simulator profiles loaded; all remain OFF until explicitly configured and enabled. No Modbus listener expected.\n');
    return;
  }

  const client = new ModbusRTU();
  client.setTimeout(4000);
  try {
    await client.connectTCP(connectHostFor(activeEntries[0][1]), { port: PORT });
    let checkedIds = 0;
    for (const [key, status] of activeEntries) {
      const device = simulatorDevices[key];
      const register = device.profile.registers.find((entry) =>
        entry.enabled !== false && ['HOLDING_REGISTER', 'INPUT_REGISTER'].includes(entry.registerType));
      assert.ok(register, key + ' must expose a documented holding/input register');
      const quantity = Math.max(1, Math.min(Number(register.length) || 1, 125));
      for (const unitId of selectedUnitIds(key, status)) {
        client.setID(unitId);
        const result = register.registerType === 'INPUT_REGISTER'
          ? await client.readInputRegisters(register.address, quantity)
          : await client.readHoldingRegisters(register.address, quantity);
        assert.equal(result.data.length, quantity, key + ' live Modbus read on Slave ID ' + unitId);
        assert.ok(result.data.every((word) => Number.isInteger(word) && word >= 0 && word <= 65535), key + ' raw words');
        checkedIds += 1;
        process.stdout.write('PASS ' + key + ' Slave ID ' + unitId + ' endpoint ' +
          connectHostFor(status) + ':' + status.port + ' FC' +
          (register.registerType === 'INPUT_REGISTER' ? '04' : '03') +
          ' address ' + register.address + ' words ' + quantity + '\n');
      }
    }
    process.stdout.write('PASS ' + activeEntries.length + ' enabled devices; ' + checkedIds + ' active Slave IDs checked on shared TCP ' + PORT + '.\n');
  } finally {
    client.close(() => undefined);
  }
}

main().catch((error) => {
  process.stderr.write((error.stack || error.message) + '\n');
  process.exitCode = 1;
});
