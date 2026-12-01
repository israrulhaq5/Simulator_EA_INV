'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { RtuFarm, normalizeSettings } = require('../src/simulator/rtu-farm');
const { simulatorDevices } = require('../src/simulator');
const { frame, validFrame } = require('../src/simulator/rtu-protocol');

class FakePort extends EventEmitter {
  static instances = [];
  static async list() {
    return [{
      path: 'COM3',
      manufacturer: 'FTDI',
      friendlyName: 'FT232R USB UART',
      serialNumber: 'SIM-USB-001',
      vendorId: '0403',
      productId: '6001',
      pnpId: 'USB\\VID_0403&PID_6001\\SIM-USB-001',
      locationId: 'Port_#0001.Hub_#0002',
    }];
  }
  constructor(options) {
    super();
    this.options = options;
    this.isOpen = false;
    this.writes = [];
    FakePort.instances.push(this);
  }
  open(cb) { this.isOpen = true; cb(); }
  close(cb) { this.isOpen = false; this.emit('close'); cb(); }
  write(bytes, cb) { this.writes.push(Buffer.from(bytes)); cb(); }
  drain(cb) { cb(); }
}
function setup(profiles = { huawei: simulatorDevices.huawei, solis: simulatorDevices.solis }) {
  FakePort.instances = [];
  const store = new Map();
  const repository = {
    get: async key => store.get(key),
    save: async (key, data) => store.set(key, structuredClone(data)),
    saveMany: async entries => {
      const next = new Map(store);
      for (const [key, data] of entries) next.set(key, structuredClone(data));
      store.clear();
      for (const [key, data] of next) store.set(key, data);
      return { acknowledged: true, matchedCount: entries.length };
    },
  };
  const farm = new RtuFarm({ profiles, repository, getSerial: () => FakePort });
  return { farm, store, repository };
}
const settings = (unitIds, path = 'COM3') => ({ path, baudRate: 9600, parity: 'even', stopBits: 1, unitIds });
test('RTU uses a single port for multiple profiles, routes IDs, and never starts TCP', async () => {
  const { farm, store } = setup();
  try {
    await farm.configure('huawei', settings([2, 32]));
    await farm.configure('solis', settings([3]));
    assert.deepEqual(farm.status('huawei').activeUnitIds, []);
    assert.deepEqual(farm.status('solis').activeUnitIds, []);
    assert.equal(FakePort.instances.length, 0);
    assert.equal(farm.status('huawei').enabled, false);
    await farm.start('huawei');
    await farm.start('solis');
    assert.deepEqual(farm.status('huawei').activeUnitIds, [2, 32]);
    assert.deepEqual(farm.status('solis').activeUnitIds, [3]);
    assert.equal(FakePort.instances.length, 1);
    const port = FakePort.instances[0];
    const request = frame(32, Buffer.from([3, 0x75, 0x30, 0, 2]));
    port.emit('data', request.subarray(0, 3));
    port.emit('data', request.subarray(3));
    assert.equal(port.writes.length, 1);
    assert.equal(port.writes[0][0], 32);
    assert.equal(port.writes[0][1], 3);
    assert.equal(validFrame(port.writes[0]), true);
    assert.equal(farm.status('huawei').communication.perUnitId['32'].successfulRequests, 1);
    port.emit('data', frame(55, request.subarray(1,-2)));
    assert.equal(port.writes.length, 1);
    assert.equal(simulatorDevices.huawei.getStatus().state, 'STOPPED');
    await farm.stop('huawei');
    assert.deepEqual(farm.status('huawei').activeUnitIds, []);
    assert.deepEqual(farm.status('huawei').settings.unitIds, [2, 32]);
    assert.equal(store.get('huawei').enabled, false);
    assert.equal(port.isOpen, true);
    await farm.stop('solis');
    assert.equal(port.isOpen, false);
  } finally { await farm.shutdown(); }
});
test('RTU validates independent bus settings and duplicate IDs before saving', async () => {
  const { farm, store } = setup();
  await farm.configure('huawei', settings([2]));
  await assert.rejects(farm.configure('solis', settings([2])), /Duplicate RTU Slave ID/);
  await assert.rejects(farm.configure('solis', { ...settings([3]), parity: 'odd' }), /share baud rate/);
  assert.equal(store.has('solis'), false);
  await farm.configure('solis', settings([2], 'COM4'));
  assert.equal(farm.status('solis').configured, true);
  assert.throws(() => normalizeSettings(settings([0])), /Slave IDs/);
  assert.throws(() => normalizeSettings(settings([2,2])), /Slave IDs/);
});
test('RTU restart restores enabled profiles only and reports missing adapter without impacting TCP', async () => {
  const { farm, store, repository } = setup();
  await farm.configure('huawei', settings([2]));
  await farm.configure('solis', settings([3]));
  await farm.start('huawei');
  await farm.shutdown();
  assert.equal(store.get('huawei').enabled, true);
  const restored = new RtuFarm({ profiles: farm.profiles, repository, getSerial: () => { throw new Error('Adapter missing'); } });
  await restored.restore();
  assert.equal(restored.status('huawei').state, 'ERROR');
  assert.equal(restored.status('huawei').enabled, true);
  assert.equal(restored.status('solis').state, 'STOPPED');
  assert.equal(restored.status('solis').enabled, false);
});

