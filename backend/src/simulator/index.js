'use strict';

const ModbusRTU = require('modbus-serial');
const { config } = require('../config/environment');
const { SimulatorDevice, waitForServer } = require('./simulator-device');
const { EM500_PROFILE } = require('../seed/em500.profile');
const { HUAWEI_SUN2000_PROFILE } = require('../seed/huawei-sun2000.profile');
const { SOLIS_PROFILE } = require('../seed/solis-inverter.profile');
const { SUNGROW_PROFILE } = require('../seed/sungrow-inverter.profile');
const { KNOX_ASW110_PROFILE } = require('../seed/knox-asw110.profile');
const { EXTENDED_INVERTER_PROFILES } = require('../seed/extended-inverter-profiles');
const { METER_SIMULATOR_PROFILES } = require('../seed/meter-profiles');
const { SICES_MC200_PROFILE } = require('../seed/sices-mc200.profile');

const MODBUS_TCP_PORT = config.simulator.tcpPort;
const SIMULATOR_BIND_ADDRESS = config.simulator.bindAddress;

/**
 * Simulator farm: one or more Modbus TCP slaves.
 *
 * Devices that share the same host:port are served by ONE shared TCP server
 * and are distinguished by explicitly assigned Slave ID sets — like multiple
 * RTU slaves behind one TCP-to-RTU gateway. Each profile may own one or more
 * unique IDs on the shared endpoint. Default primary IDs: EM500 (1), Huawei SUN2000 (2), Solis (3),
 *  Sungrow (4), SOFAR 110KTL (5), Growatt MAX (6), Deye/NITROX (7), FoxESS (8),
 *  GoodWe Hybrid (9), ESINV (10), Knox/AISWEI (11), CN310 (12), WM15 (13),
 *  DJSF1352-RN (14), GoodWe XS G3 (15), Growatt RTU II V1.05 (16), Iskra MC3x0x (17), SMA CORE1 STP 50-40 (18), KLEA/POWYS 3121/3122 (21), Solis grid-tied legacy profile (22), SICES MC200 controller (23), Janitza UMG 96-S2 (24), UMG 96RM (25), UMG 96RM-E (26), UMG 96-PA (27), UMG 96RM-PN (28), Lovato DMG210 (29), Lovato DMED330 (30).
 */
const baseSimulatorDevices = {
  em500: new SimulatorDevice({
    key: 'em500',
    deviceType: 'EM500 meter',
    profile: EM500_PROFILE,
    defaultConfiguration: {
      host: SIMULATOR_BIND_ADDRESS,
      port: MODBUS_TCP_PORT,
      unitId: 1,
      updateIntervalMs: 1000,
      options: {
        loadKw: 100,
      },
    },
  }),
  huawei: new SimulatorDevice({
    key: 'huawei',
    deviceType: 'Huawei SUN2000 inverter',
    profile: HUAWEI_SUN2000_PROFILE,
    defaultConfiguration: {
      host: SIMULATOR_BIND_ADDRESS,
      port: MODBUS_TCP_PORT,
      unitId: 2,
      updateIntervalMs: 1000,
      options: {
        ratingKw: 100,
        availabilityPct: 80,
        loadKw: 100,
      },
    },
  }),
  solis: new SimulatorDevice({
    key: 'solis',
    deviceType: 'Solis inverter',
    profile: SOLIS_PROFILE,
    defaultConfiguration: {
      host: SIMULATOR_BIND_ADDRESS,
      port: MODBUS_TCP_PORT,
      unitId: 3,
      updateIntervalMs: 1000,
      options: {
        ratingKw: 100,
        availabilityPct: 80,
        loadKw: 100,
      },
    },
  }),
  sungrow: new SimulatorDevice({
    key: 'sungrow',
    deviceType: 'Sungrow inverter',
    profile: SUNGROW_PROFILE,
    defaultConfiguration: {
      host: SIMULATOR_BIND_ADDRESS,
      port: MODBUS_TCP_PORT,
      unitId: 4,
      updateIntervalMs: 1000,
      options: {
        ratingKw: 100,
        availabilityPct: 80,
        loadKw: 100,
      },
    },
  }),
  knox: new SimulatorDevice({
    key: 'knox',
    deviceType: 'Knox 110 kW inverter',
    profile: KNOX_ASW110_PROFILE,
    defaultConfiguration: {
      host: SIMULATOR_BIND_ADDRESS,
      port: MODBUS_TCP_PORT,
      unitId: 11,
      updateIntervalMs: 1000,
      options: { ratingKw: 110, availabilityPct: 80, loadKw: 100 },
    },
  }),
};

