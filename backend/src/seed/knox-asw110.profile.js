'use strict';

/**
 * Knox-branded 110 kW inverter simulator profile, derived from the supplied
 * AISWEI MB001_ASW GEN-Modbus-en_V2.1.5 register table (pp. 5-20).
 *
 * IMPORTANT: AISWEI's 3xxxx/4xxxx references are NOT PDU addresses:
 * 31371 => FC04 address 1370; 45403 => FC03/06 address 5402.
 * Registered addresses must always use this zero-based conversion.
 *
 * This is a simulator of the provided AISWEI map, not a claim that every
 * Knox firmware variant has the same map; verify at the actual site.
 */
const { REGISTER_DATA_TYPES } = require('../constants/modbus');
const { expectedWordLength } = require('../utils/register-length');

function wireAddress(reference) {
  if (reference >= 30001 && reference < 40000) return reference - 30001;
  if (reference >= 40001 && reference < 50000) return reference - 40001;
  throw new Error('Unsupported AISWEI 3x/4x reference: ' + reference);
}

function register({ reference, key, name, dataType, unit, scaleFactor = 1, group, writable = false, length }) {
  return {
    key, name,
    registerType: reference < 40000 ? 'INPUT_REGISTER' : 'HOLDING_REGISTER',
    address: wireAddress(reference),
    dataType: REGISTER_DATA_TYPES[dataType],
    length: length || expectedWordLength(REGISTER_DATA_TYPES[dataType]),
    byteOrder: 'BIG_ENDIAN',
    wordOrder: 'BIG_ENDIAN',
    bitIndex: 0,
    scaleFactor,
    offset: 0,
    unit: unit || undefined,
    group,
    writable,
    enabled: true,
    sortOrder: wireAddress(reference),
  };
}

