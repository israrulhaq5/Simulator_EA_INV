'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const { SimulatorDevice } = require('../src/simulator/simulator-device');
const { simulatorDevices, getStatus, getValues } = require('../src/simulator');
const { simulatorDeviceUpdateSchema } = require('../src/validators/simulator.validator');
const { decodeRegister } = require('../src/modbus/register-decoder');
const { EM500_PROFILE } = require('../src/seed/em500.profile');
const { HUAWEI_SUN2000_PROFILE } = require('../src/seed/huawei-sun2000.profile');
const { SOLIS_PROFILE } = require('../src/seed/solis-inverter.profile');

function silentLogger() {
  return {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };
}

function fakeServerFactory() {
  const server = new EventEmitter();
  server.close = (callback) => {
    server.closed = true;
    callback?.();
  };
  return {
    server,
    factory: () => {
      setImmediate(() => server.emit('initialized'));
      return server;
    },
  };
}

function device({ profile, deviceType = 'EM500 meter', options = {}, configuration = {}, coupledInverterKw }) {
  const fake = fakeServerFactory();
  const instance = new SimulatorDevice({
    key: 'test',
    deviceType,
    profile,
    defaultConfiguration: { ...configuration, options },
    logger: silentLogger(),
    serverFactory: fake.factory,
    coupledInverterKw,
  });
  return { instance, fake };
}

const EM500_BY_KEY = new Map(
  EM500_PROFILE.registers.map((register) => [register.key, register]),
);
const HUAWEI_BY_KEY = new Map(
  HUAWEI_SUN2000_PROFILE.registers.map((register) => [register.key, register]),
);
const SOLIS_BY_KEY = new Map(
  SOLIS_PROFILE.registers.map((register) => [register.key, register]),
);

test('EM500 simulator serves raw words that decode back with the EM500 profile', async () => {
  const { instance } = device({ profile: EM500_PROFILE });
  instance.configure({ port: 15020, unitId: 1, updateIntervalMs: 60000 });
  await instance.start();

  const vector = instance.createVector();
  const voltageWords = vector.getMultipleHoldingRegisters(0x0002, 2, 1);
  const voltage = decodeRegister(EM500_BY_KEY.get('l1_phase_voltage'), voltageWords);
  assert.ok(voltage.value > 225 && voltage.value < 245, `voltage in range, got ${voltage.value}`);

  const energyWords = vector.getMultipleHoldingRegisters(0x1b20, 4, 1);
  const energy = decodeRegister(EM500_BY_KEY.get('total_import_active_energy'), energyWords);
  assert.ok(energy.value > 12000, `energy counter plausible, got ${energy.value}`);

  // Tariff control register 8448: reads 0 by default, accepts FC06 writes,
  // and read-back reflects the written value.
  assert.equal(vector.getHoldingRegister(8448, 1), 0, 'tariff starts off');
  vector.setRegister(8448, 1, 1);
  assert.equal(instance.model.tariff, 1, 'write updates the simulator model');
  assert.equal(vector.getHoldingRegister(8448, 1), 1, 'tariff read-back is 1');
  instance.tick();
  assert.equal(instance.values.get('tariff_enable').value, 1, 'tick publishes tariff state');
  vector.setRegister(8448, 0, 1);
  instance.tick();
  assert.equal(vector.getHoldingRegister(8448, 1), 0, 'tariff can be switched off');

  assert.throws(
    () => vector.getInputRegister(0x0002, 2),
    (error) => error.modbusErrorCode === 0x02,
    'unexpected unit IDs still raise an exception',
  );
  // All EM500 registers are holding registers (FC03) now; input-area reads
  // return 0 and holding gaps read as 0 instead of raising exception 02.
  assert.equal(vector.getInputRegister(0x0002, 1), 0, 'EM500 input-area read returns 0 (FC04 not served)');
  assert.equal(vector.getHoldingRegister(0xffff, 1), 0, 'unmapped holding address reads as 0');

  await instance.stop();

  // Disabling zero-fill restores the strict exception behavior.
  instance.configure({ options: { zeroFillGaps: false } });
  assert.throws(
    () => vector.getHoldingRegister(0xffff, 1),
    (error) => error.modbusErrorCode === 0x02,
  );
});

