'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { SOLIS_GRID_TIED_PROFILE } = require('../src/seed/extended-inverter-profiles');
const { simulatorDevices } = require('../src/simulator');

test('legacy Solis grid-tied profile follows FC04 3X offset and 35000 no-offset rules', () => {
  const p = SOLIS_GRID_TIED_PROFILE;
  const byKey = new Map(p.registers.map(r => [r.key, r]));
  assert.equal(p.model, 'Grid-tied 3-phase protocol type 1020 / protocol model 10 (INV-3000ID / EPM-36000ID family)');
  assert.deepEqual(p.metadata.simulator.readFunctionCodes, [4]);
  assert.deepEqual(p.metadata.simulator.writeFunctionCodes, []);
  assert.equal(p.metadata.simulator.unitId, 22);
  assert.equal(byKey.get('model_id_35000').address, 35000);
  assert.equal(byKey.get('product_model').address, 2999);
  assert.equal(byKey.get('active_power').address, 3004);
  assert.equal(byKey.get('active_power').length, 2);
  assert.equal(byKey.get('active_power').scaleFactor, 1);
  assert.equal(byKey.get('phase_a_voltage').address, 3033);
  assert.equal(byKey.get('grid_frequency').address, 3042);
  assert.ok(p.registers.every(r => r.registerType === 'INPUT_REGISTER' && !r.writable));
  assert.ok(!byKey.has('power_limit_switch'));
});

test('legacy Solis grid-tied simulator serves FC04 reads and rejects FC03/FC06', () => {
  const d = simulatorDevices['solis-grid'];
  d.state = 'RUNNING';
  d.tick();
  const vector = d.createVector();
  assert.ok(vector.getMultipleInputRegisters(3033, 1, 22).length === 1);
  assert.throws(() => vector.getMultipleHoldingRegisters(3033, 1, 22), e => e.modbusErrorCode === 0x01);
  assert.throws(() => vector.setRegister(3033, 1, 22), e => e.modbusErrorCode === 0x01);
  d.state = 'STOPPED';
  d.model = d.createModel();
  d.memory.clear();
  d.values.clear();
});
