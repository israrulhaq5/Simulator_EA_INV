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

function hostsOverlap(left, right) {
  return left === right || WILDCARD_HOSTS.includes(left) || WILDCARD_HOSTS.includes(right);
}

function endpointsOverlap(left, right) {
  return left.port === right.port && hostsOverlap(left.host, right.host);
}

function connectHostFor(status) {
  if (WILDCARD_HOSTS.includes(status.host)) return HOST_OVERRIDE || '127.0.0.1';
  return status.host;
}

function selectedUnitIds(status) {
  const ids = Array.isArray(status.unitIds) && status.unitIds.length > 0
    ? status.unitIds
    : [status.unitId];
  assert.ok(ids.length > 0, status.key + ' must have at least one selected Slave ID');
  assert.equal(new Set(ids).size, ids.length, status.key + ' selected IDs must be unique');
  assert.ok(ids.includes(status.unitId), status.key + ' primary EMS Slave ID must be selected');
  for (const unitId of ids) {
    assert.ok(Number.isInteger(unitId) && unitId >= 1 && unitId <= 247, status.key + ' valid Slave ID ' + unitId);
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
  for (let index = 0; index < entries.length; index += 1) {
    const [key, status] = entries[index];
    assert.equal(status.state, 'RUNNING', key + ' runtime state');
    assert.equal(status.port, PORT, key + ' shared TCP port');
    const ids = selectedUnitIds(status);
    for (const [otherKey, other] of entries.slice(index + 1)) {
      if (!endpointsOverlap(status, other)) continue;
      const overlap = ids.filter((unitId) => selectedUnitIds(other).includes(unitId));
      assert.deepEqual(overlap, [], key + ' / ' + otherKey + ' duplicate Slave IDs');
    }
  }

  const clients = new Map();
  const clientFor = async (status) => {
    const host = connectHostFor(status);
    const endpoint = host + ':' + status.port;
    if (!clients.has(endpoint)) {
      const client = new ModbusRTU();
      client.setTimeout(4000);
      await client.connectTCP(host, { port: status.port });
      clients.set(endpoint, client);
    }
    return clients.get(endpoint);
  };

  let checkedIds = 0;
  try {
    for (const key of EXPECTED_KEYS) {
      const status = live[key];
      const device = simulatorDevices[key];
      const register = device.profile.registers.find((entry) =>
        entry.enabled !== false && ['HOLDING_REGISTER', 'INPUT_REGISTER'].includes(entry.registerType));
      assert.ok(register, key + ' must expose a documented holding/input register');
      const quantity = Math.max(1, Math.min(Number(register.length) || 1, 125));
      const client = await clientFor(status);
      for (const unitId of selectedUnitIds(status)) {
        client.setID(unitId);
        const result = register.registerType === 'INPUT_REGISTER'
          ? await client.readInputRegisters(register.address, quantity)
          : await client.readHoldingRegisters(register.address, quantity);
        assert.equal(result.data.length, quantity, key + ' live Modbus read on Slave ID ' + unitId);
        assert.ok(result.data.every((word) => Number.isInteger(word) && word >= 0 && word <= 65535), key + ' raw words');
        checkedIds += 1;
        process.stdout.write('PASS ' + key + ' Slave ID ' + unitId +
          ' endpoint ' + connectHostFor(status) + ':' + status.port + ' FC' +
          (register.registerType === 'INPUT_REGISTER' ? '04' : '03') +
          ' address ' + register.address + ' words ' + quantity + '\n');
      }
    }
  } finally {
    await Promise.all([...clients.values()].map((client) =>
      client.isOpen ? new Promise((resolve) => client.close(resolve)) : Promise.resolve(),
    ));
  }
  process.stdout.write('PASS: all 32 simulator profiles served on ' + checkedIds +
    ' selected Slave ID(s) over shared TCP port ' + PORT + '\n');
}

main().catch((error) => {
  process.stderr.write('FAIL simulator farm acceptance: ' + (error.stack || error.message) + '\n');
  process.exitCode = 1;
});