test('simulator communication diagnostics count Modbus requests per Slave ID and function code', () => {
  const { instance } = device({
    profile: EM500_PROFILE,
    configuration: { unitId: 1, unitIds: [1, 36], updateIntervalMs: 60000 },
  });
  instance.tick();
  const vector = instance.createVector();

  vector.getMultipleHoldingRegisters(0x0002, 2, 1);
  vector.setRegister(8448, 1, 36);
  assert.throws(
    () => vector.getCoil(0, 99),
    (error) => error.modbusErrorCode === 0x02,
  );

  const communication = instance.getStatus().communication;
  assert.equal(communication.totalRequests, 3);
  assert.equal(communication.successfulRequests, 2);
  assert.equal(communication.failedRequests, 1);
  assert.equal(communication.readRequests, 2);
  assert.equal(communication.writeRequests, 1);
  assert.equal(communication.perUnitId['1'].readRequests, 1);
  assert.equal(communication.perUnitId['36'].writeRequests, 1);
  assert.equal(communication.perUnitId['99'].failedRequests, 1);
  assert.equal(communication.lastFunctionCode, 1);
  assert.equal(communication.lastUnitId, 99);
  assert.equal(communication.lastError.code, 'MODBUS_EXCEPTION_2');
  assert.ok(communication.averageDurationMs >= 0);
});

test('Huawei simulator serves holding registers and accepts derating writes', async () => {
  const { instance } = device({
    profile: HUAWEI_SUN2000_PROFILE,
    deviceType: 'Huawei SUN2000 inverter',
    configuration: { port: 15021, unitId: 2, updateIntervalMs: 60000 },
    options: { ratingKw: 100, availabilityPct: 80 },
  });
  assert.equal(
    instance.getStatus().capabilities.profile.maxReadQuantity,
    HUAWEI_SUN2000_PROFILE.maxReadQuantity || 125,
    'the UI receives the vendor profile read limit',
  );
  assert.equal(instance.batchLimit(), 125);
  await instance.start();

  const vector = instance.createVector();

  const powerWords = vector.getMultipleHoldingRegisters(32080, 2, 2);
  const power = decodeRegister(HUAWEI_BY_KEY.get('active_power'), powerWords);
  assert.ok(power.value > 40 && power.value < 85, `derated power in range, got ${power.value} kW`);

  // FC06 write to 40125: 500 -> 50%
  vector.setRegister(40125, 500, 2);
  assert.equal(instance.model.deratingRaw, 500);

  const deratingWords = vector.getMultipleHoldingRegisters(40125, 1, 2);
  const derating = decodeRegister(HUAWEI_BY_KEY.get('active_power_derating'), deratingWords);
  assert.equal(derating.value, 50, 'read-back shows 50%');

  // FC16 write to 40126 (INT32, 2 registers): 30000 W
  vector.setRegisterArray(40126, [0, 30000], 2);
  assert.equal(instance.model.fixedDeratingW, 30000);

  // The simulated inverter reacts on its next update cycle.
  instance.tick();
  const cappedPowerWords = vector.getMultipleHoldingRegisters(32080, 2, 2);
  const cappedPower = decodeRegister(HUAWEI_BY_KEY.get('active_power'), cappedPowerWords);
  // The simulator applies ±3% output jitter after the 30 kW cap.
  assert.ok(cappedPower.value <= 31, `fixed derating caps output, got ${cappedPower.value} kW`);

  // Full register map is served: identification strings, states, PV, meter.
  const modelName = vector.getMultipleHoldingRegisters(30000, 15, 2);
  const modelDecoded = decodeRegister(HUAWEI_BY_KEY.get('model_name'), modelName);
  assert.ok(String(modelDecoded.value).startsWith('SUN2000'), `model name served, got ${modelDecoded.value}`);

  const state1 = vector.getMultipleHoldingRegisters(32000, 1, 2);
  assert.ok(state1[0] & 4, 'State 1 normal bit set');

  const meterPower = vector.getMultipleHoldingRegisters(37113, 2, 2);
  const meterPowerDecoded = decodeRegister(HUAWEI_BY_KEY.get('meter_grid_active_power'), meterPower);
  assert.ok(Number.isFinite(meterPowerDecoded.value), 'meter grid power served');

  await instance.stop();
  instance.configure({ options: { maxReadQuantity: 15 } });
  await instance.start();
  assert.throws(
    () => vector.getMultipleHoldingRegisters(32066, 16, 2),
    (error) => error.modbusErrorCode === 0x03,
    'reads above 15 registers must be rejected like the real SUN2000',
  );
  // A 15-word read of a fully defined block is allowed (model name).
  assert.doesNotThrow(
    () => vector.getMultipleHoldingRegisters(30000, 15, 2),
    'reads up to 15 registers are allowed',
  );

  // Raising maxReadQuantity allows big batch reads with zero-filled gaps.
  await instance.stop();
  instance.configure({ options: { maxReadQuantity: 125 } });
  await instance.start();
  const bigWords = vector.getMultipleHoldingRegisters(32016, 80, 2);
  assert.equal(bigWords.length, 80, '80-word read succeeds with maxReadQuantity 125');
  await instance.stop();

  assert.throws(
    () => vector.setRegister(32080, 1, 2),
    (error) => error.modbusErrorCode === 0x02,
    'writes to non-writable registers still raise an exception',
  );
  // Input registers do not exist on the Huawei device; gaps read as 0.
  assert.equal(vector.getInputRegister(32066, 2), 0, 'Huawei input gap reads as 0');

  await instance.stop();
});

