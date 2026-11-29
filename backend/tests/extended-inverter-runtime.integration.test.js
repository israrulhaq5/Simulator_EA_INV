'use strict';

const assert = require('node:assert/strict');
const net = require('node:net');
const test = require('node:test');
const ModbusRTU = require('modbus-serial');
const { EXTENDED_INVERTER_PROFILES } = require('../src/seed/extended-inverter-profiles');
const { SimulatorDevice, waitForServer } = require('../src/simulator/simulator-device');
const { buildSharedVector } = require('../src/simulator');
const { encodeRegister } = require('../src/modbus/register-encoder');

async function unusedTcpPort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  return port;
}

function closeClient(client) {
  return new Promise((resolve) => {
    try {
      client.close(() => resolve());
    } catch {
      resolve();
    }
  });
}

function closeServer(server) {
  return new Promise((resolve) => {
    try {
      server.close(() => resolve());
    } catch {
      resolve();
    }
  });
}

test('all twelve extended profiles enforce documented FC03/FC04 and only supported control writes over TCP', async () => {
  const port = await unusedTcpPort();
  const devices = EXTENDED_INVERTER_PROFILES.map((profile, index) => new SimulatorDevice({
    key: profile.identifier,
    deviceType: profile.name,
    profile,
    defaultConfiguration: {
      host: '127.0.0.1',
      port,
      unitId: index + 5,
      updateIntervalMs: 60000,
      options: { ratingKw: profile.metadata.simulator.ratingKw, availabilityPct: 80, loadKw: 100 },
    },
  }));
  const vector = buildSharedVector(devices);
  const server = new ModbusRTU.ServerTCP(vector, { host: '127.0.0.1', port, unitID: 255 });
  const client = new ModbusRTU();

  try {
    await waitForServer(server);
    devices.forEach((device) => device.attachSharedServer(server));
    await client.connectTCP('127.0.0.1', { port });

    for (let index = 0; index < devices.length; index += 1) {
      const device = devices[index];
      const profile = device.profile;
      const simulator = profile.metadata.simulator;
      const unitId = index + 5;
      client.setID(unitId);

      const holding = profile.registers.find(
        (register) => register.enabled !== false && register.registerType === 'HOLDING_REGISTER',
      );
      if (simulator.readFunctionCodes.includes(3)) {
        assert.ok(holding, profile.identifier + ' must expose an FC03 register');
        const holdingRead = await client.readHoldingRegisters(holding.address, holding.length);
        assert.equal(holdingRead.data.length, holding.length, profile.identifier + ' FC03 read');
      } else {
        assert.equal(Boolean(holding), false, profile.identifier + ' must not invent FC03 holding registers');
        await assert.rejects(client.readHoldingRegisters(profile.registers[0].address, 1), /exception|modbus/i,
          profile.identifier + ' must reject unsupported FC03');
      }

      const stringRegister = profile.registers.find(
        (register) => register.enabled !== false && register.registerType === 'HOLDING_REGISTER' && register.dataType === 'STRING',
      );
      if (stringRegister) {
        const stringRead = await client.readHoldingRegisters(stringRegister.address, stringRegister.length);
        assert.equal(stringRead.data.length, stringRegister.length, profile.identifier + ' ASCII FC03 read');
      }

      const wideRegister = profile.registers.find(
        (register) => register.enabled !== false && register.registerType === 'HOLDING_REGISTER' &&
          register.length > 1 && register.dataType !== 'STRING',
      );
      if (wideRegister) {
        const wideRead = await client.readHoldingRegisters(wideRegister.address, wideRegister.length);
        assert.equal(wideRead.data.length, wideRegister.length, profile.identifier + ' multiword FC03 read');
      }

      const input = profile.registers.find(
        (register) => register.enabled !== false && register.registerType === 'INPUT_REGISTER',
      );
      assert.equal(Boolean(input), simulator.readFunctionCodes.includes(4), profile.identifier + ' manual FC04 coverage');
      if (simulator.readFunctionCodes.includes(4)) {
        const inputRead = await client.readInputRegisters(input.address, input.length);
        assert.equal(inputRead.data.length, input.length, profile.identifier + ' FC04 read');
      } else {
        await assert.rejects(
          client.readInputRegisters(holding.address, 1),
          /exception|modbus/i,
          profile.identifier + ' must reject unsupported FC04',
        );
      }

      if (!simulator.writeFunctionCodes.includes(16)) {
        assert.deepEqual(simulator.writeFunctionCodes, [], profile.identifier + ' read-only profiles must advertise no writes');
        assert.ok(profile.registers.every((register) => !register.writable), profile.identifier + ' must remain read-only');
        await assert.rejects(client.writeRegister(holding?.address ?? input?.address ?? profile.registers[0].address, 1), /exception|modbus/i, profile.identifier + ' must reject FC06');
        continue;
      }

      const control = profile.registers.find((register) => register.key === simulator.powerControlKey);
      assert.ok(control?.writable, profile.identifier + ' power control must be writable');
      const requested = simulator.powerControlMode === 'absolute-watts' ? 5000 : 50;
      const encoded = encodeRegister(control, requested);
      await client.writeRegisters(control.address, encoded.rawValues);
      const controlReadback = await client.readHoldingRegisters(control.address, control.length);
      assert.deepEqual(controlReadback.data, encoded.rawValues, profile.identifier + ' FC16 control readback');
      let appliedPowerValue = requested;

      if (simulator.powerControlMode === 'absolute-watts') {
        assert.equal(device.model.fixedPowerLimitKw, 5, profile.identifier + ' absolute power limit');
      } else {
        assert.equal(device.model.deratingPct, 50, profile.identifier + ' derating write');
      }

      assert.ok(simulator.writeFunctionCodes.includes(16), profile.identifier + ' manual FC16 support');
      if (simulator.writeFunctionCodes.includes(6)) {
        assert.equal(control.length, 1, profile.identifier + ' FC06 power control must be one word');
        appliedPowerValue = simulator.powerControlMode === 'absolute-watts' ? 7000 : 40;
        const singleEncoded = encodeRegister(control, appliedPowerValue);
        await client.writeRegister(control.address, singleEncoded.rawValues[0]);
        const singleReadback = await client.readHoldingRegisters(control.address, 1);
        assert.deepEqual(singleReadback.data, singleEncoded.rawValues, profile.identifier + ' FC06 control readback');
        if (simulator.powerControlMode === 'absolute-watts') {
          assert.equal(device.model.fixedPowerLimitKw, 7, profile.identifier + ' FC06 absolute power limit');
        } else {
          assert.equal(device.model.deratingPct, 40, profile.identifier + ' FC06 derating write');
        }
      } else {
        const beforeSingleWrite = simulator.powerControlMode === 'absolute-watts'
          ? device.model.fixedPowerLimitKw
          : device.model.deratingPct;
        await assert.rejects(
          client.writeRegister(control.address, encoded.rawValues[0]),
          /exception|modbus/i,
          profile.identifier + ' must reject unsupported FC06',
        );
        assert.equal(
          simulator.powerControlMode === 'absolute-watts' ? device.model.fixedPowerLimitKw : device.model.deratingPct,
          beforeSingleWrite,
        );
      }

      if (simulator.powerControlEnableKey && simulator.powerControlEnableKey !== simulator.remoteOnOffKey) {
        const expectedCapKw = simulator.powerControlMode === 'absolute-watts'
          ? appliedPowerValue / 1000
          : device.configuration.options.ratingKw * 0.8 * appliedPowerValue / 100;
        device.tick();
        assert.ok(device.model.lastOutputKw > expectedCapKw * 1.5,
          profile.identifier + ' must ignore a stored power limit until its enable command is written');
        const enable = profile.registers.find((register) => register.key === simulator.powerControlEnableKey);
        assert.ok(enable?.writable, profile.identifier + ' control enable must be writable');
        const enableValue = simulator.powerControlEnableValue ?? 1;
        const enableEncoded = encodeRegister(enable, enableValue);
        await client.writeRegisters(enable.address, enableEncoded.rawValues);
        const enableReadback = await client.readHoldingRegisters(enable.address, enable.length);
        assert.deepEqual(enableReadback.data, enableEncoded.rawValues, profile.identifier + ' FC16 enable readback');
        assert.equal(device.model.powerControlEnabled, true, profile.identifier + ' control enable');
        device.tick();
        assert.ok(device.model.lastOutputKw <= expectedCapKw * 1.05,
          profile.identifier + ' must apply the power limit after the manual enable command');
      }

      if (simulator.remoteOnOffKey) {
        const remote = profile.registers.find((register) => register.key === simulator.remoteOnOffKey);
        assert.ok(remote?.writable, profile.identifier + ' remote control must be writable');
        const stopValue = simulator.remoteControlBits
          ? 1
          : simulator.remoteOnOffEncoding === 'startup-shutdown'
            ? 0xde
            : 0;
        const stopEncoded = encodeRegister(remote, stopValue);
        await client.writeRegisters(remote.address, stopEncoded.rawValues);
        const remoteReadback = await client.readHoldingRegisters(remote.address, remote.length);
        assert.deepEqual(remoteReadback.data, stopEncoded.rawValues, profile.identifier + ' FC16 remote-stop readback');
        assert.equal(device.model.remoteOn, false, profile.identifier + ' remote stop');
        device.tick();
        assert.equal(device.model.lastOutputKw, 0, profile.identifier + ' remote stop must zero output');
      }
    }

    client.setID(255);
    await assert.rejects(
      client.readHoldingRegisters(devices[0].profile.registers.find(
        (register) => register.enabled !== false && register.registerType === 'HOLDING_REGISTER',
      ).address, 1),
      /exception|modbus/i,
      'unknown unit IDs must not be routed to a configured inverter',
    );
  } finally {
    await closeClient(client);
    await Promise.all(devices.map((device) => device.stop()));
    await closeServer(server);
  }
});
