'use strict';

const mongoose = require('mongoose');

const simulatorDeviceSettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      enum: ['em500', 'huawei', 'solis', 'sungrow', 'sofar', 'growatt', 'deye', 'foxess', 'goodwe', 'esinv', 'knox', 'cn310', 'wm15', 'djsf1352rn', 'goodwe-grid', 'growattrtu', 'iskra-mc3x0x', 'sma-core1', 'solis-grid', 'klea-powys', 'sices-mc200', 'janitza-umg96-s2', 'janitza-umg96-rm', 'janitza-umg96-rm-e', 'janitza-umg96-pa', 'janitza-umg96-rm-pn', 'lovato-dmg210', 'lovato-dmed330', 'chint-dtsu666', 'eastron-sdm630-modbus', 'eastron-sdm630mct', 'eastron-sdm630mct-tcp'],
    },
    host: { type: String, trim: true, maxlength: 253, default: '0.0.0.0' },
    configured: { type: Boolean, default: false },
    enabled: { type: Boolean, default: false },
    port: { type: Number, min: 1, max: 65535, required: true },
    unitId: { type: Number, min: 1, max: 247, required: true },
    unitIds: {
      type: [{ type: Number, min: 1, max: 247 }],
      default: undefined,
      validate: {
        validator: (ids) => ids === undefined || (
          ids.length > 0 && new Set(ids).size === ids.length
        ),
        message: 'Slave IDs must contain at least one unique value from 1–247.',
      },
    },
    respondOnAnyUnitId: { type: Boolean, default: false },
    updateIntervalMs: { type: Number, min: 250, max: 60000, default: 1000 },
    options: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  {
    timestamps: true,
    versionKey: false,
    id: false,
    strict: 'throw',
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

simulatorDeviceSettingsSchema.index({ key: 1 }, { unique: true, name: 'uq_simulator_device_key' });

const SimulatorDeviceSettings = mongoose.model(
  'SimulatorDeviceSettings',
  simulatorDeviceSettingsSchema,
);

module.exports = SimulatorDeviceSettings;
