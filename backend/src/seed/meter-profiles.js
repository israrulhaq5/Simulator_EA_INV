'use strict';
const { expectedWordLength } = require('../utils/register-length');
const R=(address,key,name,dataType,scaleFactor,unit,group,registerType='HOLDING_REGISTER',wordOrder='BIG_ENDIAN')=>({
 key,name,description:name,registerType,address,dataType,length:expectedWordLength(dataType),
 byteOrder:'BIG_ENDIAN',wordOrder,bitIndex:0,scaleFactor:scaleFactor??1,offset:0,
 ...(unit?{unit}:{}),group,writable:false,enabled:true,sortOrder:address,
});
const P=(identifier,name,manufacturer,model,source,notes,meterKind,deviceKey,unitId,readFunctionCodes,maxReadQuantity,registers,registerValues,addressReferenceBase=null)=>Object.freeze({
 identifier,name,description:source+'. '+registers.length+' documented read-only register definitions are simulated.',
 manufacturer,model,registers:Object.freeze(registers.map(Object.freeze)),isActive:true,maxReadQuantity,
 tags:Object.freeze(['meter',deviceKey,'built-in','manual-mapped']),
 metadata:Object.freeze({profileVersion:2,source,notes,registerCount:registers.length,...(Number.isInteger(addressReferenceBase)?{addressReferenceBase}:{}),
  simulator:Object.freeze({genericMeter:true,meterKind,deviceKey,unitId,readFunctionCodes:Object.freeze(readFunctionCodes),
   writeFunctionCodes:Object.freeze([]),registerValues:Object.freeze(registerValues)})}),
});
const CN=[
 R(0x42,'phase_a_voltage','A phase voltage','UINT32',0.0001,'V','Voltage'),
 R(0x44,'phase_b_voltage','B phase voltage','UINT32',0.0001,'V','Voltage'),
 R(0x46,'phase_c_voltage','C phase voltage','UINT32',0.0001,'V','Voltage'),
 R(0x48,'average_phase_voltage','Average phase voltage','UINT32',0.0001,'V','Voltage'),
 R(0x4a,'phase_voltage_unbalance','Phase voltage unbalance','UINT32',0.01,'%','Voltage'),
 R(0x4c,'line_ab_voltage','AB line voltage','UINT32',0.0001,'V','Voltage'),
 R(0x4e,'line_bc_voltage','BC line voltage','UINT32',0.0001,'V','Voltage'),
 R(0x50,'line_ca_voltage','CA line voltage','UINT32',0.0001,'V','Voltage'),
 R(0x52,'average_line_voltage','Average line voltage','UINT32',0.0001,'V','Voltage'),
 R(0x54,'zero_sequence_voltage','Zero-sequence voltage','UINT32',0.0001,'V','Voltage'),
 R(0x56,'line_voltage_unbalance','Line voltage unbalance','UINT32',0.01,'%','Voltage'),
 R(0x58,'phase_a_current','A phase current','UINT32',0.0001,'A','Current'),
 R(0x5a,'phase_b_current','B phase current','UINT32',0.0001,'A','Current'),
 R(0x5c,'phase_c_current','C phase current','UINT32',0.0001,'A','Current'),
 R(0x5e,'average_current','Average current','UINT32',0.0001,'A','Current'),
 R(0x60,'zero_sequence_current','Zero-sequence current','UINT32',0.0001,'A','Current'),
 R(0x62,'current_unbalance','Current unbalance','UINT32',0.01,'%','Current'),
 R(0x64,'phase_a_active_power','A phase active power','INT32',0.0001,'kW','Power'),
 R(0x66,'phase_b_active_power','B phase active power','INT32',0.0001,'kW','Power'),
 R(0x68,'phase_c_active_power','C phase active power','INT32',0.0001,'kW','Power'),
 R(0x6a,'total_active_power','Total active power','INT32',0.0001,'kW','Power'),
 R(0x6c,'phase_a_reactive_power','A phase reactive power','INT32',0.0001,'kvar','Power'),
 R(0x6e,'phase_b_reactive_power','B phase reactive power','INT32',0.0001,'kvar','Power'),
 R(0x70,'phase_c_reactive_power','C phase reactive power','INT32',0.0001,'kvar','Power'),
 R(0x72,'total_reactive_power','Total reactive power','INT32',0.0001,'kvar','Power'),
 R(0x74,'phase_a_apparent_power','A phase apparent power','UINT32',0.0001,'kVA','Power'),
 R(0x76,'phase_b_apparent_power','B phase apparent power','UINT32',0.0001,'kVA','Power'),
 R(0x78,'phase_c_apparent_power','C phase apparent power','UINT32',0.0001,'kVA','Power'),
 R(0x7a,'total_apparent_power','Total apparent power','UINT32',0.0001,'kVA','Power'),
 R(0x7c,'phase_a_power_factor','A phase power factor','INT16',0.001,'PF','Power'),
 R(0x7d,'phase_b_power_factor','B phase power factor','INT16',0.001,'PF','Power'),
 R(0x7e,'phase_c_power_factor','C phase power factor','INT16',0.001,'PF','Power'),
 R(0x7f,'total_power_factor','Total power factor','INT16',0.001,'PF','Power'),
 R(0x80,'frequency','Frequency','UINT16',0.01,'Hz','Power'),
];
const CN_VALUES={
 phase_a_voltage:'phaseVoltageA',phase_b_voltage:'phaseVoltageB',phase_c_voltage:'phaseVoltageC',
 average_phase_voltage:'averagePhaseVoltage',phase_voltage_unbalance:'phaseVoltageUnbalancePct',
 line_ab_voltage:'lineVoltageAB',line_bc_voltage:'lineVoltageBC',line_ca_voltage:'lineVoltageCA',
 average_line_voltage:'averageLineVoltage',zero_sequence_voltage:'zeroSequenceVoltage',line_voltage_unbalance:'lineVoltageUnbalancePct',
 phase_a_current:'phaseCurrentA',phase_b_current:'phaseCurrentB',phase_c_current:'phaseCurrentC',
 average_current:'averageCurrent',zero_sequence_current:'zeroSequenceCurrent',current_unbalance:'currentUnbalancePct',
 phase_a_active_power:'phaseActivePowerAKw',phase_b_active_power:'phaseActivePowerBKw',phase_c_active_power:'phaseActivePowerCKw',
 total_active_power:'totalActivePowerKw',phase_a_reactive_power:'phaseReactivePowerAKvar',phase_b_reactive_power:'phaseReactivePowerBKvar',
 phase_c_reactive_power:'phaseReactivePowerCKvar',total_reactive_power:'totalReactivePowerKvar',
 phase_a_apparent_power:'phaseApparentPowerAKva',phase_b_apparent_power:'phaseApparentPowerBKva',
 phase_c_apparent_power:'phaseApparentPowerCKva',total_apparent_power:'totalApparentPowerKva',
 phase_a_power_factor:'powerFactorA',phase_b_power_factor:'powerFactorB',phase_c_power_factor:'powerFactorC',
 total_power_factor:'systemPowerFactor',frequency:'frequency'
};
const WM=[
 R(0,'voltage_l1_n','L1-N voltage','INT32',0.1,'V','Voltage','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(2,'voltage_l2_n','L2-N voltage','INT32',0.1,'V','Voltage','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(4,'voltage_l3_n','L3-N voltage','INT32',0.1,'V','Voltage','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(6,'voltage_l1_l2','L1-L2 voltage','INT32',0.1,'V','Voltage','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(8,'voltage_l2_l3','L2-L3 voltage','INT32',0.1,'V','Voltage','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(10,'voltage_l3_l1','L3-L1 voltage','INT32',0.1,'V','Voltage','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(12,'current_l1','L1 current','INT32',0.001,'A','Current','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(14,'current_l2','L2 current','INT32',0.001,'A','Current','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(16,'current_l3','L3 current','INT32',0.001,'A','Current','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(18,'active_power_l1','L1 active power','INT32',0.1,'W','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(20,'active_power_l2','L2 active power','INT32',0.1,'W','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(22,'active_power_l3','L3 active power','INT32',0.1,'W','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(24,'apparent_power_l1','L1 apparent power','INT32',0.1,'VA','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(26,'apparent_power_l2','L2 apparent power','INT32',0.1,'VA','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(28,'apparent_power_l3','L3 apparent power','INT32',0.1,'VA','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(30,'reactive_power_l1','L1 reactive power','INT32',0.1,'var','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(32,'reactive_power_l2','L2 reactive power','INT32',0.1,'var','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(34,'reactive_power_l3','L3 reactive power','INT32',0.1,'var','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(36,'system_voltage_ln','System L-N voltage','INT32',0.1,'V','Voltage','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(38,'system_voltage_ll','System L-L voltage','INT32',0.1,'V','Voltage','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(40,'system_active_power','System active power','INT32',0.1,'W','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(42,'system_apparent_power','System apparent power','INT32',0.1,'VA','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(44,'system_reactive_power','System reactive power','INT32',0.1,'var','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(46,'power_factor_l1','L1 power factor','INT16',0.001,'PF','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(47,'power_factor_l2','L2 power factor','INT16',0.001,'PF','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(48,'power_factor_l3','L3 power factor','INT16',0.001,'PF','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(49,'power_factor_system','System power factor','INT16',0.001,'PF','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(50,'phase_sequence','Phase sequence','INT16',1,null,'Status','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(51,'frequency','Frequency','INT16',0.1,'Hz','Power','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(52,'total_positive_active_energy','Total positive active energy','INT32',0.1,'kWh','Energy','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(54,'total_positive_reactive_energy','Total positive reactive energy','INT32',0.1,'kvarh','Energy','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(78,'total_negative_active_energy','Total negative active energy','INT32',0.1,'kWh','Energy','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(80,'total_negative_reactive_energy','Total negative reactive energy','INT32',0.1,'kvarh','Energy','INPUT_REGISTER','LITTLE_ENDIAN'),
 R(86,'total_apparent_energy','Total apparent energy','INT32',0.1,'kVAh','Energy','INPUT_REGISTER','LITTLE_ENDIAN'),
];
const WM_VALUES={
 voltage_l1_n:'phaseVoltageA',voltage_l2_n:'phaseVoltageB',voltage_l3_n:'phaseVoltageC',
 voltage_l1_l2:'lineVoltageAB',voltage_l2_l3:'lineVoltageBC',voltage_l3_l1:'lineVoltageCA',
 current_l1:'phaseCurrentA',current_l2:'phaseCurrentB',current_l3:'phaseCurrentC',
 active_power_l1:'phaseActivePowerAW',active_power_l2:'phaseActivePowerBW',active_power_l3:'phaseActivePowerCW',
 apparent_power_l1:'phaseApparentPowerAVA',apparent_power_l2:'phaseApparentPowerBVA',apparent_power_l3:'phaseApparentPowerCVA',
 reactive_power_l1:'phaseReactivePowerAVar',reactive_power_l2:'phaseReactivePowerBVar',reactive_power_l3:'phaseReactivePowerCVar',
 system_voltage_ln:'averagePhaseVoltage',system_voltage_ll:'averageLineVoltage',
 system_active_power:'systemActivePowerW',system_apparent_power:'systemApparentPowerVA',system_reactive_power:'systemReactivePowerVar',
 power_factor_l1:'powerFactorA',power_factor_l2:'powerFactorB',power_factor_l3:'powerFactorC',power_factor_system:'systemPowerFactor',
 phase_sequence:'phaseSequence',frequency:'frequency',total_positive_active_energy:'energyTotalPositiveKwh',
 total_positive_reactive_energy:'energyTotalPositiveKvarh',total_negative_active_energy:'energyTotalNegativeKwh',
 total_negative_reactive_energy:'energyTotalNegativeKvarh',total_apparent_energy:'energyTotalApparentKvah'
};
const DJ=[
 R(0,'dc_voltage_value','DC voltage value','INT16',1,'V','DC voltage'),
 R(1,'voltage_decimal_point','Voltage decimal point (DPT)','UINT16',1,null,'DC voltage'),
 R(2,'dc_current_value','DC current value','INT16',1,'A','DC current'),
 R(3,'current_decimal_point','Current decimal point (DCT)','UINT16',1,null,'DC current'),
 R(4,'broken_wire_detection','Broken wire detection indication','UINT16',1,null,'Status'),
 R(5,'internal_temperature','Internal temperature','INT16',0.1,'°C','Status'),
 R(8,'power_value','Power value','INT16',10,'W','Power'),
 R(9,'power_decimal_point','Power decimal point (DP)','UINT16',1,null,'Power'),
 R(12,'total_positive_active_energy','Total positive active energy','UINT32',1,'Wh','Energy'),
 R(14,'total_reverse_active_energy','Total reverse active energy','UINT32',1,'Wh','Energy'),
 R(16,'voltage_transformation_ratio','Voltage transformation ratio','UINT16',1,null,'Configuration'),
 R(17,'primary_rated_current','Primary rated current','UINT16',1,'A','Configuration'),
 R(18,'switch_io_status_word','Switch input/output status word','UINT16',1,null,'Status'),
 R(19,'alarm_status_word','Alarm status word','UINT16',1,null,'Status'),
];
const DJ_VALUES={
 dc_voltage_value:'dcVoltage',voltage_decimal_point:'voltageDecimalPoint',dc_current_value:'dcCurrent',
 current_decimal_point:'currentDecimalPoint',broken_wire_detection:'brokenWireDetection',
 internal_temperature:'temperature',power_value:'dcPowerW',power_decimal_point:'powerDecimalPoint',
 total_positive_active_energy:'totalPositiveActiveEnergyWh',total_reverse_active_energy:'totalReverseActiveEnergyWh',
 voltage_transformation_ratio:'voltageTransformationRatio',primary_rated_current:'primaryRatedCurrent',
 switch_io_status_word:'switchIoStatusWord',alarm_status_word:'alarmStatusWord'
};
const CN310_PROFILE=P('cn310-series','CN310 Series three-phase meter','CN310 Series','CN310',
 'CN310 Series Professional Manual, source edition 2305, RS485/Modbus RTU protocol, pages 31-40',
 'Manual example reads the measurement data table with FC03. Parameter/settings block and ambiguous 24-bit energy fields are excluded rather than guessed.',
 'three-phase-ac','cn310',12,[3],125,CN,CN_VALUES);
const WM15_PROFILE=P('carlo-gavazzi-wm15','Carlo Gavazzi WM15 three-phase meter','Carlo Gavazzi','WM15',
 'Carlo Gavazzi WM15 Communication Protocol, sections 2.2, 3.1 and 4.1',
 'Physical-address column is used as PDU address. FC04 read-only input map. The manual specifies MSB-first bytes and LSW-first word order for 32-bit quantities; writes are disabled.',
 'three-phase-ac','wm15',13,[4],32,WM,WM_VALUES);
const DJSF1352RN_PROFILE=P('djsf1352-rn','DJSF1352-RN DC energy meter','DJSF','DJSF1352-RN',
 'DJSF1352-RN English Manual, section 7.4.1 Communication Address Table, pages 20-27',
 'FC03 read-only telemetry subset. Base channel only; dual-input channel-2 offset is not enabled without confirming the exact ordered variant. Service/alarm words remain read-only.',
 'dc','djsf1352rn',14,[3],125,DJ,DJ_VALUES);
const ISKRA_FIELDS = [[30801,"voltage_u1","Voltage U1","UINT16","% of Un","iskraVoltageU1Pct",0.01],[30802,"voltage_u2","Voltage U2","UINT16","% of Un","iskraVoltageU2Pct",0.01],[30803,"voltage_u3","Voltage U3","UINT16","% of Un","iskraVoltageU3Pct",0.01],[30804,"voltage_u_avg","Average phase voltage","UINT16","% of Un","iskraVoltageUAvgPct",0.01],[30805,"voltage_u12","Phase-to-phase voltage U12","UINT16","% of Un","iskraVoltageU12Pct",0.01],[30806,"voltage_u23","Phase-to-phase voltage U23","UINT16","% of Un","iskraVoltageU23Pct",0.01],[30807,"voltage_u31","Phase-to-phase voltage U31","UINT16","% of Un","iskraVoltageU31Pct",0.01],[30808,"voltage_u_ll_avg","Average phase-to-phase voltage","UINT16","% of Un","iskraVoltageULLAvgPct",0.01],[30809,"current_i1","Current I1","UINT16","% of In","iskraCurrentI1Pct",0.01],[30810,"current_i2","Current I2","UINT16","% of In","iskraCurrentI2Pct",0.01],[30811,"current_i3","Current I3","UINT16","% of In","iskraCurrentI3Pct",0.01],[30812,"current_total","Total current I","UINT16","% of It","iskraCurrentTotalPct",0.01],[30813,"current_neutral","Neutral current In","UINT16","% of In","iskraCurrentNeutralPct",0.01],[30815,"current_i_avg","Average current I","UINT16","% of In","iskraCurrentAvgPct",0.01],[30816,"active_power_p1","Real power P1","INT16","% of Pn","iskraActiveP1Pct",0.01],[30817,"active_power_p2","Real power P2","INT16","% of Pn","iskraActiveP2Pct",0.01],[30818,"active_power_p3","Real power P3","INT16","% of Pn","iskraActiveP3Pct",0.01],[30819,"active_power_total","Total real power P","INT16","% of Pt","iskraActiveTotalPct",0.01],[30820,"reactive_power_q1","Reactive power Q1","INT16","% of Pn","iskraReactiveQ1Pct",0.01],[30821,"reactive_power_q2","Reactive power Q2","INT16","% of Pn","iskraReactiveQ2Pct",0.01],[30822,"reactive_power_q3","Reactive power Q3","INT16","% of Pn","iskraReactiveQ3Pct",0.01],[30823,"reactive_power_total","Total reactive power Q","INT16","% of Pt","iskraReactiveTotalPct",0.01],[30824,"apparent_power_s1","Apparent power S1","UINT16","% of Pn","iskraApparentS1Pct",0.01],[30825,"apparent_power_s2","Apparent power S2","UINT16","% of Pn","iskraApparentS2Pct",0.01],[30826,"apparent_power_s3","Apparent power S3","UINT16","% of Pn","iskraApparentS3Pct",0.01],[30827,"apparent_power_total","Total apparent power S","UINT16","% of Pt","iskraApparentTotalPct",0.01],[30828,"power_factor_pf1","Power factor PF1","INT16","% of unity","iskraPf1Pct",0.01],[30829,"power_factor_pf2","Power factor PF2","INT16","% of unity","iskraPf2Pct",0.01],[30830,"power_factor_pf3","Power factor PF3","INT16","% of unity","iskraPf3Pct",0.01],[30831,"power_factor_total","Total power factor PF","INT16","% of unity","iskraPfTotalPct",0.01],[30832,"cap_ind_pf1","Capacitive/inductive PF1","INT16","% of unity","iskraCapIndPf1Pct",0.01],[30833,"cap_ind_pf2","Capacitive/inductive PF2","INT16","% of unity","iskraCapIndPf2Pct",0.01],[30834,"cap_ind_pf3","Capacitive/inductive PF3","INT16","% of unity","iskraCapIndPf3Pct",0.01],[30835,"cap_ind_pf_total","Capacitive/inductive total PF","INT16","% of unity","iskraCapIndPfTotalPct",0.01],[30836,"power_angle_u1_i1","Power angle U1-I1","INT16","deg","iskraAngleU1I1Deg",0.01],[30837,"power_angle_u2_i2","Power angle U2-I2","INT16","deg","iskraAngleU2I2Deg",0.01],[30838,"power_angle_u3_i3","Power angle U3-I3","INT16","deg","iskraAngleU3I3Deg",0.01],[30839,"power_angle_total","Power angle atan2(Pt, Qt)","INT16","deg","iskraAngleTotalDeg",0.01],[30840,"angle_u1_u2","Angle U1-U2","INT16","deg","iskraAngleU1U2Deg",0.01],[30841,"angle_u2_u3","Angle U2-U3","INT16","deg","iskraAngleU2U3Deg",0.01],[30842,"angle_u3_u1","Angle U3-U1","INT16","deg","iskraAngleU3U1Deg",0.01],[30843,"frequency_normalized","Frequency (normalized to Fn+10Hz)","INT16","% of Fn+10Hz","iskraFrequencyPct",0.01],[30845,"thd_current_i1","THD current I1","UINT16","%","thdCurrentA",0.01],[30846,"thd_current_i2","THD current I2","UINT16","%","thdCurrentB",0.01],[30847,"thd_current_i3","THD current I3","UINT16","%","thdCurrentC",0.01],[30848,"thd_voltage_u1","THD voltage U1","UINT16","%","thdVoltageA",0.01],[30849,"thd_voltage_u2","THD voltage U2","UINT16","%","thdVoltageB",0.01],[30850,"thd_voltage_u3","THD voltage U3","UINT16","%","thdVoltageC",0.01],[30851,"thd_voltage_u12","THD voltage U12","UINT16","%","iskraThdVoltageU12Pct",0.01],[30852,"thd_voltage_u23","THD voltage U23","UINT16","%","iskraThdVoltageU23Pct",0.01],[30853,"thd_voltage_u31","THD voltage U31","UINT16","%","iskraThdVoltageU31Pct",0.01],[30854,"md_active_power_positive","MD real power P positive","UINT16","% of Pt","iskraMdActivePositivePct",0.01],[30855,"md_active_power_negative","MD real power P negative","UINT16","% of Pt","iskraMdActiveNegativePct",0.01],[30856,"md_reactive_power_l","MD reactive power Q-L","UINT16","% of Pt","iskraMdReactiveLPct",0.01],[30857,"md_reactive_power_c","MD reactive power Q-C","UINT16","% of Pt","iskraMdReactiveCPct",0.01],[30858,"md_apparent_power","MD apparent power S","UINT16","% of Pt","iskraMdApparentPct",0.01],[30859,"md_current_i1","MD current I1","UINT16","% of In","iskraMdCurrentI1Pct",0.01],[30860,"md_current_i2","MD current I2","UINT16","% of In","iskraMdCurrentI2Pct",0.01],[30861,"md_current_i3","MD current I3","UINT16","% of In","iskraMdCurrentI3Pct",0.01],[30862,"dynamic_md_active_power_positive","Dynamic MD real power P positive","UINT16","% of Pt","iskraMdActivePositivePct",0.01],[30863,"dynamic_md_active_power_negative","Dynamic MD real power P negative","UINT16","% of Pt","iskraMdActiveNegativePct",0.01],[30864,"dynamic_md_reactive_power_l","Dynamic MD reactive power Q-L","UINT16","% of Pt","iskraMdReactiveLPct",0.01],[30865,"dynamic_md_reactive_power_c","Dynamic MD reactive power Q-C","UINT16","% of Pt","iskraMdReactiveCPct",0.01],[30866,"dynamic_md_apparent_power","Dynamic MD apparent power S","UINT16","% of Pt","iskraMdApparentPct",0.01],[30867,"dynamic_md_current_i1","Dynamic MD current I1","UINT16","% of In","iskraMdCurrentI1Pct",0.01],[30868,"dynamic_md_current_i2","Dynamic MD current I2","UINT16","% of In","iskraMdCurrentI2Pct",0.01],[30869,"dynamic_md_current_i3","Dynamic MD current I3","UINT16","% of In","iskraMdCurrentI3Pct",0.01],[30870,"energy_counter_1","Energy counter 1 (mod 20000)","INT16","counter","energyCounter1",0.01],[30871,"energy_counter_2","Energy counter 2 (mod 20000)","INT16","counter","energyCounter2",0.01],[30872,"energy_counter_3","Energy counter 3 (mod 20000)","INT16","counter","energyCounter3",0.01],[30873,"energy_counter_4","Energy counter 4 (mod 20000)","INT16","counter","energyCounter4",0.01],[30879,"active_tariff","Active tariff","UINT16",null,"activeTariff",1],[30880,"internal_temperature","Internal temperature","INT16","°C","temperature",0.01]];
const ISKRA_REGISTERS = ISKRA_FIELDS.map(([referenceAddress,key,name,dataType,unit,,scaleFactor]) =>
 R(referenceAddress - 30000,key,name,dataType,scaleFactor,unit,'Normalized measurements','INPUT_REGISTER'));
const ISKRA_VALUES = Object.fromEntries(ISKRA_FIELDS.map(([,key,,,,sourceKey]) => [key,sourceKey]));
const KLEA_FIELDS = [[0,"phase_a_voltage","Phase 1 voltage L-N","phaseVoltageA"],[2,"phase_a_b_voltage","Phase 1-2 voltage L-L","lineVoltageAB"],[4,"phase_a_current","Phase 1 current","phaseCurrentA"],[6,"phase_a_cos_phi","Phase 1 Cosφ","powerFactorA"],[8,"phase_a_power_factor","Phase 1 power factor","powerFactorA"],[10,"phase_a_active_power","Phase 1 active power","phaseActivePowerAKw"],[12,"phase_a_reactive_power","Phase 1 reactive power","phaseReactivePowerAKvar"],[14,"phase_a_apparent_power","Phase 1 apparent power","phaseApparentPowerAKva"],[16,"phase_a_thdv","Phase 1 THDV","thdVoltageA"],[18,"phase_a_thdi","Phase 1 THDI","thdCurrentA"],[20,"phase_b_voltage","Phase 2 voltage L-N","phaseVoltageB"],[22,"phase_b_c_voltage","Phase 2-3 voltage L-L","lineVoltageBC"],[24,"phase_b_current","Phase 2 current","phaseCurrentB"],[26,"phase_b_cos_phi","Phase 2 Cosφ","powerFactorB"],[28,"phase_b_power_factor","Phase 2 power factor","powerFactorB"],[30,"phase_b_active_power","Phase 2 active power","phaseActivePowerBKw"],[32,"phase_b_reactive_power","Phase 2 reactive power","phaseReactivePowerBKvar"],[34,"phase_b_apparent_power","Phase 2 apparent power","phaseApparentPowerBKva"],[36,"phase_b_thdv","Phase 2 THDV","thdVoltageB"],[38,"phase_b_thdi","Phase 2 THDI","thdCurrentB"],[40,"phase_c_voltage","Phase 3 voltage L-N","phaseVoltageC"],[42,"phase_c_a_voltage","Phase 3-1 voltage L-L","lineVoltageCA"],[44,"phase_c_current","Phase 3 current","phaseCurrentC"],[46,"phase_c_cos_phi","Phase 3 Cosφ","powerFactorC"],[48,"phase_c_power_factor","Phase 3 power factor","powerFactorC"],[50,"phase_c_active_power","Phase 3 active power","phaseActivePowerCKw"],[52,"phase_c_reactive_power","Phase 3 reactive power","phaseReactivePowerCKvar"],[54,"phase_c_apparent_power","Phase 3 apparent power","phaseApparentPowerCKva"],[56,"phase_c_thdv","Phase 3 THDV","thdVoltageC"],[58,"phase_c_thdi","Phase 3 THDI","thdCurrentC"],[60,"average_voltage_ln","Average voltage L-N","averagePhaseVoltage"],[62,"average_voltage_ll","Average voltage L-L","averageLineVoltage"],[64,"total_current","Total current","totalCurrentA"],[66,"system_power_factor","System power factor","systemPowerFactor"],[68,"total_active_power","Total active power","totalActivePowerKw"],[70,"total_reactive_power","Total reactive power","totalReactivePowerKvar"],[72,"total_apparent_power","Total apparent power","totalApparentPowerKva"],[74,"system_frequency","System frequency","frequency"],[76,"neutral_current","Neutral current","neutralCurrentA"]];
const KLEA_REGISTERS = KLEA_FIELDS.map(([address,key,name]) => R(
 address,key,name,'FLOAT32',1,null,'Basic measurements','HOLDING_REGISTER','BIG_ENDIAN',
));
const KLEA_VALUES = Object.fromEntries(KLEA_FIELDS.map(([,key,,,sourceKey]) => [key,sourceKey]));
const KLEA_POWYS_PROFILE = P(
 'klea-220p-powys-3121-3122',
 'KLEA 220P / POWYS 3121 / POWYS 3122 energy analyzer',
 'KLEA / POWYS',
 'KLEA 220P / POWYS 3121 / POWYS 3122',
 'KLEA-220P / POWYS 3121-3122 User Manual, section 4.1, pages 37–48',
 'FC03 read-only core measurement table (39 FLOAT32 values, register addresses 0–76). The source specifies 32-bit float values but does not state the float word-order convention; the simulator encodes standard big-endian Modbus words and this must be confirmed against a physical meter before claiming wire parity. This is a KLEA/POWYS-specific profile, not a substitute for the separately specified generic 450V/5A analyzer.',
 'three-phase-ac','klea-powys',20,[3],125,KLEA_REGISTERS,KLEA_VALUES);
const ISKRA_PROFILE = P('iskra-mc3x0x-normalized','Iskra MC320 / MC330 / MC350 / MC350H normalized measurement centre','Iskra','MC3x0x series',
 'Iskra MC3x0x User Manual V8.00 (February 2017), Appendix A, normalized actual measurements, pages 55-58',
 'This profile implements the manual\'s normalized input-register table (T16/T17/T1) via FC04. The separate raw measurement maps selected by holding register 40100 use packed custom T5/T6/T7 formats and MC7x0/MI71x0 compatibility variants; those raw maps are deliberately not exposed here. Normalized values are percentages of the manual\'s Un/In/Pn/Pt reference values.',
 'three-phase-ac','iskra-mc3x0x',17,[4],125,ISKRA_REGISTERS,ISKRA_VALUES,30000);
const METER_SIMULATOR_PROFILES=Object.freeze([CN310_PROFILE,WM15_PROFILE,DJSF1352RN_PROFILE,ISKRA_PROFILE,KLEA_POWYS_PROFILE]);
module.exports={CN310_PROFILE,DJSF1352RN_PROFILE,ISKRA_PROFILE,KLEA_POWYS_PROFILE,METER_SIMULATOR_PROFILES,WM15_PROFILE};
