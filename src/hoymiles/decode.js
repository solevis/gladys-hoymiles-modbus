// -----------------------------------------------------------------------------
// Register map of the Hoymiles DTU-Pro / DTU-Pro-S over Modbus TCP.
//
// Taken from the hoymiles_modbus Python library (MIT,
// https://github.com/wasilukm/hoymiles_modbus):
//   - 0x2000, 3 registers: DTU serial number (6 bytes, read as hex);
//   - from 0x1000, one block per PV input ("port") of every micro-inverter,
//     every 40 registers, 20 of them used. The list ends with the first block
//     whose serial number is all zeros.
//
// Layout of a port block, big-endian (byte offsets):
//    0  u8   data type
//    1  6B   micro-inverter serial number
//    7  u8   port number
//    8  u16  PV voltage           /10   V
//   10  u16  PV current           /100  A (/10 on MI series, serial "10...")
//   12  u16  grid voltage         /10   V
//   14  u16  grid frequency       /100  Hz
//   16  u16  PV power             /10   W
//   18  u16  today production           Wh
//   20  u32  total production           Wh
//   24  i16  temperature          /10   °C
//   26  u16  operating status
//   28  u16  alarm code
//   30  u16  alarm count
//   32  u8   link status          0 = no link between the DTU and the inverter
// -----------------------------------------------------------------------------

export const DTU_SERIAL_ADDRESS = 0x2000;
export const DTU_SERIAL_REGISTERS = 3;

export const PORT_BLOCK_START = 0x1000;
export const PORT_BLOCK_STRIDE = 40;
export const PORT_BLOCK_REGISTERS = 20;
// The DTU-Pro manages up to 99 micro-inverters: 4 ports each is plenty.
export const MAX_PORTS = 400;

export const NULL_SERIAL = '000000000000';

export function portBlockAddress(index) {
  return PORT_BLOCK_START + index * PORT_BLOCK_STRIDE;
}

export function registersToBuffer(registers) {
  const buffer = Buffer.alloc(registers.length * 2);
  registers.forEach((value, index) => buffer.writeUInt16BE(value & 0xffff, index * 2));
  return buffer;
}

/**
 * Serial numbers are BCD-like: printed as the hex digits of their bytes.
 */
export function decodeSerial(bytes) {
  return bytes.toString('hex');
}

export function decodeDtuSerial(registers) {
  if (registers.length < DTU_SERIAL_REGISTERS) {
    throw new Error('Truncated DTU serial number');
  }
  return decodeSerial(registersToBuffer(registers).subarray(0, 6));
}

// MI series micro-inverters (serial starting with "10") report the PV current
// with one decimal, the HM / HMS ones with two.
export function currentDivisor(serial) {
  return serial.startsWith('10') ? 10 : 100;
}

const round = (value, decimals) => Math.round(value * 10 ** decimals) / 10 ** decimals;

/**
 * Decode one port block.
 * @param {number[]} registers the 20 registers of the block
 */
export function decodePortBlock(registers) {
  if (registers.length < PORT_BLOCK_REGISTERS) {
    throw new Error(
      `Truncated port block: ${registers.length} registers instead of ${PORT_BLOCK_REGISTERS}`,
    );
  }
  const b = registersToBuffer(registers);
  const serial = decodeSerial(b.subarray(1, 7));
  return {
    dataType: b.readUInt8(0),
    serial,
    port: b.readUInt8(7),
    pvVoltage: round(b.readUInt16BE(8) / 10, 1),
    pvCurrent: round(b.readUInt16BE(10) / currentDivisor(serial), 2),
    gridVoltage: round(b.readUInt16BE(12) / 10, 1),
    gridFrequency: round(b.readUInt16BE(14) / 100, 2),
    pvPower: round(b.readUInt16BE(16) / 10, 1),
    todayProduction: b.readUInt16BE(18),
    totalProduction: b.readUInt32BE(20),
    temperature: round(b.readInt16BE(24) / 10, 1),
    operatingStatus: b.readUInt16BE(26),
    alarmCode: b.readUInt16BE(28),
    alarmCount: b.readUInt16BE(30),
    linked: b.readUInt8(32) !== 0,
  };
}
