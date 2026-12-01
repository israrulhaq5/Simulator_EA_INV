'use strict';

const { simulatorDevices } = require('./index');
const { SimulatorDevice } = require('./simulator-device');
const RtuSettingsRepository = require('../repositories/simulator-rtu-settings.repository');
const { respond, requestLength, validFrame } = require('./rtu-protocol');

const BAUD_RATES = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];
function normalizeSettings(input) {
  const path = String(input.path || '').trim();
  if (!/^(COM[1-9][0-9]*|\/dev\/(ttyUSB[0-9]+|ttyACM[0-9]+|cu\.[A-Za-z0-9_.-]+|tty\.[A-Za-z0-9_.-]+))$/i.test(path)) {
    throw new Error('Select a supported USB serial port (COMx, ttyUSBx, ttyACMx or cu.*).');
  }
  const baudRate = Number(input.baudRate);
  const parity = input.parity;
  const stopBits = Number(input.stopBits);
  const unitIds = input.unitIds;
  const maxReadQuantity = Number(input.maxReadQuantity ?? 125);
  if (!Number.isInteger(maxReadQuantity) || maxReadQuantity < 1 || maxReadQuantity > 125) throw new Error('Max read quantity must be an integer from 1 to 125.');
  if (!BAUD_RATES.includes(baudRate) || !['none', 'even', 'odd'].includes(parity) || ![1, 2].includes(stopBits)) {
    throw new Error('Invalid serial line settings.');
  }
  if (!Array.isArray(unitIds) || !unitIds.length || unitIds.length > 247
    || unitIds.some(id => !Number.isInteger(id) || id < 1 || id > 247)
    || new Set(unitIds).size !== unitIds.length) throw new Error('RTU Slave IDs must be unique integers from 1 to 247.');
  return { path: /^com/i.test(path) ? path.toUpperCase() : path, baudRate, parity, stopBits, maxReadQuantity, unitIds: [...unitIds].sort((a,b) => a-b) };
}
function serialClass() {
  try { return require('serialport').SerialPort; }
  catch { throw new Error('USB serial support is unavailable. Install the supported serialport native driver for this host.'); }
}
function sameLine(a,b) {
  return a.baudRate === b.baudRate && a.parity === b.parity && a.stopBits === b.stopBits;
}
function sameSettings(a, b) {
  return Boolean(a && b)
    && a.path === b.path
    && sameLine(a, b)
    && a.maxReadQuantity === b.maxReadQuantity
    && a.unitIds.join(',') === b.unitIds.join(',');
}
function validateSettingsMap(settingsByKey) {
  const buses = new Map();
  for (const [key, settings] of settingsByKey) {
    if (!settings) continue;
    let bus = buses.get(settings.path);
    if (!bus) {
      bus = { settings, owners: new Map() };
      buses.set(settings.path, bus);
    } else if (!sameLine(bus.settings, settings)) {
      throw new Error('All profiles on one RS485 bus must share baud rate, parity and stop bits.');
    }
    for (const unitId of settings.unitIds) {
      const owner = bus.owners.get(unitId);
      if (owner) throw new Error('Duplicate RTU Slave ID on ' + settings.path + ' (' + owner + ').');
      bus.owners.set(unitId, key);
    }
  }
}
function createBusDiagnostics() {
  return {
    rxBytes: 0,
    txBytes: 0,
    pendingBytes: 0,
    framesReceived: 0,
    validFrames: 0,
    invalidFrames: 0,
    invalidCrc: 0,
    unknownSlaveIds: 0,
    noResponse: 0,
    responses: 0,
    exceptions: 0,
    writeErrors: 0,
    lastRxAt: null,
    lastTxAt: null,
    lastFrame: null,
    lastError: null,
  };
}
function snapshotBusDiagnostics(diagnostics, portOpen) {
  return {
    ...diagnostics,
    portOpen: Boolean(portOpen),
    lastFrame: diagnostics.lastFrame ? { ...diagnostics.lastFrame } : null,
  };
}
class RtuFarm {
  constructor({ profiles = simulatorDevices, repository = new RtuSettingsRepository(), getSerial = serialClass } = {}) {
    this.profiles = profiles;
    this.repository = repository;
    this.getSerial = getSerial;
    this.settings = new Map();
    this.buses = new Map();
    this.active = new Map();
    this.errors = new Map();
    this.lastBusDiagnostics = new Map();
    this.queue = Promise.resolve();
  }
  serialize(operation) {
    const next = this.queue.then(operation);
    this.queue = next.catch(() => {});
    return next;
  }
  requireKey(key) {
    if (!Object.hasOwn(this.profiles, key)) throw new Error('Unknown simulator profile.');
  }
  async listPorts() {
    const ports = await this.getSerial().list();
    return ports.map(port => ({
      path: port.path,
      manufacturer: port.manufacturer || null,
      friendlyName: port.friendlyName || null,
      serialNumber: port.serialNumber || null,
      vendorId: port.vendorId || null,
      productId: port.productId || null,
      pnpId: port.pnpId || null,
      locationId: port.locationId || null,
    }));
  }
  status(key) {
    this.requireKey(key);
    const settings = this.settings.get(key);
    const active = this.active.get(key);
    const bus = active?.bus || (settings ? this.buses.get(settings.path) : null);
    const previousDiagnostics = settings ? this.lastBusDiagnostics.get(settings.path) : null;
    return {
      configured: Boolean(settings), enabled: settings?.enabled === true,
      state: active ? 'RUNNING' : this.errors.has(key) ? 'ERROR' : 'STOPPED',
      activeUnitIds: active?.device.getStatus().activeUnitIds || [],
      settings: settings ? { ...settings } : null,
      error: this.errors.get(key) || null,
      communication: active?.device.getStatus().communication || null,
      busDiagnostics: bus
        ? snapshotBusDiagnostics(bus.diagnostics, Boolean(bus.port.isOpen))
        : previousDiagnostics
          ? snapshotBusDiagnostics(previousDiagnostics, false)
          : null,
    };
  }
  getStatus() {
    return Object.fromEntries(Object.keys(this.profiles).map(key => [key, this.status(key)]));
  }
  values(key) {
    this.requireKey(key);
    return this.active.get(key)?.device.getValues() || [];
  }
  validateBus(key, settings) {
    for (const [otherKey, other] of this.settings) {
      if (otherKey === key || other.path !== settings.path) continue;
      if (!sameLine(other, settings)) throw new Error('All profiles on one RS485 bus must share baud rate, parity and stop bits.');
      if (settings.unitIds.some(id => other.unitIds.includes(id))) throw new Error('Duplicate RTU Slave ID on ' + settings.path + ' (' + otherKey + ').');
    }
  }
  configure(key, input) {
    return this.serialize(async () => {
      this.requireKey(key);
      if (this.active.has(key)) throw new Error('Stop RTU before changing its serial configuration.');
      const settings = { ...normalizeSettings(input), enabled: false };
      this.validateBus(key, settings);
      await this.repository.save(key, settings);
      this.settings.set(key, settings);
      this.errors.delete(key);
      return this.status(key);
    });
  }
  async openBus(settings) {
    const existing = this.buses.get(settings.path);
    if (existing) {
      if (!sameLine(existing.settings, settings)) throw new Error('Serial port already uses different line settings.');
      return existing;
    }
    const SerialPort = this.getSerial();
    const port = new SerialPort({ path: settings.path, baudRate: settings.baudRate,
      parity: settings.parity, stopBits: settings.stopBits, dataBits: 8, autoOpen: false });
    const bus = {
      port, settings, members: new Map(), pending: Buffer.alloc(0), timer: null,
      diagnostics: createBusDiagnostics(),
    };
    const receive = bytes => {
      bus.diagnostics.rxBytes += bytes.length;
      bus.diagnostics.lastRxAt = new Date().toISOString();
      bus.pending = Buffer.concat([bus.pending, bytes]);
      if (bus.timer) clearTimeout(bus.timer);
      const dispatch = request => {
        const unitId = request.length > 0 ? request[0] : null;
        const functionCode = request.length > 1 ? request[1] : null;
        const address = request.length >= 6 ? request.readUInt16BE(2) : null;
        const quantity = request.length >= 6 ? request.readUInt16BE(4) : null;
        const crcValid = validFrame(request);
        const frameInfo = {
          unitId, functionCode, address, quantity,
          frameBytes: request.length, crcValid,
          profileKey: null, responseBytes: 0, exceptionCode: null,
          outcome: 'RECEIVED',
        };
        bus.diagnostics.framesReceived += 1;
        if (!crcValid) {
          bus.diagnostics.invalidFrames += 1;
          if (request.length >= 4) bus.diagnostics.invalidCrc += 1;
          frameInfo.outcome = request.length >= 4 ? 'INVALID_CRC' : 'INVALID_FRAME';
          bus.diagnostics.lastFrame = frameInfo;
          return;
        }
        bus.diagnostics.validFrames += 1;

        let member = null;
        for (const [key, device] of bus.members) {
          if (device.configuration.unitIds.includes(unitId)) {
            member = { key, device };
            break;
          }
        }
        if (!member) {
          bus.diagnostics.unknownSlaveIds += 1;
          frameInfo.outcome = 'UNKNOWN_SLAVE_ID';
          bus.diagnostics.lastFrame = frameInfo;
          return;
        }

        frameInfo.profileKey = member.key;
        const response = respond(request, candidate => candidate === unitId ? member.device : null);
        if (!response) {
          bus.diagnostics.noResponse += 1;
          frameInfo.outcome = 'NO_RESPONSE';
          bus.diagnostics.lastFrame = frameInfo;
          return;
        }
        if (!port.isOpen) {
          bus.diagnostics.noResponse += 1;
          frameInfo.outcome = 'PORT_CLOSED';
          bus.diagnostics.lastFrame = frameInfo;
          return;
        }

        frameInfo.responseBytes = response.length;
        if (response.length >= 5 && (response[1] & 0x80) !== 0) {
          frameInfo.exceptionCode = response[2];
          bus.diagnostics.exceptions += 1;
        }
        frameInfo.outcome = 'RESPONSE_PENDING';
        bus.diagnostics.lastFrame = frameInfo;
        const completeWrite = error => {
          if (error) {
            bus.diagnostics.writeErrors += 1;
            bus.diagnostics.lastError = String(error?.message || error).slice(0, 500);
            frameInfo.outcome = 'WRITE_ERROR';
            if (bus.diagnostics.lastFrame === frameInfo) bus.diagnostics.lastFrame = { ...frameInfo };
            fail(error);
            return;
          }
          bus.diagnostics.responses += 1;
          bus.diagnostics.txBytes += response.length;
          bus.diagnostics.lastTxAt = new Date().toISOString();
          frameInfo.outcome = frameInfo.exceptionCode === null ? 'RESPONSE_SENT' : 'EXCEPTION_SENT';
          if (bus.diagnostics.lastFrame === frameInfo) bus.diagnostics.lastFrame = { ...frameInfo };
        };
        try {
          port.write(response, error => {
            if (error) {
              completeWrite(error);
              return;
            }
            // Drain waits for the serial driver's output buffer to empty, so
            // RepliesSent means the bytes were handed through the OS serial queue.
            if (typeof port.drain === 'function') port.drain(completeWrite);
            else completeWrite();
          });
        } catch (error) {
          completeWrite(error);
        }
      };
      while (bus.pending.length >= 2) {
        const length = requestLength(bus.pending);
        if (!length || bus.pending.length < length) break;
        if (length > 256) { bus.pending = Buffer.alloc(0); break; }
        dispatch(bus.pending.subarray(0, length));
        bus.pending = bus.pending.subarray(length);
      }
      if (bus.pending.length > 256) {
        bus.diagnostics.invalidFrames += 1;
        bus.pending = Buffer.alloc(0);
      }
      if (bus.pending.length) {
        const bits = 1 + 8 + (settings.parity === 'none' ? 0 : 1) + settings.stopBits;
        const silence = Math.max(20, Math.ceil(3500 * bits / settings.baudRate));
        bus.timer = setTimeout(() => {
          const remainder = bus.pending;
          bus.pending = Buffer.alloc(0);
          bus.timer = null;
          bus.diagnostics.pendingBytes = 0;
          dispatch(remainder);
        }, silence);
      }
      bus.diagnostics.pendingBytes = bus.pending.length;
    };
    const fail = error => {
      bus.diagnostics.lastError = String(error?.message || error || 'Serial port error.').slice(0, 500);
      void this.serialize(async () => {
        if (this.buses.get(settings.path) !== bus) return;
        for (const [key, device] of bus.members) {
          await device.stop();
          this.active.delete(key);
          this.errors.set(key, error?.message || 'Serial port disconnected.');
        }
        await this.closeBus(bus);
      }).catch(() => {});
    };
    port.on('error', fail);
    port.on('close', () => fail(new Error('Serial port disconnected.')));
    port.on('data', receive);
    await new Promise((resolve, reject) => port.open(error => error ? reject(error) : resolve()));
    this.buses.set(settings.path, bus);
    return bus;
  }
  async closeBus(bus) {
    this.lastBusDiagnostics.set(bus.settings.path, snapshotBusDiagnostics(bus.diagnostics, false));
    this.buses.delete(bus.settings.path);
    clearTimeout(bus.timer);
    bus.members.clear();
    if (bus.port.isOpen) await new Promise((resolve, reject) => bus.port.close(error => error ? reject(error) : resolve()));
  }
  async activate(key, settings) {
    this.validateBus(key, settings);
    if (this.active.has(key)) return;
    const bus = await this.openBus(settings);
    try {
      const source = this.profiles[key];
      const device = new SimulatorDevice({
        key, deviceType: source.deviceType, profile: source.profile,
        defaultConfiguration: { ...source.configuration, unitId: settings.unitIds[0], unitIds: settings.unitIds,
          options: { ...source.configuration.options, maxReadQuantity: settings.maxReadQuantity } },
      });
      // Each bus is an independent simulated site; do not couple it to TCP.
      device.coupledInverterKw = () => device.defaultCoupledInverterKw(k => bus.members.get(k));
      device.setDesiredState({ configured: true, enabled: true });
      device.attachSharedServer(bus.port);
      bus.members.set(key, device);
      this.active.set(key, { bus, device });
      this.errors.delete(key);
    } catch (error) {
      if (!bus.members.size) await this.closeBus(bus);
      throw error;
    }
  }
  async deactivate(key) {
    const active = this.active.get(key);
    if (!active) return;
    this.active.delete(key);
    active.bus.members.delete(key);
    await active.device.stop();
    if (!active.bus.members.size) await this.closeBus(active.bus);
  }
  start(key) {
    return this.serialize(async () => {
      this.requireKey(key);
      const settings = this.settings.get(key);
      if (!settings) throw new Error('Save RTU configuration before starting.');
      try {
        await this.activate(key, settings);
        const enabled = { ...settings, enabled: true };
        await this.repository.save(key, enabled);
        this.settings.set(key, enabled);
        return this.status(key);
      } catch (error) {
        await this.deactivate(key);
        this.errors.set(key, error.message);
        throw error;
      }
    });
  }
  stop(key) {
    return this.serialize(async () => {
      this.requireKey(key);
      const settings = this.settings.get(key);
      if (settings) {
        const disabled = { ...settings, enabled: false };
        await this.repository.save(key, disabled);
        this.settings.set(key, disabled);
      }
      await this.deactivate(key);
      this.errors.delete(key);
      return this.status(key);
    });
  }
  importConfiguration(configurations) {
    return this.serialize(async () => {
      if (!configurations || typeof configurations !== 'object' || Array.isArray(configurations)) {
        throw new Error('RTU configuration import must be an object keyed by simulator profile.');
      }
      const entries = Object.entries(configurations);
      if (!entries.length) return this.getStatus();

      const previousSettings = new Map([...this.settings].map(([key, value]) => [
        key, { ...value, unitIds: [...value.unitIds] },
      ]));
      const previousErrors = new Map(this.errors);
      const nextSettings = new Map(previousSettings);
      const changedKeys = [];

      for (const [key, input] of entries) {
        this.requireKey(key);
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
          throw new Error('RTU configuration for ' + key + ' must be an object.');
        }
        const normalized = normalizeSettings(input);
        const next = { ...normalized, enabled: previousSettings.get(key)?.enabled === true };
        nextSettings.set(key, next);
        if (!sameSettings(previousSettings.get(key), next)) changedKeys.push(key);
      }

      // Validate the complete destination state, including configured profiles
      // omitted from the backup, before stopping or changing any live device.
      validateSettingsMap(nextSettings);
      if (!changedKeys.length) return this.getStatus();

      const previouslyActive = changedKeys.filter(key => this.active.has(key));
      try {
        for (const key of previouslyActive) await this.deactivate(key);
        for (const key of changedKeys) this.settings.set(key, nextSettings.get(key));

        // Re-open only profiles that were actually running before the import.
        // Saved ON intent for an already-stopped/error profile remains unchanged.
        for (const key of previouslyActive) await this.activate(key, this.settings.get(key));

        if (typeof this.repository.saveMany !== 'function') {
          throw new Error('RTU settings repository does not support atomic configuration import.');
        }
        await this.repository.saveMany(changedKeys.map(key => [key, this.settings.get(key)]));
        for (const key of changedKeys) this.errors.delete(key);
        return this.getStatus();
      } catch (error) {
        const rollbackIssues = [];
        for (const key of changedKeys) {
          if (this.active.has(key)) {
            try { await this.deactivate(key); }
            catch (rollbackError) { rollbackIssues.push(key + ' stop: ' + rollbackError.message); }
          }
        }
        for (const key of changedKeys) {
          const previous = previousSettings.get(key);
          if (previous) this.settings.set(key, previous);
          else this.settings.delete(key);
        }
        this.errors.clear();
        for (const [key, message] of previousErrors) this.errors.set(key, message);
        for (const key of previouslyActive) {
          try { await this.activate(key, this.settings.get(key)); }
          catch (rollbackError) {
            this.errors.set(key, rollbackError.message);
            rollbackIssues.push(key + ' restart: ' + rollbackError.message);
          }
        }
        if (rollbackIssues.length) {
          throw new Error(error.message + ' (RTU rollback needs attention: ' + rollbackIssues.join('; ') + ').');
        }
        throw error;
      }
    });
  }
  restore() {
    return this.serialize(async () => {
      for (const key of Object.keys(this.profiles)) {
        try {
          const saved = await this.repository.get(key);
          if (saved) this.settings.set(key, { ...normalizeSettings(saved), enabled: saved.enabled === true });
        } catch (error) { this.errors.set(key, error.message); }
      }
      for (const [key, settings] of this.settings) {
        if (!settings.enabled) continue;
        try { await this.activate(key, settings); }
        catch (error) { this.errors.set(key, error.message); }
      }
    });
  }
  shutdown() {
    return this.serialize(async () => {
      for (const key of [...this.active.keys()]) await this.deactivate(key);
    });
  }
}
const rtuFarm = new RtuFarm();
module.exports = { RtuFarm, rtuFarm, normalizeSettings, BAUD_RATES };
