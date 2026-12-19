// -----------------------------------------------------------------------------
// The installation behind one DTU: detection, polling loop, publication.
//
// Each cycle opens a Modbus TCP connection to the DTU, reads the blocks of
// every PV input, closes the connection, then publishes the states that
// changed (publishChangedStates: the host API accepts 300 states per minute,
// sized for changes, not snapshots).
//
// The loop is driven by the integration, not by Gladys' onPoll: one cycle
// reads every micro-inverter over the same connection, which a poll per
// device could not schedule.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { ModbusTcpClient } from './modbus/client.js';
import { groupByInverter, readDtuSerial, readPorts } from './hoymiles/reader.js';
import { buildInverterDevice, inverterStates, buildSystemDevice, systemStates } from './devices.js';
import { isConfigured } from './config.js';

const logger = createLogger({ name: 'site' });

// Consecutive failed cycles before the connection is reported lost: one
// missed answer is not worth an alert.
export const FAILURES_BEFORE_LOST = 3;
// An unchanged value is re-sent every 30 minutes, so it stays recently dated.
const HEARTBEAT_MS = 30 * 60 * 1000;

const HARDWARE_FILE = 'hardware.json';
export const EMPTY_HARDWARE = { dtu: null, inverters: [] };

export const MESSAGES = {
  notConfigured: {
    en: 'Enter the address of your Hoymiles DTU to start.',
    fr: "Renseignez l'adresse de votre DTU Hoymiles pour commencer.",
  },
  unreachable: (error) => ({
    en: `The DTU does not answer: ${error}`,
    fr: `Le DTU ne répond pas : ${error}`,
  }),
};

export class HoymilesSite {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK fake)
   * @param {object} options.store persistence (src/store.js)
   * @param {Function} [options.createConnection] socket factory, for the tests
   */
  constructor({ gladys, store, createConnection }) {
    this.gladys = gladys;
    this.store = store;
    this.createConnection = createConnection;
    this.config = null;
    this.hardware = EMPTY_HARDWARE;
    this.failures = 0;
    this.publishedConnection = null;
    this.timer = null;
    this.running = false;
    this.systemDevicePublished = false;
    // Called when a micro-inverter or a PV input shows up: the devices must
    // be published again.
    this.onHardwareChanged = null;
  }

  async init() {
    this.hardware = await this.store.load(HARDWARE_FILE, EMPTY_HARDWARE);
  }

  configure(config) {
    this.config = config;
  }

  get configured() {
    return Boolean(this.config && isConfigured(this.config));
  }

  async withClient(task) {
    if (!this.configured) {
      throw new Error('No DTU address configured');
    }
    const client = new ModbusTcpClient({
      host: this.config.host,
      port: this.config.port,
      createConnection: this.createConnection,
    });
    try {
      return await task(client);
    } finally {
      client.close();
    }
  }

  /**
   * Read the DTU serial number and every micro-inverter, and remember them.
   * @returns {Promise<{ dtu: string, inverters: object[] }>}
   */
  async detect() {
    const { dtu, ports } = await this.withClient(async (client) => ({
      dtu: await readDtuSerial(client, this.config.unit_id),
      ports: await readPorts(client, this.config.unit_id),
    }));
    const inverters = groupByInverter(ports);
    await this.remember(dtu, inverters);
    logger.info(`DTU ${dtu}: ${inverters.length} micro-inverter(s), ${ports.length} PV input(s)`);
    return { dtu, inverters };
  }

  /**
   * Add the micro-inverters and PV inputs seen to the known hardware. Nothing
   * is ever forgotten: a micro-inverter missing from one reading keeps its
   * device. Returns whether something new showed up.
   */
  async remember(dtu, inverters) {
    let changed = Boolean(dtu && dtu !== this.hardware.dtu);
    const known = new Map(this.hardware.inverters.map((inv) => [inv.serial, [...inv.ports]]));
    for (const inverter of inverters) {
      const ports = known.get(inverter.serial) ?? [];
      for (const { port } of inverter.ports) {
        if (!ports.includes(port)) {
          ports.push(port);
          changed = true;
        }
      }
      known.set(
        inverter.serial,
        ports.sort((a, b) => a - b),
      );
    }
    if (changed) {
      this.hardware = {
        dtu: dtu ?? this.hardware.dtu,
        inverters: [...known].map(([serial, ports]) => ({ serial, ports })),
      };
      await this.store.save(HARDWARE_FILE, this.hardware);
    }
    return changed;
  }

  devices() {
    const devices = this.hardware.inverters.map((inverter) =>
      buildInverterDevice(this.gladys, inverter),
    );
    // Add system device if there are inverters
    if (this.hardware.inverters.length > 0) {
      devices.push(buildSystemDevice(this.gladys));
    }
    return devices;
  }

  statesOf(inverters) {
    return inverters.flatMap((inverter) => {
      const known = this.hardware.inverters.find((inv) => inv.serial === inverter.serial);
      return inverterStates(this.gladys, inverter, { panels: (known?.ports.length ?? 0) > 1 });
    });
  }

  systemStatesOf(inverters) {
    return systemStates(this.gladys, inverters, this.config?.nominal_power);
  }

  async setConnection(connected, message) {
    const key = JSON.stringify([connected, message]);
    if (key === this.publishedConnection) {
      return;
    }
    await this.gladys.setConnectionStatus(connected, message);
    this.publishedConnection = key;
  }

  /**
   * One cycle: read, publish, report the connection.
   * @returns {Promise<{ ok: boolean, inverters?: object[], error?: Error }>}
   */
  async pollOnce() {
    let inverters;
    try {
      const ports = await this.withClient((client) => readPorts(client, this.config.unit_id));
      inverters = groupByInverter(ports);
    } catch (error) {
      this.failures += 1;
      logger.warn(`Reading the DTU failed (${this.failures} in a row): ${error.message}`);
      if (this.failures >= FAILURES_BEFORE_LOST) {
        await this.setConnection(false, MESSAGES.unreachable(error.message)).catch(() => {});
      }
      return { ok: false, error };
    }
    this.failures = 0;
    if (await this.remember(null, inverters)) {
      await this.onHardwareChanged?.();
    }
    await this.gladys.publishChangedStates(this.statesOf(inverters), { heartbeat: HEARTBEAT_MS });
    // Publish system aggregated states
    await this.gladys.publishChangedStates(this.systemStatesOf(inverters), {
      heartbeat: HEARTBEAT_MS,
    });
    await this.setConnection(true);
    return { ok: true, inverters };
  }

  start() {
    this.stop();
    this.running = true;
    const loop = async () => {
      try {
        await this.pollOnce();
      } catch (err) {
        logger.error('Polling cycle failed', err);
      }
      if (this.running) {
        this.timer = setTimeout(loop, this.config.poll_interval * 1000);
      }
    };
    this.timer = setTimeout(loop, 0);
  }

  stop() {
    this.running = false;
    clearTimeout(this.timer);
    this.timer = null;
  }

  async shutdown() {
    this.stop();
  }
}
