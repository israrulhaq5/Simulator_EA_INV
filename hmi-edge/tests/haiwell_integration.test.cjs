'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'web', 'HAIWELL_AJAX_INTEGRATION.js'),
  'utf8'
);

function meter(power, energy) {
  return {
    V12: 400, V23: 401, V31: 399,
    A1: 10, A2: 11, A3: 12,
    P1: power / 3, P2: power / 3, P3: power / 3, PT: power,
    Q1: 1, Q2: 1, Q3: 1, QT: 3,
    PF1: 0.98, PF2: 0.98, PF3: 0.98, PFT: 0.98,
    HZ: 50, Grid_IMP: energy, Grid_EXP: energy / 10
  };
}

function fixture() {
  const config = {
    ANALYZER: 1, GRID_STS: 1, GEN1_STS: 1,
    INV1_STS: 0, INV2_STS: 0, INV3_STS: 0,
    INV4_STS: 0, INV5_STS: 0, INV6_STS: 0
  };
  const inverterData = {};
  const inverterGroups = {};
  for (let i = 1; i <= 6; i += 1) {
    inverterGroups['$INV' + i] = { _commStatus: 1 };
    inverterData['INV' + i + '_Data_Valid'] = 1;
    inverterData['INV' + i + '_P'] = i * 10;
    inverterData['INV' + i + '_PF'] = 0.98;
    inverterData['INV' + i + '_HZ'] = 50;
    inverterData['INV' + i + '_DY'] = i * 1.5;
    inverterData['INV' + i + '_TY'] = i * 100;
  }
  return {
    $CONFIG: config,
    $Wapda: { _commStatus: 1, TARIFF_STATUS: 0 },
    $Gen: { _commStatus: 1 },
    $GRID: meter(120, 1200),
    $GEN: meter(80, 800),
    $INV_DATA: inverterData,
    ...inverterGroups
  };
}

function run(input, inverterConfirmed, useSafeDefaults) {
  let captured = null;
  let runnable = source;
  if (!useSafeDefaults) {
    runnable = runnable
      .replace('var HMI_MAPPING_CONFIRMED = false;', 'var HMI_MAPPING_CONFIRMED = true;')
      .replace(
        'var INVERTER_MAPPING_CONFIRMED = false;',
        'var INVERTER_MAPPING_CONFIRMED = ' + (inverterConfirmed ? 'true' : 'false') + ';'
      )
      .replace(
        'var API_TOKEN = "PASTE_THE_EDGE_INGEST_TOKEN_HERE";',
        'var API_TOKEN = "unit-test-token-0123456789";'
      );
  }
  const sandbox = Object.assign({}, input, {
    Common: {
      logger: { log() {} },
      Ajax(options) { captured = options; }
    }
  });
  vm.runInNewContext(runnable, sandbox, { timeout: 1000 });
  if (!captured) return null;
  return { request: captured, payload: JSON.parse(captured.data) };
}

function setEnabledInverters(input, indexes) {
  for (const index of indexes) {
    input.$CONFIG['INV' + index + '_STS'] = 1;
  }
}

function test(name, fn) {
  fn();
  process.stdout.write('PASS ' + name + '\n');
}

test('safe defaults keep production push disabled', () => {
  assert.equal(run(fixture(), false, true), null);
});

test('one-analyzer tariff 0 publishes only routed GRID values', () => {
  const input = fixture();
  const result = run(input, false, false);
  assert.equal(result.payload.values.grid_power.value, 120);
  assert.equal(result.payload.values.generator_power, undefined);
  assert.equal(result.payload.values.energy_import, undefined);
  assert.equal(result.payload.values.energy_export, undefined);
  assert.equal(result.payload.values.load_power.value, 120);
  assert.equal(result.payload.quality, 'good');
});

test('one-analyzer tariff 1 publishes only routed GEN values', () => {
  const input = fixture();
  input.$Wapda.TARIFF_STATUS = 1;
  const result = run(input, false, false);
  assert.equal(result.payload.values.generator_power.value, 80);
  assert.equal(result.payload.values.grid_power, undefined);
  assert.equal(result.payload.values.gen_energy_import, undefined);
  assert.equal(result.payload.values.gen_energy_export, undefined);
  assert.equal(result.payload.values.energy_import, undefined);
  assert.equal(result.payload.values.load_power.value, 80);
  assert.equal(result.payload.quality, 'good');
});

