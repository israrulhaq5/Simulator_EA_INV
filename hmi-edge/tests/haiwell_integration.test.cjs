'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'web', 'HAIWELL_AJAX_INTEGRATION.js'),
  'utf8'
);
const downloadCopy = fs.readFileSync(
  path.join(__dirname, '..', 'docs', 'HAIWELL_AJAX_INTEGRATION.js'),
  'utf8'
);

function makeRuntime(options = {}) {
  const requests = [];
  const logs = [];
  let runnable = source;
  if (options.enabled) {
    runnable = runnable
      .replace('var EDGE_PUSH_ENABLED = false;', 'var EDGE_PUSH_ENABLED = true;')
      .replace('var EDGE_MAPPING_CONFIRMED = false;', 'var EDGE_MAPPING_CONFIRMED = true;')
      .replace(
        'var EDGE_API_TOKEN = "PASTE_THE_EDGE_INGEST_TOKEN_HERE";',
        'var EDGE_API_TOKEN = "unit-test-token-0123456789";'
      )
      .replace(
        'readSnapshot: function () {\n        return null;\n    }',
        'readSnapshot: function () {\n        return HMI_AIO_TEST_SNAPSHOT;\n    }'
      );
  }
  if (options.adapterThrows) {
    runnable = runnable.replace(
      'readSnapshot: function () {\n        return HMI_AIO_TEST_SNAPSHOT;\n    }',
      'readSnapshot: function () {\n        throw new Error("test adapter error");\n    }'
    );
  }
  if (options.maxBytes) {
    runnable = runnable.replace(
      'var EDGE_MAX_PAYLOAD_BYTES = 65536;',
      'var EDGE_MAX_PAYLOAD_BYTES = ' + String(options.maxBytes) + ';'
    );
  }
  const sandbox = {
    HMI_AIO_TEST_SNAPSHOT: options.snapshot || null,
    Common: {
      logger: { log(...args) { logs.push(args.map(String).join(' ')); } },
      Ajax(request) { requests.push(request); }
    }
  };
  vm.runInNewContext(runnable, sandbox, { timeout: 1000 });
  return { sandbox, requests, logs };
}

function sample(overrides = {}) {
  return Object.assign({
    site: 'Plant A',
    source: 'Haiwell-HMI-AIO',
    timestamp: 1796200000000,
    quality: 'good',
    metrics: [
      { key: 'active_power', value: 12.5, unit: 'kW', label: 'Active power' },
      { key: 'line_voltage', value: 400.2, unit: 'V', label: 'Line voltage' }
    ]
  }, overrides);
}

function pass(name, fn) {
  fn();
  process.stdout.write('PASS ' + name + '\n');
}

pass('dashboard download copy matches the active integration script', () => {
  assert.equal(downloadCopy, source);
});

pass('ES3 syntax profile and no legacy PV-DG/native tag references', () => {
  assert.doesNotMatch(source, /\b(?:const|let|class)\b|=>/);
  assert.equal(source.indexOf(String.fromCharCode(96)), -1);
  assert.doesNotMatch(source, /\$(?:CONFIG|Wapda|Gen|GRID|GEN|INV\d|INV_DATA)/);
  assert.doesNotMatch(source, /\b(?:Wapda|INV_DATA|TARIFF_STATUS|GEN1_STS|GRID_STS)\b/);
  assert.match(source, /Common\.Ajax\(options\)/);
  assert.match(source, /readSnapshot: function \(\)/);
  assert.match(source, /return null;/);
  new vm.Script(source);
});

pass('safe defaults do not call Common.Ajax', () => {
  const runtime = makeRuntime({ snapshot: sample() });
  assert.equal(runtime.requests.length, 0);
  assert.ok(runtime.logs.some((line) => line.includes('Push disabled')));
});

pass('unmapped adapter and all-missing metrics never send false zeroes', () => {
  const runtime = makeRuntime({ enabled: true, snapshot: null });
  assert.equal(runtime.requests.length, 0);
  const built = runtime.sandbox.edgeBuildPayload({
    site: 'Plant A', source: 'HMI-AIO', timestamp: 1796200000000,
    quality: 'good',
    metrics: [
      { key: 'active_power', value: null, unit: 'kW' },
      { key: 'line_voltage', value: undefined, unit: 'V' }
    ]
  });
  assert.equal(built, null);
});

