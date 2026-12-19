import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { FAILURES_BEFORE_LOST, HoymilesSite } from '../src/site.js';
import { createMemoryStore } from '../src/store.js';
import { normalizeConfig } from '../src/config.js';
import { createActions } from '../src/actions.js';
import { DEFAULT_PORTS, DTU_SERIAL, FakeDtu, HMS_SERIAL } from './helpers/fakeDtu.js';

async function createTestSite({ dtu = new FakeDtu(), store = createMemoryStore() } = {}) {
  const gladys = createFakeGladys();
  const site = new HoymilesSite({ gladys, store, createConnection: dtu.createConnection });
  await site.init();
  site.configure(normalizeConfig({ host: '192.168.1.50' }));
  await gladys.connect();
  return { gladys, site, dtu, store };
}

async function detectAndPublish(site, gladys) {
  const result = await site.detect();
  await gladys.publishDiscoveredDevices(site.devices());
  return result;
}

const feature = (key) => `inverter:${HMS_SERIAL}:${key}`;
const lastState = (gladys, key) =>
  gladys.fake.states.filter((s) => s.device_feature_external_id.endsWith(feature(key))).at(-1)
    ?.state;
const statesOf = (gladys, key) =>
  gladys.fake.states.filter((s) => s.device_feature_external_id.endsWith(feature(key)));

test('detection finds the DTU and one device per micro-inverter, accepted by Gladys', async () => {
  const { site, gladys, store } = await createTestSite();
  const result = await detectAndPublish(site, gladys);
  assert.equal(result.dtu, DTU_SERIAL);
  assert.equal(result.inverters.length, 1);

  // 1 inverter device + 1 system device = 2 devices
  assert.equal(gladys.fake.discoveredDevices.length, 2);

  // Check inverter device (first one)
  const [inverterDevice, systemDevice] = gladys.fake.discoveredDevices;
  assert.match(inverterDevice.external_id, new RegExp(`^ext:[^:]+:inverter:${HMS_SERIAL}$`));
  assert.deepEqual(
    inverterDevice.features.map((f) => f.external_id.split(':').at(-1)),
    [
      'power',
      'today-production',
      'total-production',
      'grid-voltage',
      'temperature',
      'pv1-power',
      'pv1-voltage',
      'pv1-current',
      'pv2-power',
      'pv2-voltage',
      'pv2-current',
    ],
  );

  // Check system device
  assert.match(systemDevice.external_id, /^ext:[^:]+:system:hoymiles-system$/);
  assert.deepEqual(
    systemDevice.features.map((f) => f.external_id.split(':').at(-1)),
    ['total-power', 'total-daily-yield', 'efficiency'],
  );

  assert.deepEqual(store.files['hardware.json'], {
    dtu: DTU_SERIAL,
    inverters: [{ serial: HMS_SERIAL, ports: [1, 2] }],
  });
});

test('a single-input micro-inverter has no per-panel features', async () => {
  const dtu = new FakeDtu({ ports: [DEFAULT_PORTS[0]] });
  const { site, gladys } = await createTestSite({ dtu });
  await detectAndPublish(site, gladys);
  const [device] = gladys.fake.discoveredDevices;
  assert.equal(device.features.length, 5);
  assert.ok(device.features.every((f) => !f.external_id.includes(':pv')));
});

test('a cycle publishes the readings, then only what changed', async () => {
  const { site, gladys, dtu } = await createTestSite();
  await detectAndPublish(site, gladys);

  const cycle = await site.pollOnce();
  assert.equal(cycle.ok, true);
  assert.equal(lastState(gladys, 'power'), 408.5);
  assert.equal(lastState(gladys, 'today-production'), 1.602);
  assert.equal(lastState(gladys, 'total-production'), 2433.332);
  assert.equal(lastState(gladys, 'grid-voltage'), 231.2);
  assert.equal(lastState(gladys, 'temperature'), 32.4);
  assert.equal(lastState(gladys, 'pv1-power'), 210.5);
  assert.equal(lastState(gladys, 'pv2-voltage'), 33.9);
  assert.equal(lastState(gladys, 'pv2-current'), 5.84);
  assert.equal(gladys.fake.connectionStatus.connected, true);

  const count = gladys.fake.states.length;
  await site.pollOnce();
  assert.equal(gladys.fake.states.length, count, 'nothing changed, nothing sent');

  // One connection per cycle, closed afterwards.
  assert.equal(dtu.connections, 3);
});

test('stale readings without link are not published, the power drops to 0', async () => {
  const { site, gladys, dtu } = await createTestSite();
  await detectAndPublish(site, gladys);
  await site.pollOnce();

  dtu.setPorts(DEFAULT_PORTS.map((port) => ({ ...port, linked: false })));
  await site.pollOnce();
  assert.equal(lastState(gladys, 'power'), 0);
  assert.equal(lastState(gladys, 'pv1-power'), 0);
  assert.equal(statesOf(gladys, 'total-production').length, 1, 'total not repeated');
  assert.equal(statesOf(gladys, 'temperature').length, 1, 'temperature not repeated');
});