test('fresh simulator farm is OFF and unconfigured by default', () => {
  const status = getStatus();
  for (const [key, device] of Object.entries(status.devices)) {
    assert.equal(device.state, 'STOPPED', key + ' runtime starts stopped');
    assert.equal(device.enabled, false, key + ' desired state defaults OFF');
    assert.equal(device.configured, false, key + ' requires explicit configuration');
  }
});

test('simulator manager exposes every device and their values', async () => {
  const status = getStatus();
  assert.deepEqual(Object.keys(status.devices).sort(), ['chint-dtsu666', 'cn310', 'deye', 'djsf1352rn', 'eastron-sdm630-modbus', 'eastron-sdm630mct', 'eastron-sdm630mct-tcp', 'em500', 'esinv', 'foxess', 'goodwe', 'goodwe-grid', 'growatt', 'growattrtu', 'huawei', 'iskra-mc3x0x', 'janitza-umg96-pa', 'janitza-umg96-rm', 'janitza-umg96-rm-e', 'janitza-umg96-rm-pn', 'janitza-umg96-s2', 'klea-powys', 'knox', 'lovato-dmed330', 'lovato-dmg210', 'sices-mc200', 'sma-core1', 'sofar', 'solis', 'solis-grid', 'sungrow', 'wm15']);
  // Stopped devices serve no values until started and ticked.
  assert.equal(getValues('em500').length, 0);
  assert.equal(getValues('huawei').length, 0);
  assert.equal(getValues('solis').length, 0);
  assert.equal(getValues('knox').length, 0);
  assert.equal(getValues('janitza-umg96-s2').length, 0);
  assert.equal(getValues('sma-core1').length, 0);
  assert.equal(getValues('unknown').length, 0);
  for (const key of ['em500', 'huawei', 'solis', 'sungrow']) {
    assert.equal(simulatorDevices[key].getStatus().port, 502, `${key} uses the shared Modbus TCP port`);
  }
  assert.equal(simulatorDevices.em500.getStatus().unitId, 1);
  assert.equal(simulatorDevices.huawei.getStatus().unitId, 2);
  assert.equal(simulatorDevices.huawei.getStatus().deviceType, 'Huawei SUN2000 inverter');
  assert.equal(simulatorDevices.solis.getStatus().unitId, 3);
  assert.equal(simulatorDevices.solis.getStatus().deviceType, 'Solis inverter');
  assert.equal(simulatorDevices.sungrow.getStatus().unitId, 4);
  assert.equal(simulatorDevices.sungrow.getStatus().deviceType, 'Sungrow inverter');
  assert.equal(simulatorDevices.knox.getStatus().port, 502);
  assert.equal(simulatorDevices.knox.getStatus().unitId, 11);
  assert.equal(simulatorDevices.knox.getStatus().deviceType, 'Knox 110 kW inverter');
  assert.equal(simulatorDevices['sma-core1'].getStatus().port, 502);
  assert.equal(simulatorDevices['sma-core1'].getStatus().unitId, 18);
  assert.equal(simulatorDevices['sma-core1'].getStatus().deviceType, 'SMA Sunny Tripower CORE1 STP 50-40 inverter');
  assert.equal(simulatorDevices['janitza-umg96-s2'].getStatus().unitId, 24);
  assert.equal(simulatorDevices['janitza-umg96-s2'].getStatus().deviceType, 'Janitza UMG 96-S2 energy analyzer');
  assert.equal(simulatorDevices['janitza-umg96-rm'].getStatus().unitId, 25);
  assert.equal(simulatorDevices['janitza-umg96-rm-e'].getStatus().unitId, 26);
  assert.equal(simulatorDevices['janitza-umg96-pa'].getStatus().unitId, 27);
  assert.equal(simulatorDevices['janitza-umg96-rm-pn'].getStatus().unitId, 28);
  assert.equal(simulatorDevices['lovato-dmg210'].getStatus().unitId, 29);
  assert.equal(simulatorDevices['lovato-dmed330'].getStatus().unitId, 30);
});

test('shared-group duplicate IDs are rejected before stopping a live device', async () => {
  const { simulatorDevices, startDevice, stopAll } = require('../src/simulator');
  const em500 = simulatorDevices.em500;
  const knox = simulatorDevices.knox;
  const originalEm500 = em500.getStatus();
  const originalKnox = knox.getStatus();
  await stopAll();
  em500.configure({ host: '127.0.0.1', port: 0, unitId: 11 });
  knox.configure({ host: '127.0.0.1', port: 0, unitId: 11 });
  em500.setDesiredState({ enabled: true, configured: true });
  knox.setDesiredState({ enabled: true, configured: true });
  em500.state = 'RUNNING';
  knox.state = 'RUNNING';
  try {
    await assert.rejects(startDevice('knox'), /Duplicate unit ID 11/);
    assert.equal(em500.getStatus().state, 'RUNNING');
    assert.equal(knox.getStatus().state, 'RUNNING');
  } finally {
    em500.state = 'STOPPED';
    knox.state = 'STOPPED';
    em500.configure({ host: originalEm500.host, port: originalEm500.port, unitId: originalEm500.unitId, updateIntervalMs: originalEm500.updateIntervalMs, options: originalEm500.options });
    knox.configure({ host: originalKnox.host, port: originalKnox.port, unitId: originalKnox.unitId, updateIntervalMs: originalKnox.updateIntervalMs, options: originalKnox.options });
  }
});

