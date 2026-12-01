// =====================================================================
// AUTOMATRIX HMI EDGE — HAIWELL COMMON.AJAX PUSH
// ES3-compatible. Schedule this script every 5 seconds in Haiwell.
// Values are read from existing HMI external groups; no Modbus writes.
// The mapping remains disabled until the live HMI values are checked.
// =====================================================================

var EDGE_URL = "http://192.168.100.152:8081/api/ingest";
var API_TOKEN = "PASTE_THE_EDGE_INGEST_TOKEN_HERE";
var SITE_NAME = "Main Site";
var HMI_MAPPING_CONFIRMED = false;

function edgeLog(message) {
    try { Common.logger.log("%s %s", "[AUTOMATRIX EDGE]", String(message)); } catch (e) {}
}

function numeric(value) {
    if (value === null || typeof value === "undefined" || value === "") { return false; }
    return isFinite(Number(value));
}

function online(value) {
    return value === true || value === 1 || value === "1";
}

function addMetric(values, key, label, value, unit) {
    if (!numeric(value)) { return; }
    values[key] = { value: Number(value), label: label, unit: unit };
}

function countMetrics(values) {
    var count = 0;
    var key;
    for (key in values) {
        if (values.hasOwnProperty(key)) { count = count + 1; }
    }
    return count;
}

function onEdgeResponse(err, res, data) {
    if (err) {
        edgeLog("Upload failed: " + String(err));
        return;
    }
    var result = data;
    if (typeof data === "string") {
        try { result = JSON.parse(data); }
        catch (parseError) { edgeLog("Invalid response: " + String(parseError)); return; }
    }
    if (!result || result.ok !== true) {
        edgeLog("Edge rejected payload: " + String(data));
        return;
    }
    if (result.duplicate === true) {
        edgeLog("Duplicate sample ignored.");
        return;
    }
    edgeLog("Accepted " + String(result.metrics) + " metrics.");
}

