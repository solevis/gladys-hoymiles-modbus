import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ModbusException,
  buildReadRequest,
  extractFrames,
  parseReadResponse,
} from '../src/modbus/frame.js';

const frameOf = (transactionId, pdu) => {
  const header = Buffer.alloc(7);
  header.writeUInt16BE(transactionId, 0);
  header.writeUInt16BE(0, 2);
  header.writeUInt16BE(pdu.length + 1, 4);
  header.writeUInt8(1, 6);
  return Buffer.concat([header, pdu]);
};

test('a read request is a standard Modbus TCP frame', () => {
  assert.equal(
    buildReadRequest(7, 1, 0x1000, 20).toString('hex'),
    '00070000000601' + '03' + '1000' + '0014',
  );
});

test('a read request refuses invalid addresses and counts', () => {
  assert.throws(() => buildReadRequest(1, 1, -1, 1), RangeError);
  assert.throws(() => buildReadRequest(1, 1, 0x10000, 1), RangeError);
  assert.throws(() => buildReadRequest(1, 1, 0, 0), RangeError);
  assert.throws(() => buildReadRequest(1, 1, 0, 126), RangeError);
});

test('frames are cut out of a TCP stream, split or packed together', () => {
  const a = frameOf(1, Buffer.from([0x03, 2, 0x12, 0x34]));
  const b = frameOf(2, Buffer.from([0x03, 2, 0xab, 0xcd]));
  const stream = Buffer.concat([a, b]);

  const first = extractFrames(stream.subarray(0, 10));
  assert.equal(first.frames.length, 0);
  assert.equal(first.rest.length, 10);

  const all = extractFrames(stream);
  assert.deepEqual(
    all.frames.map((frame) => frame.transactionId),
    [1, 2],
  );
  assert.equal(all.rest.length, 0);
});

test('registers are read from the data, whatever the byte count says', () => {
  // Hoymiles DTUs may send a wrong byte count: the frame length is right.
  assert.deepEqual(
    parseReadResponse(Buffer.from([0x03, 4, 0x12, 0x34, 0xab, 0xcd])),
    [0x1234, 0xabcd],
  );
  assert.deepEqual(
    parseReadResponse(Buffer.from([0x03, 0, 0x12, 0x34, 0xab, 0xcd])),
    [0x1234, 0xabcd],
  );
  assert.deepEqual(parseReadResponse(Buffer.from([0x03, 0xff, 0x12, 0x34])), [0x1234]);
  assert.deepEqual(parseReadResponse(Buffer.from([0x03, 0])), []);
});

test('an exception response throws a readable error', () => {
  assert.throws(
    () => parseReadResponse(Buffer.from([0x83, 0x02])),
    (err) =>
      err instanceof ModbusException &&
      err.exceptionCode === 2 &&
      /illegal data address/.test(err.message),
  );
  assert.throws(() => parseReadResponse(Buffer.from([0x04, 0])), /Unexpected Modbus function/);
});
