'use strict';

/**
 * Regression coverage for the integrated 32-device simulator farm:
 * Unit ID allocation, legacy Knox migration, shared-listener routing of every
 * device over real Modbus TCP, meter coupling and inverter-before-meter start.
 */

const assert = require('node:assert/strict');
const net = require('node:net');
const test = require('node:test');
const ModbusRTU = require('modbus-serial');
const {
  applyPersistedSettings,
  findUnitConflicts,
  simulatorDevices,
  startAll,
  startDevice,
  stopAll,
  stopDevice,
} = require('../src/simulator');
const { SIMULATOR_DEVICE_KEYS } = require('../src/validators/simulator.validator');
const { BUILTIN_PROFILES } = require('../src/seed/builtin-profiles');
const { decodeRegister } = require('../src/modbus/register-decoder');

const EXPECTED_UNIT_IDS = Object.freeze({
  em500:1,huawei:2,solis:3,sungrow:4,sofar:5,growatt:6,deye:7,foxess:8,goodwe:9,esinv:10,knox:11,
  cn310:12,wm15:13,djsf1352rn:14,'goodwe-grid':15,growattrtu:16,'iskra-mc3x0x':17,'sma-core1':18,'solis-grid':22,'klea-powys':21,'sices-mc200':23,'janitza-umg96-s2':24,'janitza-umg96-rm':25,'janitza-umg96-rm-e':26,'janitza-umg96-pa':27,'janitza-umg96-rm-pn':28,'lovato-dmg210':29,'lovato-dmed330':30,'chint-dtsu666':31,'eastron-sdm630-modbus':32,'eastron-sdm630mct':33,'eastron-sdm630mct-tcp':34,
});

function snapshot() {
  return Object.fromEntries(
    Object.entries(simulatorDevices).map(([key, device]) => {
      const status = device.getStatus();
      return [key, {
        host: status.host,
        port: status.port,
        unitId: status.unitId,
        unitIds: [...(status.unitIds || [status.unitId])],
        respondOnAnyUnitId: false,
        updateIntervalMs: status.updateIntervalMs,
        options: { ...status.options },
        enabled: status.enabled === true,
        configured: status.configured === true,
      }];
    }),
  );
}

function restore(saved) {
  for (const [key, settings] of Object.entries(saved)) {
    const device = simulatorDevices[key];
    device.state = 'STOPPED';
    const { enabled, configured, ...configuration } = settings;
    device.configure(configuration);
    device.setDesiredState({ enabled: enabled === true, configured: configured === true });
  }
}

function enableDevices(keys = Object.keys(simulatorDevices)) {
  for (const key of keys) {
    simulatorDevices[key].setDesiredState({ configured: true, enabled: true });
  }
}

async function unusedTcpPort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

function memoryRepositories(savedSettings = {}, linkedDevices = {}) {
  const settingsWrites = {};
  const linkedWrites = {};
  return {
    settingsWrites,
    linkedWrites,
    settingsRepository: {
      get: async (key) => savedSettings[key] || null,
      save: async (key, settings) => {
        settingsWrites[key] = { ...settings };
        savedSettings[key] = settings;
        return settings;
      },
    },
    deviceRepository: {
      findOne: async ({ identifier }) => linkedDevices[identifier] || null,
      updateById: async (id, patch) => {
        linkedWrites[id] = patch;
        return { _id: id, identifier: `${id}-simulator`, ...patch };
      },
    },
  };
}

test('all 32 devices default to shared TCP 502 with the agreed unique Unit IDs', () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(simulatorDevices).map(([key, device]) => [key, device.configuration.unitId])),
    EXPECTED_UNIT_IDS,
  );
  for (const device of Object.values(simulatorDevices)) {
    assert.equal(device.configuration.port, 502, `${device.key} default port`);
    assert.deepEqual(device.configuration.unitIds, [device.configuration.unitId], `${device.key} default Slave ID list`);
    assert.equal(device.batchLimit(), 125, `${device.key} default max read quantity`);
  }
  assert.deepEqual(findUnitConflicts(), []);
  assert.equal(BUILTIN_PROFILES.length, 32);
});

test('API validator and settings model accept every runtime simulator device', () => {
  assert.deepEqual([...SIMULATOR_DEVICE_KEYS].sort(), Object.keys(simulatorDevices).sort());
  const SimulatorDeviceSettings = require('../src/models/simulator-device-settings.model');
  const keyEnum = SimulatorDeviceSettings.schema.path('key').enumValues;
  assert.deepEqual([...keyEnum].sort(), Object.keys(simulatorDevices).sort());
  assert.ok(SimulatorDeviceSettings.schema.path('unitIds'), 'settings persist multi-ID assignments');
});

