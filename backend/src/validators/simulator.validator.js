'use strict';

const net = require('node:net');
const { z } = require('./common.validator');

// Must match the runtime farm in src/simulator/index.js (asserted by tests).
const SIMULATOR_DEVICE_KEYS = Object.freeze(['em500', 'huawei', 'solis', 'sungrow', 'sofar', 'growatt', 'deye', 'foxess', 'goodwe', 'esinv', 'knox', 'cn310', 'wm15', 'djsf1352rn', 'goodwe-grid', 'growattrtu', 'iskra-mc3x0x', 'sma-core1', 'solis-grid', 'klea-powys', 'sices-mc200', 'janitza-umg96-s2', 'janitza-umg96-rm', 'janitza-umg96-rm-e', 'janitza-umg96-pa', 'janitza-umg96-rm-pn', 'lovato-dmg210', 'lovato-dmed330', 'chint-dtsu666', 'eastron-sdm630-modbus', 'eastron-sdm630mct', 'eastron-sdm630mct-tcp']);

const simulatorDeviceKeyParamSchema = z.object({
  deviceKey: z.enum(SIMULATOR_DEVICE_KEYS),
});

const simulatorDeviceUpdateSchema = z
  .object({
    host: z.string().trim().min(1).max(253)
      .refine((value) => net.isIP(value) !== 0, 'Host must be a valid IPv4 or IPv6 address.')
      .optional(),
    port: z.number().int().min(1).max(65535).optional(),
    unitId: z.number().int().min(1).max(247).optional(),
    unitIds: z.array(z.number().int().min(1).max(247)).min(1).max(247)
      .refine((ids) => new Set(ids).size === ids.length, 'Slave IDs must be unique.')
      .optional(),
    respondOnAnyUnitId: z.boolean().optional(),
    updateIntervalMs: z.number().int().min(250).max(60000).optional(),
    options: z
      .object({
        ratingKw: z.number().finite().min(0.1).max(100000).optional(),
        availabilityPct: z.number().finite().min(0).max(100).optional(),
        loadKw: z.number().finite().min(0).max(100000).optional(),
        mpptCount: z.number().int().min(1).max(10).optional(),
        stringCount: z.number().int().min(1).max(32).optional(),
        ratedCurrentA: z.number().finite().min(1).max(100000).optional(),
        ratedVoltageV: z.number().finite().min(1).max(1000).optional(),
        ratedFrequencyHz: z.number().finite().min(1).max(100).optional(),
        zeroFillGaps: z.boolean().optional(),
        maxReadQuantity: z.number().int().min(1).max(125).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one simulator setting is required.');

const simulatorDeviceControlSchema = z
  .object({
    limitPercent: z.number().finite().min(0).max(100).optional(),
    limitWatts: z.number().finite().min(0).max(100000000).optional(),
    powerControlEnabled: z.boolean().optional(),
    remoteOn: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one control command is required.')
  .refine((value) => !(value.limitPercent !== undefined && value.limitWatts !== undefined), 'Send limitPercent or limitWatts, not both.');

const simulatorValuesQuerySchema = z.object({
  device: z.enum(SIMULATOR_DEVICE_KEYS).default('em500'),
});

module.exports = {
  SIMULATOR_DEVICE_KEYS,
  simulatorDeviceControlSchema,
  simulatorDeviceKeyParamSchema,
  simulatorDeviceUpdateSchema,
  simulatorValuesQuerySchema,
};
