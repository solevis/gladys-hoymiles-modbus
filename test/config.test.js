import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, isConfigured, normalizeConfig } from '../src/config.js';

test('an empty configuration gets the defaults and is not configured', () => {
  const config = normalizeConfig();
  assert.deepEqual(config, DEFAULT_CONFIG);
  assert.equal(isConfigured(config), false);
});

test('form values are normalized', () => {
  assert.deepEqual(
    normalizeConfig({ host: ' 192.168.0.136 ', port: '1502', unit_id: '2', poll_interval: '30' }),
    { host: '192.168.0.136', port: 1502, unit_id: 2, poll_interval: 30, nominal_power: null },
  );
});

test('out of range values fall back or are clamped', () => {
  const config = normalizeConfig({ port: 70000, unit_id: -1, poll_interval: 1 });
  assert.equal(config.port, DEFAULT_CONFIG.port);
  assert.equal(config.unit_id, DEFAULT_CONFIG.unit_id);
  assert.equal(config.poll_interval, 10);
  assert.equal(normalizeConfig({ poll_interval: 99999 }).poll_interval, 600);
  assert.equal(normalizeConfig({ poll_interval: '' }).poll_interval, 60);
});