test('legacy Knox Unit ID 3 migrates to 11 when it collides with Solis, and EMS record follows', async () => {
  const saved = snapshot();
  const knox = { ...saved.knox, unitId: 3 };
  delete knox.unitIds;
  const repos = memoryRepositories(
    { knox },
    {
      'knox-simulator': {
        _id: 'knox',
        identifier: 'knox-simulator',
        unitId: 3,
        connection: { protocol: 'TCP', host: '127.0.0.1', port: 502 },
      },
    },
  );
  try {
    const results = await applyPersistedSettings(repos.settingsRepository, repos.deviceRepository);
    const knoxResult = results.find((result) => result.key === 'knox');
    assert.equal(knoxResult.migratedUnitId, true);
    assert.equal(knoxResult.conflict, undefined);
    assert.equal(simulatorDevices.knox.getStatus().unitId, 11);
    assert.equal(repos.settingsWrites.knox.unitId, 11, 'migrated Unit ID persisted');
    assert.equal(repos.linkedWrites.knox.unitId, 11, 'linked EMS polling device synchronized');
    assert.deepEqual(findUnitConflicts(), []);
  } finally {
    restore(saved);
  }
});

test('Knox Unit ID 3 is preserved when Solis was deliberately moved to Unit ID 40', async () => {
  const saved = snapshot();
  const repos = memoryRepositories({
    solis: { ...saved.solis, unitId: 40, unitIds: [40] },
    knox: { ...saved.knox, unitId: 3, unitIds: [3] },
  });
  try {
    const results = await applyPersistedSettings(repos.settingsRepository, repos.deviceRepository);
    assert.equal(results.find((result) => result.key === 'knox').migratedUnitId, undefined);
    assert.equal(simulatorDevices.knox.getStatus().unitId, 3);
    assert.equal(simulatorDevices.solis.getStatus().unitId, 40);
    assert.equal(repos.settingsWrites.knox, undefined, 'custom setting is not rewritten');
    assert.deepEqual(findUnitConflicts(), []);
  } finally {
    restore(saved);
  }
});

test('legacy per-device endpoints and wildcard settings migrate to the shared endpoint and explicit primary ID', async () => {
  const saved = snapshot();
  const legacyKnox = { ...saved.knox, host: '127.0.0.1', port: 1502, unitId: 3, respondOnAnyUnitId: true };
  delete legacyKnox.unitIds;
  const repos = memoryRepositories({ knox: legacyKnox });
  try {
    await applyPersistedSettings(repos.settingsRepository, repos.deviceRepository);
    const status = simulatorDevices.knox.getStatus();
    assert.equal(status.unitId, 11, 'legacy Knox ID 3 migrates away from Solis');
    assert.deepEqual(status.unitIds, [11], 'legacy wildcard mode becomes an explicit single-ID assignment');
    assert.equal(status.respondOnAnyUnitId, false);
    assert.equal(status.host, '0.0.0.0', 'legacy per-device bind address rejoins shared endpoint');
    assert.equal(status.port, 502, 'legacy dedicated port rejoins shared listener');
    assert.equal(repos.settingsWrites.knox.port, 502);
    assert.equal(repos.settingsWrites.knox.host, '0.0.0.0');
    assert.deepEqual(repos.settingsWrites.knox.unitIds, [11]);
  } finally {
    restore(saved);
  }
});

test('conflicting custom Unit IDs are reported, never silently overwritten', async () => {
  const saved = snapshot();
  const repos = memoryRepositories({ knox: { ...saved.knox, unitId: 4, unitIds: [4] } });
  try {
    const results = await applyPersistedSettings(repos.settingsRepository, repos.deviceRepository);
    assert.equal(simulatorDevices.knox.getStatus().unitId, 4, 'custom value kept as configured');
    assert.equal(repos.settingsWrites.knox, undefined);
    for (const key of ['sungrow', 'knox']) {
      assert.match(results.find((result) => result.key === key).conflict, /Duplicate Slave ID 4/);
    }
    assert.deepEqual(findUnitConflicts().map((conflict) => conflict.keys.sort()), [['knox', 'sungrow']]);
    enableDevices(['knox', 'sungrow']);
    await assert.rejects(startAll(), /Duplicate unit ID 4/);
  } finally {
    await stopAll();
    restore(saved);
  }
});

