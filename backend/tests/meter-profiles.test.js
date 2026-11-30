'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {createRegisterProfileBodySchema}=require('../src/validators/register-profile.validator');
const {BUILTIN_PROFILES}=require('../src/seed/builtin-profiles');
const {CN310_PROFILE,DJSF1352RN_PROFILE,ISKRA_PROFILE,JANITZA_UMG96S2_PROFILE,KLEA_POWYS_PROFILE,METER_SIMULATOR_PROFILES,WM15_PROFILE}=require('../src/seed/meter-profiles');
const {simulatorDevices}=require('../src/simulator');
const {SIMULATOR_DEVICE_KEYS}=require('../src/validators/simulator.validator');
const {decodeRegister}=require('../src/modbus/register-decoder');

test('six new meter profiles validate and the complete device seed is included',()=>{
 for(const p of METER_SIMULATOR_PROFILES){const v=createRegisterProfileBodySchema.parse(p);assert.equal(v.registers.length,p.registers.length);assert.equal(new Set(v.registers.map(x=>x.key)).size,v.registers.length);}
 assert.equal(CN310_PROFILE.registers.length,34);assert.equal(WM15_PROFILE.registers.length,34);assert.equal(DJSF1352RN_PROFILE.registers.length,14);assert.equal(ISKRA_PROFILE.registers.length,73);assert.equal(KLEA_POWYS_PROFILE.registers.length,39);assert.equal(JANITZA_UMG96S2_PROFILE.registers.length,61);assert.equal(BUILTIN_PROFILES.length,22);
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
 for(const k of ['cn310','wm15','djsf1352rn','iskra-mc3x0x','klea-powys','janitza-umg96-s2']){const d=simulatorDevices[k];d.state='RUNNING';d.tick();assert.equal(d.capabilities().role,'meter');assert.ok(d.getValues().length>0);}
 const cn=new Map(simulatorDevices.cn310.getValues().map(x=>[x.registerKey,x.value]));assert.ok(cn.get('phase_a_voltage')>220&&cn.get('phase_a_voltage')<245);
 const wm=new Map(simulatorDevices.wm15.getValues().map(x=>[x.registerKey,x.value]));assert.ok(wm.get('voltage_l1_n')>220&&wm.get('voltage_l1_n')<245);
 const dj=new Map(simulatorDevices.djsf1352rn.getValues().map(x=>[x.registerKey,x.value]));assert.equal(dj.get('dc_voltage_value'),750);assert.equal(dj.get('power_value'),63750);assert.equal(dj.get('power_decimal_point'),4);
 assert.equal(simulatorDevices['iskra-mc3x0x'].configuration.options.ratedCurrentA,1000);
 const iskra=new Map(simulatorDevices['iskra-mc3x0x'].getValues().map(x=>[x.registerKey,x.value]));assert.ok(iskra.get('voltage_u1')>95&&iskra.get('voltage_u1')<105);assert.equal(iskra.get('power_factor_total'),95);assert.equal(iskra.get('internal_temperature'),36.5);
});
test('simulator key validator and runtime registry contain the same 22 devices',()=>{
 assert.deepEqual([...SIMULATOR_DEVICE_KEYS].sort(),Object.keys(simulatorDevices).sort());assert.equal(Object.keys(simulatorDevices).length,22);
});

