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
const KLEA_VALUES = Object.fromEntries(KLEA_FIELDS.map(([,key,,sourceKey]) => [key,sourceKey]));
const KLEA_POWYS_PROFILE = P(
 'klea-220p-powys-3121-3122',
 'KLEA 220P / POWYS 3121 / POWYS 3122 energy analyzer',
 'KLEA / POWYS',
 'KLEA 220P / POWYS 3121 / POWYS 3122',
 'KLEA-220P / POWYS 3121-3122 User Manual, section 4.1, pages 37–48',
 'FC03 read-only core measurement table (39 FLOAT32 values, register addresses 0–76). The source specifies 32-bit float values but does not state the float word-order convention; the simulator encodes standard big-endian Modbus words and this must be confirmed against a physical meter before claiming wire parity. This is a KLEA/POWYS-specific profile, not a substitute for the separately specified generic 450V/5A analyzer.',
 'three-phase-ac','klea-powys',21,[3],125,KLEA_REGISTERS,KLEA_VALUES);
const ISKRA_PROFILE = P('iskra-mc3x0x-normalized','Iskra MC320 / MC330 / MC350 / MC350H normalized measurement centre','Iskra','MC3x0x series',
 'Iskra MC3x0x User Manual V8.00 (February 2017), Appendix A, normalized actual measurements, pages 55-58',
 'This profile implements the manual\'s normalized input-register table (T16/T17/T1) via FC04. The separate raw measurement maps selected by holding register 40100 use packed custom T5/T6/T7 formats and MC7x0/MI71x0 compatibility variants; those raw maps are deliberately not exposed here. Normalized values are percentages of the manual\'s Un/In/Pn/Pt reference values.',
 'three-phase-ac','iskra-mc3x0x',17,[4],125,ISKRA_REGISTERS,ISKRA_VALUES,30000);
const JANITZA_S2_FIELDS = [
 [19000,'voltage_l1_n','Voltage L1-N','phaseVoltageA','V','Voltage'],
 [19002,'voltage_l2_n','Voltage L2-N','phaseVoltageB','V','Voltage'],
 [19004,'voltage_l3_n','Voltage L3-N','phaseVoltageC','V','Voltage'],
 [19006,'voltage_l1_l2','Voltage L1-L2','lineVoltageAB','V','Voltage'],
 [19008,'voltage_l2_l3','Voltage L2-L3','lineVoltageBC','V','Voltage'],
 [19010,'voltage_l3_l1','Voltage L3-L1','lineVoltageCA','V','Voltage'],
 [19012,'current_l1','Current L1','phaseCurrentA','A','Current'],
 [19014,'current_l2','Current L2','phaseCurrentB','A','Current'],
 [19016,'current_l3','Current L3','phaseCurrentC','A','Current'],
 [19018,'current_total','Total current','totalCurrentA','A','Current'],
 [19020,'active_power_l1','Active power L1','phaseActivePowerAW','W','Power'],
 [19022,'active_power_l2','Active power L2','phaseActivePowerBW','W','Power'],
 [19024,'active_power_l3','Active power L3','phaseActivePowerCW','W','Power'],
 [19026,'active_power_total','Total active power','systemActivePowerW','W','Power'],
 [19028,'apparent_power_l1','Apparent power L1','phaseApparentPowerAVA','VA','Power'],
 [19030,'apparent_power_l2','Apparent power L2','phaseApparentPowerBVA','VA','Power'],
 [19032,'apparent_power_l3','Apparent power L3','phaseApparentPowerCVA','VA','Power'],
 [19034,'apparent_power_total','Total apparent power','systemApparentPowerVA','VA','Power'],
 [19036,'reactive_power_l1','Fundamental reactive power L1','phaseReactivePowerAVar','var','Power'],
 [19038,'reactive_power_l2','Fundamental reactive power L2','phaseReactivePowerBVar','var','Power'],
 [19040,'reactive_power_l3','Fundamental reactive power L3','phaseReactivePowerCVar','var','Power'],
 [19042,'reactive_power_total','Total fundamental reactive power','systemReactivePowerVar','var','Power'],
 [19044,'cos_phi_l1','Fundamental power factor L1','powerFactorA',null,'Power'],
 [19046,'cos_phi_l2','Fundamental power factor L2','powerFactorB',null,'Power'],
 [19048,'cos_phi_l3','Fundamental power factor L3','powerFactorC',null,'Power'],
 [19050,'frequency','Frequency','frequency','Hz','Power'],
 [19052,'rotation_field','Rotation field (1=right, 0=none, -1=left)','janitzaRotationField',null,'Power'],
 [19054,'active_energy_l1','Active energy L1','janitzaActiveEnergyL1Wh','Wh','Energy'],
 [19056,'active_energy_l2','Active energy L2','janitzaActiveEnergyL2Wh','Wh','Energy'],
 [19058,'active_energy_l3','Active energy L3','janitzaActiveEnergyL3Wh','Wh','Energy'],
 [19060,'active_energy_total','Active energy L1-L3','janitzaActiveEnergyTotalWh','Wh','Energy'],
 [19062,'active_energy_l1_obtained','Active energy L1 obtained','janitzaActiveEnergyL1Wh','Wh','Energy'],
 [19064,'active_energy_l2_obtained','Active energy L2 obtained','janitzaActiveEnergyL2Wh','Wh','Energy'],
 [19066,'active_energy_l3_obtained','Active energy L3 obtained','janitzaActiveEnergyL3Wh','Wh','Energy'],
 [19068,'active_energy_consumed_rate1','Active energy L1-L3 consumed, rate 1','janitzaActiveEnergyTotalWh','Wh','Energy'],
 [19070,'active_energy_l1_supplied','Active energy L1 supplied','janitzaSuppliedEnergyL1Wh','Wh','Energy'],
 [19072,'active_energy_l2_supplied','Active energy L2 supplied','janitzaSuppliedEnergyL2Wh','Wh','Energy'],
 [19074,'active_energy_l3_supplied','Active energy L3 supplied','janitzaSuppliedEnergyL3Wh','Wh','Energy'],
 [19076,'active_energy_total_supplied','Active energy L1-L3 supplied','janitzaSuppliedEnergyTotalWh','Wh','Energy'],
 [19078,'apparent_energy_l1','Apparent energy L1','janitzaApparentEnergyL1Vah','VAh','Energy'],
 [19080,'apparent_energy_l2','Apparent energy L2','janitzaApparentEnergyL2Vah','VAh','Energy'],
 [19082,'apparent_energy_l3','Apparent energy L3','janitzaApparentEnergyL3Vah','VAh','Energy'],
 [19084,'apparent_energy_total','Apparent energy L1-L3','janitzaApparentEnergyTotalVah','VAh','Energy'],
 [19086,'reactive_energy_l1','Reactive energy L1','janitzaReactiveEnergyL1Varh','varh','Energy'],
 [19088,'reactive_energy_l2','Reactive energy L2','janitzaReactiveEnergyL2Varh','varh','Energy'],
 [19090,'reactive_energy_l3','Reactive energy L3','janitzaReactiveEnergyL3Varh','varh','Energy'],
 [19092,'reactive_energy_total','Reactive energy L1-L3','janitzaReactiveEnergyTotalVarh','varh','Energy'],
 [19094,'reactive_energy_l1_inductive','Reactive energy inductive L1','janitzaInductiveEnergyL1Varh','varh','Energy'],
 [19096,'reactive_energy_l2_inductive','Reactive energy inductive L2','janitzaInductiveEnergyL2Varh','varh','Energy'],
 [19098,'reactive_energy_l3_inductive','Reactive energy inductive L3','janitzaInductiveEnergyL3Varh','varh','Energy'],
 [19100,'reactive_energy_total_inductive','Reactive energy inductive L1-L3','janitzaInductiveEnergyTotalVarh','varh','Energy'],
 [19102,'reactive_energy_l1_capacitive','Reactive energy capacitive L1','janitzaCapacitiveEnergyL1Varh','varh','Energy'],
 [19104,'reactive_energy_l2_capacitive','Reactive energy capacitive L2','janitzaCapacitiveEnergyL2Varh','varh','Energy'],
 [19106,'reactive_energy_l3_capacitive','Reactive energy capacitive L3','janitzaCapacitiveEnergyL3Varh','varh','Energy'],
 [19108,'reactive_energy_total_capacitive','Reactive energy capacitive L1-L3','janitzaCapacitiveEnergyTotalVarh','varh','Energy'],
 [19110,'thd_voltage_l1_n','THD voltage L1-N','thdVoltageA','%','Harmonics'],
 [19112,'thd_voltage_l2_n','THD voltage L2-N','thdVoltageB','%','Harmonics'],
 [19114,'thd_voltage_l3_n','THD voltage L3-N','thdVoltageC','%','Harmonics'],
 [19116,'thd_current_l1','THD current L1','thdCurrentA','%','Harmonics'],
 [19118,'thd_current_l2','THD current L2','thdCurrentB','%','Harmonics'],
 [19120,'thd_current_l3','THD current L3','thdCurrentC','%','Harmonics'],
];
const JANITZA_S2_REGISTERS = JANITZA_S2_FIELDS.map(([address,key,name,,unit,group]) => R(
 address,key,name,'FLOAT32',1,unit,group,'HOLDING_REGISTER','BIG_ENDIAN',
));
const JANITZA_S2_VALUES = Object.fromEntries(JANITZA_S2_FIELDS.map(([,key,,sourceKey]) => [key,sourceKey]));
const JANITZA_UMG96S2_PROFILE = P(
 'janitza-umg96-s2',
 'Janitza UMG 96-S2 energy analyzer',
 'Janitza',
 'UMG 96-S2',
 'janitza-bhb-umg96S2-en.pdf, User Manual and Technical Data, doc. 2.062.019.0.l (04/2023), section 8 and table 17.4',
 'Read-only excerpt of 61 documented FLOAT32 measurements at raw Modbus addresses 19000–19120. The worked voltage-read example explicitly uses FC03 and the table marks the measurements RD. The function summary separately lists FC04 but does not define a separate FC04 measurement map, so this profile exposes only the worked-example FC03 path. The manual specifies IEEE-754 FLOAT32 and Motorola high-byte-first ordering; address 0 broadcast is explicitly unsupported. No write registers are exposed.',
 'three-phase-ac','janitza-umg96-s2',24,[3],125,JANITZA_S2_REGISTERS,JANITZA_S2_VALUES);