const extendedSimulatorDevices = Object.fromEntries(
  EXTENDED_INVERTER_PROFILES.map((profile, index) => {
    const simulator = profile.metadata?.simulator || {};
    const key = simulator.deviceKey || profile.identifier.split('-')[0];
    const ratingKw = Number(simulator.ratingKw) || 100;
    return [key, new SimulatorDevice({
      key, deviceType: profile.name, profile,
      defaultConfiguration: {
        host: SIMULATOR_BIND_ADDRESS, port: MODBUS_TCP_PORT,
        unitId: Number(simulator.unitId) || index + 5,
        updateIntervalMs: 1000,
        options: { ratingKw, availabilityPct: 80, loadKw: 100, zeroFillGaps: false },
      },
    })];
  }),
);
const controllerSimulatorDevices = {
  'sices-mc200': new SimulatorDevice({
    key: 'sices-mc200',
    deviceType: 'SICES MC200 generator controller',
    profile: SICES_MC200_PROFILE,
    defaultConfiguration: {
      host: SIMULATOR_BIND_ADDRESS,
      port: MODBUS_TCP_PORT,
      unitId: 23,
      updateIntervalMs: 1000,
      options: { loadKw: 100, zeroFillGaps: false },
    },
  }),
};
const meterSimulatorDevices = Object.fromEntries(
  METER_SIMULATOR_PROFILES.map((profile) => {
    const simulator = profile.metadata?.simulator || {};
    const key = simulator.deviceKey;
    return [key, new SimulatorDevice({
      key, deviceType: profile.name, profile,
      defaultConfiguration: {
        host: SIMULATOR_BIND_ADDRESS, port: MODBUS_TCP_PORT, unitId: Number(simulator.unitId),
        updateIntervalMs: 1000,
        options: {
          loadKw: 100,
          zeroFillGaps: false,
          ...(simulator.deviceKey === 'iskra-mc3x0x' ? { ratedCurrentA: 1000, ratedVoltageV: 230, ratedFrequencyHz: 50 } : {}),
        },
      },
    })];
  }),
);

const LEGACY_KNOX_UNIT_ID = 3;
const KNOX_UNIT_ID = 11;
const WILDCARD_HOSTS = Object.freeze(['0.0.0.0', '::']);

function endpointsOverlap(left, right) {
  return left.port === right.port && (
    left.host === right.host
    || WILDCARD_HOSTS.includes(left.host)
    || WILDCARD_HOSTS.includes(right.host)
  );
}

const simulatorDevices = Object.freeze({
  ...baseSimulatorDevices,
  ...extendedSimulatorDevices,
  ...meterSimulatorDevices,
  ...controllerSimulatorDevices,
});

const START_ORDER = Object.freeze([
  'huawei', 'solis', 'sungrow',
  'sofar', 'growatt', 'deye', 'foxess', 'goodwe', 'esinv', 'knox',
  'goodwe-grid', 'growattrtu', 'cn310', 'wm15', 'djsf1352rn', 'iskra-mc3x0x', 'sma-core1', 'solis-grid', 'klea-powys', 'sices-mc200', 'janitza-umg96-s2', 'janitza-umg96-rm', 'janitza-umg96-rm-e', 'janitza-umg96-pa', 'janitza-umg96-rm-pn', 'lovato-dmg210', 'lovato-dmed330', 'chint-dtsu666', 'eastron-sdm630-modbus', 'eastron-sdm630mct', 'eastron-sdm630mct-tcp', 'em500',
]);

