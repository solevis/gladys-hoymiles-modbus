// -----------------------------------------------------------------------------
// Integration configuration.
//
// Filled in by the user in Gladys from the `config_schema` of the manifest;
// fetched with `gladys.getConfig()` and hot-reloaded through
// `gladys.onConfigUpdated()`. This module provides the defaults and
// normalizes the received object, so the rest of the code never deals with
// strings coming from a form or with `undefined`.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest (test/manifest.test.js checks it).
export const DEFAULT_CONFIG = {
  host: '',
  port: 502,
  unit_id: 1,
  // Seconds between two reads of the DTU. The DTU does not receive the
  // micro-inverter data continuously: reading it more often rarely helps.
  poll_interval: 60,
  // Total nominal power of the system in watts, for efficiency calculation.
  // Optional: if not set, efficiency is estimated based on inverter count.
  nominal_power: null,
};

export const POLL_INTERVAL_BOUNDS = { min: 10, max: 600 };

function toNumber(value, fallback) {
  const number = Number(value);
  return value === '' || value === null || value === undefined || !Number.isFinite(number)
    ? fallback
    : number;
}

function toNullableNumber(value, fallback) {
  if (value === '' || value === null || value === undefined) {
    return fallback;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function toInteger(value, fallback, min, max) {
  const number = Math.round(toNumber(value, fallback));
  return number >= min && number <= max ? number : fallback;
}

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const pollInterval = toNumber(raw.poll_interval, DEFAULT_CONFIG.poll_interval);
  return {
    host: String(raw.host ?? DEFAULT_CONFIG.host).trim(),
    port: toInteger(raw.port, DEFAULT_CONFIG.port, 1, 65535),
    unit_id: toInteger(raw.unit_id, DEFAULT_CONFIG.unit_id, 0, 255),
    poll_interval: Math.min(
      POLL_INTERVAL_BOUNDS.max,
      Math.max(POLL_INTERVAL_BOUNDS.min, pollInterval),
    ),
    nominal_power: toNullableNumber(raw.nominal_power, DEFAULT_CONFIG.nominal_power),
  };
}

export function isConfigured(config) {
  return config.host.length > 0;
}