function pushToAutomatrixEdge() {
    if (HMI_MAPPING_CONFIRMED !== true) {
        edgeLog("Push disabled. Verify live tag values and units, then set HMI_MAPPING_CONFIRMED=true.");
        return;
    }
    if (API_TOKEN === "PASTE_THE_EDGE_INGEST_TOKEN_HERE" || API_TOKEN.length < 16) {
        edgeLog("Push disabled. Configure the same 16+ character token in Edge settings and this script.");
        return;
    }

    var values = {};
    var gridOnline = online($GRID._commStatus);
    var gen1Online = online($GEN1._commStatus);
    var gen2Online = online($GEN2._commStatus);
    var quality = "good";

    if (gridOnline) {
        addMetric(values, "voltage", "Average grid line voltage", ($GRID.V12 + $GRID.V23 + $GRID.V31) / 3, "V");
        addMetric(values, "current", "Average grid phase current", ($GRID.A1 + $GRID.A2 + $GRID.A3) / 3, "A");
        addMetric(values, "frequency", "Grid frequency", $GRID.HZ, "Hz");
        addMetric(values, "power_factor", "Grid total power factor", $GRID.PFT, "PF");
        addMetric(values, "grid_power", "Grid active power", $GRID.PT, "kW");
        addMetric(values, "energy_import", "Grid import energy", $GRID.E_IMP, "kWh");
        addMetric(values, "energy_export", "Grid export energy", $GRID.E_EXP, "kWh");
        addMetric(values, "grid_voltage_v12", "Grid voltage V12", $GRID.V12, "V");
        addMetric(values, "grid_voltage_v23", "Grid voltage V23", $GRID.V23, "V");
        addMetric(values, "grid_voltage_v31", "Grid voltage V31", $GRID.V31, "V");
        addMetric(values, "grid_current_a1", "Grid current A1", $GRID.A1, "A");
        addMetric(values, "grid_current_a2", "Grid current A2", $GRID.A2, "A");
        addMetric(values, "grid_current_a3", "Grid current A3", $GRID.A3, "A");
        addMetric(values, "grid_power_p1", "Grid active power P1", $GRID.P1, "kW");
        addMetric(values, "grid_power_p2", "Grid active power P2", $GRID.P2, "kW");
        addMetric(values, "grid_power_p3", "Grid active power P3", $GRID.P3, "kW");
        addMetric(values, "grid_reactive_power", "Grid reactive power", $GRID.QT, "kvar");
    } else { quality = "partial"; }

    if (gen1Online) {
        addMetric(values, "gen1_power", "Generator 1 active power", $GEN1.PT, "kW");
        addMetric(values, "gen1_voltage_v12", "Generator 1 voltage V12", $GEN1.V12, "V");
        addMetric(values, "gen1_voltage_v23", "Generator 1 voltage V23", $GEN1.V23, "V");
        addMetric(values, "gen1_voltage_v31", "Generator 1 voltage V31", $GEN1.V31, "V");
        addMetric(values, "gen1_current_a1", "Generator 1 current A1", $GEN1.A1, "A");
        addMetric(values, "gen1_current_a2", "Generator 1 current A2", $GEN1.A2, "A");
        addMetric(values, "gen1_current_a3", "Generator 1 current A3", $GEN1.A3, "A");
        addMetric(values, "gen1_frequency", "Generator 1 frequency", $GEN1.HZ, "Hz");
        addMetric(values, "gen1_power_factor", "Generator 1 power factor", $GEN1.PFT, "PF");
        addMetric(values, "gen1_energy_import", "Generator 1 energy counter", $GEN1.E_IMP, "kWh");
    } else { quality = "partial"; }

    if (gen2Online) {
        addMetric(values, "gen2_power", "Generator 2 active power", $GEN2.PT, "kW");
        addMetric(values, "gen2_voltage_v12", "Generator 2 voltage V12", $GEN2.V12, "V");
        addMetric(values, "gen2_voltage_v23", "Generator 2 voltage V23", $GEN2.V23, "V");
        addMetric(values, "gen2_voltage_v31", "Generator 2 voltage V31", $GEN2.V31, "V");
        addMetric(values, "gen2_current_a1", "Generator 2 current A1", $GEN2.A1, "A");
        addMetric(values, "gen2_current_a2", "Generator 2 current A2", $GEN2.A2, "A");
        addMetric(values, "gen2_current_a3", "Generator 2 current A3", $GEN2.A3, "A");
        addMetric(values, "gen2_frequency", "Generator 2 frequency", $GEN2.HZ, "Hz");
        addMetric(values, "gen2_power_factor", "Generator 2 power factor", $GEN2.PFT, "PF");
        addMetric(values, "gen2_energy_import", "Generator 2 energy counter", $GEN2.E_IMP, "kWh");
    } else { quality = "partial"; }

    // Mirror existing TotalLoadCalculation: TOTAL_LOAD = GRID.PT + GEN1.PT + GEN2.PT.
    if (gridOnline && gen1Online && gen2Online) {
        var generatorPower = Number($GEN1.PT) + Number($GEN2.PT);
        var totalLoad = Number($GRID.PT) + generatorPower;
        addMetric(values, "generator_power", "Combined generator power", generatorPower, "kW");
        addMetric(values, "load_power", "Total load (existing HMI formula)", totalLoad, "kW");
        addMetric(values, "active_power", "Total load (existing HMI formula)", totalLoad, "kW");
    }

    // Existing TotalLoadCalculation also reads INV1.P and INV2.P for solar power.
    if (numeric($INV1.P)) { addMetric(values, "inverter1_power", "Inverter 1 active power", $INV1.P, "kW"); }
    if (numeric($INV2.P)) { addMetric(values, "inverter2_power", "Inverter 2 active power", $INV2.P, "kW"); }
    if (numeric($INV1.P) && numeric($INV2.P)) {
        addMetric(values, "solar_power", "Combined solar power", Number($INV1.P) + Number($INV2.P), "kW");
    }
    addMetric(values, "inverter1_daily_energy", "Inverter 1 daily yield", $INV1.DY, "kWh");
    addMetric(values, "inverter1_total_energy", "Inverter 1 total yield", $INV1.TY, "kWh");
    addMetric(values, "inverter2_daily_energy", "Inverter 2 daily yield", $INV2.DY, "kWh");
    addMetric(values, "inverter2_total_energy", "Inverter 2 total yield", $INV2.TY, "kWh");

    if (countMetrics(values) === 0) {
        edgeLog("No valid online measurements; upload skipped.");
        return;
    }

    var timestamp = new Date().getTime();
    var payload = {};
    payload.site = SITE_NAME;
    payload.source = "Haiwell-HMI";
    payload.timestamp = timestamp;
    payload.event_id = "haiwell-" + String(timestamp);
    payload.quality = quality;
    payload.values = values;

    var options = {};
    options.method = "post";
    options.url = EDGE_URL;
    options.headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "X-API-Key": API_TOKEN
    };
    options.data = JSON.stringify(payload);
    options.success = onEdgeResponse;
    try { Common.Ajax(options); }
    catch (e) { edgeLog("Ajax exception: " + String(e.message)); }
}

pushToAutomatrixEdge();
