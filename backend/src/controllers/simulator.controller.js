'use strict';

const {
  getDevice,
  getStatus,
  getValues,
  startDevice,
  stopDevice,
} = require('../simulator');
const SimulatorSettingsRepository = require('../repositories/simulator-settings.repository');
const DeviceRepository = require('../repositories/device.repository');
const { sendSuccess } = require('../utils/api-response');
const AppError = require('../utils/app-error');
const HTTP_STATUS = require('../constants/http-status');
const ERROR_CODES = require('../constants/error-codes');

function settingsFromStatus(status, overrides = {}) {
  return {
    host: status.host,
    port: status.port,
    unitId: status.unitId,
    unitIds: [...(status.unitIds || [status.unitId])],
    respondOnAnyUnitId: false,
    updateIntervalMs: status.updateIntervalMs,
    options: { ...(status.options || {}) },
    enabled: status.enabled === true,
    configured: status.configured === true,
    ...overrides,
  };
}

class SimulatorController {
  constructor(
    runtime = { getStatus, getValues, getDevice },
    settingsRepository = new SimulatorSettingsRepository(),
    deviceRepository = new DeviceRepository(),
  ) {
    this.runtime = runtime;
    this.settingsRepository = settingsRepository;
    this.deviceRepository = deviceRepository;
    this.get = this.get.bind(this);
    this.getValues = this.getValues.bind(this);
    this.updateDevice = this.updateDevice.bind(this);
    this.startDevice = this.startDevice.bind(this);
    this.stopDevice = this.stopDevice.bind(this);
    this.controlDevice = this.controlDevice.bind(this);
  }

  async get(_req, res) {
    return sendSuccess(res, { data: this.runtime.getStatus() });
  }

  async getValues(req, res) {
    const deviceKey = req.validated.query.device;
    return sendSuccess(res, {
      data: this.runtime.getValues(deviceKey),
      meta: { device: deviceKey },
    });
  }

  async updateDevice(req, res) {
    const deviceKey = req.validated.params.deviceKey;
    const body = req.validated.body;
    const device = this.runtime.getDevice(deviceKey);
    const previous = device.getStatus();
    const previousSettings = settingsFromStatus(previous);
    const desired = {
      ...previousSettings,
      ...body,
      enabled: previousSettings.enabled,
      configured: true,
      options: { ...previousSettings.options, ...(body.options || {}) },
    };
    const requestedUnitIds = Array.isArray(body.unitIds)
      ? body.unitIds
      : body.unitId !== undefined
        ? [body.unitId]
        : previousSettings.unitIds;
    desired.unitIds = [...new Set(requestedUnitIds.map(Number))].sort((a, b) => a - b);
    if (desired.unitIds.length === 0) {
      throw new AppError('Select at least one Modbus Slave ID.', {
        statusCode: HTTP_STATUS.UNPROCESSABLE_ENTITY,
        code: ERROR_CODES.VALIDATION_ERROR,
        details: [{ field: 'unitIds', message: 'At least one Slave ID is required.' }],
      });
    }
    desired.unitId = desired.unitIds.includes(Number(body.unitId))
      ? Number(body.unitId)
      : desired.unitIds.includes(Number(previousSettings.unitId))
        ? Number(previousSettings.unitId)
        : desired.unitIds[0];
    desired.respondOnAnyUnitId = false;

    const otherDevices = this.runtime.getStatus().devices || {};
    const hostsOverlap = (left, right) =>
      left === right ||
      ['0.0.0.0', '::'].includes(left) ||
      ['0.0.0.0', '::'].includes(right);
    const sharedEndpoint = Object.entries(otherDevices).find(
      ([key, candidate]) => key !== deviceKey && hostsOverlap(candidate.host, desired.host),
    );
    const sharedHost = sharedEndpoint?.[1]?.host ?? previous.host;
    const sharedPort = sharedEndpoint?.[1]?.port ?? previous.port;
    if (
      (body.host !== undefined && desired.host !== sharedHost)
      || (body.port !== undefined && desired.port !== sharedPort)
    ) {
      throw new AppError(
        `All simulator profiles use the shared endpoint ${sharedHost}:${sharedPort}. Change SIMULATOR_BIND_ADDRESS or SIMULATOR_TCP_PORT globally instead of editing one device.`,
        {
          statusCode: HTTP_STATUS.UNPROCESSABLE_ENTITY,
          code: ERROR_CODES.VALIDATION_ERROR,
          details: [{ field: body.host !== undefined && desired.host !== sharedHost ? 'host' : 'port', message: 'Bind address and TCP port are shared by every profile.' }],
        },
      );
    }

    const conflict = Object.entries(otherDevices).flatMap(([key, candidate]) => {
      if (
        key === deviceKey ||
        !hostsOverlap(candidate.host, desired.host) ||
        candidate.port !== desired.port
      ) return [];
      const candidateIds = candidate.unitIds || [candidate.unitId];
      return desired.unitIds
        .filter((unitId) => candidateIds.includes(unitId))
        .map((unitId) => ({ key, unitId }));
    })[0];
    if (conflict) {
      throw new AppError(
        `Port ${desired.port} / Slave ID ${conflict.unitId} is already assigned to ${conflict.key}.`,
        {
          statusCode: HTTP_STATUS.UNPROCESSABLE_ENTITY,
          code: ERROR_CODES.VALIDATION_ERROR,
          details: [{ field: 'unitIds', message: `Duplicate Modbus Slave ID ${conflict.unitId}.` }],
        },
      );
    }

    // A save that fails must not appear successful or change live state.
    await this.settingsRepository.save(deviceKey, desired);

    const wasRunning = previous.state === 'RUNNING';
    const requiresRestart = ['host', 'port', 'unitId', 'updateIntervalMs'].some(
      (key) => desired[key] !== previousSettings[key],
    ) || desired.unitIds.join(',') !== previousSettings.unitIds.join(',');
    try {
      if (requiresRestart) {
        await stopDevice(deviceKey);
        device.configure({
          ...body,
          unitId: desired.unitId,
          unitIds: desired.unitIds,
          respondOnAnyUnitId: false,
        });
        device.setDesiredState({ enabled: desired.enabled, configured: true });
        if (wasRunning) await startDevice(deviceKey);
      } else {
        // Options-only changes are live: don't close port 502 or break a
        // zero-export controller currently polling the inverter.
        device.configure({ options: body.options || {} });
        device.setDesiredState({ enabled: desired.enabled, configured: true });
      }
    } catch (error) {
      // Restore the last known-good listener/configuration and saved settings.
      // Preserve the root failure if recovery also fails.
      try {
        await stopDevice(deviceKey);
        const {
          enabled: previousEnabled,
          configured: previousConfigured,
          ...previousConfiguration
        } = previousSettings;
        device.configure(previousConfiguration);
        device.setDesiredState({ enabled: previousEnabled, configured: previousConfigured });
        await this.settingsRepository.save(deviceKey, previousSettings);
        if (wasRunning) await startDevice(deviceKey);
      } catch (recoveryError) {
        error.message += ` (rollback failed: ${recoveryError.message})`;
      }
      throw error;
    }

    // Keep the linked EMS polling device aligned with the editable server.
    // Do not silently claim synchronization when the database update fails.
    let syncedDevice = null;
    const linked = await this.deviceRepository.findOne({
      identifier: `${deviceKey}-simulator`,
    });
    if (linked) {
      const patch = {};
      if (body.unitId !== undefined || body.unitIds !== undefined) patch.unitId = desired.unitId;
      if (body.port !== undefined || body.host !== undefined) {
        // Binding to all interfaces is not a connectable destination.
        // Loop back locally, or use the explicit edited bind address.
        const host = ['0.0.0.0', '::'].includes(desired.host)
          ? (linked.connection?.host || '127.0.0.1')
          : desired.host;
        patch.connection = {
          protocol: linked.connection?.protocol || 'TCP',
          host,
          port: desired.port,
        };
      }
      if (Object.keys(patch).length > 0) {
        const updated = await this.deviceRepository.updateById(linked._id, patch);
        if (!updated) {
          throw new AppError(
            `Simulator settings saved but linked EMS device ${deviceKey}-simulator could not be synchronized.`,
            { statusCode: HTTP_STATUS.INTERNAL_SERVER_ERROR, code: ERROR_CODES.INTERNAL_ERROR },
          );
        }
        syncedDevice = { _id: String(updated._id), identifier: updated.identifier };
      }
    }

    return sendSuccess(res, {
      data: device.getStatus(),
      meta: { syncedDevice },
    });
  }

