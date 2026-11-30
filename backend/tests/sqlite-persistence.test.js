'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const storage = require('../src/storage/sqlite');
const DeviceRepository = require('../src/repositories/device.repository');
const RegisterProfileRepository = require('../src/repositories/register-profile.repository');
const { seedBuiltinProfiles } = require('../src/seed/builtin-profiles');
const LatestValueRepository = require('../src/repositories/latest-value.repository');
const CommunicationLogRepository = require('../src/repositories/communication-log.repository');
const SimulatorSettingsRepository = require('../src/repositories/simulator-settings.repository');
const { GatewayConfigurationRepository } = require('../src/repositories/gateway-configuration.repository');
const { ZeroExportConfigurationRepository } = require('../src/repositories/zero-export-configuration.repository');

const SIMULATOR_KEYS = Object.freeze([
  'em500',
  'huawei',
  'solis',
  'sungrow',
  'sofar',
  'growatt',
  'deye',
  'foxess',
  'goodwe',
  'esinv',
  'knox',
  'cn310',
  'wm15',
  'djsf1352rn',
  'goodwe-grid',
  'growattrtu',
  'iskra-mc3x0x',
  'sma-core1',
]);

test('SQLite seeds, validates, persists and atomically claims polling leases', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'zero-export-sqlite-'));
  const file = path.join(dir, 'test.sqlite');
  try {
    storage.open(file);
    assert.deepEqual(storage.status(), {
      engine: 'sqlite',
      state: 'connected',
      readyState: 1,
      connected: true,
    });

    const profiles = new RegisterProfileRepository();
    await seedBuiltinProfiles(profiles);
    const profile = (await profiles.findAllForExport())[0];
    assert.ok(profile);

    const devices = new DeviceRepository();
    const payload = {
      identifier: 'test-meter',
      name: 'Test Meter',
      connection: { protocol: 'TCP', host: '127.0.0.1' },
      registerProfile: profile._id,
      nextPollAt: new Date(0),
    };
    const device = await devices.createWithProfile(payload);
    assert.equal(device.registerProfile._id, profile._id);
    await assert.rejects(devices.create(payload), (error) => error.code === 11000);

    const byIds = await devices.findManyByIdsWithProfiles([device._id]);
    assert.equal(byIds.length, 1);
    assert.equal(byIds[0].registerProfile._id, profile._id);
    assert.deepEqual(await devices.findManyByIdsWithProfiles([]), []);

    const now = new Date();
    const [a, b] = await Promise.all(
      ['a', 'b'].map((leaseId) => devices.claimNextDueForPolling({ now, leaseId, leaseMs: 60000 })),
    );
    assert.equal([a, b].filter(Boolean).length, 1);
    const lease = a || b;
    await devices.recordPollSuccess(device._id, lease.pollLeaseId, {
      durationMs: 3,
      nextPollAt: new Date(now.getTime() + 60000),
    });

    const updateMany = await devices.updateRuntimeStateForMany([device._id], {
      status: 'ONLINE',
      at: now,
      touchCommunication: true,
    });
    assert.equal(updateMany.matchedCount, 1);
    assert.equal((await devices.findById(device._id)).status, 'ONLINE');

    const settings = new SimulatorSettingsRepository();
    const persistedSettings = {};
    for (const [index, key] of SIMULATOR_KEYS.entries()) {
      const value = {
        host: '0.0.0.0',
        port: key === 'em500' ? 15020 : key === 'sungrow' ? 15023 : 502,
        unitId: index + 1,
        respondOnAnyUnitId: index % 2 === 0,
        configured: true,
        enabled: index % 2 === 0,
        updateIntervalMs: 1000,
        options: { ratingKw: 50 + index },
      };
      await settings.save(key, value);
      persistedSettings[key] = value;
    }

    const latest = new LatestValueRepository();
    const values = [{
      registerKey: 'voltage',
      registerName: 'Voltage',
      registerType: 'HOLDING_REGISTER',
      address: 10,
      dataType: 'UINT16',
      value: 230,
      rawValue: 230,
      rawValues: [230],
      quality: 'GOOD',
    }];
    await latest.bulkUpsert(device, profile, values);
    await latest.bulkUpsert(device, profile, [{ ...values[0], value: 231, rawValue: 231, rawValues: [231] }]);
    assert.equal((await latest.listByDevice(device._id, { page: 1, limit: 10 })).total, 1);
    const sourceValues = await latest.findForSources([
      { deviceId: device._id, registerKey: 'voltage' },
      { deviceId: device._id, registerKey: 'missing' },
    ]);
    assert.equal(sourceValues.length, 1);
    assert.equal(sourceValues[0].value, 231);
    assert.deepEqual(await latest.findForSources([]), []);

    const logs = new CommunicationLogRepository();
    await logs.create({
      device: device._id,
      operation: 'POLL',
      source: 'MANUAL',
      outcome: 'SUCCESS',
      timestamp: new Date(),
    });
    await logs.create({
      device: device._id,
      operation: 'POLL',
      source: 'MANUAL',
      outcome: 'SUCCESS',
      timestamp: new Date(0),
    });

    const listing = await devices.list({
      page: 1,
      limit: 10,
      search: 'TEST-',
      sortBy: 'name',
      sortOrder: 'asc',
    });
    assert.equal(listing.total, 1);
    assert.equal(listing.items[0].registerProfile._id, profile._id);

    const beforeInvalidUpdate = await devices.findById(device._id);
    await assert.rejects(
      devices.updateById(device._id, { connection: { protocol: 'TCP' } }),
      (error) => error.name === 'ValidationError',
    );
    const afterInvalidUpdate = await devices.findById(device._id);
    assert.equal(afterInvalidUpdate.connection.host, beforeInvalidUpdate.connection.host);

    const gateway = new GatewayConfigurationRepository();
    await gateway.save(await gateway.getOrDefault());
    const zero = new ZeroExportConfigurationRepository();
    await zero.save(await zero.getOrDefault());

    await storage.close();
    storage.open(file);
    assert.equal(storage.status().connected, true);
    assert.equal((await devices.findById(device._id)).statistics.successfulPolls, 1);
    assert.equal((await devices.findById(device._id)).status, 'ONLINE');
    assert.equal((await latest.findByDeviceAndKey(device._id, 'voltage')).value, 231);
    assert.equal((await logs.listByDevice(device._id, { page: 1, limit: 10 })).total, 1);
    assert.equal((await devices.findById(device._id)).connection.host, '127.0.0.1');
    assert.equal((await gateway.get()).enabled, false);
    assert.equal((await zero.get()).enabled, false);

    for (const [key, expected] of Object.entries(persistedSettings)) {
      const actual = await settings.get(key);
      assert.equal(actual.port, expected.port, key + ' port survives reopen');
      assert.equal(actual.unitId, expected.unitId, key + ' Unit ID survives reopen');
      assert.equal(actual.respondOnAnyUnitId, expected.respondOnAnyUnitId, key + ' Any Slave ID setting survives reopen');
      assert.equal(actual.configured, expected.configured, key + ' configured flag survives reopen');
      assert.equal(actual.enabled, expected.enabled, key + ' desired ON/OFF state survives reopen');
      assert.deepEqual(actual.options, expected.options, key + ' options survive reopen');
    }
  } finally {
    await storage.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