const JANITZA_UMG96RM_PROFILE = P(
 'janitza-umg96-rm','Janitza UMG 96RM energy analyzer','Janitza','UMG 96RM',
 'janitza-mal-umg96rm-en.pdf, Modbus address list and formulary, doc. 1.040.034.s (07/2022), firmware 1.14+, measured values FLOAT table',
 '61 documented read-only FLOAT32 measurements. Raw addresses 19000–19120, Motorola big-endian byte/word sequence. The profile exposes the FC03 read path; FC04 is also listed by the device manual but is not duplicated as a second register bank. Extension command/configuration registers are not enabled.',
 'three-phase-ac','janitza-umg96-rm',25,[3],125,JANITZA_S2_REGISTERS,JANITZA_S2_VALUES);

const JANITZA_UMG96RME_PROFILE = P(
 'janitza-umg96-rm-e','Janitza UMG 96RM-E energy analyzer','Janitza','UMG 96RM-E',
 'janitza-mal-umg96rme-en.pdf, Modbus address list and formulary, doc. 1.040.085.8.l (08/2021), firmware 3.01+, hardware release 104, measured values FLOAT table',
 '61 documented read-only FLOAT32 measurements at addresses 19000–19120. The manufacturer table matches the common UMG96RM measured-value block. Motorola big-endian encoding. FC03 is exposed as the simulator read bank; no parameter writes are enabled.',
 'three-phase-ac','janitza-umg96-rm-e',26,[3],125,JANITZA_S2_REGISTERS,JANITZA_S2_VALUES);

const JANITZA_PA_FIELDS = JANITZA_S2_FIELDS.map((field) => {
 const [address,key,,,unit,group] = field;
 if(address===19086)return [address,key,'Reactive energy inductive L1','janitzaInductiveEnergyL1Varh',unit,group];
 if(address===19088)return [address,key,'Reactive energy inductive L2','janitzaInductiveEnergyL2Varh',unit,group];
 if(address===19090)return [address,key,'Reactive energy inductive L3','janitzaInductiveEnergyL3Varh',unit,group];
 if(address===19092)return [address,key,'Reactive energy total L1-L3','janitzaReactiveEnergyTotalVarh',unit,group];
 return field;
});
const JANITZA_PA_REGISTERS = JANITZA_PA_FIELDS.map(([address,key,name,,unit,group]) =>
 R(address,key,name,'FLOAT32',1,unit,group,'HOLDING_REGISTER','BIG_ENDIAN'));
const JANITZA_PA_VALUES = Object.fromEntries(JANITZA_PA_FIELDS.map(([,key,,sourceKey]) => [key,sourceKey]));
const JANITZA_UMG96PA_PROFILE = P(
 'janitza-umg96-pa','Janitza UMG 96-PA / UMG 96-PAMID+ energy analyzer','Janitza','UMG 96-PA / UMG 96-PAMID+',
 'janitza-mal-umg96pa-fw3-en.pdf, Modbus address list, doc. 2.061.029.2.e (06/2021), firmware 3.0+, measured values FLOAT table',
 '61 documented read-only FLOAT32 measured-value addresses. The PA manual defines its own starred per-phase energy aliases; the simulator maps 19086/19088/19090 to inductive per-phase energy and keeps 19092 as total reactive energy. Addresses 19000–19120 use Motorola big-endian encoding. FC03 is exposed; write and setup registers are excluded.',
 'three-phase-ac','janitza-umg96-pa',27,[3],125,JANITZA_PA_REGISTERS,JANITZA_PA_VALUES);