test('legacy simulator ports migrate to shared Modbus TCP 502 and linked EMS devices sync', async () => {
  const { applyPersistedSettings, simulatorDevices } = require('../src/simulator');
  const keys = ['em500', 'huawei', 'solis', 'sungrow'];
  const legacyPorts = { em500: 15020, huawei: 15021, solis: 15022, sungrow: 15023 };
  const saved = {};
  const linked = {};
  const savedWrites = {};
  const linkedWrites = {};

  for (const key of keys) {
    const status = simulatorDevices[key].getStatus();
    saved[key] = {
      port: legacyPorts[key],
      unitId: status.unitId,
      updateIntervalMs: status.updateIntervalMs,
      options: status.options,
    };
    linked[`${key}-simulator`] = {
      _id: key,
      identifier: `${key}-simulator`,
      unitId: status.unitId + 10,
      connection: { protocol: 'TCP', host: '127.0.0.1', port: legacyPorts[key] },
    };
  }

  const settingsRepository = {
    get: async (key) => saved[key] || null,
    save: async (key, settings) => {
      savedWrites[key] = settings;
      saved[key] = settings;
      return settings;
    },
  };
  const deviceRepository = {
    findOne: async ({ identifier }) => linked[identifier] || null,
    updateById: async (id, patch) => {
      linkedWrites[id] = patch;
      return { ...linked[id + '-simulator'], ...patch };
    },
  };

  const results = await applyPersistedSettings(settingsRepository, deviceRepository);

  for (const key of keys) {
    assert.equal(simulatorDevices[key].getStatus().port, 502);
    assert.equal(savedWrites[key].port, 502, `${key} persisted port migrated`);
    assert.equal(linkedWrites[key].connection.port, 502, `${key} linked EMS port synchronized`);
    assert.equal(linkedWrites[key].unitId, simulatorDevices[key].getStatus().unitId);
  }
  assert.equal(results.filter((result) => result.migratedPort).length, 4);
  assert.equal(results.filter((result) => result.linkedDeviceSynced).length, 4);
  for (const key of keys) {
    assert.equal(simulatorDevices[key].getStatus().configured, true, key + ' legacy saved settings count as configured');
    assert.equal(simulatorDevices[key].getStatus().enabled, false, key + ' legacy settings do not auto-start');
    assert.equal(savedWrites[key].configured, true);
    assert.equal(savedWrites[key].enabled, false);
  }
});

test('startup restores only configured devices with persisted ON intent', async () => {
  const { simulatorDevices, startEnabledDevices, stopAll } = require('../src/simulator');
  const originals = Object.entries(simulatorDevices).map(([key, device]) => [key, device.getStatus()]);
  await stopAll();
  try {
    for (const device of Object.values(simulatorDevices)) {
      device.setDesiredState({ enabled: false });
    }
    const target = simulatorDevices.solis;
    target.configure({
      host: '127.0.0.1',
      port: 15025,
      unitId: 3,
      unitIds: [3],
      updateIntervalMs: 60000,
    });
    target.setDesiredState({ configured: true, enabled: true });

    const status = await startEnabledDevices();
    assert.equal(status.devices.solis.state, 'RUNNING');
    assert.equal(status.devices.solis.enabled, true);
    assert.equal(status.devices.solis.configured, true);
    for (const [key, device] of Object.entries(status.devices)) {
      if (key === 'solis') continue;
      assert.equal(device.state, 'STOPPED', key + ' remains stopped unless explicitly enabled');
    }
  } finally {
    await stopAll();
    for (const [key, original] of originals) {
      const device = simulatorDevices[key];
      device.configure({
        host: original.host,
        port: original.port,
        unitId: original.unitId,
        unitIds: original.unitIds,
        updateIntervalMs: original.updateIntervalMs,
        options: original.options,
      });
      device.setDesiredState({
        enabled: false,
        configured: original.configured === true,
      });
    }
  }
});

