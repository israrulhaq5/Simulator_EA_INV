'use strict';

const SOFAR_MAP = require('./extended-register-maps/sofar-110ktl.json');
const GROWATT_MAP = require('./extended-register-maps/growatt-max.json');
const DEYE_MAP = require('./extended-register-maps/deye-nitrox-50kw.json');
const FOXESS_MAP = require('./extended-register-maps/foxess-r-v-h3plus.json');
const GOODWE_MAP = require('./extended-register-maps/goodwe-hybrid.json');
const ESINV_MAP = require('./extended-register-maps/esinv-33000id-hybrid.json');
const GOODWE_XS_G3_MAP = require('./extended-register-maps/goodwe-xs-g3-grid.json');
const GROWATT_RTU_II_MAP = require('./extended-register-maps/growatt-rtu-ii-v105.json');
const SMA_CORE1_MAP = require('./extended-register-maps/sma-core1-stp50-40.json');
const AOTAI_ASP500_MAP = require('./extended-register-maps/aotai-asp500-630ktl.json');
const AOTAI_ASP630_MAP = require('./extended-register-maps/aotai-asp630ktl.json');
const SOLIS_GRID_TIED_MAP = require('./extended-register-maps/solis-grid-tied-v000b.json');

function keyAt(registers, address, registerType = 'HOLDING_REGISTER') {
  return registers.find(
    (register) => register.address === address && register.registerType === registerType,
  )?.key;
}

function makeProfile(identifier, displayName, definition, controls = {}) {
  const {
    sourceUrl,
    addressing,
    addressOffset,
    ...simulatorControls
  } = controls;
  const registers = Object.freeze(definition.registers.map((register) => Object.freeze(register)));
  const tags = Object.freeze([
    definition.manufacturer.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    'inverter',
    'built-in',
    'manual-mapped',
  ]);
  return Object.freeze({
    identifier,
    name: displayName,
    description: `${definition.source}. ${definition.registerCount} register definitions are catalogued; disabled entries are not served.`,
    manufacturer: definition.manufacturer,
    model: definition.model,
    registers,
    isActive: true,
    maxReadQuantity: definition.maxReadQuantity || 125,
    tags,
    metadata: Object.freeze({
      profileVersion: 3,
      source: definition.source,
      ...(sourceUrl ? { sourceUrl } : {}),
      ...(addressing ? { addressing } : {}),
      ...(addressOffset !== undefined ? { addressOffset } : {}),
      registerCount: registers.length,
      notes: [
        'Manufacturer register tables imported with address, access, data type, word length, scale factor, unit and source description. Reserved gaps are not invented.',
        definition.notes,
      ].filter(Boolean).join(' '),
      simulator: Object.freeze({
        genericInverter: true,
        ratingKw: definition.ratingKw,
        ...simulatorControls,
      }),
    }),
  });
}

const SOFAR_110KTL_PROFILE = makeProfile(
  'sofar-110ktl',
  'SOFAR 110KTL inverter',
  SOFAR_MAP,
  {
    sourceUrl: 'https://docs.google.com/spreadsheets/d/1w7n2BHKOBV-zs1enzNzO2Y86zRo8TqDp/edit',
    readFunctionCodes: [3],
    writeFunctionCodes: [16],
    powerControlKey: keyAt(SOFAR_MAP.registers, 2305),
    powerControlEnableKey: keyAt(SOFAR_MAP.registers, 2304),
    remoteOnOffKey: keyAt(SOFAR_MAP.registers, 0x1104),
    powerControlEnableValue: 3,
  },
);

const GROWATT_MAX_PROFILE = makeProfile(
  'growatt-max',
  'Growatt MAX 50-100K inverter',
  GROWATT_MAP,
  {
    sourceUrl: 'https://drive.google.com/file/d/1f_PtEQhFqvni5wYkYIZCzhN4pRkqdGj6/view',
    readFunctionCodes: [3, 4],
    writeFunctionCodes: [6, 16],
    powerControlKey: keyAt(GROWATT_MAP.registers, 3),
    remoteOnOffKey: keyAt(GROWATT_MAP.registers, 0),
    powerControlMode: 'percent-255-unlimited',
  },
);

