'use strict';

const http = require('node:http');
const app = require('./app');
const { config } = require('./config/environment');
const { connectDatabase, disconnectDatabase } = require('./config/database');
const logger = require('./config/logger');
const { modbusGatewayRuntime } = require('./gateway/modbus-gateway-runtime');
const { modbusConnectionManager } = require('./modbus/connection-manager');
const { pollingScheduler } = require('./jobs/polling-scheduler');
const { gatewayService } = require('./services/gateway.service');
const { zeroExportService } = require('./services/zero-export.service');
const { ensureBuiltinProfiles } = require('./seed/builtin-profiles');
const { startEnabledDevices, stopAll, applyPersistedSettings } = require('./simulator');
const { rtuFarm } = require('./simulator/rtu-farm');
const SimulatorSettingsRepository = require('./repositories/simulator-settings.repository');
const DeviceRepository = require('./repositories/device.repository');

let server;
let shuttingDown = false;

async function shutdown(reason, exitCode = 0) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  logger.info('Graceful shutdown started', { reason });

  const forceShutdownTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out; forcing process exit');
    server?.closeAllConnections?.();
    process.exit(1);
  }, config.server.gracefulShutdownTimeoutMs);
  forceShutdownTimer.unref();

  const finish = async (serverError) => {
    clearTimeout(forceShutdownTimer);

    try {
      await pollingScheduler.stop();
      await zeroExportService.stop();
      await rtuFarm.shutdown();
      await stopAll();
      await modbusGatewayRuntime.stop();
      await modbusConnectionManager.shutdown();
      await disconnectDatabase();
      logger.info('Graceful shutdown completed', { reason });
      logger.close();
      process.exit(serverError ? 1 : exitCode);
    } catch (error) {
      logger.error('Error while disconnecting SQLite during shutdown', {
        error: error.stack || error.message,
      });
      logger.close();
      process.exit(1);
    }
  };

  if (server) {
    server.close(finish);
  } else {
    await finish();
  }
}

async function bootstrap() {
  await connectDatabase();

  if (config.seeding.builtinProfiles) {
    await ensureBuiltinProfiles();
  }

  try {
    // Load configuration even when every simulator is intentionally OFF.
    // Only the per-device persisted enabled + configured flags control recovery.
    const settingsResults = await applyPersistedSettings(
      new SimulatorSettingsRepository(),
      new DeviceRepository(),
    );
    for (const result of settingsResults) {
      if (result.migratedHost || result.migratedPort || result.migratedUnitId || result.migratedUnitIds) {
        logger.info('Migrated legacy simulator settings', result);
      }
      if (result.error) {
        logger.warn('Simulator settings need operator attention', result);
      }
    }
    const status = await startEnabledDevices();
    const devices = Object.entries(status.devices);
    logger.info('Restored persisted simulator states', {
      configured: devices.filter(([, device]) => device.configured).length,
      enabled: devices.filter(([, device]) => device.enabled).length,
      running: devices.filter(([, device]) => device.state === 'RUNNING').length,
      devices: Object.fromEntries(devices.map(([key, device]) => [
        key,
        `${device.state} desired=${device.enabled ? 'ON' : 'OFF'} configured=${device.configured} unitIds=${(device.unitIds || [device.unitId]).join(',')} port=${device.port}`,
      ])),
    });
  } catch (error) {
    logger.error('Unable to restore persisted simulator states', {
      error: error.stack || error.message,
    });
  }

  await rtuFarm.restore().catch(error => {
    logger.error('Unable to restore serial simulator settings', { error: error.message });
  });

  await gatewayService.initialize().catch((error) => {
    logger.error('Unable to initialize the Modbus forwarding gateway', {
      error: error.stack || error.message,
    });
  });

  await zeroExportService.initialize().catch((error) => {
    logger.error('Unable to initialize the zero-export controller', {
      error: error.stack || error.message,
    });
  });

  server = http.createServer(app);
  server.listen(config.server.port, config.server.host, () => {
    logger.info('HTTP server is listening', {
      host: config.server.host,
      port: config.server.port,
      environment: config.environment,
    });
  });

  server.on('error', (error) => {
    logger.error('HTTP server error', { error: error.stack || error.message });
    shutdown('server error', 1);
  });

  pollingScheduler.start();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  const error = reason instanceof Error ? reason : new Error(String(reason));
  logger.error('Unhandled promise rejection', { error: error.stack || error.message });
  shutdown('unhandledRejection', 1);
});
process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { error: error.stack || error.message });
  shutdown('uncaughtException', 1);
});

bootstrap().catch(async (error) => {
  logger.error('Application startup failed', { error: error.stack || error.message });
  await disconnectDatabase().catch(() => undefined);
  logger.close();
  process.exit(1);
});
