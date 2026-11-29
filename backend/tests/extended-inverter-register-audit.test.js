'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { EXTENDED_INVERTER_PROFILES } = require('../src/seed/extended-inverter-profiles');
const { encodeRegister } = require('../src/modbus/register-encoder');
const { createGenericInverterModel, computeGenericInverter } = require('../src/simulator/generic-inverter');

const byId = new Map(EXTENDED_INVERTER_PROFILES.map((profile) => [profile.identifier, profile]));
const get = (profile, address, registerType) => {
  const register = profile.registers.find((item) =>
    item.address === address && (!registerType || item.registerType === registerType)
  );
  assert.ok(register, profile.identifier + ' register ' + address + ' exists');
  return register;
};

test('manual register counts and FC03/FC04 partitions are reconciled', () => {
  const expected = {
    'sofar-110ktl': { count: 1906, holding: 1906, input: 0 },
    'growatt-max': { count: 595, holding: 286, input: 309 },
    'deye-nitrox-50kw': { count: 254, holding: 254, input: 0 },
    'foxess-r-v-h3plus': { count: 559, holding: 559, input: 0 },
    'goodwe-hybrid': { count: 156, holding: 156, input: 0 },
    'esinv-33000id-hybrid': { count: 768, holding: 437, input: 331 },
    'goodwe-xs-g3-grid': { count: 32, holding: 32, input: 0 },
    'growatt-rtu-ii-v105': { count: 31, holding: 2, input: 29 },
    'sma-core1-stp50-40': { count: 38, holding: 4, input: 34 },
    'aotai-asp500ktl': { count: 36, holding: 36, input: 0 },
    'aotai-asp630ktl': { count: 36, holding: 36, input: 0 },
    'solis-grid-tied-v000b': { count: 46, holding: 0, input: 46 },
  };

  const expectedFunctions = {
    'sofar-110ktl': { read: [3], write: [16] },
    'growatt-max': { read: [3, 4], write: [6, 16] },
    'deye-nitrox-50kw': { read: [3], write: [16] },
    'foxess-r-v-h3plus': { read: [3], write: [6, 16] },
    'goodwe-hybrid': { read: [3], write: [16] },
    'esinv-33000id-hybrid': { read: [3, 4], write: [6, 16] },
    'goodwe-xs-g3-grid': { read: [3], write: [16] },
    'growatt-rtu-ii-v105': { read: [3, 4], write: [6, 16] },
    'sma-core1-stp50-40': { read: [3, 4], write: [6, 16] },
    'aotai-asp500ktl': { read: [3], write: [] },
    'aotai-asp630ktl': { read: [3], write: [] },
    'solis-grid-tied-v000b': { read: [4], write: [] },
  };

  assert.equal(byId.size, 12);
  for (const [identifier, counts] of Object.entries(expected)) {
    const profile = byId.get(identifier);
    assert.ok(profile, 'profile ' + identifier + ' exists');
    assert.equal(profile.registers.length, counts.count, identifier + ' register count');
    assert.equal(profile.metadata.registerCount, counts.count, identifier + ' metadata count');
    assert.equal(profile.registers.filter((r) => r.registerType === 'HOLDING_REGISTER').length, counts.holding);
    assert.equal(profile.registers.filter((r) => r.registerType === 'INPUT_REGISTER').length, counts.input);
    assert.deepEqual(profile.metadata.simulator.readFunctionCodes, expectedFunctions[identifier].read);
    assert.deepEqual(profile.metadata.simulator.writeFunctionCodes, expectedFunctions[identifier].write);
  }
});

test('all catalogued registers carry explicit big-endian byte and word order', () => {
  for (const profile of EXTENDED_INVERTER_PROFILES) {
    for (const register of profile.registers) {
      assert.equal(register.byteOrder, 'BIG_ENDIAN', profile.identifier + ' ' + register.address + ' byte order');
      assert.equal(register.wordOrder, 'BIG_ENDIAN', profile.identifier + ' ' + register.address + ' word order');
    }
  }
});