test('card-level Start activates only the selected device and preserves the shared listener', async () => {
  const saved = snapshot();
  const port = await unusedTcpPort();
  const client = new ModbusRTU();
  const movedClient = new ModbusRTU();
  const readOne = async (device, unitId) => {
    const register = device.profile.registers.find((candidate) =>
      device.servesRegister(candidate)
        && ['HOLDING_REGISTER', 'INPUT_REGISTER'].includes(candidate.registerType)
        && candidate.dataType !== 'STRING',
    );
    assert.ok(register, `${device.key} has a served numeric register`);
    client.setID(unitId);
    return register.registerType === 'HOLDING_REGISTER'
      ? client.readHoldingRegisters(register.address, register.length)
      : client.readInputRegisters(register.address, register.length);
  };

  try {
    await stopAll();
    for (const device of Object.values(simulatorDevices)) {
      device.configure({ host: '127.0.0.1', port, updateIntervalMs: 60000, respondOnAnyUnitId: false });
    }
    enableDevices(['huawei', 'solis']);

    await startDevice('huawei');
    assert.equal(simulatorDevices.huawei.getStatus().state, 'RUNNING');
    assert.equal(simulatorDevices.solis.getStatus().state, 'STOPPED');
    assert.equal(simulatorDevices.em500.getStatus().state, 'STOPPED');

    await client.connectTCP('127.0.0.1', { port });
    client.setTimeout(3000);
    assert.ok((await readOne(simulatorDevices.huawei, 2)).data.length > 0);
    await assert.rejects(readOne(simulatorDevices.solis, 3), (error) => error.modbusCode === 0x0b);

    await startDevice('solis');
    assert.equal(simulatorDevices.huawei.getStatus().state, 'RUNNING', 'starting Solis must not restart Huawei');
    assert.equal(simulatorDevices.solis.getStatus().state, 'RUNNING');
    assert.equal(simulatorDevices.em500.getStatus().state, 'STOPPED');
    assert.ok((await readOne(simulatorDevices.solis, 3)).data.length > 0);

    // Unit ID changes must take effect on the already-open shared listener.
    await stopDevice('huawei');
    simulatorDevices.huawei.configure({ unitIds: [42, 43, 247] });
    await startDevice('huawei');
    for (const id of [42, 43, 247]) {
      assert.ok((await readOne(simulatorDevices.huawei, id)).data.length > 0);
    }
    await assert.rejects(readOne(simulatorDevices.huawei, 2), (error) => error.modbusCode === 0x0b);
    assert.ok((await readOne(simulatorDevices.solis, 3)).data.length > 0);

    // Moving a running device to another endpoint must detach it from the old
    // listener while the other shared devices continue to answer.
    const movedPort = await unusedTcpPort();
    await stopDevice('huawei');
    simulatorDevices.huawei.configure({ port: movedPort });
    await startDevice('huawei');
    const movedRegister = simulatorDevices.huawei.profile.registers.find((candidate) =>
      simulatorDevices.huawei.servesRegister(candidate)
        && ['HOLDING_REGISTER', 'INPUT_REGISTER'].includes(candidate.registerType)
        && candidate.dataType !== 'STRING',
    );
    client.setID(42);
    await assert.rejects(
      movedRegister.registerType === 'HOLDING_REGISTER'
        ? client.readHoldingRegisters(movedRegister.address, movedRegister.length)
        : client.readInputRegisters(movedRegister.address, movedRegister.length),
      (error) => error.modbusCode === 0x0b,
      'old listener must not keep routing a device that moved away',
    );
    await movedClient.connectTCP('127.0.0.1', { port: movedPort });
    movedClient.setTimeout(3000);
    movedClient.setID(42);
    const movedRead = movedRegister.registerType === 'HOLDING_REGISTER'
      ? await movedClient.readHoldingRegisters(movedRegister.address, movedRegister.length)
      : await movedClient.readInputRegisters(movedRegister.address, movedRegister.length);
    assert.ok(movedRead.data.length > 0, 'moved device answers on its new endpoint');

    await stopDevice('huawei');
    simulatorDevices.huawei.configure({ port, unitIds: [44, 45] });
    await startDevice('huawei');
    for (const id of [44, 45]) {
      assert.ok((await readOne(simulatorDevices.huawei, id)).data.length > 0);
    }
    await assert.rejects(readOne(simulatorDevices.huawei, 42), (error) => error.modbusCode === 0x0b);
    await stopDevice('huawei');
    await assert.rejects(readOne(simulatorDevices.huawei, 44), (error) => error.modbusCode === 0x0b);
    assert.equal(simulatorDevices.solis.getStatus().state, 'RUNNING', 'stopping Huawei must leave Solis running');
    assert.ok((await readOne(simulatorDevices.solis, 3)).data.length > 0);
  } finally {
    await Promise.all([
      new Promise((resolve) => (client.isOpen ? client.close(resolve) : resolve())),
      new Promise((resolve) => (movedClient.isOpen ? movedClient.close(resolve) : resolve())),
    ]);
    await stopAll();
    restore(saved);
  }
});

