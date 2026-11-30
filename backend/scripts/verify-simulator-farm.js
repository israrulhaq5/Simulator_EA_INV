'use strict';

const assert = require('node:assert/strict');
const ModbusRTU = require('modbus-serial');
const { simulatorDevices } = require('../src/simulator');

const EXPECTED = Object.freeze({
  em500: 1, huawei: 2, solis: 3, sungrow: 4, sofar: 5, growatt: 6,
  deye: 7, foxess: 8, goodwe: 9, esinv: 10, knox: 11, cn310: 12,
  wm15: 13, djsf1352rn: 14, 'goodwe-grid': 15, growattrtu: 16,
  'iskra-mc3x0x': 17, 'sma-core1': 18, 'solis-grid': 22, 'klea-powys': 21, 'sices-mc200': 23, 'janitza-umg96-s2': 24, 'janitza-umg96-rm': 25, 'janitza-umg96-rm-e': 26, 'janitza-umg96-pa': 27, 'janitza-umg96-rm-pn': 28, 'lovato-dmg210': 29, 'lovato-dmed330': 30, 'chint-dtsu666': 31, 'eastron-sdm630-modbus': 32, 'eastron-sdm630mct': 33, 'eastron-sdm630mct-tcp': 34,
});
const HOST_OVERRIDE = process.env.SIMULATOR_HOST;
const API = process.env.SIMULATOR_API || 'http://127.0.0.1:3001';
const WILDCARD_HOSTS = ['0.0.0.0', '::'];

function hostsOverlap(left, right) {
  return left === right || WILDCARD_HOSTS.includes(left) || WILDCARD_HOSTS.includes(right);
}

function endpointsOverlap(left, right) {
  return left.port === right.port && hostsOverlap(left.host, right.host);
}

function connectHostFor(status) {
  if (HOST_OVERRIDE) return HOST_OVERRIDE;
  return WILDCARD_HOSTS.includes(status.host) ? '127.0.0.1' : status.host;
}

async function main() {
  const response = await fetch(API + '/api/v1/simulator');
  assert.equal(response.status, 200, 'Simulator API must be ready');
  const payload = await response.json();
  assert.equal(payload.success, true);
  const live = payload.data.devices;
  assert.deepEqual(Object.keys(live).sort(), Object.keys(EXPECTED).sort(), '32 device keys');
  assert.deepEqual(Object.keys(simulatorDevices).sort(), Object.keys(EXPECTED).sort(), '32 source profiles');

  const entries = Object.entries(live);
  for (let index = 0; index < entries.length; index += 1) {
    const [key, status] = entries[index];
    assert.equal(status.state, 'RUNNING', key + ' runtime state');
    for (const [otherKey, other] of entries.slice(index + 1)) {
      if (!endpointsOverlap(status, other)) continue;
      assert.equal(
        status.respondOnAnyUnitId === true || other.respondOnAnyUnitId === true,
        false,
        key + ' / ' + otherKey + ' must not share an endpoint with an Any Slave ID responder',
      );
      assert.notEqual(status.unitId, other.unitId, key + ' / ' + otherKey + ' duplicate Unit ID');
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

  try {
    for (const [key, unitId] of Object.entries(EXPECTED)) {
      const status = live[key];
      const device = simulatorDevices[key];
      assert.equal(status.unitId, unitId, key + ' preferred Unit ID');
      const register = device.profile.registers.find((entry) => entry.enabled !== false);
      assert.ok(register, key + ' must expose a documented register');
      const quantity = Math.max(1, Math.min(Number(register.length) || 1, 125));
      const client = await clientFor(status);
      const requestUnitId = status.respondOnAnyUnitId === true ? 247 : status.unitId;
      client.setID(requestUnitId);
      const result = register.registerType === 'INPUT_REGISTER'
        ? await client.readInputRegisters(register.address, quantity)
        : await client.readHoldingRegisters(register.address, quantity);
      assert.equal(result.data.length, quantity, key + ' live Modbus read');
      assert.ok(result.data.every((word) => Number.isInteger(word) && word >= 0 && word <= 65535), key + ' raw words');
      process.stdout.write('PASS ' + key + ' request Unit ID ' + requestUnitId +
        (status.respondOnAnyUnitId === true ? ' (Any Slave ID)' : '') +
        ' endpoint ' + connectHostFor(status) + ':' + status.port + ' FC' +
        (register.registerType === 'INPUT_REGISTER' ? '04' : '03') +
        ' address ' + register.address + ' words ' + quantity + '\n');
    }
  } finally {
    await Promise.all([...clients.values()].map((client) =>
      client.isOpen ? new Promise((resolve) => client.close(resolve)) : Promise.resolve(),
    ));
  }
  const endpoints = new Set(entries.map(([, status]) => connectHostFor(status) + ':' + status.port));
  process.stdout.write('PASS: all 32 simulator profiles served across ' + endpoints.size + ' Modbus TCP endpoint(s)\n');
}

main().catch((error) => {
  process.stderr.write('FAIL simulator farm acceptance: ' + (error.stack || error.message) + '\n');
  process.exitCode = 1;
});