// host:port -> { server, devices: Set }
const sharedServers = new Map();
// Prevent concurrent Start actions from opening duplicate listeners on one endpoint.
const sharedServerStartLocks = new Map();

function getDevice(key) {
  return simulatorDevices[key] || null;
}

function orderedDevices() {
  const ordered = START_ORDER.map((key) => simulatorDevices[key]).filter(Boolean);
  const included = new Set(ordered);
  return ordered.concat(Object.values(simulatorDevices).filter((device) => !included.has(device)));
}

function portKeyOf(device) {
  const status = device.getStatus();
  return `${status.host}:${status.port}`;
}

function modbusError(message, modbusErrorCode = 0x04) {
  const error = new Error(message);
  error.modbusErrorCode = modbusErrorCode;
  return error;
}

function deviceUnitIds(device) {
  return device.configuration.unitIds || [device.configuration.unitId];
}

/** Build a server vector that routes every selected Slave ID to its profile. */
function buildSharedVector(devices) {
  const endpointKey = portKeyOf(devices[0]);
  const belongsToEndpoint = (candidate) => portKeyOf(candidate) === endpointKey;
  // Resolve against live configuration: a card may be stopped, assigned new
  // IDs, and restarted while another card keeps this TCP listener open.
  const endpointDevices = () => devices.filter(belongsToEndpoint);
  const resolveUnit = (unitId) => endpointDevices().find(
    (candidate) => deviceUnitIds(candidate).includes(unitId),
  );

  const call = (fnName, args) => {
    const unitId = args[args.length - 1];
    const device = resolveUnit(unitId) || (unitId === 0
      ? endpointDevices().find((candidate) => candidate.getStatus().state === 'RUNNING')
      : undefined);
    if (!device || !belongsToEndpoint(device) || device.getStatus().state !== 'RUNNING') {
      throw modbusError(`No running simulated device on unit ${unitId}.`, 0x0b);
    }
    return device.createVector()[fnName](...args);
  };

  return {
    getCoil: (...args) => call('getCoil', args),
    getDiscreteInput: (...args) => call('getDiscreteInput', args),
    getHoldingRegister: (...args) => call('getHoldingRegister', args),
    getInputRegister: (...args) => call('getInputRegister', args),
    getMultipleHoldingRegisters: (...args) => call('getMultipleHoldingRegisters', args),
    getMultipleInputRegisters: (...args) => call('getMultipleInputRegisters', args),
    setCoil: (...args) => call('setCoil', args),
    setRegister: (...args) => call('setRegister', args),
    setRegisterArray: (...args) => call('setRegisterArray', args),
    readDeviceIdentification: (...args) => {
      const unitId = args[args.length - 1];
      const device = resolveUnit(unitId)
        || (unitId === undefined ? endpointDevices().find(
          (candidate) => candidate.getStatus().state === 'RUNNING',
        ) : undefined);
      if (!device || device.getStatus().state !== 'RUNNING') {
        throw modbusError(`No running simulated device on unit ${unitId}.`, 0x0b);
      }
      return device?.createVector().readDeviceIdentification(...args);
    },
  };
}

function closeSharedServer(key) {
  const entry = sharedServers.get(key);
  if (!entry) return Promise.resolve();
  sharedServers.delete(key);
  return new Promise((resolve) => {
    try {
      entry.server.close(() => resolve());
    } catch {
      resolve();
    }
  });
}

/** Ensure one shared TCP listener exists for a host:port group, then attach
 *  only the requested devices. A card-level Start must not start every device
 *  that happens to share the listener. */