const JANITZA_RMPN_EXTRA_FIELDS = [
 [10000,'extension_i4_current','Extension I4 current','janitzaI4CurrentA','A','Current','FLOAT32'],
 [10002,'extension_i5_current','Extension I5 current','janitzaI5CurrentA','A','Current','FLOAT32'],
 [10004,'extension_i6_current','Extension I6 current','janitzaI6CurrentA','A','Current','FLOAT32'],
 [10006,'extension_temperature_1','Extension temperature input 1','janitzaTemperatureInput1C','°C','Temperature','FLOAT32'],
 [10008,'extension_temperature_2','Extension temperature input 2','janitzaTemperatureInput2C','°C','Temperature','FLOAT32'],
 [10010,'extension_digital_input_1','Extension digital input 1','janitzaDigitalInput1',null,'Digital I/O','UINT16'],
 [10011,'extension_digital_input_2','Extension digital input 2','janitzaDigitalInput2',null,'Digital I/O','UINT16'],
 [10012,'extension_digital_input_3','Extension digital input 3','janitzaDigitalInput3',null,'Digital I/O','UINT16'],
 [10013,'extension_digital_inputs_binary','Extension digital input status bits','janitzaDigitalInputsBinary',null,'Digital I/O','UINT16'],
 [10014,'extension_i5_converter_missing','Extension I5 transformer not connected flag','janitzaI5NotConnected',null,'Status','UINT16'],
 [10015,'extension_i6_converter_missing','Extension I6 transformer not connected flag','janitzaI6NotConnected',null,'Status','UINT16'],
 [20050,'extension_digital_output_3','Extension digital output 3 status','janitzaDigitalOutput3',null,'Digital I/O','UINT16'],
 [20051,'extension_digital_output_4','Extension digital output 4 status','janitzaDigitalOutput4',null,'Digital I/O','UINT16'],
 [20052,'extension_digital_output_5','Extension digital output 5 status','janitzaDigitalOutput5',null,'Digital I/O','UINT16'],
 [10082,'extension_digital_output_3_condition','Condition digital output 3','janitzaDigitalOutput3Condition',null,'Digital I/O','INT16'],
 [10083,'extension_digital_output_4_condition','Condition digital output 4','janitzaDigitalOutput4Condition',null,'Digital I/O','INT16'],
 [10084,'extension_digital_output_5_condition','Condition digital output 5','janitzaDigitalOutput5Condition',null,'Digital I/O','INT16'],
 [10085,'extension_digital_output_6_condition','Condition digital output 6','janitzaDigitalOutput6Condition',null,'Digital I/O','INT16'],
 [10132,'extension_digital_input_1_status','Status digital input 1','janitzaDigitalInput1',null,'Digital I/O','INT16'],
 [10133,'extension_digital_input_2_status','Status digital input 2','janitzaDigitalInput2',null,'Digital I/O','INT16'],
 [10134,'extension_digital_input_3_status','Status digital input 3','janitzaDigitalInput3',null,'Digital I/O','INT16'],
 [10135,'extension_digital_input_4_status','Status digital input 4','janitzaDigitalInput4',null,'Digital I/O','INT16'],
 [10136,'extension_i4_overrange_status','Status overrange I4','janitzaI4Overrange',null,'Status','INT16'],
 [10138,'extension_digital_inputs_3_6_status','Status digital inputs 3-6 bit field','janitzaDigitalInputsBinary',null,'Digital I/O','INT16'],
];
const JANITZA_RMPN_EXTRA_REGISTERS = JANITZA_RMPN_EXTRA_FIELDS.map(([address,key,name,,unit,group,dataType]) =>
 R(address,key,name,dataType,1,unit,group,'HOLDING_REGISTER','BIG_ENDIAN'));
const JANITZA_RMPN_REGISTERS = [...JANITZA_S2_REGISTERS,...JANITZA_RMPN_EXTRA_REGISTERS];
const JANITZA_RMPN_VALUES = {
 ...JANITZA_S2_VALUES,
 ...Object.fromEntries(JANITZA_RMPN_EXTRA_FIELDS.map((field) => [field[1],field[3]])),
};
const JANITZA_UMG96RMPN_PROFILE = P(
 'janitza-umg96-rm-pn','Janitza UMG 96RM-PN energy analyzer with PROFINET extension','Janitza','UMG 96RM + UMG 96RM-PN',
 'janitza-mal-umg96rm-en.pdf, doc. 1.040.034.s (07/2022), base measured values plus Extension UMG96RM-PN measured-value address list',
 '61 base UMG96RM read-only FLOAT32 measurements plus 14 extension measured values: I4/I5/I6 current, two temperatures, digital input/status flags and outputs 3–5. Extension configuration and remote-write commands are excluded. FC03 read-only simulator bank; Motorola big-endian base FLOAT32 values.',
 'three-phase-ac','janitza-umg96-rm-pn',28,[3],125,JANITZA_RMPN_REGISTERS,JANITZA_RMPN_VALUES);