const DEYE_NITROX_50KW_PROFILE = makeProfile(
  'deye-nitrox-50kw',
  'Deye / NITROX 50kW 3-phase inverter',
  DEYE_MAP,
  {
    sourceUrl: 'https://drive.google.com/file/d/10dOowgYYibYXr8Y5JM5qNniaxQfrzNv0/view',
    readFunctionCodes: [3],
    writeFunctionCodes: [16],
    powerControlKey: keyAt(DEYE_MAP.registers, 44),
    remoteOnOffKey: keyAt(DEYE_MAP.registers, 43),
  },
);

const FOXESS_RVH3_PROFILE = makeProfile(
  'foxess-r-v-h3plus',
  'FoxESS R / V / H3plus inverter',
  FOXESS_MAP,
  {
    sourceUrl: 'https://drive.google.com/file/d/1vRWJOxO-eS5ZzC83ZqLg_u3XVCKCNLXb/view',
    readFunctionCodes: [3],
    writeFunctionCodes: [6, 16],
    powerControlKey: keyAt(FOXESS_MAP.registers, 40300),
    powerControlEnableKey: keyAt(FOXESS_MAP.registers, 40299),
    addressOffset: -1,
    addressing: 'FoxESS SunSpec manual addresses are one-based; stored addresses are Modbus PDU offsets (manual address minus one). Register descriptions retain the manufacturer address.',
  },
);

const GOODWE_HYBRID_PROFILE = makeProfile(
  'goodwe-hybrid',
  'GoodWe Hybrid EN / 3EM inverter',
  GOODWE_MAP,
  {
    sourceUrl: 'https://drive.google.com/file/d/1XvQqYtvcPU0xyzXfZY4IDWuNGokdcBi4/view',
    readFunctionCodes: [3],
    writeFunctionCodes: [16],
    powerControlKey: keyAt(GOODWE_MAP.registers, 0x0100),
  },
);

const ESINV_HYBRID_PROFILE = makeProfile(
  'esinv-33000id-hybrid',
  'ESINV-33000ID energy storage inverter',
  ESINV_MAP,
  {
    sourceUrl: 'https://drive.google.com/file/d/128BIZGVoqwRNozznQOHcGiPUErooRHch/view',
    readFunctionCodes: [3, 4],
    writeFunctionCodes: [6, 16],
    powerControlKey: keyAt(ESINV_MAP.registers, 43128),
    powerControlEnableKey: keyAt(ESINV_MAP.registers, 43132),
    remoteOnOffKey: keyAt(ESINV_MAP.registers, 43007),
    powerControlMode: 'absolute-watts',
    remoteOnOffEncoding: 'startup-shutdown',
    powerControlEnableValue: 2,
  },
);

const GOODWE_XS_G3_PROFILE = makeProfile(
  'goodwe-xs-g3-grid',
  'GoodWe XS G3 / DNS G3 / MS G3 / SDT G3 grid-tied inverter',
  GOODWE_XS_G3_MAP,
  {
    readFunctionCodes: [3], writeFunctionCodes: [16],
    powerControlKey: keyAt(GOODWE_XS_G3_MAP.registers, 40480),
    powerControlMode: 'percent', maxPowerControlPercent: 100, deviceKey: 'goodwe-grid', unitId: 15,
    statusValues: { running: 1, stopped: 0 },
  },
);
const GROWATT_RTU_II_PROFILE = makeProfile(
  'growatt-rtu-ii-v105',
  'Growatt inverter (Modbus RTU Protocol II V1.05)',
  GROWATT_RTU_II_MAP,
  {
    readFunctionCodes: [3, 4], writeFunctionCodes: [6, 16],
    powerControlKey: keyAt(GROWATT_RTU_II_MAP.registers, 3),
    remoteOnOffKey: keyAt(GROWATT_RTU_II_MAP.registers, 0),
    powerControlMode: 'percent-255-unlimited', maxPowerControlPercent: 100, deviceKey: 'growattrtu', unitId: 16,
    statusValues: { running: 1, stopped: 0 },
  },
);


