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
const LEGACY_DEFAULT_PORTS = Object.freeze({
  em500: 15020,
  huawei: 15021,
  solis: 15022,
  sungrow: 15023,
});

/**
 * Simulator farm: one or more Modbus TCP slaves.
 *
 * Devices that share the same host:port are served by ONE shared TCP server
 * and are distinguished by unit ID — exactly like an RS485 bus bridged over
 * TCP. All built-in devices share the standard Modbus TCP port 502 and are
 *  distinguished by unique unit IDs: EM500 (1), Huawei SUN2000 (2), Solis (3),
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

/** Build a server vector that dispatches every request to the device whose
 *  configured unit ID matches the request, like a shared RS485 bus. */
function buildSharedVector(devices) {
  const endpointKey = portKeyOf(devices[0]);
  const belongsToEndpoint = (candidate) => portKeyOf(candidate) === endpointKey;
  const call = (fnName, args) => {
    const unitId = args[args.length - 1];
    // Resolve routing from live configuration, but never let a device that
    // moved to another host:port continue answering on its previous listener.
    const wildcard = Number.isInteger(unitId) && unitId >= 1 && unitId <= 247
      ? devices.find((candidate) => belongsToEndpoint(candidate)
        && candidate.configuration.respondOnAnyUnitId === true
        && candidate.getStatus().state === 'RUNNING')
      : undefined;
    const exact = devices.find((candidate) => belongsToEndpoint(candidate)
      && candidate.configuration.unitId === unitId);
    const broadcast = unitId === 0
      ? devices.find((candidate) => belongsToEndpoint(candidate))
      : undefined;
    const device = wildcard || exact || broadcast;
    if (!device || device.getStatus().state !== 'RUNNING') {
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
    readDeviceIdentification: () => {
      const wildcard = devices.find((candidate) => belongsToEndpoint(candidate)
        && candidate.configuration.respondOnAnyUnitId === true
        && candidate.getStatus().state === 'RUNNING');
      const firstRunning = devices.find((candidate) => belongsToEndpoint(candidate)
        && candidate.getStatus().state === 'RUNNING');
      return (wildcard || firstRunning)?.createVector().readDeviceIdentification();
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

  const wildcardDevices = devices.filter((device) => device.configuration.respondOnAnyUnitId === true);
  if (wildcardDevices.length > 1) {
    throw new Error(`Only one simulator can respond on any Slave ID per shared Modbus TCP endpoint (${key}).`);
  }

  // Validate every configured device on the endpoint before opening a listener.
  const units = new Set();
  for (const device of devices) {
    const unitId = device.configuration.unitId;
    if (units.has(unitId)) {
      throw new Error(
        `Duplicate unit ID ${unitId} on shared port ${key}. Use different unit IDs on the same port.`,
      );
    }
    units.add(unitId);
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

function assertNoWildcardConflicts() {
  const conflict = findUnitConflicts().find((entry) => entry.wildcard);
  if (conflict) {
    throw new Error(
      `Only one simulator can respond on any Slave ID per shared Modbus TCP endpoint (${conflict.endpoint}).`,
    );
  }
}

/** Group every farm device by host:port and start one shared server per port. */
async function startAll() {
  assertNoWildcardConflicts();
  const groups = new Map();
  // Preserve inverter-before-meter order inside each shared host:port group.
  for (const device of orderedDevices()) {
    const groupKey = portKeyOf(device);
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push(device);
  }
  for (const group of groups.values()) {
    await startSharedGroup(group);
  }
  return getStatus();
}

async function stopAll() {
  // Stop ticks for every device, then close the shared servers.
  await Promise.all(Object.values(simulatorDevices).map((device) => device.stop()));
  await Promise.all([...sharedServers.keys()].map((key) => closeSharedServer(key)));
  return getStatus();
}

/** Start only the requested device while reusing its shared host:port listener. */
async function startDevice(key) {
  assertNoWildcardConflicts();
  const device = getDevice(key);
  if (!device) return getStatus();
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
    let applied = false;
    let migratedPort = false;
    let migratedUnitId = false;
    let linkedDeviceSynced = false;
    let errorMessage = null;

    try {
      const saved = await settingsRepository.get(key);
      if (saved) {
        const { key: ignoredKey, createdAt, updatedAt, _id, ...settings } = saved;
        void ignoredKey; void createdAt; void updatedAt; void _id;

        // Migrate only the four old built-in defaults. Operator-selected ports
        // are preserved, while old linked EMS records are synchronized below.
        if (settings.port === LEGACY_DEFAULT_PORTS[key]) {
          settings.port = MODBUS_TCP_PORT;
          migratedPort = true;
        }

        // Knox previously defaulted to Unit ID 3, which now collides with Solis
        // on the shared listener. Move only that legacy default, and only when
        // the collision is real and Unit ID 11 is free on the same endpoint.
        if (key === 'knox' && settings.unitId === LEGACY_KNOX_UNIT_ID) {
          const candidate = { ...simulatorDevices.knox.getStatus(), ...settings };
          const holderOf = (unitId) => Object.entries(simulatorDevices).find(
            ([otherKey, other]) => otherKey !== 'knox' && endpointsOverlap(other.getStatus(), candidate)
              && other.getStatus().unitId === unitId,
          );
          if (holderOf(LEGACY_KNOX_UNIT_ID) && !holderOf(KNOX_UNIT_ID)) {
            settings.unitId = KNOX_UNIT_ID;
            migratedUnitId = true;
          }
        }

        simulatorDevices[key].configure(settings);
        applied = true;

        if (migratedPort || migratedUnitId) {
          await settingsRepository.save(key, settings);
        }
      }
    } catch (error) {
      errorMessage = error.message;
    }

    // Keep the EMS polling records on the same port/unit ID as their simulator.
    // This also fixes existing installations that have no saved simulator
    // settings but still have linked device records using the old ports.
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
          if (linked.connection?.port !== status.port) {
            patch.connection = {
              protocol: linked.connection?.protocol || 'TCP',
              host: linked.connection?.host || '127.0.0.1',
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
      ...(migratedPort ? { migratedPort: true } : {}),
      ...(migratedUnitId ? { migratedUnitId: true } : {}),
      ...(linkedDeviceSynced ? { linkedDeviceSynced: true } : {}),
      ...(errorMessage ? { error: errorMessage } : {}),
    });
  }

  // Custom operator settings are never rewritten, but conflicting ones are
  // reported so startup and the UI can surface them instead of hiding them.
  for (const conflict of findUnitConflicts()) {
    for (const key of conflict.keys) {
      const result = results.find((entry) => entry.key === key);
      const message = conflict.wildcard
        ? `Multiple Any Slave ID responders on ${conflict.endpoint} (${conflict.keys.join(', ')}); only one is allowed per shared endpoint.`
        : `Duplicate Unit ID ${conflict.unitId} on ${conflict.endpoint} (${conflict.keys.join(', ')}).`;
      result.conflict = message;
      result.error = result.error ? `${result.error}; ${message}` : message;
    }
  }
  return results;
}

/** Report every Unit ID claimed by more than one device on one TCP endpoint. */
function findUnitConflicts() {
  const entries = Object.entries(simulatorDevices).map(([key, device]) => [key, device.getStatus()]);
  const conflicts = [];
  const seen = new Set();
  for (const [key, status] of entries) {
    if (seen.has(key)) continue;
    const keys = entries
      .filter(([, other]) => other.unitId === status.unitId && endpointsOverlap(other, status))
      .map(([otherKey]) => otherKey);
    if (keys.length > 1) {
      keys.forEach((otherKey) => seen.add(otherKey));
      conflicts.push({ unitId: status.unitId, endpoint: `${status.host}:${status.port}`, keys });
    }
  }

  const wildcardSeen = new Set();
  for (const [key, status] of entries) {
    if (status.respondOnAnyUnitId !== true || wildcardSeen.has(key)) continue;
    const keys = entries
      .filter(([, other]) => other.respondOnAnyUnitId === true && endpointsOverlap(other, status))
      .map(([otherKey]) => otherKey);
    if (keys.length > 1) {
      keys.forEach((otherKey) => wildcardSeen.add(otherKey));
      conflicts.push({ wildcard: true, endpoint: `${status.host}:${status.port}`, keys });
    }
  }
  return conflicts;
}

function getStatus() {
  const entries = Object.entries(simulatorDevices);
  const devices = {};
  for (const [key, device] of entries) {
    const status = device.getStatus();
    const wildcard = entries.find(([otherKey, otherDevice]) => {
      if (otherKey === key) return false;
      const other = otherDevice.getStatus();
      return other.respondOnAnyUnitId === true
        && other.state === 'RUNNING'
        && endpointsOverlap(status, other);
    });
    devices[key] = {
      ...status,
      ...(wildcard ? { shadowedByAnyUnitId: wildcard[0] } : {}),
    };
  }
  return { devices };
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