const LOVATO_DMG210_FIELDS = [
 [0x0002,'voltage_l1_n','L1-N voltage','UINT32',0.01,'V','Voltage','phaseVoltageA'],
 [0x0004,'voltage_l2_n','L2-N voltage','UINT32',0.01,'V','Voltage','phaseVoltageB'],
 [0x0006,'voltage_l3_n','L3-N voltage','UINT32',0.01,'V','Voltage','phaseVoltageC'],
 [0x0008,'current_l1','L1 current','UINT32',0.0001,'A','Current','phaseCurrentA'],
 [0x000a,'current_l2','L2 current','UINT32',0.0001,'A','Current','phaseCurrentB'],
 [0x000c,'current_l3','L3 current','UINT32',0.0001,'A','Current','phaseCurrentC'],
 [0x000e,'voltage_l1_l2','L1-L2 voltage','UINT32',0.01,'V','Voltage','lineVoltageAB'],
 [0x0010,'voltage_l2_l3','L2-L3 voltage','UINT32',0.01,'V','Voltage','lineVoltageBC'],
 [0x0012,'voltage_l3_l1','L3-L1 voltage','UINT32',0.01,'V','Voltage','lineVoltageCA'],
 [0x0014,'active_power_l1','L1 active power','INT32',0.01,'W','Power','phaseActivePowerAW'],
 [0x0016,'active_power_l2','L2 active power','INT32',0.01,'W','Power','phaseActivePowerBW'],
 [0x0018,'active_power_l3','L3 active power','INT32',0.01,'W','Power','phaseActivePowerCW'],
 [0x001a,'reactive_power_l1','L1 reactive power','INT32',0.01,'var','Power','phaseReactivePowerAVar'],
 [0x001c,'reactive_power_l2','L2 reactive power','INT32',0.01,'var','Power','phaseReactivePowerBVar'],
 [0x001e,'reactive_power_l3','L3 reactive power','INT32',0.01,'var','Power','phaseReactivePowerCVar'],
 [0x0020,'apparent_power_l1','L1 apparent power','UINT32',0.01,'VA','Power','phaseApparentPowerAVA'],
 [0x0022,'apparent_power_l2','L2 apparent power','UINT32',0.01,'VA','Power','phaseApparentPowerBVA'],
 [0x0024,'apparent_power_l3','L3 apparent power','UINT32',0.01,'VA','Power','phaseApparentPowerCVA'],
 [0x0026,'power_factor_l1','L1 power factor','INT32',0.0001,'PF','Power','powerFactorA'],
 [0x0028,'power_factor_l2','L2 power factor','INT32',0.0001,'PF','Power','powerFactorB'],
 [0x002a,'power_factor_l3','L3 power factor','INT32',0.0001,'PF','Power','powerFactorC'],
 [0x0032,'frequency','Frequency','UINT32',0.01,'Hz','Power','frequency'],
 [0x0034,'equivalent_phase_voltage','Equivalent phase voltage','UINT32',0.01,'V','Voltage','averagePhaseVoltage'],
 [0x0036,'equivalent_phase_to_phase_voltage','Equivalent phase-to-phase voltage','UINT32',0.01,'V','Voltage','averageLineVoltage'],
 [0x0038,'equivalent_current','Equivalent current','UINT32',0.0001,'A','Current','averageCurrent'],
 [0x0054,'thd_voltage_l1','L1 voltage THD','UINT32',0.01,'%','Harmonics','thdVoltageA'],
 [0x0056,'thd_voltage_l2','L2 voltage THD','UINT32',0.01,'%','Harmonics','thdVoltageB'],
 [0x2074,'phase_sequence_ok','Phase sequence status (1=good, 0=bad)','UINT16',1,null,'Status','lovatoPhaseSequenceOk'],
 [0x1a20,'energy_active_import_total_32','Total imported active energy (32-bit)','UINT32',0.01,'kWh','Energy','energyTotalPositiveKwh'],
 [0x1a22,'energy_active_export_total_32','Total exported active energy (32-bit)','UINT32',0.01,'kWh','Energy','energyTotalNegativeKwh'],
 [0x1a24,'energy_reactive_import_total_32','Total imported reactive energy (32-bit)','UINT32',0.01,'kvarh','Energy','energyTotalPositiveKvarh'],
 [0x1a26,'energy_reactive_export_total_32','Total exported reactive energy (32-bit)','UINT32',0.01,'kvarh','Energy','energyTotalNegativeKvarh'],
 [0x1a28,'energy_apparent_total_32','Total apparent energy (32-bit)','UINT32',0.01,'kVAh','Energy','energyTotalApparentKvah'],
 [0x1a2a,'energy_active_import_partial_32','Partial imported active energy (32-bit)','UINT32',0.01,'kWh','Energy','lovatoPartialActiveImportKwh'],
 [0x1a2c,'energy_active_export_partial_32','Partial exported active energy (32-bit)','UINT32',0.01,'kWh','Energy','lovatoPartialActiveExportKwh'],
 [0x1a2e,'energy_reactive_import_partial_32','Partial imported reactive energy (32-bit)','UINT32',0.01,'kvarh','Energy','lovatoPartialReactiveImportKvarh'],
 [0x1a30,'energy_reactive_export_partial_32','Partial exported reactive energy (32-bit)','UINT32',0.01,'kvarh','Energy','lovatoPartialReactiveExportKvarh'],
 [0x1a32,'energy_apparent_partial_32','Partial apparent energy (32-bit)','UINT32',0.01,'kVAh','Energy','lovatoPartialApparentKvah'],
 [0x1b20,'energy_active_import_total_64','Total imported active energy (64-bit, firmware rev 07+)','UINT64',0.01,'kWh','Energy','energyTotalPositiveKwh'],
 [0x1b24,'energy_active_export_total_64','Total exported active energy (64-bit, firmware rev 07+)','UINT64',0.01,'kWh','Energy','energyTotalNegativeKwh'],
 [0x1b28,'energy_reactive_import_total_64','Total imported reactive energy (64-bit, firmware rev 07+)','UINT64',0.01,'kvarh','Energy','energyTotalPositiveKvarh'],
 [0x1b2c,'energy_reactive_export_total_64','Total exported reactive energy (64-bit, firmware rev 07+)','UINT64',0.01,'kvarh','Energy','energyTotalNegativeKvarh'],
 [0x1b30,'energy_apparent_total_64','Total apparent energy (64-bit, firmware rev 07+)','UINT64',0.01,'kVAh','Energy','energyTotalApparentKvah'],
 [0x1b34,'energy_active_import_partial_64','Partial imported active energy (64-bit, firmware rev 07+)','UINT64',0.01,'kWh','Energy','lovatoPartialActiveImportKwh'],
 [0x1b38,'energy_active_export_partial_64','Partial exported active energy (64-bit, firmware rev 07+)','UINT64',0.01,'kWh','Energy','lovatoPartialActiveExportKwh'],
 [0x1b3c,'energy_reactive_import_partial_64','Partial imported reactive energy (64-bit, firmware rev 07+)','UINT64',0.01,'kvarh','Energy','lovatoPartialReactiveImportKvarh'],
 [0x1b40,'energy_reactive_export_partial_64','Partial exported reactive energy (64-bit, firmware rev 07+)','UINT64',0.01,'kvarh','Energy','lovatoPartialReactiveExportKvarh'],
 [0x1b44,'energy_apparent_partial_64','Partial apparent energy (64-bit, firmware rev 07+)','UINT64',0.01,'kVAh','Energy','lovatoPartialApparentKvah'],
 [0x1e00,'hour_meter_total','Total hour-meter elapsed time','UINT32',1,'s','Counters','lovatoHourMeterTotal'],
 [0x1e02,'hour_meter_partial','Partial hour-meter elapsed time','UINT32',1,'s','Counters','lovatoHourMeterPartial'],
];
const LOVATO_DMG210_REGISTERS = LOVATO_DMG210_FIELDS.map(([tableAddress,key,name,dataType,scale,unit,group]) =>
 R(tableAddress-1,key,name,dataType,scale,unit,group,'INPUT_REGISTER','BIG_ENDIAN'));
