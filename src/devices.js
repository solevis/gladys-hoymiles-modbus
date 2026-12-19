// -----------------------------------------------------------------------------
// Gladys devices: one per micro-inverter managed by the DTU, plus one system
// device that aggregates all inverters.
//
// Features of a micro-inverter:
//   - production power (sum of its PV inputs), today and total production,
//     grid voltage, temperature;
//   - per PV input ("panel"): power, voltage and current.
//
// Features of the system device:
//   - total power (sum of all inverters' power);
//   - total daily yield (sum of all inverters' today production);
//   - efficiency (total power / nominal power * 100).
//
// External ids are forever: they are built from the micro-inverter serial
// number and the PV input number, never from a label or the configuration.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as C,
  DEVICE_FEATURE_TYPES as T,
  DEVICE_FEATURE_UNITS as U,
} from '@gladysassistant/integration-sdk';

export const INVERTER_TYPE = 'inverter';
export const SYSTEM_TYPE = 'system';

export const FEATURES = {
  POWER: 'power',
  TODAY: 'today-production',
  TOTAL: 'total-production',
  GRID_VOLTAGE: 'grid-voltage',
  TEMPERATURE: 'temperature',
};

export const SYSTEM_FEATURES = {
  TOTAL_POWER: 'total-power',
  TOTAL_DAILY_YIELD: 'total-daily-yield',
  EFFICIENCY: 'efficiency',
};

export const portFeature = (port, key) => `pv${port}-${key}`;

export function inverterIds(gladys, serial) {
  return gladys.externalIds(INVERTER_TYPE, serial);
}

export function systemIds(gladys) {
  return gladys.externalIds(SYSTEM_TYPE, 'hoymiles-system');
}

/**
 * @param {object} gladys GladysIntegration
 * @param {{ serial: string, ports: number[] }} inverter as kept in the hardware
 */
export function buildInverterDevice(gladys, inverter) {
  const ids = inverterIds(gladys, inverter.serial);
  const feature = (key, name, category, type, extra) => ({
    name,
    external_id: ids.feature(key),
    category,
    type,
    read_only: true,
    has_feedback: false,
    keep_history: true,
    ...extra,
  });
  const panels = inverter.ports.length > 1;
  return {
    name: `Hoymiles ${inverter.serial}`,
    external_id: ids.device,
    params: [{ name: 'serial', value: inverter.serial }],
    features: [
      feature(
        FEATURES.POWER,
        'Solar production',
        C.ENERGY_PRODUCTION_SENSOR,
        T.ENERGY_PRODUCTION_SENSOR.POWER,
        { unit: U.WATT, min: 0, max: 5000 },
      ),
      feature(FEATURES.TODAY, 'Production today', C.ENERGY_SENSOR, T.ENERGY_SENSOR.ENERGY, {
        unit: U.KILOWATT_HOUR,
        min: 0,
        max: 100,
      }),
      feature(
        FEATURES.TOTAL,
        'Total production',
        C.ENERGY_PRODUCTION_SENSOR,
        T.ENERGY_PRODUCTION_SENSOR.INDEX,
        { unit: U.KILOWATT_HOUR, min: 0, max: 10000000 },
      ),
      feature(FEATURES.GRID_VOLTAGE, 'Grid voltage', C.ENERGY_SENSOR, T.ENERGY_SENSOR.VOLTAGE, {
        unit: U.VOLT,
        min: 0,
        max: 300,
      }),
      feature(FEATURES.TEMPERATURE, 'Temperature', C.DEVICE_TEMPERATURE_SENSOR, T.SENSOR.DECIMAL, {
        unit: U.CELSIUS,
        min: -40,
        max: 120,
      }),
      // A single-input micro-inverter has nothing more to show per panel.
      ...(panels
        ? inverter.ports.flatMap((port) => [
            feature(
              portFeature(port, 'power'),
              `PV${port} power`,
              C.ENERGY_PRODUCTION_SENSOR,
              T.ENERGY_PRODUCTION_SENSOR.POWER,
              { unit: U.WATT, min: 0, max: 1000 },
            ),
            feature(
              portFeature(port, 'voltage'),
              `PV${port} voltage`,
              C.ENERGY_SENSOR,
              T.ENERGY_SENSOR.VOLTAGE,
              { unit: U.VOLT, min: 0, max: 100 },
            ),
            feature(
              portFeature(port, 'current'),
              `PV${port} current`,
              C.ENERGY_SENSOR,
              T.ENERGY_SENSOR.CURRENT,
              { unit: U.AMPERE, min: 0, max: 30 },
            ),
          ])
        : []),
    ],
  };
}

/**
 * Build the system device that aggregates all micro-inverters.
 * @param {object} gladys GladysIntegration
 */