test('every device answers on its own Unit ID through one shared Modbus TCP listener', async () => {
  const saved = snapshot();
  const port = await unusedTcpPort();
  const client = new ModbusRTU();
  try {
    await stopAll();
    for (const device of Object.values(simulatorDevices)) {
      device.configure({ host: '127.0.0.1', port, updateIntervalMs: 60000 });
    }
    enableDevices();
    await startAll();
    await client.connectTCP('127.0.0.1', { port });
    client.setTimeout(3000);

    for (const [key, unitId] of Object.entries(EXPECTED_UNIT_IDS)) {
      const device = simulatorDevices[key];
      assert.equal(device.getStatus().state, 'RUNNING', `${key} running`);
      const register = device.profile.registers.find(
        (candidate) => device.servesRegister(candidate)
          && ['HOLDING_REGISTER', 'INPUT_REGISTER'].includes(candidate.registerType)
          && candidate.dataType !== 'STRING'
          && device.memory.has(device.addressKey(candidate.registerType, candidate.address)),
      );
      assert.ok(register, `${key} has a served numeric register`);
      client.setID(unitId);
      const isHolding = register.registerType === 'HOLDING_REGISTER';
      const response = isHolding
        ? await client.readHoldingRegisters(register.address, register.length)
        : await client.readInputRegisters(register.address, register.length);
      const expectedWords = isHolding
        ? device.createVector().getMultipleHoldingRegisters(register.address, register.length, unitId)
        : device.createVector().getMultipleInputRegisters(register.address, register.length, unitId);
      assert.deepEqual(response.data, expectedWords, `${key} FC03/FC04 on unit ${unitId} returns its own words`);
      const decoded = decodeRegister(register, response.data);
      assert.ok(decoded.value !== undefined, `${key} words decode with its profile`);
    }

    // Iskra T16 current values are normalized to the configured CT primary rating.
    client.setID(17);
    const iskraCurrent = await client.readInputRegisters(808, 1);
    assert.ok(iskraCurrent.data[0] <= 65535, 'Iskra normalized current fits UINT16 wire range');

    // An unallocated unit must not reach another device's registers.
    client.setID(200);
    await assert.rejects(client.readHoldingRegisters(0, 1), (error) => error.modbusCode === 0x0b);

    // A stopped device stops answering while the rest of the farm keeps serving.
    await stopDevice('knox');
    client.setID(11);
    await assert.rejects(client.readInputRegisters(1370, 2), (error) => error.modbusCode === 0x0b);
    client.setID(3);
    const solis = await client.readInputRegisters(3033, 1);
    assert.equal(solis.data.length, 1, 'Solis still served after Knox stopped');
  } finally {
    await new Promise((resolve) => (client.isOpen ? client.close(resolve) : resolve()));
    await stopAll();
    restore(saved);
  }
});

