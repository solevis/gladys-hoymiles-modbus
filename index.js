// -----------------------------------------------------------------------------
// Entry point of the Hoymiles (Modbus) integration for Gladys Assistant.
//
// Role of this file: wire the SDK to the site (src/site.js). It holds no
// Modbus logic. It:
//   1. instantiates the SDK (connection, auth, reconnection: handled for you);
//   2. registers the event handlers BEFORE connect();
//   3. connects, detects the micro-inverters and starts the polling loop.
//
// The supervisor injects GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN and
// GLADYS_INTEGRATION_SELECTOR: `new GladysIntegration()` reads them.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './src/config.js';
import { HoymilesSite, MESSAGES } from './src/site.js';
import { createFileStore } from './src/store.js';
import { createActions } from './src/actions.js';
import { registerWidgetHandlers } from './src/widgets.js';

const gladys = new GladysIntegration();
const site = new HoymilesSite({ gladys, store: createFileStore() });

async function publishDevices() {
  const devices = site.devices();
  if (devices.length > 0) {
    await gladys.publishDiscoveredDevices(devices);
  }
}

site.onHardwareChanged = publishDevices;

/**
 * (Re)detect the micro-inverters, publish the devices and (re)start the loop.
 * A detection failure is not fatal: the micro-inverters known from a previous
 * run (persisted in /data) keep their devices until the DTU answers.
 */
async function startSite() {
  site.stop();
  if (!site.configured) {
    await gladys.setConnectionStatus(false, MESSAGES.notConfigured);
    return;
  }
  try {
    await site.detect();
  } catch (err) {
    logger.warn(`Detection failed, using the known micro-inverters: ${err.message}`);
  }
  await publishDevices();
  site.start();
}

// --- Discovery: Gladys asks for the list of devices --------------------------
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> reading the DTU');
  if (site.configured) {
    try {
      await site.detect();
    } catch (err) {
      logger.warn(`Detection failed: ${err.message}`);
    }
  }
  await publishDevices();
});

// Every feature is a read-only sensor.
gladys.onSetValue(async (device) => {
  throw new Error(`${device.external_id} has no controllable feature`);
});

// --- Manifest actions: buttons in the Configuration screen -------------------
for (const [key, handler] of Object.entries(createActions({ site, publishDevices }))) {
  gladys.onAction(key, (fields) => handler(fields));
}

// --- Configuration updated by the user ---------------------------------------
gladys.onConfigUpdated(async (newConfig) => {
  logger.info('onConfigUpdated -> new configuration received');
  site.configure(normalizeConfig(newConfig));
  await startSite();
});

// --- Connection lifecycle ----------------------------------------------------
gladys.on('connected', async () => {
  try {
    site.configure(normalizeConfig(await gladys.getConfig()));
    await startSite();
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
    await gladys
      .setConnectionStatus(false, {
        en: 'Initialization failed, check the integration logs.',
        fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
      })
      .catch(() => {});
  }
});

// While Gladys is unreachable the readings could not be published: pause the
// loop, it restarts with the next 'connected'.
gladys.on('disconnected', () => {
  site.stop();
});

// --- Graceful shutdown -------------------------------------------------------
gladys.handleShutdown(async (signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
  await site.shutdown();
});

// --- Startup -----------------------------------------------------------------
logger.info('Starting the Hoymiles (Modbus) integration...');
await site.init();

// Register widget handlers before connecting
registerWidgetHandlers(gladys);

gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