  async startDevice(req, res) {
    const deviceKey = req.validated.params.deviceKey;
    const device = this.runtime.getDevice(deviceKey);
    const current = device.getStatus();
    if (!current.configured) {
      throw new AppError('Save a valid device configuration before starting this simulator.', {
        statusCode: HTTP_STATUS.UNPROCESSABLE_ENTITY,
        code: ERROR_CODES.VALIDATION_ERROR,
        details: [{ field: 'configured', message: 'Save the device configuration first.' }],
      });
    }

    const desired = settingsFromStatus(current, { enabled: true, configured: true });
    // Persist the operator's desired state first so it survives power loss.
    await this.settingsRepository.save(deviceKey, desired);
    device.setDesiredState({ enabled: true, configured: true });
    await startDevice(deviceKey);
    return sendSuccess(res, { data: device.getStatus() });
  }

  /** Operator power control through the profile's documented registers. */
  async controlDevice(req, res) {
    const deviceKey = req.validated.params.deviceKey;
    const device = this.runtime.getDevice(deviceKey);
    let result;
    try {
      result = device.applyControl(req.validated.body);
    } catch (error) {
      throw new AppError(error.message, {
        statusCode: HTTP_STATUS.UNPROCESSABLE_ENTITY,
        code: ERROR_CODES.VALIDATION_ERROR,
        details: [{ field: 'control', message: error.message }],
      });
    }
    return sendSuccess(res, { data: device.getStatus(), meta: result });
  }

  async stopDevice(req, res) {
    const deviceKey = req.validated.params.deviceKey;
    const device = this.runtime.getDevice(deviceKey);
    const current = device.getStatus();
    const desired = settingsFromStatus(current, { enabled: false });
    // A Stop is an explicit OFF command; unlike process shutdown, it clears
    // the persisted ON intent so the simulator stays stopped after reboot.
    await this.settingsRepository.save(deviceKey, desired);
    device.setDesiredState({ enabled: false, configured: current.configured === true });
    await stopDevice(deviceKey);
    return sendSuccess(res, { data: device.getStatus() });
  }
}

module.exports = SimulatorController;
