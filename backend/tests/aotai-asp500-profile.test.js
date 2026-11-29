'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { AOTAI_ASP500_PROFILE } = require('../src/seed/extended-inverter-profiles');
const { simulatorDevices } = require('../src/simulator');
const { decodeRegister } = require('../src/modbus/register-decoder');

test('AOTAI ASP-500/630KTL FC03 profile follows protocol 1.5.8.1 high-power scales', () => {
  const profile = AOTAI_ASP500_PROFILE;
  const byKey = new Map(profile.registers.map((register) => [register.key, register]));
  assert.equal(profile.model, 'ASP-500KTL');
  assert.deepEqual(profile.metadata.simulator.readFunctionCodes, [3]);
  assert.deepEqual(profile.metadata.simulator.writeFunctionCodes, []);
  assert.equal(profile.metadata.simulator.unitId, 19);
  assert.equal(profile.metadata.simulator.ratingKw, 500);
  assert.equal(byKey.get('phase_a_voltage').address, 10);
  assert.equal(byKey.get('phase_a_voltage').scaleFactor, 0.1);
  assert.equal(byKey.get('phase_a_current').address, 13);
  assert.equal(byKey.get('phase_a_current').scaleFactor, 0.05);
  assert.equal(byKey.get('grid_frequency').address, 16);
  assert.equal(byKey.get('grid_frequency').scaleFactor, 0.01);
  assert.equal(byKey.get('ac_active_power').address, 17);
  assert.equal(byKey.get('ac_active_power').scaleFactor, 0.1);
  assert.equal(byKey.get('mppt1_power').scaleFactor, 20);
  assert.equal(byKey.get('total_energy').address, 24);
  assert.equal(byKey.get('total_energy').length, 2);
  assert.ok(profile.registers.every((register) => !register.writable));
  assert.ok(!byKey.has('remote_start_stop'));
  assert.ok(!byKey.has('active_power_control_command'));
});

test('AOTAI simulator serves documented FC03 telemetry and rejects FC06 writes', () => {
  const device = simulatorDevices['aotai-asp500'];
  device.state = 'RUNNING';
  device.startedAt = new Date();
  device.model.startedAt = device.startedAt;
  device.tick();
  const vector = device.createVector();
  const voltage = decodeRegister(
    device.profile.registers.find((register) => register.key === 'phase_a_voltage'),
    vector.getMultipleHoldingRegisters(10, 1, 19),
  );
  assert.ok(voltage.value > 220 && voltage.value < 245);
  assert.throws(() => vector.setRegister(0x29, 900, 19), (error) => error.modbusErrorCode === 0x01);
  device.state = 'STOPPED';
  device.model = device.createModel();
  device.memory.clear();
  device.values.clear();
});

test('AOTAI ASP-630KTL uses its documented 25-watt MPPT power count', () => {
  const { AOTAI_ASP630_PROFILE } = require('../src/seed/extended-inverter-profiles');
  const byKey = new Map(AOTAI_ASP630_PROFILE.registers.map((register) => [register.key, register]));
  assert.equal(AOTAI_ASP630_PROFILE.model, 'ASP-630KTL');
  assert.equal(AOTAI_ASP630_PROFILE.metadata.simulator.unitId, 20);
  assert.equal(AOTAI_ASP630_PROFILE.metadata.simulator.ratingKw, 630);
  for (const key of ['mppt1_power', 'mppt2_power', 'mppt3_power', 'mppt4_power']) {
    assert.equal(byKey.get(key).scaleFactor, 25, key);
  }
  assert.deepEqual(AOTAI_ASP630_PROFILE.metadata.simulator.writeFunctionCodes, []);
});
