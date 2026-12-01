'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { RtuFarm, normalizeSettings } = require('../src/simulator/rtu-farm');
const { simulatorDevices } = require('../src/simulator');
const { frame, validFrame } = require('../src/simulator/rtu-protocol');

class FakePort extends EventEmitter {
  static instances = [];
  static async list() { return [{ path: 'COM3' }]; }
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
}
function setup(profiles = { huawei: simulatorDevices.huawei, solis: simulatorDevices.solis }) {
  FakePort.instances = [];
  const store = new Map();
  const repository = { get: async key => store.get(key), save: async (key, data) => store.set(key, structuredClone(data)) };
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