const LOVATO_DMG210_VALUES = Object.fromEntries(LOVATO_DMG210_FIELDS.map((field) => [field[1],field[7]]));
const LOVATO_DMG210_PROFILE = P(
 'lovato-dmg210','Lovato DMG210 digital multimeter','Lovato Electric','DMG210',
 'I317 I GB 02_22, DMG series Modbus communication protocol (07/02/2022), tables 2 and 3; DMG210 column',
 '50 read-only core measurement/counter definitions. The manual prints 1-based hexadecimal addresses; profile addresses are the wire offsets (table address minus one). FC04 is used because the manufacturer worked example reads measurements with function 04; the manual also lists FC03. 32-bit values are ABCD/high-word-first. The 64-bit energy block at 1B20H+ is firmware revision 07+; legacy 32-bit counters at 1A20H+ remain exposed. No command, setup or write registers are enabled. The physical DMG210 is RS-485 RTU/ASCII; this simulator exposes the mapped slave over its shared Modbus TCP endpoint.',
 'three-phase-ac','lovato-dmg210',29,[4],64,LOVATO_DMG210_REGISTERS,LOVATO_DMG210_VALUES);

const LOVATO_DMED330_FIELDS = [
 [0x0002,'phase_voltage_l1','L1 phase voltage','UINT32',0.01,'V','Voltage','phaseVoltageA'],
 [0x0004,'phase_voltage_l2','L2 phase voltage','UINT32',0.01,'V','Voltage','phaseVoltageB'],
 [0x0006,'phase_voltage_l3','L3 phase voltage','UINT32',0.01,'V','Voltage','phaseVoltageC'],
 [0x0008,'phase_current_l1','L1 current','UINT32',0.0001,'A','Current','phaseCurrentA'],
 [0x000a,'phase_current_l2','L2 current','UINT32',0.0001,'A','Current','phaseCurrentB'],
 [0x000c,'phase_current_l3','L3 current','UINT32',0.0001,'A','Current','phaseCurrentC'],
 [0x0048,'neutral_current','Neutral current','UINT32',0.0001,'A','Current','neutralCurrentA'],
 [0x000e,'voltage_l1_l2','L1-L2 voltage','UINT32',0.01,'V','Voltage','lineVoltageAB'],
 [0x0010,'voltage_l2_l3','L2-L3 voltage','UINT32',0.01,'V','Voltage','lineVoltageBC'],
 [0x0012,'voltage_l3_l1','L3-L1 voltage','UINT32',0.01,'V','Voltage','lineVoltageCA'],
 [0x0014,'active_power_l1','L1 active power','INT32',0.01,'W','Power','phaseActivePowerAW'],
 [0x0016,'active_power_l2','L2 active power','INT32',0.01,'W','Power','phaseActivePowerBW'],
 [0x0018,'active_power_l3','L3 active power','INT32',0.01,'W','Power','phaseActivePowerCW'],
 [0x001a,'reactive_power_l1','L1 reactive power','INT32',0.01,'var','Power','phaseReactivePowerAVar'],
 [0x001c,'reactive_power_l2','L2 reactive power','INT32',0.01,'var','Power','phaseReactivePowerBVar'],
 [0x001e,'reactive_power_l3','L3 reactive power','INT32',0.01,'var','Power','phaseReactivePowerCVar'],
 [0x0020,'apparent_power_l1','L1 apparent power','UINT32',0.01,'VA','Power','phaseApparentPowerAVA'],
 [0x0022,'apparent_power_l2','L2 apparent power','UINT32',0.01,'VA','Power','phaseApparentPowerBVA'],
 [0x0024,'apparent_power_l3','L3 apparent power','UINT32',0.01,'VA','Power','phaseApparentPowerCVA'],
 [0x0026,'power_factor_l1','L1 power factor','INT32',0.0001,'PF','Power','powerFactorA'],
 [0x0028,'power_factor_l2','L2 power factor','INT32',0.0001,'PF','Power','powerFactorB'],
 [0x002a,'power_factor_l3','L3 power factor','INT32',0.0001,'PF','Power','powerFactorC'],
 [0x002c,'cos_phi_l1','L1 CosPhi','INT32',0.0001,'PF','Power','powerFactorA'],
 [0x002e,'cos_phi_l2','L2 CosPhi','INT32',0.0001,'PF','Power','powerFactorB'],
 [0x0030,'cos_phi_l3','L3 CosPhi','INT32',0.0001,'PF','Power','powerFactorC'],
 [0x0032,'frequency','Frequency (DMED330: Hz/1000)','UINT32',0.001,'Hz','Power','frequency'],
 [0x0034,'equivalent_phase_voltage','Equivalent phase voltage','UINT32',0.01,'V','Voltage','averagePhaseVoltage'],
 [0x0036,'equivalent_phase_to_phase_voltage','Equivalent phase-to-phase voltage','UINT32',0.01,'V','Voltage','averageLineVoltage'],
 [0x0038,'equivalent_current','Equivalent current','UINT32',0.0001,'A','Current','averageCurrent'],
 [0x003a,'equivalent_active_power','Equivalent active power','INT32',0.01,'W','Power','systemActivePowerW'],
 [0x003c,'equivalent_reactive_power','Equivalent reactive power','INT32',0.01,'var','Power','systemReactivePowerVar'],
 [0x003e,'equivalent_apparent_power','Equivalent apparent power','UINT32',0.01,'VA','Power','systemApparentPowerVA'],
 [0x0040,'equivalent_power_factor','Equivalent power factor','INT32',0.0001,'PF','Power','systemPowerFactor'],
 [0x0042,'phase_phase_voltage_asymmetry','Phase-to-phase voltage asymmetry','UINT32',0.01,'%','Quality','lineVoltageUnbalancePct'],
 [0x0044,'phase_neutral_voltage_asymmetry','Phase-to-neutral voltage asymmetry','UINT32',0.01,'%','Quality','phaseVoltageUnbalancePct'],
 [0x0046,'current_asymmetry','Current asymmetry','UINT32',0.01,'%','Quality','currentUnbalancePct'],
 [0x1b20,'energy_active_import_total','Total imported active energy','UINT64',0.01,'kWh','Energy','energyTotalPositiveKwh'],
 [0x1b24,'energy_active_export_total','Total exported active energy','UINT64',0.01,'kWh','Energy','energyTotalNegativeKwh'],
 [0x1b28,'energy_reactive_import_total','Total imported reactive energy','UINT64',0.01,'kvarh','Energy','energyTotalPositiveKvarh'],
 [0x1b2c,'energy_reactive_export_total','Total exported reactive energy','UINT64',0.01,'kvarh','Energy','energyTotalNegativeKvarh'],
 [0x1b30,'energy_apparent_total','Total apparent energy','UINT64',0.01,'kVAh','Energy','energyTotalApparentKvah'],
 [0x1b34,'energy_active_import_partial','Partial imported active energy','UINT64',0.01,'kWh','Energy','lovatoPartialActiveImportKwh'],
 [0x1b38,'energy_active_export_partial','Partial exported active energy','UINT64',0.01,'kWh','Energy','lovatoPartialActiveExportKwh'],
 [0x1b3c,'energy_reactive_import_partial','Partial imported reactive energy','UINT64',0.01,'kvarh','Energy','lovatoPartialReactiveImportKvarh'],
 [0x1b40,'energy_reactive_export_partial','Partial exported reactive energy','UINT64',0.01,'kvarh','Energy','lovatoPartialReactiveExportKvarh'],
 [0x1b44,'energy_apparent_partial','Partial apparent energy','UINT64',0.01,'kVAh','Energy','lovatoPartialApparentKvah'],
];
const LOVATO_DMED330_REGISTERS = LOVATO_DMED330_FIELDS.map(([tableAddress,key,name,dataType,scale,unit,group]) =>
 R(tableAddress-1,key,name,dataType,scale,unit,group,'INPUT_REGISTER','BIG_ENDIAN'));