test('all 32 registered simulator profiles have independent RTU settings', async () => {
  const { farm } = setup(simulatorDevices);
  const keys = Object.keys(simulatorDevices);
  assert.equal(keys.length, 32);
  assert.deepEqual(Object.keys(farm.getStatus()).sort(), keys.sort());
  for (let index = 0; index < keys.length; index += 1) {
    await farm.configure(keys[index], settings([index + 1]));
    assert.equal(farm.status(keys[index]).configured, true);
    assert.equal(farm.status(keys[index]).settings.maxReadQuantity, 125);
  }
  assert.equal(FakePort.instances.length, 0, 'configuration does not open a serial port');
});

test('RTU configuration import updates a shared bus and preserves destination ON/OFF intent', async () => {
  const { farm, store } = setup();
  try {
    await farm.configure('huawei', settings([2, 32]));
    await farm.configure('solis', settings([3]));
    await farm.start('huawei');

    const imported = await farm.importConfiguration({
      huawei: { ...settings([10, 11], 'COM4'), baudRate: 19200, parity: 'none', stopBits: 2, maxReadQuantity: 64, desiredEnabled: false },
      solis: { ...settings([12], 'COM4'), baudRate: 19200, parity: 'none', stopBits: 2, maxReadQuantity: 125, desiredEnabled: true },
    });

    assert.equal(imported.huawei.state, 'RUNNING');
    assert.equal(imported.huawei.enabled, true);
    assert.deepEqual(imported.huawei.activeUnitIds, [10, 11]);
    assert.equal(imported.huawei.settings.path, 'COM4');
    assert.equal(imported.huawei.settings.baudRate, 19200);
    assert.equal(imported.huawei.settings.parity, 'none');
    assert.equal(imported.huawei.settings.stopBits, 2);
    assert.equal(imported.huawei.settings.maxReadQuantity, 64);
    assert.equal(imported.solis.state, 'STOPPED');
    assert.equal(imported.solis.enabled, false);
    assert.deepEqual(imported.solis.activeUnitIds, []);
    assert.deepEqual(imported.solis.settings.unitIds, [12]);
    assert.equal(store.get('huawei').enabled, true);
    assert.equal(store.get('solis').enabled, false);
    assert.equal(FakePort.instances.length, 2);
    assert.equal(FakePort.instances[0].isOpen, false);
    assert.equal(FakePort.instances[1].options.path, 'COM4');
    assert.equal(FakePort.instances[1].isOpen, true);
  } finally { await farm.shutdown(); }
});

test('RTU configuration import rejects duplicate IDs before changing saved or active state', async () => {
  const { farm, store } = setup();
  try {
    await farm.configure('huawei', settings([2]));
    await farm.configure('solis', settings([3]));
    await farm.start('huawei');
    await assert.rejects(farm.importConfiguration({
      huawei: settings([7]),
      solis: settings([7]),
    }), /Duplicate RTU Slave ID/);
    assert.equal(farm.status('huawei').state, 'RUNNING');
    assert.deepEqual(farm.status('huawei').activeUnitIds, [2]);
    assert.deepEqual(store.get('huawei').unitIds, [2]);
    assert.deepEqual(store.get('solis').unitIds, [3]);
  } finally { await farm.shutdown(); }
});

test('RTU configuration import rolls back runtime and memory when atomic persistence fails', async () => {
  const { farm, store, repository } = setup();
  try {
    await farm.configure('huawei', settings([2]));
    await farm.start('huawei');
    repository.saveMany = async () => { throw new Error('simulated SQLite write failure'); };
    await assert.rejects(
      farm.importConfiguration({ huawei: settings([7], 'COM4') }),
      /simulated SQLite write failure/,
    );
    assert.equal(farm.status('huawei').state, 'RUNNING');
    assert.deepEqual(farm.status('huawei').activeUnitIds, [2]);
    assert.equal(farm.status('huawei').settings.path, 'COM3');
    assert.deepEqual(store.get('huawei').unitIds, [2]);
    assert.equal(FakePort.instances.at(-1).options.path, 'COM3');
    assert.equal(FakePort.instances.at(-1).isOpen, true);
  } finally { await farm.shutdown(); }
});