test('the production counters add up every input, even one without link', async () => {
  const { site, gladys, dtu } = await createTestSite();
  await detectAndPublish(site, gladys);
  dtu.setPorts([DEFAULT_PORTS[0], { ...DEFAULT_PORTS[1], linked: false }]);
  await site.pollOnce();
  assert.equal(lastState(gladys, 'power'), 210.5);
  assert.equal(lastState(gladys, 'total-production'), 2433.332, 'the index never goes down');
});

test('a DTU sending a wrong byte count is read normally', async () => {
  const { site, gladys } = await createTestSite({ dtu: new FakeDtu({ wrongByteCount: true }) });
  await detectAndPublish(site, gladys);
  await site.pollOnce();
  assert.equal(lastState(gladys, 'power'), 408.5);
});

test('a DTU that has not mapped its micro-inverters yet is reported', async () => {
  const { site } = await createTestSite({ dtu: new FakeDtu({ mapped: false }) });
  await assert.rejects(site.detect(), /not mapped its micro-inverters yet/);
});

test('the connection is reported lost after several failed cycles, then back', async () => {
  const { site, gladys, dtu } = await createTestSite();
  await detectAndPublish(site, gladys);
  await site.pollOnce();

  dtu.online = false;
  for (let i = 1; i < FAILURES_BEFORE_LOST; i += 1) {
    assert.equal((await site.pollOnce()).ok, false);
    assert.equal(gladys.fake.connectionStatus.connected, true, 'one failure is not an alert');
  }
  await site.pollOnce();
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.fr, /Le DTU ne répond pas/);

  dtu.online = true;
  await site.pollOnce();
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('a micro-inverter appearing on the DTU is published again', async () => {
  const dtu = new FakeDtu({ ports: [DEFAULT_PORTS[0]] });
  const { site, gladys, store } = await createTestSite({ dtu });
  await detectAndPublish(site, gladys);
  let changes = 0;
  site.onHardwareChanged = async () => {
    changes += 1;
  };

  await site.pollOnce();
  assert.equal(changes, 0);
  dtu.setPorts(DEFAULT_PORTS);
  await site.pollOnce();
  assert.equal(changes, 1);
  assert.deepEqual(store.files['hardware.json'].inverters, [{ serial: HMS_SERIAL, ports: [1, 2] }]);
});

test('the known micro-inverters survive a restart while the DTU is unreachable', async () => {
  const store = createMemoryStore({
    'hardware.json': { dtu: DTU_SERIAL, inverters: [{ serial: HMS_SERIAL, ports: [1, 2] }] },
  });
  const dtu = new FakeDtu();
  dtu.online = false;
  const { site } = await createTestSite({ dtu, store });
  await assert.rejects(site.detect(), /ECONNREFUSED/);
  // 1 inverter + 1 system = 2 devices
  assert.equal(site.devices().length, 2);
});

test('the test action reads the DTU and publishes the devices', async () => {
  const { site, gladys } = await createTestSite();
  const actions = createActions({
    site,
    publishDevices: () => gladys.publishDiscoveredDevices(site.devices()),
  });
  const message = await actions.test_connection();
  assert.equal(
    message.fr,
    `DTU ${DTU_SERIAL} : 1 micro-onduleur(s), 2 entrée(s) PV, 409 W actuellement.`,
  );
  // 1 inverter + 1 system = 2 devices
  assert.equal(gladys.fake.discoveredDevices.length, 2);
});

test('the test action asks for the address first', async () => {
  const gladys = createFakeGladys();
  const site = new HoymilesSite({ gladys, store: createMemoryStore() });
  site.configure(normalizeConfig({}));
  const actions = createActions({ site, publishDevices: async () => {} });
  await assert.rejects(actions.test_connection(), /address of the DTU first/);
});

test('system device publishes aggregated total power and daily yield', async () => {
  const { site, gladys } = await createTestSite();
  await detectAndPublish(site, gladys);

  // First poll to get baseline data
  await site.pollOnce();

  // Check system states - look for states with system external IDs
  const systemPowerState = gladys.fake.states.find((s) =>
    s.device_feature_external_id.includes('system:hoymiles-system:total-power'),
  );
  const systemDailyYieldState = gladys.fake.states.find((s) =>
    s.device_feature_external_id.includes('system:hoymiles-system:total-daily-yield'),
  );
  const systemEfficiencyState = gladys.fake.states.find((s) =>
    s.device_feature_external_id.includes('system:hoymiles-system:efficiency'),
  );

  assert.ok(systemPowerState, 'System total-power state should be published');
  assert.ok(systemDailyYieldState, 'System total-daily-yield state should be published');
  assert.ok(systemEfficiencyState, 'System efficiency state should be published');

  // Verify values (from fakeDtu: port1=210.5W + port2=198W = 408.5W total power
  // todayProduction: port1=812Wh + port2=790Wh = 1602Wh = 1.602 kWh, rounded to 1.6)
  assert.equal(systemPowerState.state, 408.5);
  assert.equal(systemDailyYieldState.state, 1.6);
  // Efficiency should be calculated based on 600W * 1 inverter = 600W nominal
  // (408.5 / 600) * 100 = 68.083..., rounded to 68.1
  assert.equal(systemEfficiencyState.state, 68.1);
});