const LOVATO_DMED330_VALUES = Object.fromEntries(LOVATO_DMED330_FIELDS.map((field) => [field[1],field[7]]));
const LOVATO_DMED330_PROFILE = P(
 'lovato-dmed330','Lovato DMED330 digital energy meter','Lovato Electric','DMED330',
 'I315IGB08_22, DME series Modbus communication protocol (23/08/2022), tables 2 and 4, DMED330 column',
 '46 documented read-only measurement definitions: 36 instantaneous values and 10 total/partial energy counters. Manual addresses are 1-based hexadecimal; profile addresses are the wire offsets (table address minus one). The worked example uses FC04; 32-bit values are ABCD/high-word-first, and the four-word energy counters are represented as UINT64. DMED330 frequency scale is Hz/1000. Max/min/average blocks, tariff extensions, setup parameters and all write commands are intentionally excluded.',
 'three-phase-ac','lovato-dmed330',30,[4],80,LOVATO_DMED330_REGISTERS,LOVATO_DMED330_VALUES);


/*
 * CHINT DTSU666 — official DTSU666/DSSU666 User Manual ZTW0.464.0104 V1.
 * Table 11: FC03 read command, FLOAT32/IEEE754 ABCD, read-only measurement rows.
 * The writable keyboard/configuration rows are intentionally not exposed.
 */
const CHINT_DTSU666_FIELDS = [
 [0x2000,'line_ab_voltage','AB line voltage','FLOAT32',0.1,'V','Voltage','lineVoltageAB'],
 [0x2002,'line_bc_voltage','BC line voltage','FLOAT32',0.1,'V','Voltage','lineVoltageBC'],
 [0x2004,'line_ca_voltage','CA line voltage','FLOAT32',0.1,'V','Voltage','lineVoltageCA'],
 [0x2006,'phase_a_voltage','A phase voltage','FLOAT32',0.1,'V','Voltage','phaseVoltageA'],
 [0x2008,'phase_b_voltage','B phase voltage','FLOAT32',0.1,'V','Voltage','phaseVoltageB'],
 [0x200a,'phase_c_voltage','C phase voltage','FLOAT32',0.1,'V','Voltage','phaseVoltageC'],
 [0x200c,'phase_a_current','A phase current','FLOAT32',0.001,'A','Current','phaseCurrentA'],
 [0x200e,'phase_b_current','B phase current','FLOAT32',0.001,'A','Current','phaseCurrentB'],
 [0x2010,'phase_c_current','C phase current','FLOAT32',0.001,'A','Current','phaseCurrentC'],
 [0x2012,'total_active_power','Combined active power (Pt)','FLOAT32',0.1,'W','Power','systemActivePowerW'],
 [0x2014,'phase_a_active_power','A phase active power','FLOAT32',0.1,'W','Power','phaseActivePowerAW'],
 [0x2016,'phase_b_active_power','B phase active power','FLOAT32',0.1,'W','Power','phaseActivePowerBW'],
 [0x2018,'phase_c_active_power','C phase active power','FLOAT32',0.1,'W','Power','phaseActivePowerCW'],
 [0x201a,'total_reactive_power','Combined reactive power','FLOAT32',0.1,'var','Power','systemReactivePowerVar'],
 [0x201c,'phase_a_reactive_power','A phase reactive power','FLOAT32',0.1,'var','Power','phaseReactivePowerAVar'],
 [0x201e,'phase_b_reactive_power','B phase reactive power','FLOAT32',0.1,'var','Power','phaseReactivePowerBVar'],
 [0x2020,'phase_c_reactive_power','C phase reactive power','FLOAT32',0.1,'var','Power','phaseReactivePowerCVar'],
 [0x202a,'total_power_factor','Combined power factor','FLOAT32',0.001,'PF','Power','systemPowerFactor'],
 [0x202c,'phase_a_power_factor','A phase power factor','FLOAT32',0.001,'PF','Power','powerFactorA'],
 [0x202e,'phase_b_power_factor','B phase power factor','FLOAT32',0.001,'PF','Power','powerFactorB'],
 [0x2030,'phase_c_power_factor','C phase power factor','FLOAT32',0.001,'PF','Power','powerFactorC'],
 [0x2044,'frequency','Frequency','FLOAT32',0.01,'Hz','Power','frequency'],
 [0x101e,'energy_import_total','Total forward active energy','FLOAT32',1,'kWh','Energy','energyTotalPositiveKwh'],
 [0x1020,'energy_import_phase_a','A phase forward active energy','FLOAT32',1,'kWh','Energy','chintImportEnergyPhaseAKwh'],
 [0x1022,'energy_import_phase_b','B phase forward active energy','FLOAT32',1,'kWh','Energy','chintImportEnergyPhaseBKwh'],
 [0x1024,'energy_import_phase_c','C phase forward active energy','FLOAT32',1,'kWh','Energy','chintImportEnergyPhaseCKwh'],
 [0x1028,'energy_export_total','Total reverse active energy','FLOAT32',1,'kWh','Energy','energyTotalNegativeKwh'],
 [0x102a,'energy_export_phase_a','A phase reverse active energy','FLOAT32',1,'kWh','Energy','chintExportEnergyPhaseAKwh'],
 [0x102c,'energy_export_phase_b','B phase reverse active energy','FLOAT32',1,'kWh','Energy','chintExportEnergyPhaseBKwh'],
 [0x102e,'energy_export_phase_c','C phase reverse active energy','FLOAT32',1,'kWh','Energy','chintExportEnergyPhaseCKwh'],
];
const CHINT_DTSU666_REGISTERS = CHINT_DTSU666_FIELDS.map(([address,key,name,dataType,scale,unit,group]) =>
 R(address,key,name,dataType,scale,unit,group,'HOLDING_REGISTER','BIG_ENDIAN'));