pass('versioned payload has site, source, timestamp, event ID and keyed metrics', () => {
  const runtime = makeRuntime();
  const payload = runtime.sandbox.edgeBuildPayload(sample());
  assert.equal(payload.schema_version, '1.0');
  assert.equal(payload.site, 'Plant A');
  assert.equal(payload.source, 'Haiwell-HMI-AIO');
  assert.equal(payload.timestamp, 1796200000000);
  assert.ok(payload.event_id.length > 0);
  assert.equal(payload.quality, 'good');
  assert.deepEqual(JSON.parse(JSON.stringify(payload.values)), {
    active_power: { value: 12.5, unit: 'kW', label: 'Active power' },
    line_voltage: { value: 400.2, unit: 'V', label: 'Line voltage' }
  });
});

pass('missing and invalid values are omitted and downgrade good quality to partial', () => {
  const runtime = makeRuntime();
  const payload = runtime.sandbox.edgeBuildPayload(sample({
    metrics: [
      { key: 'active_power', value: 0, unit: 'kW' },
      { key: 'missing_metric', value: null, unit: 'V' },
      { key: 'invalid_metric', value: '12.3', unit: 'kW' }
    ]
  }));
  assert.equal(payload.quality, 'partial');
  assert.deepEqual(Object.keys(payload.values), ['active_power']);
  assert.equal(payload.values.active_power.value, 0);
});

pass('explicit measured zero is retained; missing source is not converted to zero', () => {
  const runtime = makeRuntime();
  const payload = runtime.sandbox.edgeBuildPayload(sample({
    metrics: [
      { key: 'grid_power', value: 0, unit: 'kW' },
      { key: 'generator_power', value: null, unit: 'kW' }
    ]
  }));
  assert.equal(payload.values.grid_power.value, 0);
  assert.equal(payload.values.generator_power, undefined);
  assert.equal(payload.quality, 'partial');
});

pass('source-declared bad quality is never upgraded', () => {
  const runtime = makeRuntime();
  assert.equal(runtime.sandbox.edgeBuildPayload(sample({ quality: 'bad' })).quality, 'bad');
});

pass('invalid and duplicate metric keys are omitted and mark sample partial', () => {
  const runtime = makeRuntime();
  const payload = runtime.sandbox.edgeBuildPayload(sample({
    metrics: [
      { key: 'valid_key', value: 1, unit: 'kW' },
      { key: 'not-valid', value: 2, unit: 'kW' },
      { key: 'valid_key', value: 3, unit: 'kW' }
    ]
  }));
  assert.equal(payload.quality, 'partial');
  assert.deepEqual(Object.keys(payload.values), ['valid_key']);
  assert.equal(payload.values.valid_key.value, 1);
});

pass('request framing uses raw JSON and explicit UTF-8 byte Content-Length', () => {
  const runtime = makeRuntime({ enabled: true, snapshot: sample({ site: 'موقع A' }) });
  assert.equal(runtime.requests.length, 1);
  const request = runtime.requests[0];
  assert.equal(request.method, 'post');
  assert.equal(request.url, 'http://192.168.100.189:8081/api/ingest');
  assert.equal(request.headers['Content-Type'], 'application/json; charset=UTF-8');
  assert.equal(request.headers['Content-Length'], String(Buffer.byteLength(request.data, 'utf8')));
  assert.equal(request.headers.Connection, 'close');
  assert.equal(request.headers['X-API-Key'], 'unit-test-token-0123456789');
  assert.deepEqual(JSON.parse(request.data).values.active_power, {
    value: 12.5, unit: 'kW', label: 'Active power'
  });
});

pass('success callback accepts the Edge acknowledgement without retry', () => {
  const runtime = makeRuntime({ enabled: true, snapshot: sample() });
  runtime.requests[0].success(null, { status: 200 }, JSON.stringify({
    ok: true, accepted: true, duplicate: false, metrics: 2
  }));
  assert.equal(runtime.requests.length, 1);
  assert.ok(runtime.logs.some((line) => line.includes('accepted')));
});