test('Solis simulator serves FC04 inputs and accepts active power limit writes', async () => {
  const { instance } = device({
    profile: SOLIS_PROFILE,
    deviceType: 'Solis inverter',
    configuration: { port: 15022, unitId: 3, updateIntervalMs: 60000 },
    options: { ratingKw: 100, availabilityPct: 80, loadKw: 100 },
  });
  await instance.start();

  const vector = instance.createVector();

  const voltageWords = vector.getMultipleInputRegisters(3033, 1, 3);
  const voltage = decodeRegister(SOLIS_BY_KEY.get('grid_voltage_a'), voltageWords);
  assert.ok(voltage.value > 225 && voltage.value < 240, `grid voltage in range, got ${voltage.value}`);

  const powerWords = vector.getMultipleInputRegisters(3004, 2, 3);
  const power = decodeRegister(SOLIS_BY_KEY.get('active_power'), powerWords);
  assert.ok(power.value > 40000 && power.value < 90000, `output in range, got ${power.value} W`);

  // Power limit write: 10000 = 100%, 5000 = 50%.
  assert.equal(vector.getHoldingRegister(3051, 3), 10000, 'limit set register starts at 100%');
  vector.setRegister(3051, 5000, 3);
  assert.equal(instance.model.deratingRaw, 5000, 'write updates the model');
  instance.tick();
  const cappedWords = vector.getMultipleInputRegisters(3004, 2, 3);
  const capped = decodeRegister(SOLIS_BY_KEY.get('active_power'), cappedWords);
  assert.ok(capped.value < power.value * 0.7, `output dropped after 50% limit (${capped.value} W)`);
  assert.equal(vector.getHoldingRegister(3051, 3), 5000, 'limit set read-back');

  // Meter grid power is coupled to the site load.
  const meterWords = vector.getMultipleInputRegisters(3083, 2, 3);
  const meter = decodeRegister(SOLIS_BY_KEY.get('meter_active_power'), meterWords);
  assert.ok(Number.isFinite(meter.value), `meter grid power served, got ${meter.value} W`);

  // The operator-requested default is 125 words, regardless of profile metadata.
  assert.equal(vector.getMultipleInputRegisters(3004, 51, 3).length, 51);
  // A lower value remains available for device-specific bench testing.
  await instance.stop();
  instance.configure({ options: { maxReadQuantity: 50 } });
  await instance.start();
  assert.throws(
    () => vector.getMultipleInputRegisters(3004, 51, 3),
    (error) => error.modbusErrorCode === 0x03,
  );

  await instance.stop();
});

test('EM500 simulator couples to the inverter when a site load is configured', async () => {
  let inverterKw = 70;
  const { instance } = device({
    profile: EM500_PROFILE,
    configuration: { updateIntervalMs: 60000 },
    options: { loadKw: 100 },
    coupledInverterKw: () => inverterKw,
  });

  // Inverter 70 kW, load 100 kW -> grid imports 30 kW.
  instance.tick();
  let grid = instance.values.get('eqv_active_power').value;
  assert.ok(Math.abs(grid - 30000) < 5, `grid import ~30 kW, got ${grid / 1000} kW`);
  const phase = instance.values.get('l1_active_power').value;
  assert.ok(Math.abs(phase - 10000) < 5, `per-phase ~10 kW, got ${phase / 1000} kW`);

  // Limit the inverter to 50 kW -> grid import rises to 50 kW (load constant).
  inverterKw = 50;
  instance.tick();
  grid = instance.values.get('eqv_active_power').value;
  assert.ok(Math.abs(grid - 50000) < 5, `grid import ~50 kW, got ${grid / 1000} kW`);

  // Inverter 120 kW > load 100 kW -> grid exports 20 kW (negative).
  inverterKw = 120;
  instance.tick();
  grid = instance.values.get('eqv_active_power').value;
  assert.ok(grid < -19000, `grid export ~20 kW, got ${grid / 1000} kW`);

  // Inverter stopped -> grid supplies the whole load.
  inverterKw = 0;
  instance.tick();
  grid = instance.values.get('eqv_active_power').value;
  assert.ok(Math.abs(grid - 100000) < 5, `grid supplies all, got ${grid / 1000} kW`);
});

test('EM500 simulator stays independent when no site load is configured', () => {
  const { instance } = device({
    profile: EM500_PROFILE,
    configuration: { updateIntervalMs: 60000 },
    options: {},
    coupledInverterKw: () => 70,
  });
  instance.tick();
  const grid = instance.values.get('eqv_active_power').value;
  assert.ok(grid > 5000 && grid < 60000, `independent grid power, got ${grid / 1000} kW`);
});

test('simulator lifecycle manages server and interval', async () => {
  const { instance, fake } = device({ profile: EM500_PROFILE, configuration: { updateIntervalMs: 60000 } });

  const started = await instance.start();
  assert.equal(started.state, 'RUNNING');
  assert.ok(instance.server === fake.server);
  assert.ok(instance.tickTimer);

  const again = await instance.start();
  assert.equal(again.state, 'RUNNING', 'starting twice is idempotent');

  const stopped = await instance.stop();
  assert.equal(stopped.state, 'STOPPED');
  assert.equal(instance.server, null);
  assert.equal(instance.tickTimer, null);
  assert.equal(fake.server.closed, true);
});