const CHINT_DTSU666_VALUES = Object.fromEntries(CHINT_DTSU666_FIELDS.map((field) => [field[1],field[7]]));
const CHINT_DTSU666_PROFILE = P(
 'chint-dtsu666','CHINT DTSU666 three-phase energy meter','CHINT','DTSU666',
 'DTSU666/DSSU666 User Manual ZTW0.464.0104 V1, Table 11 (ModBus-RTU)',
 '30 documented read-only FLOAT32 measurements. FC03 read command, IEEE754 ABCD/high-word-first, voltage x0.1 V, current x0.001 A, power x0.1 W/var, PF x0.001 and frequency x0.01 Hz. CT-input variants in the manual include 100A/40mA and 250A/50mA. Writable programming, energy-clear and communication-configuration registers are excluded.',
 'three-phase-ac','chint-dtsu666',31,[3],125,CHINT_DTSU666_REGISTERS,CHINT_DTSU666_VALUES);

/*
 * Eastron SDM630 family. Addresses are the manuals' Modbus PDU offsets,
 * not the 3xxxx display/register labels.
 */
const EASTRON_COMMON_FIELDS = [
 [0x0000,'voltage_l1_n','L1-N RMS voltage','V','Voltage','phaseVoltageA'],
 [0x0002,'voltage_l2_n','L2-N RMS voltage','V','Voltage','phaseVoltageB'],
 [0x0004,'voltage_l3_n','L3-N RMS voltage','V','Voltage','phaseVoltageC'],
 [0x0006,'current_l1','L1 RMS current','A','Current','phaseCurrentA'],
 [0x0008,'current_l2','L2 RMS current','A','Current','phaseCurrentB'],
 [0x000a,'current_l3','L3 RMS current','A','Current','phaseCurrentC'],
 [0x000c,'active_power_l1','L1 active power','W','Power','phaseActivePowerAW'],
 [0x000e,'active_power_l2','L2 active power','W','Power','phaseActivePowerBW'],
 [0x0010,'active_power_l3','L3 active power','W','Power','phaseActivePowerCW'],
 [0x0012,'apparent_power_l1','L1 apparent power','VA','Power','phaseApparentPowerAVA'],
 [0x0014,'apparent_power_l2','L2 apparent power','VA','Power','phaseApparentPowerBVA'],
 [0x0016,'apparent_power_l3','L3 apparent power','VA','Power','phaseApparentPowerCVA'],
 [0x0018,'reactive_power_l1','L1 reactive power','var','Power','phaseReactivePowerAVar'],
 [0x001a,'reactive_power_l2','L2 reactive power','var','Power','phaseReactivePowerBVar'],
 [0x001c,'reactive_power_l3','L3 reactive power','var','Power','phaseReactivePowerCVar'],
 [0x001e,'power_factor_l1','L1 power factor','PF','Power','powerFactorA'],
 [0x0020,'power_factor_l2','L2 power factor','PF','Power','powerFactorB'],
 [0x0022,'power_factor_l3','L3 power factor','PF','Power','powerFactorC'],
 [0x0024,'phase_angle_l1','L1 phase angle','deg','Power','phaseAngleA'],
 [0x0026,'phase_angle_l2','L2 phase angle','deg','Power','phaseAngleB'],
 [0x0028,'phase_angle_l3','L3 phase angle','deg','Power','phaseAngleC'],
 [0x002a,'average_line_neutral_voltage','Average line-to-neutral voltage','V','Voltage','averagePhaseVoltage'],
 [0x002e,'average_line_current','Average line current','A','Current','averageCurrent'],
 [0x0030,'sum_line_currents','Sum of line currents','A','Current','totalCurrentA'],
 [0x0034,'total_active_power','Total system active power','W','Power','systemActivePowerW'],
 [0x0038,'total_apparent_power','Total system apparent power','VA','Power','systemApparentPowerVA'],
 [0x003c,'total_reactive_power','Total system reactive power','var','Power','systemReactivePowerVar'],
 [0x003e,'total_power_factor','Total system power factor','PF','Power','systemPowerFactor'],
 [0x0042,'total_phase_angle','Total system phase angle','deg','Power','totalPhaseAngle'],
 [0x0046,'frequency','Supply frequency','Hz','Power','frequency'],
 [0x0048,'energy_import_active','Total import active energy','kWh','Energy','energyTotalPositiveKwh'],
 [0x004a,'energy_export_active','Total export active energy','kWh','Energy','energyTotalNegativeKwh'],
 [0x004c,'energy_import_reactive','Total import reactive energy','kvarh','Energy','energyTotalPositiveKvarh'],
 [0x004e,'energy_export_reactive','Total export reactive energy','kvarh','Energy','energyTotalNegativeKvarh'],
 [0x0050,'energy_total_apparent','Total apparent energy','kVAh','Energy','energyTotalApparentKvah'],
 [0x0052,'ampere_hours','Ampere hours','Ah','Energy','eastronAmpereHours'],
 [0x00c8,'voltage_l1_l2','L1-L2 voltage','V','Voltage','lineVoltageAB'],
 [0x00ca,'voltage_l2_l3','L2-L3 voltage','V','Voltage','lineVoltageBC'],
 [0x00cc,'voltage_l3_l1','L3-L1 voltage','V','Voltage','lineVoltageCA'],
 [0x00ce,'average_line_line_voltage','Average line-to-line voltage','V','Voltage','averageLineVoltage'],
 [0x00e0,'neutral_current','Neutral current','A','Current','neutralCurrentA'],
 [0x00ea,'voltage_thd_l1','L1 voltage THD','%','Harmonics','thdVoltageA'],
 [0x00ec,'voltage_thd_l2','L2 voltage THD','%','Harmonics','thdVoltageB'],
 [0x00ee,'voltage_thd_l3','L3 voltage THD','%','Harmonics','thdVoltageC'],
 [0x00f0,'current_thd_l1','L1 current THD','%','Harmonics','thdCurrentA'],
 [0x00f2,'current_thd_l2','L2 current THD','%','Harmonics','thdCurrentB'],
 [0x00f4,'current_thd_l3','L3 current THD','%','Harmonics','thdCurrentC'],
 [0x00f8,'average_voltage_thd','Average line-to-neutral voltage THD','%','Harmonics','thdVoltageA'],
 [0x00fa,'average_current_thd','Average line current THD','%','Harmonics','thdCurrentA'],
];
const EASTRON_MCT_ENERGY_FIELDS = [
 [0x0156,'energy_total_active','Total active energy (import + export)','kWh','Energy','eastronTotalActiveEnergyKwh'],
 [0x0158,'energy_total_reactive','Total reactive energy (import + export)','kvarh','Energy','eastronTotalReactiveEnergyKvarh'],
 [0x015a,'energy_import_active_l1','L1 import active energy','kWh','Energy','eastronImportActiveEnergyPhaseAKwh'],
 [0x015c,'energy_import_active_l2','L2 import active energy','kWh','Energy','eastronImportActiveEnergyPhaseBKwh'],
 [0x015e,'energy_import_active_l3','L3 import active energy','kWh','Energy','eastronImportActiveEnergyPhaseCKwh'],
 [0x0160,'energy_export_active_l1','L1 export active energy','kWh','Energy','eastronExportActiveEnergyPhaseAKwh'],
 [0x0162,'energy_export_active_l2','L2 export active energy','kWh','Energy','eastronExportActiveEnergyPhaseBKwh'],
 [0x0164,'energy_export_active_l3','L3 export active energy','kWh','Energy','eastronExportActiveEnergyPhaseCKwh'],
 [0x0166,'energy_total_active_l1','L1 total active energy','kWh','Energy','eastronTotalActiveEnergyPhaseAKwh'],
 [0x0168,'energy_total_active_l2','L2 total active energy','kWh','Energy','eastronTotalActiveEnergyPhaseBKwh'],
 [0x016a,'energy_total_active_l3','L3 total active energy','kWh','Energy','eastronTotalActiveEnergyPhaseCKwh'],
 [0x016c,'energy_import_reactive_l1','L1 import reactive energy','kvarh','Energy','eastronImportReactiveEnergyPhaseAKvarh'],
 [0x016e,'energy_import_reactive_l2','L2 import reactive energy','kvarh','Energy','eastronImportReactiveEnergyPhaseBKvarh'],
 [0x0170,'energy_import_reactive_l3','L3 import reactive energy','kvarh','Energy','eastronImportReactiveEnergyPhaseCKvarh'],
 [0x0172,'energy_export_reactive_l1','L1 export reactive energy','kvarh','Energy','eastronExportReactiveEnergyPhaseAKvarh'],
 [0x0174,'energy_export_reactive_l2','L2 export reactive energy','kvarh','Energy','eastronExportReactiveEnergyPhaseBKvarh'],
 [0x0176,'energy_export_reactive_l3','L3 export reactive energy','kvarh','Energy','eastronExportReactiveEnergyPhaseCKvarh'],
 [0x0178,'energy_total_reactive_l1','L1 total reactive energy','kvarh','Energy','eastronTotalReactiveEnergyPhaseAKvarh'],
 [0x017a,'energy_total_reactive_l2','L2 total reactive energy','kvarh','Energy','eastronTotalReactiveEnergyPhaseBKvarh'],
 [0x017c,'energy_total_reactive_l3','L3 total reactive energy','kvarh','Energy','eastronTotalReactiveEnergyPhaseCKvarh'],
];
const EASTRON_SDM630_REGISTERS = EASTRON_COMMON_FIELDS.map(([address,key,name,unit,group]) =>
 R(address,key,name,'FLOAT32',1,unit,group,'INPUT_REGISTER','BIG_ENDIAN'));