test('Iskra MC3x0x normalized table follows manual V8.00 addresses, T16/T17 widths and FC04',()=>{
 const m=new Map(ISKRA_PROFILE.registers.map(r=>[r.key,r]));
 assert.deepEqual(ISKRA_PROFILE.metadata.simulator.readFunctionCodes,[4]);
 assert.equal(ISKRA_PROFILE.metadata.simulator.unitId,17);
 assert.equal(m.get('voltage_u1').address,801);assert.equal(m.get('voltage_u1').dataType,'UINT16');assert.equal(m.get('voltage_u1').scaleFactor,0.01);
 assert.equal(ISKRA_PROFILE.metadata.addressReferenceBase,30000);
 assert.equal(m.get('active_power_p1').address,816);assert.equal(m.get('active_power_p1').dataType,'INT16');
 assert.equal(m.get('power_factor_total').address,831);assert.equal(m.get('frequency_normalized').address,843);
 assert.equal(m.get('energy_counter_1').address,870);assert.equal(m.get('active_tariff').address,879);assert.equal(m.get('internal_temperature').address,880);
 assert.ok(ISKRA_PROFILE.metadata.notes.includes('T5/T6/T7'));
 assert.ok(ISKRA_PROFILE.registers.every(r=>r.registerType==='INPUT_REGISTER'&&!r.writable));
});

test('Janitza UMG 96-S2 follows the manufacturer FLOAT32 measurement table and FC03 worked example',()=>{
 const p=JANITZA_UMG96S2_PROFILE,m=new Map(p.registers.map(r=>[r.key,r]));
 assert.equal(p.metadata.simulator.unitId,24);assert.deepEqual(p.metadata.simulator.readFunctionCodes,[3]);assert.deepEqual(p.metadata.simulator.writeFunctionCodes,[]);
 assert.equal(p.maxReadQuantity,125);assert.equal(p.registers.length,61);
 assert.equal(m.get('voltage_l1_n').address,19000);assert.equal(m.get('frequency').address,19050);assert.equal(m.get('thd_current_l3').address,19120);
 assert.ok(p.registers.every(r=>r.registerType==='HOLDING_REGISTER'&&r.dataType==='FLOAT32'&&r.length===2&&r.byteOrder==='BIG_ENDIAN'&&r.wordOrder==='BIG_ENDIAN'&&!r.writable));
 const d=simulatorDevices['janitza-umg96-s2'];d.state='RUNNING';d.tick();
 const values=new Map(d.getValues().map(v=>[v.registerKey,v.value]));
 assert.ok(values.get('voltage_l1_n')>220&&values.get('voltage_l1_n')<245);
 assert.equal(values.get('rotation_field'),1);
 assert.ok(values.get('active_energy_total')>0);
 const words=d.createVector().getMultipleHoldingRegisters(19000,2,24);
 const decoded=decodeRegister(m.get('voltage_l1_n'),words);
 assert.ok(Math.abs(decoded.value-values.get('voltage_l1_n'))<0.001,'wire words decode using documented Motorola order within FLOAT32 precision');
 assert.ok(values.get('thd_voltage_l1_n')>0);
});

test('KLEA / POWYS profile follows the manual FC03 FLOAT32 read-only core table',()=>{
 const m=new Map(KLEA_POWYS_PROFILE.registers.map(r=>[r.key,r]));
 assert.deepEqual(KLEA_POWYS_PROFILE.metadata.simulator.readFunctionCodes,[3]);
 assert.equal(KLEA_POWYS_PROFILE.metadata.simulator.unitId,21);
 assert.equal(m.get('phase_a_voltage').address,0);
 assert.equal(m.get('phase_a_voltage').dataType,'FLOAT32');
 assert.equal(m.get('phase_a_voltage').length,2);
 assert.equal(m.get('phase_c_thdi').address,58);
 assert.equal(m.get('average_voltage_ln').address,60);
 assert.equal(m.get('neutral_current').address,76);
 assert.ok(KLEA_POWYS_PROFILE.registers.every(r=>r.registerType==='HOLDING_REGISTER'&&!r.writable));
 assert.match(KLEA_POWYS_PROFILE.metadata.notes,/word-order convention/);
 const d=simulatorDevices['klea-powys'];d.state='RUNNING';d.tick();
 const values=new Map(d.getValues().map(v=>[v.registerKey,v.value]));
 assert.ok(values.get('phase_a_voltage')>220&&values.get('phase_a_voltage')<245);
 assert.ok(Number.isFinite(values.get('total_active_power')));
});