test('simulator configure refuses changes while running and merges patches', async () => {
  const { instance } = device({ profile: EM500_PROFILE, configuration: { updateIntervalMs: 60000 } });
  await instance.start();
  assert.throws(() => instance.configure({ port: 1 }), /Stop the simulator/);
  await instance.stop();

  instance.configure({ port: 15021 });
  assert.equal(instance.getStatus().port, 15021);
  instance.configure({ unitId: 3, options: { ratingKw: 50 } });
  assert.equal(instance.getStatus().unitId, 3);
  assert.equal(instance.getStatus().port, 15021, 'patch must merge, not replace');
  assert.equal(instance.getStatus().options.ratingKw, 50);
});

test('simulator device schema validates transport and every documented tuning option', () => {
  const parsed = simulatorDeviceUpdateSchema.parse({
    host: '127.0.0.1',
    port: 15021,
    unitId: 1,
    unitIds: [1, 36, 4, 32],
    options: {
      ratingKw: 100,
      mpptCount: 10,
      stringCount: 32,
      ratedCurrentA: 1000,
      ratedVoltageV: 230,
      ratedFrequencyHz: 50,
      maxReadQuantity: 125,
      zeroFillGaps: true,
    },
  });
  assert.equal(parsed.host, '127.0.0.1');
  assert.equal(parsed.port, 15021);
  assert.deepEqual(parsed.unitIds, [1, 36, 4, 32]);
  assert.equal(parsed.options.ratingKw, 100);
  assert.throws(
    () => simulatorDeviceUpdateSchema.parse({ unitIds: [1, 1, 36] }),
    (error) => error.name === 'ZodError',
    'duplicate Slave IDs are rejected',
  );
  assert.equal(parsed.options.mpptCount, 10);
  assert.equal(parsed.options.stringCount, 32);
  assert.equal(parsed.options.ratedCurrentA, 1000);
  assert.equal(parsed.options.ratedVoltageV, 230);
  assert.equal(parsed.options.ratedFrequencyHz, 50);

  assert.throws(() => simulatorDeviceUpdateSchema.parse({ host: 'not-an-ip' }), (error) => error.name === 'ZodError');
  assert.throws(() => simulatorDeviceUpdateSchema.parse({ port: 70000 }), (error) => error.name === 'ZodError');
  assert.throws(() => simulatorDeviceUpdateSchema.parse({ unitId: 0 }), (error) => error.name === 'ZodError');
  assert.throws(() => simulatorDeviceUpdateSchema.parse({ options: { availabilityPct: 150 } }), (error) => error.name === 'ZodError');
  assert.throws(() => simulatorDeviceUpdateSchema.parse({ options: { mpptCount: 11 } }), (error) => error.name === 'ZodError');
  assert.throws(() => simulatorDeviceUpdateSchema.parse({ options: { stringCount: 33 } }), (error) => error.name === 'ZodError');
  assert.throws(() => simulatorDeviceUpdateSchema.parse({}), (error) => error.name === 'ZodError');
  assert.throws(() => simulatorDeviceUpdateSchema.parse({ surprise: true }), (error) => error.name === 'ZodError');
});

test('simulator settings persist and are reapplied at boot', async () => {
  const saved = {};
  const repository = {
    get: async (key) => saved[key] || null,
    save: async (key, settings) => {
      saved[key] = settings;
      return settings;
    },
  };

  const { instance } = device({
    profile: SOLIS_PROFILE,
    deviceType: 'Solis inverter',
    configuration: { port: 15022, unitId: 3, updateIntervalMs: 1000 },
    options: { ratingKw: 100, availabilityPct: 80, loadKw: 100 },
  });

  // simulate the controller saving settings
  const wasRunning = instance.getStatus().state === 'RUNNING';
  await instance.stop();
  instance.configure({ port: 15403, unitId: 9, options: { availabilityPct: 30 } });
  await repository.save('solis', { port: 15403, unitId: 9, options: { availabilityPct: 30 } });
  if (wasRunning) await instance.start();

  // fresh-ish apply from persistence
  await instance.stop();
  instance.configure({ port: 15022, unitId: 3, options: { availabilityPct: 80 } }); // reset to defaults
  assert.equal(instance.getStatus().port, 15022);
  // apply to a standalone device via a small helper mimic: configure from saved
  const savedSettings = await repository.get('solis');
  instance.configure({ port: savedSettings.port, unitId: savedSettings.unitId, options: savedSettings.options });
  assert.equal(instance.getStatus().port, 15403);
  assert.equal(instance.getStatus().unitId, 9);
  assert.equal(instance.getStatus().options.availabilityPct, 30);
});

