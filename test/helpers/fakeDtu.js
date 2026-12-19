// -----------------------------------------------------------------------------
// In-memory Hoymiles DTU for the tests: a register image answering Modbus TCP
// Read Holding Registers frames over a fake socket. No network involved.
//
// Default installation: one HMS-800W-2T micro-inverter (two PV inputs).
// -----------------------------------------------------------------------------

import { Duplex } from 'node:stream';
import { extractFrames } from '../../src/modbus/frame.js';
import {
  DTU_SERIAL_ADDRESS,
  PORT_BLOCK_REGISTERS,
  portBlockAddress,
} from '../../src/hoymiles/decode.js';

export const DTU_SERIAL = '414312345678';
export const HMS_SERIAL = '114174512345';

/**
 * Encode a port block the way the DTU lays it out (see src/hoymiles/decode.js).
 * @returns {number[]} 20 registers
 */
export function encodePortBlock({
  serial = HMS_SERIAL,
  port = 1,
  pvVoltage = 0,
  pvCurrent = 0,
  gridVoltage = 0,
  gridFrequency = 0,
  pvPower = 0,
  todayProduction = 0,
  totalProduction = 0,
  temperature = 0,
  operatingStatus = 3,
  alarmCode = 0,
  alarmCount = 0,
  linked = true,
  dataType = 0x0c,
}) {
  const b = Buffer.alloc(PORT_BLOCK_REGISTERS * 2);
  b.writeUInt8(dataType, 0);
  Buffer.from(serial, 'hex').copy(b, 1);
  b.writeUInt8(port, 7);
  const currentDivisor = serial.startsWith('10') ? 10 : 100;
  b.writeUInt16BE(Math.round(pvVoltage * 10), 8);
  b.writeUInt16BE(Math.round(pvCurrent * currentDivisor), 10);
  b.writeUInt16BE(Math.round(gridVoltage * 10), 12);
  b.writeUInt16BE(Math.round(gridFrequency * 100), 14);
  b.writeUInt16BE(Math.round(pvPower * 10), 16);
  b.writeUInt16BE(todayProduction, 18);
  b.writeUInt32BE(totalProduction, 20);
  b.writeInt16BE(Math.round(temperature * 10), 24);
  b.writeUInt16BE(operatingStatus, 26);
  b.writeUInt16BE(alarmCode, 28);
  b.writeUInt16BE(alarmCount, 30);
  b.writeUInt8(linked ? 1 : 0, 32);
  return Array.from({ length: PORT_BLOCK_REGISTERS }, (_, i) => b.readUInt16BE(i * 2));
}

export const DEFAULT_PORTS = [
  {
    port: 1,
    pvVoltage: 34.5,
    pvCurrent: 6.1,
    gridVoltage: 231.2,
    gridFrequency: 50.01,
    pvPower: 210.5,
    todayProduction: 812,
    totalProduction: 1234567,
    temperature: 32.4,
  },
  {
    port: 2,
    pvVoltage: 33.9,
    pvCurrent: 5.84,
    gridVoltage: 231.2,
    gridFrequency: 50.01,
    pvPower: 198,
    todayProduction: 790,
    totalProduction: 1198765,
    temperature: 32.4,
  },
];

export class FakeDtu {
  /**
   * @param {object} [options]
   * @param {object[]} [options.ports] port blocks, in DTU order
   * @param {boolean} [options.wrongByteCount] answer with a wrong byte count,
   *   like some real DTUs do
   * @param {boolean} [options.mapped] false: answer the port blocks with no
   *   data, like a DTU that just restarted
   */
  constructor({ ports = DEFAULT_PORTS, wrongByteCount = false, mapped = true } = {}) {
    this.registers = new Map();
    this.wrongByteCount = wrongByteCount;
    this.mapped = mapped;
    this.online = true;
    this.connections = 0;
    this.requests = [];
    const serial = Buffer.from(DTU_SERIAL, 'hex');
    this.write(
      DTU_SERIAL_ADDRESS,
      [0, 1, 2].map((i) => serial.readUInt16BE(i * 2)),
    );
    this.setPorts(ports);
  }

  write(address, values) {
    values.forEach((value, i) => this.registers.set(address + i, value));
  }

  setPorts(ports) {
    // Clear the previous blocks, then lay the new ones out.
    for (let i = 0; i < 10; i += 1) {
      this.write(portBlockAddress(i), new Array(PORT_BLOCK_REGISTERS).fill(0));
    }
    ports.forEach((port, index) => this.write(portBlockAddress(index), encodePortBlock(port)));
  }

  answer(request) {
    const transactionId = request.transactionId;
    const unitId = request.unitId;
    const address = request.pdu.readUInt16BE(1);
    const count = request.pdu.readUInt16BE(3);
    this.requests.push({ address, count });
    const isPortBlock = address >= portBlockAddress(0) && address < DTU_SERIAL_ADDRESS;
    const values =
      isPortBlock && !this.mapped
        ? []
        : Array.from({ length: count }, (_, i) => this.registers.get(address + i) ?? 0);
    const pdu = Buffer.alloc(2 + values.length * 2);
    pdu.writeUInt8(0x03, 0);
    pdu.writeUInt8(this.wrongByteCount ? (values.length * 2 + 7) & 0xff : values.length * 2, 1);
    values.forEach((value, i) => pdu.writeUInt16BE(value, 2 + i * 2));
    const header = Buffer.alloc(7);
    header.writeUInt16BE(transactionId, 0);
    header.writeUInt16BE(0, 2);
    header.writeUInt16BE(pdu.length + 1, 4);
    header.writeUInt8(unitId, 6);
    return Buffer.concat([header, pdu]);
  }

  /** Socket factory for the ModbusTcpClient `createConnection` option. */
  get createConnection() {
    return () => new FakeSocket(this);
  }
}

class FakeSocket extends Duplex {
  constructor(dtu) {
    super();
    this.dtu = dtu;
    this.buffer = Buffer.alloc(0);
    setImmediate(() => {
      if (!dtu.online) {
        const error = new Error('connect ECONNREFUSED');
        error.code = 'ECONNREFUSED';
        this.emit('error', error);
        return;
      }
      dtu.connections += 1;
      this.emit('connect');
    });
  }

  _write(chunk, _encoding, callback) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const { frames, rest } = extractFrames(this.buffer);
    this.buffer = rest;
    for (const request of frames) {
      const response = this.dtu.answer(request);
      // Answer split in two chunks: the client must reassemble TCP segments.
      setImmediate(() => {
        this.push(response.subarray(0, 5));
        this.push(response.subarray(5));
      });
    }
    callback();
  }

  _read() {}
}