test('SOFAR and Deye manual exclusions are explicit rather than guessed', () => {
  const sofar = byId.get('sofar-110ktl').metadata.notes;
  assert.match(sofar, /1,954 named rows/);
  assert.match(sofar, /1,907 have data types and 47 do not/);
  assert.match(sofar, /0x102F/);
  assert.match(sofar, /Production_Code at 0x0444.*no access mode.*excluded/i);
  assert.match(sofar, /Four Root_Password words.*read-only zero placeholders/i);
  const rootPasswordWords = byId.get('sofar-110ktl').registers.filter((register) => /root_password_word_[1-4]/.test(register.key));
  assert.equal(rootPasswordWords.length, 4);
  assert.ok(rootPasswordWords.every((register) => !register.writable && /zero-valued read-only placeholder/.test(register.description)));
  assert.equal(byId.get('sofar-110ktl').registers.some((register) => register.address === 0x0444), false);
  const deye = byId.get('deye-nitrox-50kw').metadata.notes;
  assert.match(deye, /120–149/);
  assert.match(deye, /no per-word type or semantic mapping/);
});

test('SOFAR V1.13 separates the remote-enable bitfield, active-power limit and remote on/off command', () => {
  const sofar = byId.get('sofar-110ktl');
  const simulator = sofar.metadata.simulator;
  const remoteConfig = get(sofar, 0x0900, 'HOLDING_REGISTER');
  const activeLimit = get(sofar, 0x0901, 'HOLDING_REGISTER');
  const remoteSwitch = get(sofar, 0x1104, 'HOLDING_REGISTER');
  assert.equal(simulator.powerControlEnableKey, remoteConfig.key);
  assert.equal(simulator.powerControlEnableValue, 3, 'enable both active-power shedding and remote switch bits');
  assert.equal(simulator.remoteOnOffKey, remoteSwitch.key);
  assert.equal(simulator.remoteControlBits, undefined, '0x1104 is a direct 0=off / 1=on command, not the 0x0900 bitfield');
  assert.equal(activeLimit.writable, true);
  assert.equal(activeLimit.scaleFactor, 0.1);
  assert.match(remoteSwitch.description, /0x0000: power off.*0x0001: power on/);
});

test('Growatt MAX V1.13 contains only MAX registers and preserves signed PID current semantics', () => {
  const growatt = byId.get('growatt-max');
  assert.equal(growatt.registers.length, 595);
  assert.ok(growatt.registers.every((register) => register.address <= 999), 'non-MAX register blocks must be excluded');
  assert.ok(!growatt.registers.some((register) => /^reserved$/i.test(register.name.trim())));
  for (const [registerType, addresses] of [
    ['HOLDING_REGISTER', [125, 134, 135, 136, 234, 249, 385, 386, 387, 388, 389, 390, 394, 395, 396, 397, 398, 399, 400, 501, 502]],
    ['INPUT_REGISTER', [108, 109, 116, 117, 118, 119, 120, 124, 374, 499, 800, 874, 999]],
  ]) {
    for (const address of addresses) {
      assert.equal(growatt.registers.some((register) => register.registerType === registerType && register.address === address), false,
        'Growatt MAX must exclude ' + registerType + ' ' + address);
    }
  }
  for (const address of [112, 113, 114, 115]) get(growatt, address, 'INPUT_REGISTER');

  for (const address of [126, 128, 130, 132, 134, 136, 138, 140]) {
    const register = get(growatt, address, 'INPUT_REGISTER');
    assert.equal(register.dataType, 'INT16', 'negative PID leakage current requires a signed word');
    assert.equal(register.scaleFactor, 0.1);
    assert.equal(register.unit, 'mA');
    assert.deepEqual(encodeRegister(register, -0.7).rawValues, [0xfff9]);
  }
  for (const [address, scale, unit] of [
    [201, 0.1, 'mA'], [202, 0.1, 'mA'], [203, 0.1, 'mA'],
    [204, 0.1, 'V'], [205, 1, 'mA'], [279, 1, 'ms'], [283, 1, 'ms'], [751, 1, 'mA'],
  ]) {
    const register = get(growatt, address, 'INPUT_REGISTER');
    assert.equal(register.scaleFactor, scale, 'Growatt ' + address + ' scale');
    assert.equal(register.unit, unit, 'Growatt ' + address + ' unit');
  }

  const model = createGenericInverterModel(growatt);
  const device = {
    profile: growatt,
    model,
    configuration: { options: { ratingKw: 100, availabilityPct: 100, loadKw: 100 }, updateIntervalMs: 1000 },
    controlValues: new Map(),
    state: 'RUNNING',
  };
  const values = computeGenericInverter(device);
  assert.equal(values[get(growatt, 141, 'INPUT_REGISTER').key], 2, 'running PID status must be Normal');
  const pidCurrent = get(growatt, 126, 'INPUT_REGISTER');
  assert.ok(values[pidCurrent.key] >= -10 && values[pidCurrent.key] <= 10, 'PID leakage current must stay in the documented range');
  const dci = get(growatt, 201, 'INPUT_REGISTER');
  assert.deepEqual(encodeRegister(dci, values[dci.key]).rawValues, [1500]);
});