test('devices on the same port are served by unit ID (shared vector)', async () => {
  const { buildSharedVector } = require('../src/simulator');
  const em500 = device({
    profile: EM500_PROFILE,
    configuration: { port: 15030, unitId: 1, updateIntervalMs: 60000 },
    options: {},
  });
  const solis = device({
    profile: SOLIS_PROFILE,
    deviceType: 'Solis inverter',
    configuration: { port: 15030, unitId: 2, updateIntervalMs: 60000 },
    options: { ratingKw: 100, availabilityPct: 80, loadKw: 100 },
  });
  await em500.instance.start();
  await solis.instance.start();
  em500.instance.tick();
  solis.instance.tick();

  const vector = buildSharedVector([em500.instance, solis.instance]);

  // EM500 is on unit 1 and serves holding registers (FC03). 0x0002 is a
  // 2-word UINT32; its second word carries the raw voltage.
  const meterWords = vector.getMultipleHoldingRegisters(0x0002, 2, 1);
  assert.ok(meterWords[1] > 0, 'EM500 holding register readable on unit 1');

  // Solis is on unit 2 and serves input registers (FC04).
  const solisWord = vector.getInputRegister(3033, 2);
  assert.ok(solisWord > 0, 'Solis input register readable on unit 2');

  // Unknown unit ID raises a proper Modbus exception.
  assert.throws(
    () => vector.getInputRegister(3008, 9),
    (error) => error.modbusErrorCode === 0x0b,
  );

  await em500.instance.stop();
  assert.throws(
    () => vector.getMultipleHoldingRegisters(0x0002, 2, 1),
    (error) => error.modbusErrorCode === 0x0b,
    'a stopped device on a shared port must not serve stale registers',
  );
  await solis.instance.stop();
});

test('stopped simulators report no values (no stale data)', async () => {
  const { getValues, simulatorDevices } = require('../src/simulator');
  const device = simulatorDevices.solis;
  const wasRunning = device.getStatus().state === 'RUNNING';
  if (wasRunning) await device.stop();

  await device.start();
  device.tick();
  assert.ok(getValues('solis').length > 0, 'running device serves values');

  await device.stop();
  assert.equal(getValues('solis').length, 0, 'stopped device serves no values');
  if (wasRunning) await device.start();
});

test('Sungrow simulator serves FC04 telemetry and FC03 identity', async () => {
  const { SUNGROW_PROFILE } = require('../src/seed/sungrow-inverter.profile');
  const SUNGROW_BY_KEY = new Map(SUNGROW_PROFILE.registers.map((r) => [r.key, r]));
  const { instance } = device({
    profile: SUNGROW_PROFILE,
    deviceType: 'Sungrow inverter',
    configuration: { port: 15023, unitId: 4, updateIntervalMs: 60000 },
    options: { ratingKw: 100, availabilityPct: 80, loadKw: 100 },
  });
  await instance.start();

  const vector = instance.createVector();

  const powerWords = vector.getMultipleInputRegisters(5031, 2, 4);
  const power = decodeRegister(SUNGROW_BY_KEY.get('active_power'), powerWords);
  assert.ok(power.value > 40000 && power.value < 90000, `output in range, got ${power.value} W`);

  const voltage = vector.getMultipleInputRegisters(5019, 1, 4);
  assert.ok(
    decodeRegister(SUNGROW_BY_KEY.get('grid_voltage_a'), voltage).value > 225,
    'grid voltage served',
  );

  const freq = vector.getMultipleInputRegisters(5036, 1, 4);
  assert.ok(
    Math.abs(decodeRegister(SUNGROW_BY_KEY.get('grid_frequency'), freq).value - 50) < 0.3,
    'frequency ~50 Hz',
  );

  const mppt8 = vector.getMultipleInputRegisters(5124, 1, 4);
  assert.ok(decodeRegister(SUNGROW_BY_KEY.get('mppt8_current'), mppt8).value > 0, 'MPPT 8 current served');

  const identity = vector.getMultipleHoldingRegisters(4950, 2, 4);
  assert.ok(identity.length === 2, 'identity registers readable on FC03');

  assert.equal(
    vector.getMultipleInputRegisters(5031, 51, 4).length,
    51,
    'default 125-word batch accepts 51 registers',
  );
  // Retain the option to emulate the Sungrow profile's lower 50-word limit.
  await instance.stop();
  instance.configure({ options: { maxReadQuantity: 50 } });
  await instance.start();
  assert.throws(
    () => vector.getMultipleInputRegisters(5031, 51, 4),
    (error) => error.modbusErrorCode === 0x03,
    'explicit 50-word limit rejects a 51-register batch',
  );

  // Active power control write on 5007 halves the output (0-1000 scale).
  assert.equal(vector.getHoldingRegister(5007, 4), 1000, 'control starts at 100%');
  vector.setRegister(5007, 500, 4);
  assert.equal(instance.model.deratingRaw, 500, 'write updates the model');
  instance.tick();
  const cappedWords = vector.getMultipleInputRegisters(5031, 2, 4);
  const capped = decodeRegister(SUNGROW_BY_KEY.get('active_power'), cappedWords);
  assert.ok(capped.value < power.value * 0.7, `output dropped after 50% control (${capped.value} W)`);

  await instance.stop();
});