test('two-analyzer mode sums GRID and GEN only when both are valid', () => {
  const input = fixture();
  input.$CONFIG.ANALYZER = 2;
  const result = run(input, false, false);
  assert.equal(result.payload.values.grid_power.value, 120);
  assert.equal(result.payload.values.generator_power.value, 80);
  assert.equal(result.payload.values.load_power.value, 200);
  assert.equal(result.payload.quality, 'good');
});

test('offline configured generator is partial and is never replaced with zero', () => {
  const input = fixture();
  input.$CONFIG.ANALYZER = 2;
  input.$Gen._commStatus = 0;
  const result = run(input, false, false);
  assert.equal(result.payload.values.grid_power.value, 120);
  assert.equal(result.payload.values.generator_power, undefined);
  assert.equal(result.payload.values.load_power, undefined);
  assert.equal(result.payload.quality, 'partial');
});

test('six enabled, valid inverters are included and aggregated', () => {
  const input = fixture();
  input.$CONFIG.ANALYZER = 2;
  setEnabledInverters(input, [1, 2, 3, 4, 5, 6]);
  const result = run(input, true, false);
  assert.equal(result.payload.values.inverter6_power.value, 60);
  assert.equal(result.payload.values.solar_power.value, 210);
  assert.equal(result.payload.values.load_power.value, 410);
  assert.equal(result.payload.quality, 'good');
  assert.ok(Object.keys(result.payload.values).length < 100);
});

test('provisional inverter scale profiles stay blocked by default', () => {
  const input = fixture();
  input.$CONFIG.INV1_STS = 1;
  const result = run(input, false, false);
  assert.equal(result.payload.values.inverter1_power, undefined);
  assert.equal(result.payload.values.solar_power, undefined);
  assert.equal(result.payload.values.load_power, undefined);
  assert.equal(result.payload.quality, 'partial');
});

test('invalid enabled inverter blocks solar and total-load aggregates', () => {
  const input = fixture();
  input.$CONFIG.INV1_STS = 1;
  input.$INV_DATA.INV1_Data_Valid = 0;
  const result = run(input, true, false);
  assert.equal(result.payload.values.inverter1_power, undefined);
  assert.equal(result.payload.values.solar_power, undefined);
  assert.equal(result.payload.values.load_power, undefined);
  assert.equal(result.payload.quality, 'partial');
});

test('unknown one-analyzer tariff does not create a false zero sample', () => {
  const input = fixture();
  input.$Wapda.TARIFF_STATUS = 2;
  assert.equal(run(input, false, false), null);
});

test('unverified EM500 energy counters are omitted', () => {
  const input = fixture();
  const result = run(input, false, false);
  assert.equal(result.payload.values.energy_import, undefined);
  assert.equal(result.payload.values.energy_export, undefined);
  assert.equal(result.payload.values.gen_energy_import, undefined);
  assert.equal(result.payload.values.gen_energy_export, undefined);
});

test('meter engineering values pass through without a second scale', () => {
  const input = fixture();
  input.$GRID.PT = 123.456;
  const result = run(input, false, false);
  assert.equal(result.payload.values.grid_power.value, 123.456);
});

test('production push sends explicit UTF-8 Content-Length and raw JSON body', () => {
  const input = fixture();
  const result = run(input, false, false);
  assert.equal(result.request.headers['Content-Length'], String(Buffer.byteLength(result.request.data, 'utf8')));
  assert.equal(result.request.headers['Content-Type'], 'application/json; charset=UTF-8');
  assert.equal(result.request.headers.Connection, 'close');
  assert.equal(result.request.headers['X-API-Key'], 'unit-test-token-0123456789');
  assert.equal(result.payload.values.grid_power.value, 120);
});

test('source contract uses native groups and contains no stale GEN1/GEN2 group references', () => {
  assert.match(source, /\$Wapda\._commStatus/);
  assert.match(source, /\$Gen\._commStatus/);
  assert.match(source, /\$GRID\.PT/);
  assert.match(source, /\$GEN\.PT/);
  assert.match(source, /\$INV_DATA\.INV6_P/);
  assert.doesNotMatch(source, /\$GEN1\./);
  assert.doesNotMatch(source, /\$GEN2\./);
  assert.match(source, /var HMI_MAPPING_CONFIRMED = false;/);
  assert.match(source, /var INVERTER_MAPPING_CONFIRMED = false;/);
  assert.match(source, /var ENERGY_MAPPING_CONFIRMED = false;/);
  assert.match(source, /ENERGY_MAPPING_CONFIRMED === true/);
});

process.stdout.write('Haiwell integration runtime matrix: PASS\n');
