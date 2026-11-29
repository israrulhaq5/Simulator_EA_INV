'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { SICES_MC200_PROFILE } = require('../src/seed/sices-mc200.profile');
const { simulatorDevices } = require('../src/simulator');

test('SICES MC200 profile imports only documented read-only input registers', () => {
  const p = SICES_MC200_PROFILE;
  assert.equal(p.identifier, 'sices-mc200-v1');
  assert.equal(p.metadata.simulator.unitId, 23);
  assert.deepEqual(p.metadata.simulator.readFunctionCodes, [4]);
  assert.deepEqual(p.metadata.simulator.writeFunctionCodes, []);
  assert.equal(p.registers.length, 65);
  assert.ok(p.registers.every(r => r.registerType === 'INPUT_REGISTER' && !r.writable));
  const byKey = new Map(p.registers.map(r => [r.key, r]));
  assert.equal(byKey.get('mains_voltage_l1_l2').address, 1);
  assert.equal(byKey.get('mains_voltage_l1_l2').dataType, 'UINT32');
  assert.equal(byKey.get('mains_voltage_l1_l2').scaleFactor, 1 / 256);
  assert.equal(byKey.get('active_power_l1').address, 31);
  assert.equal(byKey.get('active_power_l1').dataType, 'INT32');
  assert.equal(byKey.get('power_factor_total').address, 69);
  assert.equal(byKey.get('engine_battery_voltage').address, 74);
  assert.match(p.metadata.notes, /holding-register password, breaker, emergency-stop/);
});

test('SICES MC200 simulator exposes controller capability and FC04 telemetry only', () => {
  const d = simulatorDevices['sices-mc200'];
  d.state = 'RUNNING';
  d.tick();
  assert.equal(d.capabilities().role, 'controller');
  assert.deepEqual(d.capabilities().readFunctionCodes, [4]);
  assert.deepEqual(d.capabilities().writeFunctionCodes, []);
  const vector = d.createVector();
  assert.equal(vector.getMultipleInputRegisters(1, 2, 23).length, 2);
  assert.throws(() => vector.getMultipleHoldingRegisters(1, 1, 23), e => e.modbusErrorCode === 0x01);
  assert.throws(() => vector.setRegister(1, 1, 23), e => e.modbusErrorCode === 0x01);
  const values = new Map(d.getValues().map(v => [v.registerKey, v.value]));
  assert.ok(values.get('mains_voltage_l1_l2') > 390 && values.get('mains_voltage_l1_l2') < 420);
  assert.ok(values.get('engine_battery_voltage') > 20);
  d.state = 'STOPPED';
  d.model = d.createModel();
  d.memory.clear();
  d.values.clear();
});