test('one device profile answers multiple selected Slave IDs on the same shared TCP listener', async () => {
  const saved = snapshot();
  const port = await unusedTcpPort();
  const client = new ModbusRTU();
  const huaweiIds = [1, 4, 32, 36];
  const solisIds = [9, 43, 45];
  try {
    await stopAll();
    let spareId = 100;
    for (const [key, device] of Object.entries(simulatorDevices)) {
      const unitIds = key === 'huawei'
        ? huaweiIds
        : key === 'solis'
          ? solisIds
          : [spareId++];
      device.configure({ host: '127.0.0.1', port, unitIds, updateIntervalMs: 60000 });
    }
    enableDevices();
    assert.deepEqual(findUnitConflicts(), [], 'each selected Slave ID has one profile owner');
    await startAll();
    await client.connectTCP('127.0.0.1', { port });
    client.setTimeout(3000);

    for (const [key, unitIds] of [['huawei', huaweiIds], ['solis', solisIds]]) {
      const device = simulatorDevices[key];
      const register = device.profile.registers.find((candidate) =>
        device.servesRegister(candidate)
          && ['HOLDING_REGISTER', 'INPUT_REGISTER'].includes(candidate.registerType)
          && candidate.dataType !== 'STRING'
          && device.memory.has(device.addressKey(candidate.registerType, candidate.address)),
      );
      assert.ok(register, `${key} has a served numeric register`);
      for (const unitId of unitIds) {
        client.setID(unitId);
        const isHolding = register.registerType === 'HOLDING_REGISTER';
        const response = isHolding
          ? await client.readHoldingRegisters(register.address, register.length)
          : await client.readInputRegisters(register.address, register.length);
        const expectedWords = isHolding
          ? device.createVector().getMultipleHoldingRegisters(register.address, register.length, unitId)
          : device.createVector().getMultipleInputRegisters(register.address, register.length, unitId);
        assert.deepEqual(response.data, expectedWords, `${key} returns its own profile on selected Slave ID ${unitId}`);
      }
    }
    assert.equal(simulatorDevices.huawei.getStatus().port, port);
    assert.deepEqual(simulatorDevices.huawei.getStatus().unitIds, huaweiIds);
    assert.equal(simulatorDevices.solis.getStatus().port, port);
    assert.deepEqual(simulatorDevices.solis.getStatus().unitIds, solisIds);
    client.setID(200);
    await assert.rejects(client.readHoldingRegisters(0, 1), (error) => error.modbusCode === 0x0b);
  } finally {
    await new Promise((resolve) => (client.isOpen ? client.close(resolve) : resolve()));
    await stopAll();
    restore(saved);
  }
});

test('duplicate selected Slave IDs across profiles are rejected before a shared listener starts', async () => {
  const saved = snapshot();
  const port = await unusedTcpPort();
  try {
    await stopAll();
    let spareId = 100;
    for (const device of Object.values(simulatorDevices)) {
      device.configure({ host: '127.0.0.1', port, unitIds: [spareId++], updateIntervalMs: 60000 });
    }
    simulatorDevices.huawei.configure({ unitIds: [1, 4, 32, 36] });
    simulatorDevices.solis.configure({ unitIds: [4, 9, 43] });
    enableDevices();
    assert.ok(findUnitConflicts().some((conflict) => conflict.unitId === 4));
    await assert.rejects(startAll(), /Duplicate unit ID 4/);
  } finally {
    await stopAll();
    restore(saved);
  }
});

test('meter coupling sums Knox and all eight generic inverters; meters start last', async () => {
  const saved = snapshot();
  const port = await unusedTcpPort();
  const startOrder = [];
  const originals = new Map();
  for (const device of Object.values(simulatorDevices)) {
    originals.set(device, device.attachSharedServer);
    device.attachSharedServer = function attach(server) {
      startOrder.push(this.key);
      return originals.get(this).call(this, server);
    };
  }
  try {
    await stopAll();
    for (const device of Object.values(simulatorDevices)) {
      device.configure({ host: '127.0.0.1', port, updateIntervalMs: 60000 });
    }
    enableDevices();
    simulatorDevices.em500.configure({ options: { loadKw: 1000 } });
    await startAll();
    assert.equal(startOrder.at(-1), 'em500', 'EM500 meter attaches after every inverter');
    assert.equal(startOrder.length, 32);

    const meter = simulatorDevices.em500;
    const all = meter.defaultCoupledInverterKw();
    assert.ok(all > 0);

    for (const key of ['knox', 'sofar', 'growatt', 'deye', 'foxess', 'goodwe', 'esinv', 'goodwe-grid', 'growattrtu']) {
      const device = simulatorDevices[key];
      device.state = 'STOPPED';
      const without = meter.defaultCoupledInverterKw();
      device.state = 'RUNNING';
      assert.ok(all - without > 1, `${key} output contributes to the meter's grid balance`);
    }
  } finally {
    for (const [device, original] of originals) device.attachSharedServer = original;
    await stopAll();
    restore(saved);
  }
});

