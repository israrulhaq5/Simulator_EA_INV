'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {createRegisterProfileBodySchema}=require('../src/validators/register-profile.validator');
const {BUILTIN_PROFILES}=require('../src/seed/builtin-profiles');
const {CN310_PROFILE,DJSF1352RN_PROFILE,METER_SIMULATOR_PROFILES,WM15_PROFILE}=require('../src/seed/meter-profiles');
const {simulatorDevices}=require('../src/simulator');
const {SIMULATOR_DEVICE_KEYS}=require('../src/validators/simulator.validator');

test('three new meter profiles validate and are included in the built-in seed',()=>{
 for(const p of METER_SIMULATOR_PROFILES){const v=createRegisterProfileBodySchema.parse(p);assert.equal(v.registers.length,p.registers.length);assert.equal(new Set(v.registers.map(x=>x.key)).size,v.registers.length);}
 assert.equal(CN310_PROFILE.registers.length,33);assert.equal(WM15_PROFILE.registers.length,34);assert.equal(DJSF1352RN_PROFILE.registers.length,14);assert.equal(BUILTIN_PROFILES.length,16);
});
test('CN310 uses FC03 measurement addresses and documented scaling',()=>{
 const m=new Map(CN310_PROFILE.registers.map(r=>[r.key,r]));assert.deepEqual(CN310_PROFILE.metadata.simulator.readFunctionCodes,[3]);
 assert.equal(m.get('phase_a_voltage').address,0x42);assert.equal(m.get('phase_a_voltage').scaleFactor,0.0001);
 assert.equal(m.get('total_active_power').address,0x6a);assert.equal(m.get('total_active_power').dataType,'INT32');
 assert.equal(m.get('frequency').address,0x80);assert.equal(m.get('frequency').scaleFactor,0.01);
});
test('WM15 uses physical addresses, FC04 and little-word-first 32-bit quantities',()=>{
 const m=new Map(WM15_PROFILE.registers.map(r=>[r.key,r]));assert.deepEqual(WM15_PROFILE.metadata.simulator.readFunctionCodes,[4]);assert.equal(WM15_PROFILE.maxReadQuantity,32);
 assert.equal(m.get('voltage_l1_n').address,0);assert.equal(m.get('voltage_l1_n').wordOrder,'LITTLE_ENDIAN');assert.equal(m.get('voltage_l1_n').byteOrder,'BIG_ENDIAN');
 assert.equal(m.get('current_l1').address,12);assert.equal(m.get('total_positive_active_energy').address,52);
 assert.ok(WM15_PROFILE.registers.every(r=>r.registerType==='INPUT_REGISTER'));
});
test('DJSF1352-RN uses FC03 DC telemetry and high-word-first 32-bit energy',()=>{
 const m=new Map(DJSF1352RN_PROFILE.registers.map(r=>[r.key,r]));assert.deepEqual(DJSF1352RN_PROFILE.metadata.simulator.readFunctionCodes,[3]);
 assert.equal(m.get('dc_voltage_value').address,0);assert.equal(m.get('dc_current_value').address,2);assert.equal(m.get('power_value').scaleFactor,10);
 assert.equal(m.get('total_positive_active_energy').address,12);assert.equal(m.get('total_positive_active_energy').wordOrder,'BIG_ENDIAN');
});
test('new meter simulators produce values and correct meter roles',()=>{
 for(const k of ['cn310','wm15','djsf1352rn']){const d=simulatorDevices[k];d.state='RUNNING';d.tick();assert.equal(d.capabilities().role,'meter');assert.ok(d.getValues().length>0);}
 const cn=new Map(simulatorDevices.cn310.getValues().map(x=>[x.registerKey,x.value]));assert.ok(cn.get('phase_a_voltage')>220&&cn.get('phase_a_voltage')<245);
 const wm=new Map(simulatorDevices.wm15.getValues().map(x=>[x.registerKey,x.value]));assert.ok(wm.get('voltage_l1_n')>220&&wm.get('voltage_l1_n')<245);
 const dj=new Map(simulatorDevices.djsf1352rn.getValues().map(x=>[x.registerKey,x.value]));assert.equal(dj.get('dc_voltage_value'),750);assert.equal(dj.get('power_value'),63750);assert.equal(dj.get('power_decimal_point'),4);
});
test('simulator key validator and runtime registry contain the same 16 devices',()=>{
 assert.deepEqual([...SIMULATOR_DEVICE_KEYS].sort(),Object.keys(simulatorDevices).sort());assert.equal(Object.keys(simulatorDevices).length,16);
});
