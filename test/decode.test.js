import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  currentDivisor,
  decodeDtuSerial,
  decodePortBlock,
  portBlockAddress,
} from '../src/hoymiles/decode.js';
import { groupByInverter } from '../src/hoymiles/reader.js';
import { HMS_SERIAL, encodePortBlock } from './helpers/fakeDtu.js';

test('port blocks follow each other every 40 registers from 0x1000', () => {
  assert.equal(portBlockAddress(0), 0x1000);
  assert.equal(portBlockAddress(1), 0x1028);
  assert.equal(portBlockAddress(2), 0x1050);
});

test('a port block is decoded with its scale factors', () => {
  const block = decodePortBlock(
    encodePortBlock({
      port: 2,
      pvVoltage: 34.5,
      pvCurrent: 6.12,
      gridVoltage: 231.2,
      gridFrequency: 50.01,
      pvPower: 210.5,
      todayProduction: 812,
      totalProduction: 1234567,
      temperature: 32.4,
      alarmCode: 5,
      alarmCount: 2,
    }),
  );
  assert.deepEqual(block, {
    dataType: 0x0c,
    serial: HMS_SERIAL,
    port: 2,
    pvVoltage: 34.5,
    pvCurrent: 6.12,
    gridVoltage: 231.2,
    gridFrequency: 50.01,
    pvPower: 210.5,
    todayProduction: 812,
    totalProduction: 1234567,
    temperature: 32.4,
    operatingStatus: 3,
    alarmCode: 5,
    alarmCount: 2,
    linked: true,
  });
});

test('negative temperatures and a missing link are decoded', () => {
  const block = decodePortBlock(encodePortBlock({ temperature: -7.5, linked: false }));
  assert.equal(block.temperature, -7.5);
  assert.equal(block.linked, false);
});

test('MI series micro-inverters report the current with one decimal', () => {
  assert.equal(currentDivisor('104012345678'), 10);
  assert.equal(currentDivisor(HMS_SERIAL), 100);
  const block = decodePortBlock(encodePortBlock({ serial: '104012345678', pvCurrent: 6.1 }));
  assert.equal(block.pvCurrent, 6.1);
});

test('a truncated block is refused', () => {
  assert.throws(() => decodePortBlock([1, 2, 3]), /Truncated port block/);
});

test('the DTU serial number is printed as hex', () => {
  assert.equal(decodeDtuSerial([0x4143, 0x1234, 0x5678]), '414312345678');
});

test('ports are grouped by micro-inverter, sorted by number', () => {
  const ports = [
    { serial: 'a', port: 2 },
    { serial: 'b', port: 1 },
    { serial: 'a', port: 1 },
  ];
  assert.deepEqual(groupByInverter(ports), [
    {
      serial: 'a',
      ports: [
        { serial: 'a', port: 1 },
        { serial: 'a', port: 2 },
      ],
    },
    { serial: 'b', ports: [{ serial: 'b', port: 1 }] },
  ]);
});