const EASTRON_SDM630_VALUES = Object.fromEntries(EASTRON_COMMON_FIELDS.map((field) => [field[1],field[5]]));
const EASTRON_MCT_FIELDS = [...EASTRON_COMMON_FIELDS,...EASTRON_MCT_ENERGY_FIELDS];
const EASTRON_MCT_REGISTERS = EASTRON_MCT_FIELDS.map(([address,key,name,unit,group]) =>
 R(address,key,name,'FLOAT32',1,unit,group,'INPUT_REGISTER','BIG_ENDIAN'));
const EASTRON_MCT_VALUES = Object.fromEntries(EASTRON_MCT_FIELDS.map((field) => [field[1],field[5]]));
const EASTRON_SDM630_PROFILE = P(
 'eastron-sdm630-modbus','Eastron SDM630-Modbus three-phase meter','Eastron','SDM630-Modbus',
 'Eastron SDM630Modbus Smart Meter Modbus Protocol Implementation V1.8',
 '49 documented read-only input measurements. FC04, two-register IEEE754 FLOAT32 values, high-word-first (ABCD), 0-based PDU addresses and maximum 80 registers per read. Configuration/holding-register writes are excluded.',
 'three-phase-ac','eastron-sdm630-modbus',32,[4],80,EASTRON_SDM630_REGISTERS,EASTRON_SDM630_VALUES);
const EASTRON_SDM630MCT_PROFILE = P(
 'eastron-sdm630mct','Eastron SDM630MCT / SDM630MCT-2T CT-operated meter','Eastron','SDM630MCT / SDM630MCT-2T',
 'Eastron SDM630MCT(-2T) User Manual 2026 V1.2, Chapter 5.1 Input Register',
 '69 documented read-only input measurements including per-phase import/export active and reactive energy. FC04 and two-register IEEE754 FLOAT32 values; profile uses the Eastron high-word-first register convention. Setup, password, reset, tariff writes and all holding-register controls are excluded. Physical register order should be confirmed against the installed firmware before commissioning.',
 'three-phase-ac','eastron-sdm630mct',33,[4],80,EASTRON_MCT_REGISTERS,EASTRON_MCT_VALUES);
const EASTRON_SDM630MCT_TCP_PROFILE = P(
 'eastron-sdm630mct-tcp','Eastron SDM630MCT-TCP Ethernet energy meter','Eastron','SDM630MCT-TCP',
 'Eastron SDM630MCT-TCP User Manual 2025 V1.00, Chapter 5.1 Input Register',
 '69 documented read-only FLOAT32 input measurements over Modbus TCP, including per-phase import/export active and reactive energy. FC04 and 0-based PDU addresses; uses the Eastron high-word-first register convention. The manual also lists extended Int64/high-resolution blocks; those are intentionally not enabled because their word-order contract is not stated in the manual. All writable holding/configuration registers are excluded.',
 'three-phase-ac','eastron-sdm630mct-tcp',34,[4],80,EASTRON_MCT_REGISTERS,EASTRON_MCT_VALUES);

const METER_SIMULATOR_PROFILES=Object.freeze([CN310_PROFILE,WM15_PROFILE,DJSF1352RN_PROFILE,ISKRA_PROFILE,KLEA_POWYS_PROFILE,JANITZA_UMG96S2_PROFILE,JANITZA_UMG96RM_PROFILE,JANITZA_UMG96RME_PROFILE,JANITZA_UMG96PA_PROFILE,JANITZA_UMG96RMPN_PROFILE,LOVATO_DMG210_PROFILE,LOVATO_DMED330_PROFILE,CHINT_DTSU666_PROFILE,EASTRON_SDM630_PROFILE,EASTRON_SDM630MCT_PROFILE,EASTRON_SDM630MCT_TCP_PROFILE]);
module.exports={CHINT_DTSU666_PROFILE,CN310_PROFILE,DJSF1352RN_PROFILE,EASTRON_SDM630_PROFILE,EASTRON_SDM630MCT_PROFILE,EASTRON_SDM630MCT_TCP_PROFILE,ISKRA_PROFILE,JANITZA_PA_FIELDS,JANITZA_UMG96PA_PROFILE,JANITZA_UMG96RM_PROFILE,JANITZA_UMG96RME_PROFILE,JANITZA_UMG96RMPN_PROFILE,JANITZA_UMG96S2_PROFILE,KLEA_POWYS_PROFILE,LOVATO_DMG210_PROFILE,LOVATO_DMED330_PROFILE,METER_SIMULATOR_PROFILES,WM15_PROFILE};