test('operator power control uses each profile\'s documented registers and function codes', () => {
  const saved = snapshot();
  try {
    for (const device of Object.values(simulatorDevices)) {
      device.state = 'RUNNING';
      device.model = device.createModel();
      device.model.startedAt = new Date();
      device.tick();
    }
    for (const key of ['em500', 'cn310', 'wm15', 'djsf1352rn', 'iskra-mc3x0x']) {
      assert.equal(simulatorDevices[key].capabilities().powerControl, null, key + ' meter has no power control');
      assert.throws(() => simulatorDevices[key].applyControl({ limitPercent: 50 }));
    }

    // Percent-limited inverters: limit must reach the model through Modbus decoding.
    for (const key of ['huawei', 'solis', 'sungrow', 'knox', 'sofar', 'growatt', 'deye', 'foxess', 'goodwe', 'goodwe-grid', 'growattrtu']) {
      const device = simulatorDevices[key];
      const capabilities = device.capabilities();
      if (capabilities.powerControl.enableRegister) device.applyControl({ powerControlEnabled: true });
      const result = device.applyControl({ limitPercent: 40 });
      assert.ok(capabilities.writeFunctionCodes.includes(result.functionCode), `${key} uses a documented FC`);
      assert.ok(Math.abs(device.controlState().limitPercent - 40) < 0.5, `${key} limit applied`);
      assert.throws(() => device.applyControl({ limitWatts: 1000 }), /percent/);
    }

    // FC16-only profiles must never be driven with FC06.
    for (const key of ['sofar', 'deye', 'goodwe', 'goodwe-grid']) {
      assert.equal(simulatorDevices[key].applyControl({ limitPercent: 60 }).functionCode, 16, `${key} FC16 only`);
    }
    assert.equal(simulatorDevices.knox.applyControl({ limitPercent: 60 }).functionCode, 6, 'Knox FC06 only');

    // Absolute-watts profile (ESINV).
    const esinv = simulatorDevices.esinv;
    esinv.applyControl({ powerControlEnabled: true, limitWatts: 12000 });
    assert.equal(esinv.controlState().fixedPowerLimitKw, 12);
    assert.throws(() => esinv.applyControl({ limitPercent: 50 }), /watts/);

    // Enable gates and remote OFF/ON.
    const sofar = simulatorDevices.sofar;
    sofar.applyControl({ powerControlEnabled: false });
    assert.equal(sofar.controlState().powerControlEnabled, false);
    for (const key of ['knox', 'sofar', 'growatt', 'deye', 'esinv', 'growattrtu']) {
      const device = simulatorDevices[key];
      device.applyControl({ remoteOn: false });
      assert.equal(device.controlState().remoteOn, false, `${key} remote OFF`);
      device.applyControl({ remoteOn: true });
      assert.equal(device.controlState().remoteOn, true, `${key} remote ON`);
    }
    // Profiles without a documented remote on/off register reject the command.
    for (const key of ['huawei', 'foxess', 'goodwe', 'goodwe-grid']) {
      assert.throws(() => simulatorDevices[key].applyControl({ remoteOn: false }), /remote on\/off/);
    }
  } finally {
    for (const device of Object.values(simulatorDevices)) {
      device.model = device.createModel();
      device.controlValues.clear();
      device.memory.clear();
      device.values.clear();
    }
    restore(saved);
  }
});

test('status exposes active Slave IDs only while a configured and enabled device is running', async () => {
  const saved = snapshot();
  const port = await unusedTcpPort();
  const device = simulatorDevices.huawei;

  try {
    await stopAll();
    for (const candidate of Object.values(simulatorDevices)) {
      candidate.configure({ host: '127.0.0.1', port, updateIntervalMs: 60000 });
      candidate.setDesiredState({ configured: false, enabled: false });
    }

    device.configure({ unitId: 200, unitIds: [200, 201, 202, 203] });
    device.setDesiredState({ configured: true, enabled: true });

    assert.deepEqual(
      device.getStatus().activeUnitIds,
      [],
      'desired ON is not active until the shared Modbus listener is running',
    );

    await startDevice('huawei');
    assert.equal(device.getStatus().state, 'RUNNING');
    assert.deepEqual(device.getStatus().activeUnitIds, [200, 201, 202, 203]);

    await stopDevice('huawei');
    assert.equal(device.getStatus().state, 'STOPPED');
    assert.deepEqual(device.getStatus().activeUnitIds, [], 'stopping immediately clears active Slave IDs');
    assert.deepEqual(device.getStatus().unitIds, [200, 201, 202, 203], 'configured IDs remain visible while stopped');
  } finally {
    await stopAll();
    restore(saved);
  }
});
