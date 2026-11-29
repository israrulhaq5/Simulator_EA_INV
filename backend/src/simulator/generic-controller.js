'use strict';

const { createGenericMeterModel, computeGenericMeter } = require('./generic-meter');

function createGenericControllerModel(profile) {
  const model = createGenericMeterModel(profile);
  model.genericMeter = false;
  model.genericController = true;
  model.manufacturer = 'SICES';
  model.generatorFrequency = 50.01;
  model.mainsEnergyCounter86 = 12345.6;
  model.mainsEnergyCounter88 = 5678.9;
  model.mainsEnergyCounter90 = 321.4;
  model.mainsEnergyCounter92 = 98.7;
  model.generatorLineVoltageAB = 400.5;
  model.generatorLineVoltageBC = 399.8;
  model.generatorLineVoltageCA = 401.1;
  model.generatorPhaseVoltageA = 230.5;
  model.generatorPhaseVoltageB = 230.1;
  model.generatorPhaseVoltageC = 229.8;
  model.generatorNeutralVoltage = 0.2;
  model.generatorPhaseSequence = 128;
  model.generatorEnergyActiveKwh = 12345.6;
  model.generatorEnergyReactiveKvarh = 5678.9;
  model.mainsStatus = 129;
  model.mainsStatusNewStyle = 2;
  model.mainsTimeToNextStatus = 0;
  model.mainsManagementLevel = 3;
  model.mainsFrequencyStatus = 3;
  model.mainsVoltageStatus = 3;
  model.mainsVoltageUnbalance = 0;
  model.phaseSequence = 128;
  model.negativeSequenceCurrent = 1.2;
  model.loadTypeWord = 0;
  model.engineRatedBatteryVoltageV = 24;
  model.engineBatteryVoltageV = 24.6;
  return model;
}

function computeGenericController(device) {
  const model = device.model;
  model.generatorFrequency = Math.max(45, Math.min(65, model.generatorFrequency + (Math.random() - 0.5) * 0.01));
  return computeGenericMeter(device);
}

module.exports = { computeGenericController, createGenericControllerModel };
