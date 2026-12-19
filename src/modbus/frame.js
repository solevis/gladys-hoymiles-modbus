// -----------------------------------------------------------------------------
// Modbus TCP framing (MBAP header + PDU), read-only: the integration only
// needs 0x03 Read Holding Registers, the DTU exposes everything there.
//
// Pure functions on Buffers, no socket: the client (client.js) owns the
// connection, and the tests exercise the framing without any network.
// -----------------------------------------------------------------------------

export const READ_HOLDING_REGISTERS = 0x03;

// Modbus cap: 125 registers per read.
export const MAX_READ_REGISTERS = 125;

const MBAP_LENGTH = 7;

// Standard exception codes, for readable error messages.
const EXCEPTIONS = {
  1: 'illegal function',
  2: 'illegal data address',
  3: 'illegal data value',
  4: 'server device failure',
  5: 'acknowledge',
  6: 'server device busy',
  10: 'gateway path unavailable',
  11: 'gateway target device failed to respond',
};

export class ModbusException extends Error {
  constructor(functionCode, exceptionCode) {
    const reason = EXCEPTIONS[exceptionCode] ?? 'unknown exception';
    super(
      `Modbus exception ${exceptionCode} (${reason}) on function 0x${functionCode.toString(16)}`,
    );
    this.name = 'ModbusException';
    this.functionCode = functionCode;
    this.exceptionCode = exceptionCode;
  }
}

/**
 * Build a Read Holding Registers request.
 */
export function buildReadRequest(transactionId, unitId, address, count) {
  if (!Number.isInteger(address) || address < 0 || address > 0xffff) {
    throw new RangeError(`Invalid register address ${address}`);
  }
  if (!Number.isInteger(count) || count < 1 || count > MAX_READ_REGISTERS) {
    throw new RangeError(`Invalid register count ${count}`);
  }
  const frame = Buffer.alloc(MBAP_LENGTH + 5);
  frame.writeUInt16BE(transactionId & 0xffff, 0);
  frame.writeUInt16BE(0, 2); // protocol id: Modbus
  frame.writeUInt16BE(6, 4); // unit id + PDU
  frame.writeUInt8(unitId & 0xff, 6);
  frame.writeUInt8(READ_HOLDING_REGISTERS, 7);
  frame.writeUInt16BE(address, 8);
  frame.writeUInt16BE(count, 10);
  return frame;
}

/**
 * Cut the complete frames out of a receive buffer (TCP is a stream: a frame
 * can arrive split, or several in one chunk). Frames are delimited by the
 * MBAP length, never by the byte count of the PDU (see parseReadResponse).
 * @returns {{ frames: Array<{ transactionId, unitId, pdu }>, rest: Buffer }}
 */
export function extractFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (buffer.length - offset >= MBAP_LENGTH) {
    const length = buffer.readUInt16BE(offset + 4);
    const total = 6 + length;
    if (buffer.length - offset < total) {
      break;
    }
    frames.push({
      transactionId: buffer.readUInt16BE(offset),
      unitId: buffer.readUInt8(offset + 6),
      pdu: buffer.subarray(offset + MBAP_LENGTH, offset + total),
    });
    offset += total;
  }
  return { frames, rest: buffer.subarray(offset) };
}

/**
 * Decode the PDU of a Read Holding Registers response.
 *
 * Hoymiles DTUs are known to send a wrong byte count in this PDU (the
 * hoymiles_modbus Python library patches pymodbus for it). The MBAP length
 * delimiting the frame is right, so the registers are read from the actual
 * data and the byte count field is ignored.
 *
 * Throws a ModbusException on an exception response.
 * @returns {number[]}
 */
export function parseReadResponse(pdu) {
  const functionCode = pdu.readUInt8(0);
  if (functionCode === (READ_HOLDING_REGISTERS | 0x80)) {
    throw new ModbusException(READ_HOLDING_REGISTERS, pdu.readUInt8(1));
  }
  if (functionCode !== READ_HOLDING_REGISTERS) {
    throw new Error(`Unexpected Modbus function 0x${functionCode.toString(16)} in response`);
  }
  if (pdu.length < 2) {
    throw new Error('Truncated Modbus read response');
  }
  const data = pdu.subarray(2);
  const registers = [];
  for (let i = 0; i + 1 < data.length; i += 2) {
    registers.push(data.readUInt16BE(i));
  }
  return registers;
}