test('simulator settings update syncs the linked EMS device unit ID and port', async () => {
  const SimulatorController = require('../src/controllers/simulator.controller');
  const { simulatorDevices } = require('../src/simulator');
  const fakeRuntime = {
    getDevice: (key) => simulatorDevices[key],
    getStatus: () => require('../src/simulator').getStatus(),
    getValues: () => [],
    logger: { warn: () => undefined },
  };
  const settingsRepository = {
    save: async () => undefined,
  };
  let updatedPatch = null;
  const deviceRepository = {
    findOne: async ({ identifier }) =>
      identifier === 'sungrow-simulator'
        ? {
            _id: '507f1f77bcf86cd799439099',
            identifier,
            unitId: 4,
            connection: { protocol: 'TCP', host: '127.0.0.1', port: 15023 },
          }
        : null,
    updateById: async (id, patch) => {
      updatedPatch = patch;
      return { _id: id, identifier: 'sungrow-simulator', ...patch };
    },
  };
  const controller = new SimulatorController(fakeRuntime, settingsRepository, deviceRepository);

  // stop first so configure is allowed
  await require('../src/simulator').stopDevice('sungrow');
  const res = { status: () => res, json: (payload) => payload };
  const req = {
    validated: {
      params: { deviceKey: 'sungrow' },
      body: { host: '0.0.0.0', port: 502, unitId: 100, unitIds: [100, 132, 136], updateIntervalMs: 1000 },
    },
  };
  await controller.updateDevice(req, res);

  assert.equal(simulatorDevices.sungrow.getStatus().unitId, 100);
  assert.deepEqual(simulatorDevices.sungrow.getStatus().unitIds, [100, 132, 136]);
  assert.equal(simulatorDevices.sungrow.getStatus().port, 502);
  assert.equal(simulatorDevices.sungrow.getStatus().respondOnAnyUnitId, false);
  assert.equal(updatedPatch.unitId, 100);
  assert.equal(updatedPatch.connection.port, 502);
  assert.equal(simulatorDevices.sungrow.getStatus().configured, true, 'saving settings marks the profile configured');
  assert.equal(simulatorDevices.sungrow.getStatus().enabled, false, 'saving does not implicitly start the profile');
  // restore defaults
  await require('../src/simulator').stopDevice('sungrow');
  simulatorDevices.sungrow.configure({ host: '0.0.0.0', port: 502, unitId: 4, unitIds: [4], respondOnAnyUnitId: false, updateIntervalMs: 1000 });
  simulatorDevices.sungrow.setDesiredState({ enabled: false, configured: false });
});

test('Start and Stop persist the per-device desired state', async () => {
  const SimulatorController = require('../src/controllers/simulator.controller');
  const { simulatorDevices } = require('../src/simulator');
  const device = simulatorDevices.sungrow;
  const original = device.getStatus();
  await require('../src/simulator').stopDevice('sungrow');
  const writes = [];
  const settingsRepository = {
    save: async (key, settings) => {
      writes.push({ key, settings });
      return settings;
    },
  };
  const fakeRuntime = {
    getDevice: (key) => simulatorDevices[key],
    getStatus: () => require('../src/simulator').getStatus(),
    getValues: () => [],
  };
  const controller = new SimulatorController(fakeRuntime, settingsRepository, {
    findOne: async () => null,
    updateById: async () => null,
  });
  const res = { status: () => res, json: (payload) => payload };
  const req = { validated: { params: { deviceKey: 'sungrow' } } };

  try {
    device.configure({
      host: '127.0.0.1',
      port: 15026,
      unitId: original.unitId,
      unitIds: original.unitIds,
      updateIntervalMs: 60000,
    });
    device.setDesiredState({ configured: true, enabled: false });
    const started = await controller.startDevice(req, res);
    assert.equal(started.data.state, 'RUNNING');
    assert.equal(started.data.enabled, true);
    assert.equal(writes.at(-1).settings.enabled, true);
    assert.equal(writes.at(-1).settings.configured, true);

    const stopped = await controller.stopDevice(req, res);
    assert.equal(stopped.data.state, 'STOPPED');
    assert.equal(stopped.data.enabled, false);
    assert.equal(writes.at(-1).settings.enabled, false);
    assert.equal(writes.at(-1).settings.configured, true);
  } finally {
    await require('../src/simulator').stopDevice('sungrow');
    device.configure({
      host: original.host,
      port: original.port,
      unitId: original.unitId,
      unitIds: original.unitIds,
      updateIntervalMs: original.updateIntervalMs,
      options: original.options,
    });
    device.setDesiredState({ enabled: false, configured: original.configured === true });
  }
});