test('serial port enumeration exposes adapter identity fields', async () => {
  const { farm } = setup();
  const ports = await farm.listPorts();
  assert.deepEqual(ports, [{
    path: 'COM3',
    manufacturer: 'FTDI',
    friendlyName: 'FT232R USB UART',
    serialNumber: 'SIM-USB-001',
    vendorId: '0403',
    productId: '6001',
    pnpId: 'USB\\VID_0403&PID_6001\\SIM-USB-001',
    locationId: 'Port_#0001.Hub_#0002',
  }]);
});

test('Solis FC04 and FC03 RTU reads return valid frames and increment wire counters', async () => {
  const { farm } = setup({ solis: simulatorDevices.solis });
  try {
    await farm.configure('solis', { ...settings([3]), parity: 'none' });
    await farm.start('solis');
    const port = FakePort.instances[0];

    // Solis input-register read plan starts at 2999 (FC04, quantity 3).
    const fc04 = frame(3, Buffer.from([4, 0x0B, 0xB7, 0, 3]));
    port.emit('data', fc04);
    assert.equal(port.writes.length, 1);
    assert.equal(validFrame(port.writes[0]), true);
    assert.equal(port.writes[0][0], 3);
    assert.equal(port.writes[0][1], 4);
    assert.equal(port.writes[0][2], 6);

    // The Solis active-power-limit holding register is exposed at 3051 (FC03).
    const fc03 = frame(3, Buffer.from([3, 0x0B, 0xEB, 0, 1]));
    port.emit('data', fc03);
    assert.equal(port.writes.length, 2);
    assert.equal(validFrame(port.writes[1]), true);
    assert.equal(port.writes[1][1], 3);

    const state = farm.status('solis');
    assert.equal(state.communication.totalRequests, 2);
    assert.equal(state.communication.successfulRequests, 2);
    assert.equal(state.communication.failedRequests, 0);
    assert.equal(state.communication.perUnitId['3'].readRequests, 2);
    assert.equal(state.busDiagnostics.rxBytes, fc04.length + fc03.length);
    assert.equal(state.busDiagnostics.framesReceived, 2);
    assert.equal(state.busDiagnostics.validFrames, 2);
    assert.equal(state.busDiagnostics.invalidCrc, 0);
    assert.equal(state.busDiagnostics.unknownSlaveIds, 0);
    assert.equal(state.busDiagnostics.responses, 2);
    assert.equal(state.busDiagnostics.exceptions, 0);
    assert.equal(state.busDiagnostics.portOpen, true);
    assert.equal(state.busDiagnostics.lastFrame.unitId, 3);
    assert.equal(state.busDiagnostics.lastFrame.functionCode, 3);
    assert.equal(state.busDiagnostics.lastFrame.address, 3051);
    assert.equal(state.busDiagnostics.lastFrame.quantity, 1);
    assert.equal(state.busDiagnostics.lastFrame.outcome, 'RESPONSE_SENT');

    await farm.stop('solis');
    assert.equal(farm.status('solis').busDiagnostics.portOpen, false);
    assert.equal(farm.status('solis').busDiagnostics.responses, 2);
  } finally { await farm.shutdown(); }
});

test('RTU wire diagnostics distinguish CRC failures from valid frames for unknown Slave IDs', async () => {
  const { farm } = setup({ solis: simulatorDevices.solis });
  try {
    await farm.configure('solis', { ...settings([3]), parity: 'none' });
    await farm.start('solis');
    const port = FakePort.instances[0];

    const invalid = Buffer.from(frame(3, Buffer.from([4, 0x0B, 0xB7, 0, 3])));
    invalid[invalid.length - 1] ^= 0xFF;
    port.emit('data', invalid);
    port.emit('data', frame(99, Buffer.from([4, 0x0B, 0xB7, 0, 3])));

    const state = farm.status('solis');
    assert.equal(state.busDiagnostics.framesReceived, 2);
    assert.equal(state.busDiagnostics.validFrames, 1);
    assert.equal(state.busDiagnostics.invalidFrames, 1);
    assert.equal(state.busDiagnostics.invalidCrc, 1);
    assert.equal(state.busDiagnostics.unknownSlaveIds, 1);
    assert.equal(state.busDiagnostics.responses, 0);
    assert.equal(state.communication.totalRequests, 0);
    assert.equal(port.writes.length, 0);
    assert.equal(state.busDiagnostics.lastFrame.unitId, 99);
    assert.equal(state.busDiagnostics.lastFrame.outcome, 'UNKNOWN_SLAVE_ID');
  } finally { await farm.shutdown(); }
});