const AOTAI_ASP500_PROFILE = makeProfile(
  'aotai-asp500ktl',
  'AOTAI ASP-500KTL inverter',
  AOTAI_ASP500_MAP,
  {
    readFunctionCodes: [3],
    writeFunctionCodes: [],
    deviceKey: 'aotai-asp500',
    unitId: 19,
    ratingKw: 500,
    statusValues: { running: 1, stopped: 2 },
  },
);

const AOTAI_ASP630_PROFILE = makeProfile(
  'aotai-asp630ktl',
  'AOTAI ASP-630KTL inverter',
  AOTAI_ASP630_MAP,
  {
    readFunctionCodes: [3],
    writeFunctionCodes: [],
    deviceKey: 'aotai-asp630',
    unitId: 20,
    ratingKw: 630,
    statusValues: { running: 1, stopped: 2 },
  },
);

const SMA_CORE1_PROFILE = makeProfile(
  'sma-core1-stp50-40',
  'SMA Sunny Tripower CORE1 STP 50-40 inverter',
  SMA_CORE1_MAP,
  {
    sourceUrl: 'https://drive.google.com/file/d/1haLLnMlIIAjVD0R17F-OlyVpOZd8jD7e/view?usp=drivesdk',
    addressing: 'SMA Modbus addresses are used as listed: 30xxx Input Registers (FC04), 40xxx Holding Registers (FC03/FC06/FC16). SunSpec addresses in the source list require a -1 PDU offset and are not used by this profile.',
    readFunctionCodes: [3, 4],
    writeFunctionCodes: [6, 16],
    powerControlKey: keyAt(SMA_CORE1_MAP.registers, 41255),
    powerControlAbsoluteKey: keyAt(SMA_CORE1_MAP.registers, 40915),
    powerControlMode: 'percent',
    maxPowerControlPercent: 100,
    defaultPowerLimitKw: 50,
    statusValues: { running: 295, stopped: 381 },
    deviceKey: 'sma-core1',
    unitId: 18,
  },
);

const SOLIS_GRID_TIED_PROFILE = makeProfile(
  'solis-grid-tied-v000b',
  'Solis grid-tied 3-phase inverter (legacy RS485 protocol)',
  SOLIS_GRID_TIED_MAP,
  {
    addressing: 'FC04 input registers. Register 35000 uses the literal PDU address; 3X registers 3000–39999 use manual address minus one, exactly as specified in protocol sections 5.2–5.3.',
    readFunctionCodes: [4],
    writeFunctionCodes: [],
    deviceKey: 'solis-grid',
    unitId: 22,
  },
);

const EXTENDED_INVERTER_PROFILES = Object.freeze([
  SOFAR_110KTL_PROFILE,
  GROWATT_MAX_PROFILE,
  DEYE_NITROX_50KW_PROFILE,
  FOXESS_RVH3_PROFILE,
  GOODWE_HYBRID_PROFILE,
  ESINV_HYBRID_PROFILE,
  GOODWE_XS_G3_PROFILE,
  GROWATT_RTU_II_PROFILE,
  SMA_CORE1_PROFILE,
  AOTAI_ASP500_PROFILE,
  AOTAI_ASP630_PROFILE,
  SOLIS_GRID_TIED_PROFILE,
]);

module.exports = {
  DEYE_NITROX_50KW_PROFILE,
  ESINV_HYBRID_PROFILE,
  EXTENDED_INVERTER_PROFILES,
  FOXESS_RVH3_PROFILE,
  GOODWE_HYBRID_PROFILE,
  GROWATT_MAX_PROFILE,
  SOFAR_110KTL_PROFILE,
  GOODWE_XS_G3_PROFILE,
  GROWATT_RTU_II_PROFILE,
  SMA_CORE1_PROFILE,
  AOTAI_ASP500_PROFILE,
  AOTAI_ASP630_PROFILE,
  SOLIS_GRID_TIED_PROFILE,
};
