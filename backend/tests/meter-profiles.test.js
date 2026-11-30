'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {createRegisterProfileBodySchema}=require('../src/validators/register-profile.validator');
const {BUILTIN_PROFILES}=require('../src/seed/builtin-profiles');
const {CHINT_DTSU666_PROFILE,CN310_PROFILE,DJSF1352RN_PROFILE,EASTRON_SDM630_PROFILE,EASTRON_SDM630MCT_PROFILE,EASTRON_SDM630MCT_TCP_PROFILE,ISKRA_PROFILE,JANITZA_UMG96PA_PROFILE,JANITZA_UMG96RM_PROFILE,JANITZA_UMG96RME_PROFILE,JANITZA_UMG96RMPN_PROFILE,JANITZA_UMG96S2_PROFILE,KLEA_POWYS_PROFILE,LOVATO_DMG210_PROFILE,LOVATO_DMED330_PROFILE,METER_SIMULATOR_PROFILES,WM15_PROFILE}=require('../src/seed/meter-profiles');
const {simulatorDevices}=require('../src/simulator');
const {SIMULATOR_DEVICE_KEYS}=require('../src/validators/simulator.validator');
const {decodeRegister}=require('../src/modbus/register-decoder');

test('sixteen meter profiles validate and the complete device seed is included',()=>{
 for(const p of METER_SIMULATOR_PROFILES){const v=createRegisterProfileBodySchema.parse(p);assert.equal(v.registers.length,p.registers.length);assert.equal(new Set(v.registers.map(x=>x.key)).size,v.registers.length);}
 assert.equal(CN310_PROFILE.registers.length,34);assert.equal(WM15_PROFILE.registers.length,34);assert.equal(DJSF1352RN_PROFILE.registers.length,14);assert.equal(ISKRA_PROFILE.registers.length,73);assert.equal(KLEA_POWYS_PROFILE.registers.length,39);assert.equal(JANITZA_UMG96S2_PROFILE.registers.length,61);assert.equal(JANITZA_UMG96RM_PROFILE.registers.length,61);assert.equal(JANITZA_UMG96RME_PROFILE.registers.length,61);assert.equal(JANITZA_UMG96PA_PROFILE.registers.length,61);assert.equal(JANITZA_UMG96RMPN_PROFILE.registers.length,85);assert.equal(LOVATO_DMG210_PROFILE.registers.length,50);assert.equal(LOVATO_DMED330_PROFILE.registers.length,46);assert.equal(CHINT_DTSU666_PROFILE.registers.length,30);assert.equal(EASTRON_SDM630_PROFILE.registers.length,49);assert.equal(EASTRON_SDM630MCT_PROFILE.registers.length,69);assert.equal(EASTRON_SDM630MCT_TCP_PROFILE.registers.length,69);assert.equal(METER_SIMULATOR_PROFILES.length,16);assert.equal(BUILTIN_PROFILES.length,32);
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
 for(const k of ['cn310','wm15','djsf1352rn','iskra-mc3x0x','klea-powys','janitza-umg96-s2','janitza-umg96-rm','janitza-umg96-rm-e','janitza-umg96-pa','janitza-umg96-rm-pn','lovato-dmg210','lovato-dmed330','chint-dtsu666','eastron-sdm630-modbus','eastron-sdm630mct','eastron-sdm630mct-tcp']){const d=simulatorDevices[k];d.state='RUNNING';d.tick();assert.equal(d.capabilities().role,'meter');assert.ok(d.getValues().length>0);}
 const cn=new Map(simulatorDevices.cn310.getValues().map(x=>[x.registerKey,x.value]));assert.ok(cn.get('phase_a_voltage')>220&&cn.get('phase_a_voltage')<245);
 const wm=new Map(simulatorDevices.wm15.getValues().map(x=>[x.registerKey,x.value]));assert.ok(wm.get('voltage_l1_n')>220&&wm.get('voltage_l1_n')<245);
 const dj=new Map(simulatorDevices.djsf1352rn.getValues().map(x=>[x.registerKey,x.value]));assert.equal(dj.get('dc_voltage_value'),750);assert.equal(dj.get('power_value'),63750);assert.equal(dj.get('power_decimal_point'),4);
 assert.equal(simulatorDevices['iskra-mc3x0x'].configuration.options.ratedCurrentA,1000);
 const iskra=new Map(simulatorDevices['iskra-mc3x0x'].getValues().map(x=>[x.registerKey,x.value]));assert.ok(iskra.get('voltage_u1')>95&&iskra.get('voltage_u1')<105);assert.equal(iskra.get('power_factor_total'),95);assert.equal(iskra.get('internal_temperature'),36.5);
});
test('simulator key validator and runtime registry contain the same 32 devices',()=>{
 assert.deepEqual([...SIMULATOR_DEVICE_KEYS].sort(),Object.keys(simulatorDevices).sort());assert.equal(Object.keys(simulatorDevices).length,32);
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

test('remaining Janitza models use their model-specific read-only measurement maps',()=>{
 const janitza=[JANITZA_UMG96RM_PROFILE,JANITZA_UMG96RME_PROFILE,JANITZA_UMG96PA_PROFILE,JANITZA_UMG96RMPN_PROFILE];
 for(const p of janitza){
  assert.deepEqual(p.metadata.simulator.readFunctionCodes,[3]);
  assert.deepEqual(p.metadata.simulator.writeFunctionCodes,[]);
  assert.ok(p.registers.every(r=>r.registerType==='HOLDING_REGISTER'&&!r.writable));
  assert.equal(p.registers.find(r=>r.address===19000).dataType,'FLOAT32');
  assert.equal(p.registers.find(r=>r.address===19120).dataType,'FLOAT32');
 }
 assert.equal(JANITZA_UMG96RM_PROFILE.metadata.simulator.unitId,25);
 assert.equal(JANITZA_UMG96RME_PROFILE.metadata.simulator.unitId,26);
 assert.equal(JANITZA_UMG96PA_PROFILE.metadata.simulator.unitId,27);
 assert.equal(JANITZA_UMG96RMPN_PROFILE.metadata.simulator.unitId,28);
 const pa=new Map(JANITZA_UMG96PA_PROFILE.registers.map(r=>[r.key,r]));
 assert.equal(pa.get('reactive_energy_l1').address,19086);
 assert.equal(JANITZA_UMG96PA_PROFILE.metadata.simulator.registerValues.reactive_energy_l1,'janitzaInductiveEnergyL1Varh');
 const pn=new Map(JANITZA_UMG96RMPN_PROFILE.registers.map(r=>[r.key,r]));
 assert.equal(pn.get('extension_i4_current').address,10000);
 assert.equal(pn.get('extension_temperature_2').address,10008);
 assert.equal(pn.get('extension_digital_input_1').address,10010);
 assert.equal(pn.get('extension_digital_output_5').address,20052);
 assert.equal(pn.get('extension_digital_output_3_condition').address,10082);
 assert.equal(pn.get('extension_digital_input_4_status').address,10135);
 assert.equal(pn.get('extension_i4_overrange_status').address,10136);
 assert.equal(pn.get('extension_digital_inputs_3_6_status').address,10138);
 const device=simulatorDevices['janitza-umg96-rm-pn'];device.state='RUNNING';device.tick();
 const values=new Map(device.getValues().map(v=>[v.registerKey,v.value]));
 assert.equal(values.get('extension_i4_current'),0.6);
 assert.equal(values.get('extension_digital_input_1'),1);
});

test('Lovato DMG210 and DMED330 expose only documented read-only core maps',()=>{
 const dmg=LOVATO_DMG210_PROFILE,dm=new Map(dmg.registers.map(r=>[r.key,r]));
 assert.equal(dmg.metadata.simulator.unitId,29);assert.deepEqual(dmg.metadata.simulator.readFunctionCodes,[4]);
 assert.deepEqual(dmg.metadata.simulator.writeFunctionCodes,[]);
 assert.equal(dm.get('voltage_l1_n').address,0x0001);
 assert.equal(dm.get('active_power_l2').address,0x0015);
 assert.equal(dm.get('frequency').address,0x0031);assert.equal(dm.get('frequency').scaleFactor,0.01);
 assert.equal(dm.get('energy_active_import_total_32').address,0x1a1f);
 assert.equal(dm.get('energy_active_import_total_64').address,0x1b1f);
 assert.equal(dm.get('energy_apparent_total_64').address,0x1b2f);
 assert.equal(dm.get('energy_active_import_partial_64').address,0x1b33);
 assert.equal(dm.get('energy_reactive_export_partial_64').address,0x1b3f);
 assert.equal(dm.get('energy_apparent_partial_64').address,0x1b43);
 assert.equal(dm.get('equivalent_phase_voltage').address,0x0033);
 assert.equal(dm.get('equivalent_phase_to_phase_voltage').address,0x0035);
 assert.equal(dm.get('equivalent_current').address,0x0037);
 assert.equal(dm.get('thd_voltage_l1').address,0x0053);
 assert.equal(dm.get('thd_voltage_l2').address,0x0055);
 assert.equal(dm.has('thd_current_l3'),false);
 assert.equal(dm.has('thd_voltage_l1_l2'),false);
 assert.equal(dm.get('hour_meter_total').unit,'s');
 assert.equal(dm.get('energy_active_import_total_64').dataType,'UINT64');
 assert.ok(dmg.registers.every(r=>r.registerType==='INPUT_REGISTER'&&!r.writable));

 const dmed=LOVATO_DMED330_PROFILE,em=new Map(dmed.registers.map(r=>[r.key,r]));
 assert.equal(dmed.metadata.simulator.unitId,30);assert.deepEqual(dmed.metadata.simulator.readFunctionCodes,[4]);
 assert.deepEqual(dmed.metadata.simulator.writeFunctionCodes,[]);
 assert.equal(em.get('phase_voltage_l1').address,1);
 assert.equal(em.get('frequency').address,0x0031);assert.equal(em.get('frequency').scaleFactor,0.001);
 assert.equal(em.get('energy_active_import_total').address,0x1b1f);
 assert.equal(em.get('energy_active_import_total').dataType,'UINT64');
 assert.ok(dmed.registers.every(r=>r.registerType==='INPUT_REGISTER'&&!r.writable));

 const dmgDevice=simulatorDevices['lovato-dmg210'];dmgDevice.state='RUNNING';dmgDevice.tick();
 const dmgValues=new Map(dmgDevice.getValues().map(v=>[v.registerKey,v.value]));
 assert.ok(dmgValues.get('voltage_l1_n')>220&&dmgValues.get('voltage_l1_n')<245);
 assert.equal(dmgValues.get('phase_sequence_ok'),1);
 const dmedDevice=simulatorDevices['lovato-dmed330'];dmedDevice.state='RUNNING';dmedDevice.tick();
 const dmedValues=new Map(dmedDevice.getValues().map(v=>[v.registerKey,v.value]));
 assert.ok(dmedValues.get('phase_voltage_l1')>220&&dmedValues.get('phase_voltage_l1')<245);
 assert.ok(dmedValues.get('frequency')>49&&dmedValues.get('frequency')<51);
 const words=dmedDevice.createVector().getMultipleInputRegisters(1,2,30);
 assert.ok(Number.isInteger(words[0])&&Number.isInteger(words[1]));
});


test('CHINT DTSU666 uses the official FC03 FLOAT32 measurement table only',()=>{
 const p=CHINT_DTSU666_PROFILE,m=new Map(p.registers.map(r=>[r.key,r]));
 assert.equal(p.metadata.simulator.unitId,31);assert.deepEqual(p.metadata.simulator.readFunctionCodes,[3]);
 assert.deepEqual(p.metadata.simulator.writeFunctionCodes,[]);assert.equal(p.registers.length,30);
 assert.equal(m.get('line_ab_voltage').address,0x2000);assert.equal(m.get('line_ab_voltage').scaleFactor,0.1);
 assert.equal(m.get('phase_a_current').address,0x200c);assert.equal(m.get('phase_a_current').scaleFactor,0.001);
 assert.equal(m.get('total_active_power').address,0x2012);assert.equal(m.get('total_active_power').scaleFactor,0.1);
 assert.equal(m.get('frequency').address,0x2044);assert.equal(m.get('frequency').scaleFactor,0.01);
 assert.equal(m.get('energy_import_total').address,0x101e);assert.equal(m.get('energy_export_total').address,0x1028);
 assert.ok(p.registers.every(r=>r.registerType==='HOLDING_REGISTER'&&r.dataType==='FLOAT32'&&r.wordOrder==='BIG_ENDIAN'&&!r.writable));
 const d=simulatorDevices['chint-dtsu666'];d.state='RUNNING';d.tick();
 const values=new Map(d.getValues().map(v=>[v.registerKey,v.value]));
 assert.ok(values.get('phase_a_voltage')>220&&values.get('phase_a_voltage')<245);
 assert.ok(values.get('total_active_power')>0);assert.ok(values.get('energy_import_total')>0);
 const words=d.createVector().getMultipleHoldingRegisters(0x2000,2,31);
 const decoded=decodeRegister(m.get('line_ab_voltage'),words);
 assert.ok(Math.abs(decoded.value-values.get('line_ab_voltage'))<0.01);
});

test('Eastron SDM630 family uses FC04 input maps with read-only FLOAT32 measurements',()=>{
 const profiles=[EASTRON_SDM630_PROFILE,EASTRON_SDM630MCT_PROFILE,EASTRON_SDM630MCT_TCP_PROFILE];
 const keys=['eastron-sdm630-modbus','eastron-sdm630mct','eastron-sdm630mct-tcp'];
 const ids=[32,33,34];
 for(let i=0;i<profiles.length;i++){
  const p=profiles[i],m=new Map(p.registers.map(r=>[r.key,r]));
  assert.equal(p.metadata.simulator.unitId,ids[i]);assert.deepEqual(p.metadata.simulator.readFunctionCodes,[4]);
  assert.deepEqual(p.metadata.simulator.writeFunctionCodes,[]);
  assert.ok(p.registers.every(r=>r.registerType==='INPUT_REGISTER'&&r.dataType==='FLOAT32'&&r.wordOrder==='BIG_ENDIAN'&&!r.writable));
  assert.equal(m.get('voltage_l1_n').address,0);assert.equal(m.get('frequency').address,0x46);
  assert.equal(m.get('energy_import_active').address,0x48);assert.equal(m.get('voltage_l1_l2').address,0xc8);
  const d=simulatorDevices[keys[i]];d.state='RUNNING';d.tick();
  const values=new Map(d.getValues().map(v=>[v.registerKey,v.value]));
  assert.ok(values.get('voltage_l1_n')>220&&values.get('voltage_l1_n')<245);
  assert.ok(values.get('total_active_power')>0);assert.ok(values.get('energy_import_active')>0);
  const words=d.createVector().getMultipleInputRegisters(0,2,ids[i]);
  const decoded=decodeRegister(m.get('voltage_l1_n'),words);
  assert.ok(Math.abs(decoded.value-values.get('voltage_l1_n'))<0.01);
 }
 const mct=new Map(EASTRON_SDM630MCT_PROFILE.registers.map(r=>[r.key,r]));
 assert.equal(mct.get('energy_total_active').address,0x156);
 assert.equal(mct.get('energy_import_active_l1').address,0x15a);
 assert.equal(mct.get('energy_total_reactive_l3').address,0x17c);
 assert.equal(EASTRON_SDM630MCT_TCP_PROFILE.registers.some(r=>r.dataType==='INT64'),false,
  'extended Int64 block stays excluded until its word-order contract is documented');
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