async function startSharedGroup(devices, devicesToStart = devices) {
  if (devices.length === 0 || devicesToStart.length === 0) return;

  const key = portKeyOf(devices[0]);

  // Validate every selected Slave ID before opening the shared listener.
  const units = new Map();
  for (const device of devices) {
    for (const unitId of deviceUnitIds(device)) {
      if (!Number.isInteger(unitId) || unitId < 1 || unitId > 247) {
        throw new Error(`Invalid Modbus Slave ID ${unitId} on ${device.key}; valid IDs are 1–247.`);
      }
      if (units.has(unitId)) {
        throw new Error(
          `Duplicate unit ID ${unitId} on shared port ${key} (${units.get(unitId)} and ${device.key}).`,
        );
      }
      units.set(unitId, device.key);
    }
  }

  let entry = sharedServers.get(key);
  if (!entry) {
    let pending = sharedServerStartLocks.get(key);
    if (!pending) {
      pending = (async () => {
        const vector = buildSharedVector(devices);
        const server = new ModbusRTU.ServerTCP(vector, {
          host: devices[0].configuration.host,
          port: devices[0].configuration.port,
          unitID: 255, // respond to every unit ID; the vector dispatches
        });
        try {
          await waitForServer(server);
        } catch (error) {
          try {
            await new Promise((resolve) => server.close(() => resolve()));
          } catch {
            // Preserve the original bind/start failure.
          }
          const port = devices[0].configuration.port;
          if (error?.code === 'EACCES' && port < 1024) {
            error.message = `Permission denied binding privileged Modbus TCP port ${port}. On Linux grant CAP_NET_BIND_SERVICE to the Node service; do not run the simulator as root.`;
          } else if (error?.code === 'EADDRINUSE') {
            error.message = `Modbus TCP endpoint ${devices[0].configuration.host}:${port} is already in use.`;
          }
          throw error;
        }

        const created = { server, devices: new Set() };
        sharedServers.set(key, created);
        return created;
      })();
      sharedServerStartLocks.set(key, pending);
    }

    try {
      entry = await pending;
    } finally {
      if (sharedServerStartLocks.get(key) === pending) {
        sharedServerStartLocks.delete(key);
      }
    }
  }

  for (const device of devicesToStart) {
    device.attachSharedServer(entry.server);
    if (device.sharedServer === entry.server) {
      entry.devices.add(device);
    }
  }
}

/** Restore only devices whose saved configuration explicitly requests ON. */
async function startEnabledDevices() {
  const groups = new Map();
  // Keep every profile in its endpoint group for duplicate-ID validation,
  // but attach only profiles that are both configured and enabled.
  for (const device of orderedDevices()) {
    const groupKey = portKeyOf(device);
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push(device);
  }
  for (const group of groups.values()) {
    const enabledDevices = group.filter((device) => {
      const status = device.getStatus();
      return status.configured === true && status.enabled === true;
    });
    if (enabledDevices.length > 0) {
      await startSharedGroup(group, enabledDevices);
    }
  }
  return getStatus();
}

/** Backwards-compatible name; never starts disabled or unconfigured profiles. */
async function startAll() {
  return startEnabledDevices();
}

async function stopAll() {
  // Stop ticks for every device, then close the shared servers.
  await Promise.all(Object.values(simulatorDevices).map((device) => device.stop()));
  await Promise.all([...sharedServers.keys()].map((key) => closeSharedServer(key)));
  return getStatus();
}

/** Start only the requested device while reusing its shared host:port listener. */
async function startDevice(key) {
  const device = getDevice(key);
  if (!device) return getStatus();
  const desired = device.getStatus();
  if (!desired.configured) {
    throw new Error('Configure and save this device before starting it.');
  }
  if (!desired.enabled) {
    throw new Error('Enable this configured device before starting it.');
  }
  const groupKey = portKeyOf(device);
  const group = orderedDevices().filter(
    (candidate) => portKeyOf(candidate) === groupKey,
  );
  await startSharedGroup(group, [device]);
  return getStatus();
}

/** Stop one device; the shared server stays up while other devices on the
 *  same port are still running and closes when the last one stops. */
async function stopDevice(key) {
  const device = getDevice(key);
  if (!device) return getStatus();
  const groupKey = portKeyOf(device);
  await device.stop();
  const entry = sharedServers.get(groupKey);
  if (entry) {
    entry.devices.delete(device);
    const stillRunning = [...entry.devices].some(
      (candidate) => candidate.getStatus().state === 'RUNNING',
    );
    if (!stillRunning) {
      await closeSharedServer(groupKey);
    }
  }
  return getStatus();
}