test('Deye V1.34 apparent power, temperature offset and trip-time scales match the manual', () => {
  const deye = byId.get('deye-nitrox-50kw');
  for (const address of [84, 85]) {
    const register = get(deye, address);
    assert.equal(register.scaleFactor, 0.1);
    assert.equal(register.unit, 'VA');
  }
  for (const address of [90, 91]) {
    const register = get(deye, address);
    assert.equal(register.scaleFactor, 0.1);
    assert.equal(register.offset, -100);
    assert.equal(register.unit, '°C');
    assert.deepEqual(encodeRegister(register, 50.5).rawValues, [1505]);
  }
  for (let address = 308; address <= 319; address += 1) {
    const register = get(deye, address);
    assert.equal(register.scaleFactor, 10);
    assert.equal(register.unit, 'ms');
  }
});

test('FoxESS numeric units are split into scaleFactor and unit; ambiguous current rows stay disabled', () => {
  const foxess = byId.get('foxess-r-v-h3plus');
  for (const register of foxess.registers) {
    assert.equal(/^\d/.test(register.unit || ''), false, 'FoxESS ' + register.address + ' has no embedded unit multiplier');
  }
  assert.equal(get(foxess, 40984).unit, 'V');
  assert.equal(get(foxess, 40984).scaleFactor, 1);
  assert.equal(get(foxess, 40988).unit, 'V');
  assert.equal(get(foxess, 40988).scaleFactor, 0.1);
  assert.equal(get(foxess, 40989).unit, 'A');
  assert.equal(get(foxess, 40989).scaleFactor, 0.01);
  assert.equal(get(foxess, 41657).unit, 'kWh');
  assert.equal(get(foxess, 41657).scaleFactor, 0.1);
  assert.equal(get(foxess, 41687).unit, 'ratio');
  assert.equal(get(foxess, 41687).scaleFactor, 0.001);
  for (const address of [40985, 40987, 41001]) {
    const register = get(foxess, address);
    assert.equal(register.enabled, false);
    assert.equal(register.unit, undefined);
  }
  assert.match(foxess.metadata.notes, /ambiguous unit text '0 01A'/);
});

test('GoodWe V1.3 meter connection status words are present and read-only', () => {
  const goodwe = byId.get('goodwe-hybrid');
  for (const [address, key] of [[1437, 'b_meter_connect_status_059d'], [1438, 'meter_connect_status_059e']]) {
    const register = get(goodwe, address, 'HOLDING_REGISTER');
    assert.equal(register.key, key);
    assert.equal(register.dataType, 'UINT16');
    assert.equal(register.length, 1);
    assert.equal(register.writable, false);
    assert.equal(register.enabled, true);
  }
});