const registers = [
  register({"reference":31001,"key":"device_type","name":"Device type","dataType":"STRING","scaleFactor":1,"group":"Identity","length":1}),
  register({"reference":31002,"key":"modbus_address","name":"Configured Modbus address","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31003,"key":"serial_number","name":"Serial number","dataType":"STRING","scaleFactor":1,"group":"Identity","length":16}),
  register({"reference":31019,"key":"machine_type","name":"Machine type","dataType":"STRING","scaleFactor":1,"group":"Identity","length":8}),
  register({"reference":31027,"key":"grid_code","name":"Grid code","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31028,"key":"rated_power","name":"Rated AC active power","dataType":"UINT32","unit":"W","scaleFactor":1,"group":"Identity"}),
  register({"reference":31030,"key":"master_software_version","name":"Master software version","dataType":"STRING","scaleFactor":1,"group":"Identity","length":7}),
  register({"reference":31037,"key":"slave_software_version","name":"Slave software version","dataType":"STRING","scaleFactor":1,"group":"Identity","length":7}),
  register({"reference":31044,"key":"safety_version","name":"Safety version","dataType":"STRING","scaleFactor":1,"group":"Identity","length":7}),
  register({"reference":31051,"key":"protocol_version","name":"Protocol version","dataType":"STRING","scaleFactor":1,"group":"Identity","length":6}),
  register({"reference":31057,"key":"manufacturer_name","name":"Manufacturer","dataType":"STRING","scaleFactor":1,"group":"Identity","length":8}),
  register({"reference":31065,"key":"brand_name","name":"Brand","dataType":"STRING","scaleFactor":1,"group":"Identity","length":8}),
  register({"reference":31073,"key":"inverter_model_code","name":"Inverter model code","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31074,"key":"mppt_count","name":"MPPT quantity","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31075,"key":"string_count","name":"PV string quantity","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31076,"key":"hardware_version","name":"Hardware version","dataType":"STRING","scaleFactor":1,"group":"Identity","length":2}),
  register({"reference":31078,"key":"master_cpu_sub_version","name":"Master CPU sub-version","dataType":"STRING","scaleFactor":1,"group":"Identity","length":3}),
  register({"reference":31097,"key":"slave_cpu_version","name":"Slave CPU version","dataType":"STRING","scaleFactor":1,"group":"Identity","length":7}),
  register({"reference":31117,"key":"pv1_4_string_count","name":"PV1-PV4 string count","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31118,"key":"pv5_8_string_count","name":"PV5-PV8 string count","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31119,"key":"pv9_12_string_count","name":"PV9-PV12 string count","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31120,"key":"pv13_16_string_count","name":"PV13-PV16 string count","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31121,"key":"pv17_20_string_count","name":"PV17-PV20 string count","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31122,"key":"pv21_24_string_count","name":"PV21-PV24 string count","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31123,"key":"pv25_28_string_count","name":"PV25-PV28 string count","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31124,"key":"pv29_32_string_count","name":"PV29-PV32 string count","dataType":"UINT16","scaleFactor":1,"group":"Identity"}),
  register({"reference":31301,"key":"grid_rated_voltage","name":"Rated grid voltage","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"Measurements"}),
  register({"reference":31302,"key":"grid_rated_frequency","name":"Rated grid frequency","dataType":"UINT16","unit":"Hz","scaleFactor":0.01,"group":"Measurements"}),
  register({"reference":31303,"key":"daily_yield","name":"Inverter energy today","dataType":"UINT32","unit":"kWh","scaleFactor":0.1,"group":"Energy"}),
  register({"reference":31305,"key":"total_yield","name":"Inverter total energy","dataType":"UINT32","unit":"kWh","scaleFactor":0.1,"group":"Energy"}),
  register({"reference":31307,"key":"running_hours","name":"Running hours","dataType":"UINT32","unit":"h","scaleFactor":1,"group":"Energy"}),
  register({"reference":31309,"key":"device_state","name":"Inverter status (1=Normal)","dataType":"UINT16","scaleFactor":1,"group":"Status"}),
  register({"reference":31310,"key":"connect_time","name":"Grid connection time","dataType":"UINT16","unit":"s","scaleFactor":1,"group":"Status"}),
  register({"reference":31311,"key":"internal_temperature","name":"Internal temperature","dataType":"INT16","unit":"°C","scaleFactor":0.1,"group":"Measurements"}),
  register({"reference":31312,"key":"inverter_u_temperature","name":"U phase temperature","dataType":"INT16","unit":"°C","scaleFactor":0.1,"group":"Measurements"}),
  register({"reference":31313,"key":"inverter_v_temperature","name":"V phase temperature","dataType":"INT16","unit":"°C","scaleFactor":0.1,"group":"Measurements"}),
  register({"reference":31314,"key":"inverter_w_temperature","name":"W phase temperature","dataType":"INT16","unit":"°C","scaleFactor":0.1,"group":"Measurements"}),
  register({"reference":31315,"key":"boost_temperature","name":"Boost temperature","dataType":"INT16","unit":"°C","scaleFactor":0.1,"group":"Measurements"}),
  register({"reference":31316,"key":"bidirectional_dc_dc_temperature","name":"Bidirectional DC/DC converter temperature (optional)","dataType":"INT16","unit":"°C","scaleFactor":0.1,"group":"Measurements"}),
  register({"reference":31317,"key":"dc_bus_voltage","name":"DC bus voltage","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31319,"key":"pv1_voltage","name":"PV1 voltage","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31320,"key":"pv1_current","name":"PV1 current","dataType":"UINT16","unit":"A","scaleFactor":0.01,"group":"DC"}),
  register({"reference":31321,"key":"pv2_voltage","name":"PV2 voltage","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31322,"key":"pv2_current","name":"PV2 current","dataType":"UINT16","unit":"A","scaleFactor":0.01,"group":"DC"}),
  register({"reference":31323,"key":"pv3_voltage","name":"PV3 voltage","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31324,"key":"pv3_current","name":"PV3 current","dataType":"UINT16","unit":"A","scaleFactor":0.01,"group":"DC"}),
  register({"reference":31325,"key":"pv4_voltage","name":"PV4 voltage","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31326,"key":"pv4_current","name":"PV4 current","dataType":"UINT16","unit":"A","scaleFactor":0.01,"group":"DC"}),
  register({"reference":31325,"key":"pv5_voltage","name":"PV5 voltage (optional)","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31326,"key":"pv5_current","name":"PV5 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.01,"group":"DC"}),
  register({"reference":31327,"key":"pv6_voltage","name":"PV6 voltage (optional)","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31328,"key":"pv6_current","name":"PV6 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.01,"group":"DC"}),
  register({"reference":31329,"key":"pv7_voltage","name":"PV7 voltage (optional)","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31330,"key":"pv7_current","name":"PV7 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.01,"group":"DC"}),
  register({"reference":31331,"key":"pv8_voltage","name":"PV8 voltage (optional)","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31332,"key":"pv8_current","name":"PV8 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.01,"group":"DC"}),
  register({"reference":31333,"key":"pv9_voltage","name":"PV9 voltage (optional)","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31334,"key":"pv9_current","name":"PV9 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.01,"group":"DC"}),
  register({"reference":31335,"key":"pv10_voltage","name":"PV10 voltage (optional)","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31336,"key":"pv10_current","name":"PV10 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.01,"group":"DC"}),
  register({"reference":31339,"key":"string_1_current","name":"String 1 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31340,"key":"string_2_current","name":"String 2 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31341,"key":"string_3_current","name":"String 3 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31342,"key":"string_4_current","name":"String 4 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31343,"key":"string_5_current","name":"String 5 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31344,"key":"string_6_current","name":"String 6 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31345,"key":"string_7_current","name":"String 7 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31346,"key":"string_8_current","name":"String 8 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31347,"key":"string_9_current","name":"String 9 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31348,"key":"string_10_current","name":"String 10 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31349,"key":"string_11_current","name":"String 11 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31350,"key":"string_12_current","name":"String 12 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31351,"key":"string_13_current","name":"String 13 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31352,"key":"string_14_current","name":"String 14 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31353,"key":"string_15_current","name":"String 15 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31354,"key":"string_16_current","name":"String 16 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31355,"key":"string_17_current","name":"String 17 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31356,"key":"string_18_current","name":"String 18 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31357,"key":"string_19_current","name":"String 19 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31358,"key":"string_20_current","name":"String 20 current (optional)","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"DC"}),
  register({"reference":31359,"key":"phase_l1_voltage","name":"L1 phase voltage","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"AC"}),
  register({"reference":31360,"key":"phase_l1_current","name":"L1 phase current","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"AC"}),
  register({"reference":31361,"key":"phase_l2_voltage","name":"L2 phase voltage","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"AC"}),
  register({"reference":31362,"key":"phase_l2_current","name":"L2 phase current","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"AC"}),
  register({"reference":31363,"key":"phase_l3_voltage","name":"L3 phase voltage","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"AC"}),
  register({"reference":31364,"key":"phase_l3_current","name":"L3 phase current","dataType":"UINT16","unit":"A","scaleFactor":0.1,"group":"AC"}),
  register({"reference":31365,"key":"line_rs_voltage","name":"RS line voltage","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"AC"}),
  register({"reference":31366,"key":"line_rt_voltage","name":"RT line voltage","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"AC"}),
  register({"reference":31367,"key":"line_st_voltage","name":"ST line voltage","dataType":"UINT16","unit":"V","scaleFactor":0.1,"group":"AC"}),
  register({"reference":31368,"key":"grid_frequency","name":"Grid frequency","dataType":"UINT16","unit":"Hz","scaleFactor":0.01,"group":"AC"}),
  register({"reference":31369,"key":"apparent_power","name":"Total AC apparent power","dataType":"UINT32","unit":"VA","scaleFactor":1,"group":"AC"}),
  register({"reference":31371,"key":"active_power","name":"Total AC active power","dataType":"INT32","unit":"W","scaleFactor":1,"group":"AC"}),
  register({"reference":31373,"key":"reactive_power","name":"Total AC reactive power","dataType":"INT32","unit":"var","scaleFactor":1,"group":"AC"}),
  register({"reference":31375,"key":"power_factor","name":"Power factor","dataType":"INT16","scaleFactor":0.01,"group":"AC"}),
  register({"reference":31377,"key":"inverter_fault_state","name":"Inverter internal fault","dataType":"UINT16","scaleFactor":1,"group":"Status"}),
  register({"reference":31378,"key":"inverter_error_code","name":"Inverter error code","dataType":"UINT16","scaleFactor":1,"group":"Status"}),
  register({"reference":31379,"key":"inverter_warning_code","name":"Inverter warning code","dataType":"UINT16","scaleFactor":1,"group":"Status"}),
  register({"reference":31389,"key":"ios_measure_value","name":"IOS measure value (raw vendor field)","dataType":"UINT16","scaleFactor":1,"group":"Status"}),
  register({"reference":31390,"key":"power_limit_role","name":"Power limitation status (1=master)","dataType":"UINT16","scaleFactor":1,"group":"Status"}),
  register({"reference":31391,"key":"grid_connection_status","name":"Grid connection (1=connected)","dataType":"UINT16","scaleFactor":1,"group":"Status"}),



  register({"reference":40201,"key":"remote_switch_command","name":"Remote on/off (0=off,1=on)","dataType":"UINT16","scaleFactor":1,"group":"Control","writable":true}),





  register({"reference":44001,"key":"active_power_control_enable","name":"Active power control enabled","dataType":"UINT16","scaleFactor":1,"group":"Control","writable":true}),
  register({"reference":45403,"key":"active_power_set","name":"Active power setpoint (%Pn)","dataType":"UINT16","unit":"%","scaleFactor":0.01,"group":"Control","writable":true}),
  register({"reference":45404,"key":"active_power_increase_rate","name":"Active power increase rate","dataType":"UINT16","unit":"%Pn/min","scaleFactor":0.01,"group":"Control","writable":true}),
  register({"reference":45405,"key":"active_power_decrease_rate","name":"Active power decrease rate","dataType":"UINT16","unit":"%Pn/min","scaleFactor":0.01,"group":"Control","writable":true}),
];

const KNOX_ASW110_PROFILE = Object.freeze({
  identifier: 'knox-asw110',
  name: 'Knox 110 kW (AISWEI ASW GEN V2.1.5)',
  description: 'Knox 110 kW simulator using AISWEI ASW GEN Modbus V2.1.5 addresses; 105 mapped identity, PV-string, AC, energy and status registers; FC03/FC04 reads and FC06/FC16 control.',
  manufacturer: 'Knox / AISWEI reference map',
  model: '110 kW (ASW GEN)',
  registers: Object.freeze(registers),
  isActive: true,
  maxReadQuantity: 100,
  tags: Object.freeze(['knox', 'aiswei', '110kw', 'inverter', 'built-in']),
  metadata: Object.freeze({
    profileVersion: 3,
    registerCount: registers.length,
    optionalRegisterKeys: Object.freeze(['bidirectional_dc_dc_temperature','pv3_voltage','pv3_current','pv4_voltage','pv4_current','pv5_voltage','pv5_current','pv6_voltage','pv6_current','pv7_voltage','pv7_current','pv8_voltage','pv8_current','pv9_voltage','pv9_current','pv10_voltage','pv10_current','string_1_current','string_2_current','string_3_current','string_4_current','string_5_current','string_6_current','string_7_current','string_8_current','string_9_current','string_10_current','string_11_current','string_12_current','string_13_current','string_14_current','string_15_current','string_16_current','string_17_current','string_18_current','string_19_current','string_20_current']),
    simulator: Object.freeze({
      readFunctionCodes: Object.freeze([3, 4]),
      writeFunctionCodes: Object.freeze([6, 16]),
    }),
    notes: 'Derived from user-provided AISWEI Modbus V2.1.5 PDF. 3xxxx/4xxxx references are converted to zero-based PDU addresses by subtracting 30001/40001. Optional PV3-PV10, String1-20 and bidirectional DC/DC telemetry is exposed; unconfigured channels return zero. Storage-only ranges 31601-31681 and 41102-41156 are excluded from this grid-tied profile. The manual has a malformed 31104~31016 range, which is not guessed. Check exact Knox firmware before physical write-through.',
  }),
});

module.exports = { KNOX_ASW110_PROFILE, wireAddress };