/** Apply persisted settings (port, unit ID, options) to every device. */
async function applyPersistedSettings(settingsRepository, deviceRepository) {
  const results = [];
  for (const key of Object.keys(simulatorDevices)) {
    // Never inherit a process-local ON state if a setting is absent or invalid.
    simulatorDevices[key].setDesiredState({ enabled: false, configured: false });
    let applied = false;
    let migratedHost = false;
    let migratedPort = false;
    let migratedUnitId = false;
    let migratedUnitIds = false;
    let linkedDeviceSynced = false;
    let errorMessage = null;

    try {
      const saved = await settingsRepository.get(key);
      if (saved) {
        const {
          key: ignoredKey,
          createdAt,
          updatedAt,
          _id,
          enabled: savedEnabled,
          configured: savedConfigured,
          ...settings
        } = saved;
        void ignoredKey; void createdAt; void updatedAt; void _id;
        // Legacy saved rows count as configured, but never as enabled: older
        // releases did not persist an operator's desired ON/OFF state.
        const configured = savedConfigured === undefined ? true : savedConfigured === true;
        const enabled = configured && savedEnabled === true;

        // All profiles share the global bind address and TCP port. Migrate old
        // per-device endpoints, including the previous Any Slave ID port split.
        if (settings.host !== SIMULATOR_BIND_ADDRESS) {
          settings.host = SIMULATOR_BIND_ADDRESS;
          migratedHost = true;
        }
        if (settings.port !== MODBUS_TCP_PORT) {
          settings.port = MODBUS_TCP_PORT;
          migratedPort = true;
        }

        // Knox's old default ID 3 collides with Solis. Migrate only a legacy
        // single-ID setting; an explicit operator-selected ID array wins.
        if (key === 'knox' && !Array.isArray(settings.unitIds) && settings.unitId === LEGACY_KNOX_UNIT_ID) {
          const holderOf = (unitId) => Object.entries(simulatorDevices).find(
            ([otherKey, other]) => otherKey !== 'knox'
              && endpointsOverlap(other.getStatus(), { ...simulatorDevices.knox.getStatus(), ...settings })
              && (other.getStatus().unitIds || [other.getStatus().unitId]).includes(unitId),
          );
          if (holderOf(LEGACY_KNOX_UNIT_ID) && !holderOf(KNOX_UNIT_ID)) {
            settings.unitId = KNOX_UNIT_ID;
            migratedUnitId = true;
          }
        }

        const legacyUnitIds = Array.isArray(settings.unitIds) && settings.unitIds.length > 0
          ? settings.unitIds
          : [settings.unitId];
        const normalizedUnitIds = [...new Set(legacyUnitIds.map(Number))].sort((a, b) => a - b);
        if (
          !Array.isArray(settings.unitIds)
          || settings.unitIds.length !== normalizedUnitIds.length
          || settings.unitIds.some((unitId, index) => unitId !== normalizedUnitIds[index])
          || settings.respondOnAnyUnitId === true
        ) {
          settings.unitIds = normalizedUnitIds;
          migratedUnitIds = true;
        }
        if (!settings.unitIds.includes(Number(settings.unitId))) {
          settings.unitId = settings.unitIds[0];
          migratedUnitIds = true;
        }
        if (settings.respondOnAnyUnitId === true) {
          settings.respondOnAnyUnitId = false;
          migratedUnitIds = true;
        }

        simulatorDevices[key].configure(settings);
        simulatorDevices[key].setDesiredState({ enabled, configured });
        applied = true;

        if (migratedHost || migratedPort || migratedUnitId || migratedUnitIds) {
          await settingsRepository.save(key, { ...settings, enabled, configured });
        }
      }
    } catch (error) {
      simulatorDevices[key].setDesiredState({ enabled: false, configured: false });
      errorMessage = error.message;
    }

    // Keep linked EMS polling on the shared endpoint and the profile's primary
    // selected Slave ID, including legacy installations.
    if (deviceRepository) {
      try {
        const status = simulatorDevices[key].getStatus();
        const linked = await deviceRepository.findOne({
          identifier: `${key}-simulator`,
        });
        if (linked) {
          const patch = {};
          if (linked.unitId !== status.unitId) {
            patch.unitId = status.unitId;
          }
          const connectHost = ['0.0.0.0', '::'].includes(status.host)
            ? (linked.connection?.host || '127.0.0.1')
            : status.host;
          if (linked.connection?.host !== connectHost || linked.connection?.port !== status.port) {
            patch.connection = {
              protocol: linked.connection?.protocol || 'TCP',
              host: connectHost,
              port: status.port,
            };
          }
          if (Object.keys(patch).length > 0) {
            await deviceRepository.updateById(linked._id, patch);
            linkedDeviceSynced = true;
          }
        }
      } catch (error) {
        errorMessage = errorMessage
          ? `${errorMessage}; linked device sync: ${error.message}`
          : `linked device sync: ${error.message}`;
      }
    }

    results.push({
      key,
      applied,
      ...(migratedHost ? { migratedHost: true } : {}),
      ...(migratedPort ? { migratedPort: true } : {}),
      ...(migratedUnitId ? { migratedUnitId: true } : {}),
      ...(migratedUnitIds ? { migratedUnitIds: true } : {}),
      ...(linkedDeviceSynced ? { linkedDeviceSynced: true } : {}),
      ...(errorMessage ? { error: errorMessage } : {}),
    });
  }

  // Explicit selected ID sets are preserved. Remaining overlaps are reported
  // so startup and the UI surface them instead of hiding them.
  for (const conflict of findUnitConflicts()) {
    for (const key of conflict.keys) {
      const result = results.find((entry) => entry.key === key);
      const message = `Duplicate Slave ID ${conflict.unitId} on ${conflict.endpoint} (${conflict.keys.join(', ')}).`;
      result.conflict = message;
      result.error = result.error ? `${result.error}; ${message}` : message;
    }
  }
  return results;
}