pass('duplicate acknowledgement is terminal and is not retried', () => {
  const runtime = makeRuntime({ enabled: true, snapshot: sample() });
  runtime.requests[0].success(null, { status: 200 }, JSON.stringify({
    ok: true, accepted: false, duplicate: true, metrics: 2
  }));
  assert.equal(runtime.requests.length, 1);
  assert.ok(runtime.logs.some((line) => line.includes('Duplicate event')));
});

pass('transient callback error retries the exact same event ID and body', () => {
  const runtime = makeRuntime({ enabled: true, snapshot: sample() });
  const firstBody = runtime.requests[0].data;
  const firstEvent = JSON.parse(firstBody).event_id;
  runtime.requests[0].success(new Error('temporary network failure'), null, null);
  assert.equal(runtime.requests.length, 2);
  assert.equal(runtime.requests[1].data, firstBody);
  assert.equal(JSON.parse(runtime.requests[1].data).event_id, firstEvent);
  runtime.requests[1].success(null, { status: 200 }, { ok: true, accepted: true });
  assert.equal(runtime.requests.length, 2);
});

pass('HTTP 503 retries but authentication 401 does not', () => {
  const retry = makeRuntime({ enabled: true, snapshot: sample() });
  retry.requests[0].success(null, { status: 503 }, { ok: false });
  assert.equal(retry.requests.length, 2);
  const auth = makeRuntime({ enabled: true, snapshot: sample() });
  auth.requests[0].success(new Error('unauthorized'), { status: 401 }, { ok: false });
  assert.equal(auth.requests.length, 1);
});

pass('Haiwell error-string HTTP status prevents retrying authentication failures', () => {
  const auth = makeRuntime({ enabled: true, snapshot: sample() });
  auth.requests[0].success('Status Code: 401 Unauthorized', null, null);
  assert.equal(auth.requests.length, 1);
  assert.ok(auth.logs.some((line) => line.includes('rejected')));

  const retry = makeRuntime({ enabled: true, snapshot: sample() });
  retry.requests[0].success('Status Code: 503 Service Unavailable', null, null);
  assert.equal(retry.requests.length, 2);
});

pass('HTTP 408 and 429 status strings remain retryable', () => {
  [408, 429].forEach((status) => {
    const runtime = makeRuntime({ enabled: true, snapshot: sample() });
    runtime.requests[0].success(null, { status: String(status) }, { ok: false });
    assert.equal(runtime.requests.length, 2);
  });
});

pass('HTTP 400 error-string validation failures are not retried', () => {
  const runtime = makeRuntime({ enabled: true, snapshot: sample() });
  runtime.requests[0].success('Status Code: 400 Bad Request', null, null);
  assert.equal(runtime.requests.length, 1);
});

pass('HTTP status fields on Haiwell error objects are parsed without retrying 401', () => {
  const auth = makeRuntime({ enabled: true, snapshot: sample() });
  const error = new Error('unauthorized');
  error.status = 401;
  auth.requests[0].success(error, null, null);
  assert.equal(auth.requests.length, 1);

  const retry = makeRuntime({ enabled: true, snapshot: sample() });
  const unavailable = new Error('service unavailable');
  unavailable.statusCode = 503;
  retry.requests[0].success(unavailable, null, null);
  assert.equal(retry.requests.length, 2);
});

pass('retry limit is initial request plus two retries', () => {
  const runtime = makeRuntime({ enabled: true, snapshot: sample() });
  runtime.requests[0].success(new Error('offline'), null, null);
  runtime.requests[1].success(new Error('offline'), null, null);
  runtime.requests[2].success(new Error('offline'), null, null);
  assert.equal(runtime.requests.length, 3);
  assert.ok(runtime.logs.some((line) => line.includes('Retry limit reached')));
});

pass('payload size limit rejects oversized JSON before transport', () => {
  const runtime = makeRuntime({ enabled: true, snapshot: sample(), maxBytes: 20 });
  assert.equal(runtime.requests.length, 0);
  assert.ok(runtime.logs.some((line) => line.includes('64 KiB')));
});

pass('native adapter exception is isolated and no request is sent', () => {
  const runtime = makeRuntime({ enabled: true, snapshot: sample(), adapterThrows: true });
  assert.equal(runtime.requests.length, 0);
  assert.ok(runtime.logs.some((line) => line.includes('Native adapter read failed')));
});

process.stdout.write('HMI AIO generic integration matrix: PASS\n');
