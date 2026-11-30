'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { crc16, frame, validFrame, requestLength, respond } = require('../src/simulator/rtu-protocol');

test('RTU CRC uses the standard Modbus polynomial and little-endian wire order', () => {
  assert.equal(crc16(Buffer.from('123456789')), 0x4b37);
  assert.equal(frame(1, Buffer.from([3, 0, 0, 0, 10])).toString('hex'), '01030000000ac5cd');
});

test('RTU routes only selected IDs and emits correctly encoded register words', () => {
  const device = { createVector: () => ({
    getMultipleHoldingRegisters: (address, count, unit) => {
      assert.equal(address, 100);
      assert.equal(unit, 7);
      return Array(count).fill(0x1234);
    },
  }) };
  const resolve = unit => unit === 7 ? device : null;
  const request = frame(7, Buffer.from([3, 0, 100, 0, 2]));
  assert.equal(requestLength(request), 8);
  const result = respond(request, resolve);
  assert.equal(validFrame(result), true);
  assert.deepEqual([...result.subarray(0, -2)], [7, 3, 4, 0x12, 0x34, 0x12, 0x34]);
  assert.equal(respond(frame(8, request.subarray(1, -2)), resolve), null);
  assert.equal(respond(frame(0, request.subarray(1, -2)), resolve), null);
  request[7] ^= 1;
  assert.equal(respond(request, resolve), null);
});

test('RTU enforces 125-word read maximum, address bounds and profile exceptions', () => {
  const device = { createVector: () => ({
    getMultipleInputRegisters: () => { throw Object.assign(new Error('unmapped'), { modbusErrorCode: 2 }); },
  }) };
  const resolve = () => device;
  assert.equal(respond(frame(1, Buffer.from([4, 0, 0, 0, 126])), resolve)[2], 3);
  assert.equal(respond(frame(1, Buffer.from([4, 255, 255, 0, 2])), resolve)[2], 2);
  assert.equal(respond(frame(1, Buffer.from([4, 0, 0, 0, 1])), resolve)[2], 2);
  assert.equal(respond(frame(1, Buffer.from([99, 0])), resolve)[2], 1);
});

test('RTU write multiple registers validates payload and echoes address and quantity', () => {
  let written;
  const device = { createVector: () => ({ setRegisterArray: (...args) => { written = args; } }) };
  const payload = Buffer.from([16, 0, 10, 0, 2, 4, 0, 11, 0, 22]);
  const request = frame(3, payload);
  assert.equal(requestLength(request), request.length);
  assert.deepEqual(respond(request, () => device), frame(3, payload.subarray(0, 5)));
  assert.deepEqual(written, [10, [11, 22], 3]);
  assert.equal(respond(frame(3, Buffer.from([16, 0, 10, 0, 2, 2, 0, 11])), () => device)[2], 3);
});

test('RTU write multiple coils validates bit payload and echoes address and quantity', () => {
  const writes = [];
  const device = { createVector: () => ({ setCoil: (...args) => writes.push(args) }) };
  const payload = Buffer.from([15, 0, 10, 0, 10, 2, 0b10101010, 0b00000010]);
  const request = frame(9, payload);
  assert.equal(requestLength(request), request.length);
  assert.deepEqual(respond(request, () => device), frame(9, payload.subarray(0, 5)));
  assert.deepEqual(writes, [
    [10, false, 9], [11, true, 9], [12, false, 9], [13, true, 9], [14, false, 9],
    [15, true, 9], [16, false, 9], [17, true, 9], [18, false, 9], [19, true, 9],
  ]);
  assert.equal(respond(frame(9, Buffer.from([15, 0, 10, 0, 10, 1, 0xff])), () => device)[2], 3);
});

test('RTU read device identification returns standard MEI 0x0e objects', () => {
  const device = { createVector: () => ({
    readDeviceIdentification: (code, objectId, unit) => {
      assert.equal(code, 1);
      assert.equal(objectId, 0);
      assert.equal(unit, 4);
      return { 0: 'Zero Export', 1: 'Huawei SUN2000', 2: '1.0.0', 3: 'Simulator' };
    },
  }) };
  const request = frame(4, Buffer.from([43, 14, 1, 0]));
  assert.equal(requestLength(request), 7);
  const response = respond(request, () => device);
  assert.equal(validFrame(response), true);
  assert.deepEqual([...response.subarray(0, 7)], [4, 43, 14, 1, 1, 0, 0]);
  assert.equal(response[7], 3);
  assert.equal(response.subarray(10, 21).toString('ascii'), 'Zero Export');
});