/** Report every Slave ID claimed by more than one device on one TCP endpoint. */
function findUnitConflicts() {
  const entries = Object.entries(simulatorDevices).map(([key, device]) => [key, device.getStatus()]);
  const conflicts = new Map();
  for (let index = 0; index < entries.length; index += 1) {
    const [key, status] = entries[index];
    const ids = status.unitIds || [status.unitId];
    for (const [otherKey, other] of entries.slice(index + 1)) {
      if (!endpointsOverlap(other, status)) continue;
      const otherIds = new Set(other.unitIds || [other.unitId]);
      for (const unitId of ids) {
        if (!otherIds.has(unitId)) continue;
        const conflictKey = `${status.host}:${status.port}:${unitId}`;
        if (!conflicts.has(conflictKey)) {
          conflicts.set(conflictKey, { unitId, endpoint: `${status.host}:${status.port}`, keys: [key, otherKey] });
        } else {
          const entry = conflicts.get(conflictKey);
          if (!entry.keys.includes(key)) entry.keys.push(key);
          if (!entry.keys.includes(otherKey)) entry.keys.push(otherKey);
        }
      }
    }
  }
  return [...conflicts.values()];
}

function getStatus() {
  return {
    devices: Object.fromEntries(
      Object.entries(simulatorDevices).map(([key, device]) => [key, device.getStatus()]),
    ),
  };
}

function getValues(key) {
  const device = getDevice(key);
  if (!device) return [];
  // A stopped simulator must not report stale values: every consumer (the
  // simulator page, the zero-export power flow) treats an empty list as
  // "device not producing".
  if (device.getStatus().state !== 'RUNNING') return [];
  return device.getValues();
}

module.exports = {
  applyPersistedSettings,
  buildSharedVector,
  startEnabledDevices,
  findUnitConflicts,
  getDevice,
  getStatus,
  getValues,
  sharedServers,
  simulatorDevices,
  startAll,
  startDevice,
  stopAll,
  stopDevice,
};
