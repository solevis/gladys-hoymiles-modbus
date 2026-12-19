// -----------------------------------------------------------------------------
// Reading a Hoymiles DTU: its serial number and the blocks of every PV input
// of the micro-inverters it manages (see decode.js for the register map).
// -----------------------------------------------------------------------------

import {
  DTU_SERIAL_ADDRESS,
  DTU_SERIAL_REGISTERS,
  MAX_PORTS,
  NULL_SERIAL,
  PORT_BLOCK_REGISTERS,
  decodeDtuSerial,
  decodePortBlock,
  portBlockAddress,
} from './decode.js';

export async function readDtuSerial(client, unitId) {
  return decodeDtuSerial(
    await client.readHoldingRegisters(unitId, DTU_SERIAL_ADDRESS, DTU_SERIAL_REGISTERS),
  );
}

/**
 * Read the port blocks until the first empty one.
 * @returns {Promise<object[]>} decoded blocks, in DTU order
 */
export async function readPorts(client, unitId, { maxPorts = MAX_PORTS } = {}) {
  const ports = [];
  for (let index = 0; index < maxPorts; index += 1) {
    const registers = await client.readHoldingRegisters(
      unitId,
      portBlockAddress(index),
      PORT_BLOCK_REGISTERS,
    );
    // Right after a restart the DTU answers with no data until it has mapped
    // its micro-inverters.
    if (registers.length < PORT_BLOCK_REGISTERS) {
      if (index === 0) {
        throw new Error('The DTU has not mapped its micro-inverters yet');
      }
      break;
    }
    const block = decodePortBlock(registers);
    if (block.serial === NULL_SERIAL) {
      break;
    }
    ports.push(block);
  }
  return ports;
}

/**
 * Group the port blocks by micro-inverter, ports sorted by number.
 * @returns {Array<{ serial: string, ports: object[] }>}
 */
export function groupByInverter(ports) {
  const inverters = new Map();
  for (const port of ports) {
    if (!inverters.has(port.serial)) {
      inverters.set(port.serial, { serial: port.serial, ports: [] });
    }
    inverters.get(port.serial).ports.push(port);
  }
  for (const inverter of inverters.values()) {
    inverter.ports.sort((a, b) => a.port - b.port);
  }
  return [...inverters.values()];
}