export function buildSystemDevice(gladys) {
  const ids = systemIds(gladys);
  const feature = (key, name, category, type, extra) => ({
    name,
    external_id: ids.feature(key),
    category,
    type,
    read_only: true,
    has_feedback: false,
    keep_history: true,
    ...extra,
  });
  return {
    name: 'Hoymiles System',
    external_id: ids.device,
    params: [{ name: 'type', value: 'aggregate' }],
    features: [
      feature(
        SYSTEM_FEATURES.TOTAL_POWER,
        'Total Power',
        C.ENERGY_PRODUCTION_SENSOR,
        T.ENERGY_PRODUCTION_SENSOR.POWER,
        { unit: U.WATT, min: 0, max: 50000 },
      ),
      feature(
        SYSTEM_FEATURES.TOTAL_DAILY_YIELD,
        'Total Daily Yield',
        C.ENERGY_SENSOR,
        T.ENERGY_SENSOR.ENERGY,
        { unit: U.KILOWATT_HOUR, min: 0, max: 500 },
      ),
      feature(SYSTEM_FEATURES.EFFICIENCY, 'Efficiency', C.ENERGY_SENSOR, T.SENSOR.DECIMAL, {
        unit: U.PERCENT,
        min: 0,
        max: 100,
      }),
    ],
  };
}

const state = (externalId, value) =>
  Number.isFinite(value) ? [{ device_feature_external_id: externalId, state: value }] : [];

const sum = (values) => values.reduce((total, value) => total + value, 0);
const round = (value, decimals) => Math.round(value * 10 ** decimals) / 10 ** decimals;

/**
 * States of one micro-inverter from its port blocks.
 *
 * A port without link (`linked: false`) carries the last values the DTU
 * received, frozen: at night, or when the micro-inverter is unreachable. Its
 * power is then 0 and its other values are not published, so the history
 * does not repeat stale readings.
 *
 * The production counters add up every port, linked or not: a frozen counter
 * is still right (nothing was produced since), and leaving a port out would
 * make the total index go down. They are published only while at least one
 * port is linked: at night, yesterday's "today" value would linger otherwise.
 *
 * @param {object} gladys GladysIntegration
 * @param {{ serial: string, ports: object[] }} inverter grouped port blocks
 * @param {{ panels: boolean }} options whether per-port features exist
 */
export function inverterStates(gladys, inverter, { panels }) {
  const ids = inverterIds(gladys, inverter.serial);
  const linked = inverter.ports.filter((port) => port.linked);
  const states = [
    ...state(ids.feature(FEATURES.POWER), round(sum(linked.map((port) => port.pvPower)), 1)),
  ];
  if (linked.length > 0) {
    const first = linked[0];
    states.push(
      ...state(
        ids.feature(FEATURES.TODAY),
        sum(inverter.ports.map((port) => port.todayProduction)) / 1000,
      ),
      ...state(
        ids.feature(FEATURES.TOTAL),
        sum(inverter.ports.map((port) => port.totalProduction)) / 1000,
      ),
      ...state(ids.feature(FEATURES.GRID_VOLTAGE), first.gridVoltage),
      ...state(ids.feature(FEATURES.TEMPERATURE), first.temperature),
    );
  }
  if (panels) {
    for (const port of inverter.ports) {
      states.push(
        ...state(ids.feature(portFeature(port.port, 'power')), port.linked ? port.pvPower : 0),
      );
      if (port.linked) {
        states.push(
          ...state(ids.feature(portFeature(port.port, 'voltage')), port.pvVoltage),
          ...state(ids.feature(portFeature(port.port, 'current')), port.pvCurrent),
        );
      }
    }
  }
  return states;
}

/**
 * Aggregate states for the system device from all inverters.
 *
 * @param {object} gladys GladysIntegration
 * @param {object[]} inverters array of grouped port blocks
 * @param {number} [nominalPower] total nominal power in watts for efficiency calculation
 */
export function systemStates(gladys, inverters, nominalPower = null) {
  const ids = systemIds(gladys);
  const states = [];

  // Calculate aggregates
  let totalPower = 0;
  let totalDailyYield = 0;
  let inverterCount = 0;

  for (const inverter of inverters) {
    const linked = inverter.ports.filter((port) => port.linked);

    // Sum power from all linked ports
    totalPower += sum(linked.map((port) => port.pvPower));

    // Sum daily yield from all ports (linked or not, counters are still valid)
    totalDailyYield += sum(inverter.ports.map((port) => port.todayProduction));

    inverterCount += 1;
  }

  // Round values
  totalPower = round(totalPower, 1);
  totalDailyYield = round(totalDailyYield / 1000, 2); // Convert from Wh to kWh

  // Add states
  states.push(
    ...state(ids.feature(SYSTEM_FEATURES.TOTAL_POWER), totalPower),
    ...state(ids.feature(SYSTEM_FEATURES.TOTAL_DAILY_YIELD), totalDailyYield),
  );

  // Calculate efficiency if nominal power is provided
  if (nominalPower && nominalPower > 0) {
    const efficiency = round((totalPower / nominalPower) * 100, 1);
    states.push(...state(ids.feature(SYSTEM_FEATURES.EFFICIENCY), efficiency));
  } else if (inverterCount > 0) {
    // Fallback: assume 600W per inverter (typical Hoymiles micro-inverter)
    const estimatedNominal = inverterCount * 600;
    const efficiency = round((totalPower / estimatedNominal) * 100, 1);
    states.push(...state(ids.feature(SYSTEM_FEATURES.EFFICIENCY), efficiency));
  }

  return states;
}