test('ESINV V3.4 scaling and SOC/SOH fractional engineering values round-trip', () => {
  const esinv = byId.get('esinv-33000id-hybrid');
  for (const address of [33043, 33046, 33093, 33096]) {
    const register = get(esinv, address);
    assert.equal(register.scaleFactor, 0.1);
    assert.equal(register.unit, '°C');
  }
  assert.equal(get(esinv, 33281).scaleFactor, 0.01);
  assert.equal(get(esinv, 33281).unit, 'ratio');
  assert.equal(get(esinv, 33507).scaleFactor, 1);
  assert.equal(get(esinv, 33507).unit, 'ms');
  for (const address of [34200, 34201, 34216, 34217]) {
    assert.equal(get(esinv, address).scaleFactor, 0.001);
    assert.equal(get(esinv, address).unit, 'ratio');
  }
  assert.equal(get(esinv, 34203).unit, 'A');
  assert.equal(get(esinv, 34203).scaleFactor, 0.1);
  assert.equal(get(esinv, 43077).scaleFactor, 1);
  assert.equal(get(esinv, 43077).unit, undefined);
  for (const address of [43074, 43125, 43126]) {
    assert.equal(get(esinv, address).scaleFactor, 100);
    assert.equal(get(esinv, address).unit, 'W');
  }
  assert.equal(get(esinv, 43673).scaleFactor, 1);
  assert.equal(get(esinv, 43673).unit, '%');
  assert.equal(get(esinv, 44126).scaleFactor, 0.01);
  assert.equal(get(esinv, 44126).unit, '%');
  assert.match(esinv.metadata.notes, /normalized to 0.1 A/);

  const model = createGenericInverterModel(esinv);
  const device = {
    profile: esinv,
    model,
    configuration: { options: { ratingKw: 33, availabilityPct: 100, loadKw: 20 }, updateIntervalMs: 1000 },
    controlValues: new Map(),
    state: 'RUNNING',
  };
  const values = computeGenericInverter(device);
  const soc = get(esinv, 34200);
  const soh = get(esinv, 34201);
  assert.equal(values[soc.key], 0.785);
  assert.equal(values[soh.key], 0.972);
  assert.deepEqual(encodeRegister(soc, values[soc.key]).rawValues, [785]);
  assert.deepEqual(encodeRegister(soh, values[soh.key]).rawValues, [972]);
});


test('GoodWe grid-tied G3 and Growatt RTU II V1.05 stay separate from hybrid/MAX profiles', () => {
  const goodwe = byId.get('goodwe-xs-g3-grid');
  assert.equal(get(goodwe, 30127, 'HOLDING_REGISTER').dataType, 'UINT32');
  assert.equal(get(goodwe, 30127, 'HOLDING_REGISTER').scaleFactor, 0.001);
  assert.equal(get(goodwe, 40480, 'HOLDING_REGISTER').writable, true);
  assert.equal(goodwe.metadata.simulator.deviceKey, 'goodwe-grid');
  assert.equal(goodwe.metadata.simulator.unitId, 15);
  assert.equal(goodwe.metadata.simulator.maxPowerControlPercent, 100);
  assert.deepEqual(goodwe.metadata.simulator.readFunctionCodes, [3]);
  assert.deepEqual(goodwe.metadata.simulator.writeFunctionCodes, [16]);

  const growatt = byId.get('growatt-rtu-ii-v105');
  assert.equal(get(growatt, 0, 'HOLDING_REGISTER').key, 'remote_on_off');
  assert.equal(get(growatt, 3, 'HOLDING_REGISTER').key, 'active_power_rate');
  assert.equal(get(growatt, 35, 'INPUT_REGISTER').key, 'ac_output_power_high');
  assert.equal(get(growatt, 36, 'INPUT_REGISTER').key, 'ac_output_power_low');
  assert.equal(get(growatt, 37, 'INPUT_REGISTER').scaleFactor, 0.01);
  assert.equal(growatt.metadata.simulator.deviceKey, 'growattrtu');
  assert.equal(growatt.metadata.simulator.unitId, 16);
  assert.equal(growatt.metadata.simulator.maxPowerControlPercent, 100);
  assert.equal(growatt.metadata.simulator.powerControlMode, 'percent-255-unlimited');
});
