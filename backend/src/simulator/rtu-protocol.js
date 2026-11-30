'use strict';

// RTU framing is intentionally independent of TCP/MBAP and serial hardware.
function crc16(buffer) {
  let crc = 0xffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
  }
  return crc;
}

function frame(unit, pdu) {
  const body = Buffer.concat([Buffer.from([unit]), pdu]);
  const checksum = Buffer.alloc(2);
  checksum.writeUInt16LE(crc16(body));
  return Buffer.concat([body, checksum]);
}

function validFrame(bytes) {
  return bytes.length >= 4 && bytes.length <= 256
    && crc16(bytes.subarray(0, -2)) === bytes.readUInt16LE(bytes.length - 2);
}

function requestLength(bytes) {
  if (bytes.length < 2) return null;
  switch (bytes[1]) {
    case 1: case 2: case 3: case 4: case 5: case 6: return 8;
    case 43: return 7;
    case 15: case 16: return bytes.length >= 7 ? 9 + bytes[6] : null;
    default: return null;
  }
}

function exception(code) {
  const error = new Error('Invalid Modbus RTU request');
  error.modbusErrorCode = code;
  throw error;
}

/** Return a wire response, or null for invalid/unassigned/broadcast requests.
 * No broadcast writes: the bench simulator only acts on explicit slave IDs.
 * Route into the existing profile vector, retaining its register permissions.
 */
function respond(bytes, resolve) {
  if (!validFrame(bytes)) return null;
  const unit = bytes[0];
  if (unit < 1 || unit > 247) return null;
  const device = resolve(unit);
  if (!device) return null;
  const fc = bytes[1];
  try {
    const vector = device.createVector();
    const address = bytes.length >= 6 ? bytes.readUInt16BE(2) : 0;
    const quantity = bytes.length >= 6 ? bytes.readUInt16BE(4) : 0;
    if ([1, 2, 3, 4, 5, 6].includes(fc) && bytes.length !== 8) exception(3);
    if ([1, 2, 3, 4, 15, 16].includes(fc) && address + quantity > 65536) exception(2);
    if (fc === 43) {
      if (bytes.length !== 7 || bytes[2] !== 0x0e || ![1, 2, 3].includes(bytes[3])) exception(3);
      const objects = vector.readDeviceIdentification(bytes[3], bytes[4], unit);
      const entries = Object.entries(objects)
        .map(([id, value]) => [Number(id), Buffer.from(String(value), 'ascii')])
        .filter(([id]) => id >= bytes[4] && (bytes[3] !== 1 || id <= 2));
      const parts = [Buffer.from([43, 14, bytes[3], 1, 0, 0, entries.length])];
      for (const [id, value] of entries) parts.push(Buffer.from([id, value.length]), value);
      return frame(unit, Buffer.concat(parts));
    }
    if (fc === 3 || fc === 4) {
      if (quantity < 1 || quantity > 125) exception(3);
      const values = (fc === 3 ? vector.getMultipleHoldingRegisters : vector.getMultipleInputRegisters)(address, quantity, unit);
      const pdu = Buffer.alloc(2 + quantity * 2);
      pdu[0] = fc; pdu[1] = quantity * 2;
      values.forEach((word, index) => pdu.writeUInt16BE(word, 2 + index * 2));
      return frame(unit, pdu);
    }
    if (fc === 1 || fc === 2) {
      if (quantity < 1 || quantity > 2000) exception(3);
      const pdu = Buffer.alloc(2 + Math.ceil(quantity / 8));
      pdu[0] = fc; pdu[1] = pdu.length - 2;
      const read = fc === 1 ? vector.getCoil : vector.getDiscreteInput;
      for (let i = 0; i < quantity; i += 1) if (read(address + i, unit)) pdu[2 + (i >>> 3)] |= 1 << (i % 8);
      return frame(unit, pdu);
    }
    if (fc === 6 || fc === 5) {
      if (fc === 5) {
        if (quantity !== 0 && quantity !== 0xff00) exception(3);
        vector.setCoil(address, quantity === 0xff00, unit);
      } else vector.setRegister(address, quantity, unit);
      return Buffer.from(bytes);
    }
    if (fc === 15) {
      const byteCount = Math.ceil(quantity / 8);
      if (quantity < 1 || quantity > 1968 || bytes[6] !== byteCount || bytes.length !== 9 + byteCount) exception(3);
      for (let i = 0; i < quantity; i += 1) vector.setCoil(address + i, Boolean(bytes[7 + (i >>> 3)] & (1 << (i % 8))), unit);
      return frame(unit, bytes.subarray(1, 6));
    }
    if (fc === 16) {
      if (quantity < 1 || quantity > 123 || bytes[6] !== quantity * 2 || bytes.length !== 9 + quantity * 2) exception(3);
      const words = Array.from({ length: quantity }, (_, i) => bytes.readUInt16BE(7 + i * 2));
      vector.setRegisterArray(address, words, unit);
      return frame(unit, bytes.subarray(1, 6));
    }
    exception(1);
  } catch (error) {
    const code = error.modbusErrorCode;
    return frame(unit, Buffer.from([fc | 0x80, Number.isInteger(code) && code >= 1 && code <= 11 ? code : 4]));
  }
}

module.exports = { crc16, frame, validFrame, requestLength, respond };
