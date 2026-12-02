// =====================================================================
// AUTOMATRIX HMI EDGE — HAIWELL COMMON.AJAX PUSH
// ES3-compatible. Schedule this script every 5 seconds in Haiwell.
// Read-only snapshot of the current PV-DG native tag model.
// No Modbus writes, inverter commands, or HMI variable writes.
// =====================================================================

var EDGE_URL = "http://192.168.100.189:8081/api/ingest";
var API_TOKEN = "PASTE_THE_EDGE_INGEST_TOKEN_HERE";
var SITE_NAME = "Main Site";
var HMI_MAPPING_CONFIRMED = false;
var INVERTER_MAPPING_CONFIRMED = false;
var ENERGY_MAPPING_CONFIRMED = false;

function edgeLog(message) {
    try { Common.logger.log("%s %s", "[AUTOMATRIX EDGE]", String(message)); } catch (e) {}
}

function numeric(value) {
    if (value === null || typeof value === "undefined" || value === "") { return false; }
    return isFinite(Number(value));
}

function enabled(value) {
    return value === true || value === 1 || value === "1" ||
           value === "true" || value === "TRUE";
}

function online(value) {
    return enabled(value) || value === "online" || value === "ONLINE";
}

function average3(a, b, c) {
    if (!numeric(a) || !numeric(b) || !numeric(c)) { return null; }
    return (Number(a) + Number(b) + Number(c)) / 3;
}

function addMetric(values, key, label, value, unit) {
    if (!numeric(value)) { return; }
    values[key] = { value: Number(value), label: label, unit: unit };
}

function countMetrics(values) {
    var count = 0;
    var key;
    for (key in values) {
        if (Object.prototype.hasOwnProperty.call(values, key)) { count = count + 1; }
    }
    return count;
}

function meterFrameValid(group) {
    return numeric(group.V12) && numeric(group.V23) && numeric(group.V31) &&
           numeric(group.A1) && numeric(group.A2) && numeric(group.A3) &&
           numeric(group.PT) && numeric(group.PFT) && numeric(group.HZ);
}

function addMeterMetrics(values, prefix, group, isGrid, addSummary) {
    var voltage = average3(group.V12, group.V23, group.V31);
    var current = average3(group.A1, group.A2, group.A3);
    var activePower = Number(group.PT);
    var reactivePower = numeric(group.QT) ? Number(group.QT) : null;

    addMetric(values, prefix + "_voltage", prefix + " average line voltage", voltage, "V");
    addMetric(values, prefix + "_current", prefix + " average phase current", current, "A");
    addMetric(values, prefix + "_voltage_v12", prefix + " voltage V12", group.V12, "V");
    addMetric(values, prefix + "_voltage_v23", prefix + " voltage V23", group.V23, "V");
    addMetric(values, prefix + "_voltage_v31", prefix + " voltage V31", group.V31, "V");
    addMetric(values, prefix + "_current_a1", prefix + " current A1", group.A1, "A");
    addMetric(values, prefix + "_current_a2", prefix + " current A2", group.A2, "A");
    addMetric(values, prefix + "_current_a3", prefix + " current A3", group.A3, "A");
    addMetric(values, prefix + "_power_p1", prefix + " active power P1", group.P1, "kW");
    addMetric(values, prefix + "_power_p2", prefix + " active power P2", group.P2, "kW");
    addMetric(values, prefix + "_power_p3", prefix + " active power P3", group.P3, "kW");
    addMetric(values, prefix + "_reactive_power", prefix + " total reactive power", group.QT, "kvar");
    addMetric(values, prefix + "_reactive_power_q1", prefix + " reactive power Q1", group.Q1, "kvar");
    addMetric(values, prefix + "_reactive_power_q2", prefix + " reactive power Q2", group.Q2, "kvar");
    addMetric(values, prefix + "_reactive_power_q3", prefix + " reactive power Q3", group.Q3, "kvar");
    addMetric(values, prefix + "_power_factor", prefix + " total power factor", group.PFT, "PF");
    addMetric(values, prefix + "_frequency", prefix + " frequency", group.HZ, "Hz");

    if (isGrid) {
        addMetric(values, "grid_power", "Grid active power", group.PT, "kW");
    } else {
        addMetric(values, "generator_power", "Generator active power", group.PT, "kW");
    }

    // Native Energy64Bit currently hardcodes export to zero and does not
    // route one-analyzer Wapda energy into GEN. Keep energy counters blocked
    // until the native counter routing, scale and word order are verified.
    if (ENERGY_MAPPING_CONFIRMED === true) {
        if (isGrid) {
            addMetric(values, "energy_import", "Grid import energy", group.Grid_IMP, "kWh");
            addMetric(values, "energy_export", "Grid export energy", group.Grid_EXP, "kWh");
        } else {
            addMetric(values, "gen_energy_import", "Generator meter import energy counter", group.Grid_IMP, "kWh");
            addMetric(values, "gen_energy_export", "Generator meter export energy counter", group.Grid_EXP, "kWh");
        }
    }

    if (addSummary) {
        addMetric(values, "voltage", "Selected meter average line voltage", voltage, "V");
        addMetric(values, "current", "Selected meter average phase current", current, "A");
        addMetric(values, "frequency", "Selected meter frequency", group.HZ, "Hz");
        addMetric(values, "power_factor", "Selected meter total power factor", group.PFT, "PF");
        addMetric(values, "reactive_power", "Selected meter total reactive power", group.QT, "kvar");
        if (numeric(group.PT) && numeric(group.QT)) {
            addMetric(
                values,
                "apparent_power",
                "Selected meter apparent power",
                Math.sqrt(activePower * activePower + reactivePower * reactivePower),
                "kVA"
            );
        }
    }
}

function addInverterMetrics(values, state, index, isEnabled, commState, dataValid, power, pf, hz, dailyEnergy, totalEnergy) {
    if (!enabled(isEnabled)) { return; }

    state.expected = state.expected + 1;

    if (INVERTER_MAPPING_CONFIRMED !== true ||
        !online(commState) ||
        !online(dataValid) ||
        !numeric(power) ||
        !numeric(pf) ||
        !numeric(hz) ||
        !numeric(dailyEnergy) ||
        !numeric(totalEnergy)) {
        state.complete = false;
        return;
    }

    addMetric(values, "inverter" + index + "_power", "Inverter " + index + " active power", power, "kW");
    addMetric(values, "inverter" + index + "_power_factor", "Inverter " + index + " power factor", pf, "PF");
    addMetric(values, "inverter" + index + "_frequency", "Inverter " + index + " frequency", hz, "Hz");
    addMetric(values, "inverter" + index + "_daily_energy", "Inverter " + index + " daily yield", dailyEnergy, "kWh");
    addMetric(values, "inverter" + index + "_total_energy", "Inverter " + index + " lifetime yield", totalEnergy, "kWh");

    state.valid = state.valid + 1;
    state.solarPower = state.solarPower + Number(power);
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

function utf8ByteLength(value) {
    var bytes = 0;
    var i = 0;
    var code = 0;
    var next = 0;

    for (i = 0; i < value.length; i++) {
        code = value.charCodeAt(i);
        if (code < 128) {
            bytes = bytes + 1;
        } else if (code < 2048) {
            bytes = bytes + 2;
        } else if (code >= 55296 && code <= 56319 && i + 1 < value.length) {
            next = value.charCodeAt(i + 1);
            if (next >= 56320 && next <= 57343) {
                bytes = bytes + 4;
                i = i + 1;
            } else {
                bytes = bytes + 3;
            }
        } else {
            bytes = bytes + 3;
        }
    }
    return bytes;
}

function pushToAutomatrixEdge() {
    if (HMI_MAPPING_CONFIRMED !== true) {
        edgeLog("Push disabled. Verify live meter tag values and units, then set HMI_MAPPING_CONFIRMED=true.");
        return;
    }
    if (API_TOKEN === "PASTE_THE_EDGE_INGEST_TOKEN_HERE" || API_TOKEN.length < 16) {
        edgeLog("Push disabled. Configure the same private 16+ character token in Edge settings and this script.");
        return;
    }

    var values = {};
    var quality = "good";
    var analyzerMode = numeric($CONFIG.ANALYZER) ? Number($CONFIG.ANALYZER) : -1;
    var meterExpected = 0;
    var meterValid = 0;
    var meterPower = 0;
    var summaryAdded = false;
    var meterComplete = true;

    // Native project topology:
    // one analyzer: Wapda + TARIFF_STATUS routes into GRID or GEN.
    // two analyzers: Wapda routes into GRID and Gen routes into GEN.
    if (analyzerMode === 1) {
        if (enabled($CONFIG.GRID_STS)) {
            meterExpected = 1;
            if (online($Wapda._commStatus)) {
                var tariffStatus = numeric($Wapda.TARIFF_STATUS) ? Number($Wapda.TARIFF_STATUS) : -1;
                if (tariffStatus === 0 && meterFrameValid($GRID)) {
                    addMeterMetrics(values, "grid", $GRID, true, true);
                    meterPower = meterPower + Number($GRID.PT);
                    meterValid = 1;
                    summaryAdded = true;
                } else if (tariffStatus === 1 && meterFrameValid($GEN)) {
                    addMeterMetrics(values, "generator", $GEN, false, true);
                    meterPower = meterPower + Number($GEN.PT);
                    meterValid = 1;
                    summaryAdded = true;
                } else {
                    meterComplete = false;
                }
            } else {
                meterComplete = false;
            }
        } else {
            meterComplete = false;
        }
    } else if (analyzerMode !== -1) {
        if (enabled($CONFIG.GRID_STS)) {
            meterExpected = meterExpected + 1;
            if (online($Wapda._commStatus) && meterFrameValid($GRID)) {
                addMeterMetrics(values, "grid", $GRID, true, true);
                meterPower = meterPower + Number($GRID.PT);
                meterValid = meterValid + 1;
                summaryAdded = true;
            } else {
                meterComplete = false;
            }
        }

        if (enabled($CONFIG.GEN1_STS)) {
            meterExpected = meterExpected + 1;
            if (online($Gen._commStatus) && meterFrameValid($GEN)) {
                addMeterMetrics(values, "generator", $GEN, false, !summaryAdded);
                meterPower = meterPower + Number($GEN.PT);
                meterValid = meterValid + 1;
                summaryAdded = true;
            } else {
                meterComplete = false;
            }
        }

        if (meterExpected === 0) { meterComplete = false; }
    } else {
        meterComplete = false;
    }

    if (meterExpected === 0 || meterValid !== meterExpected) { quality = "partial"; }
    if (!meterComplete) { quality = "partial"; }

    // INV_DATA is the native internal group. INVx._commStatus is the
    // external device state; INVx_Data_Valid gates the converted values.
    // The current Inv_Mov scale arrays are explicitly provisional.
    var inverterState = { expected: 0, valid: 0, complete: true, solarPower: 0 };

    addInverterMetrics(values, inverterState, 1, $CONFIG.INV1_STS, $INV1._commStatus, $INV_DATA.INV1_Data_Valid, $INV_DATA.INV1_P, $INV_DATA.INV1_PF, $INV_DATA.INV1_HZ, $INV_DATA.INV1_DY, $INV_DATA.INV1_TY);
    addInverterMetrics(values, inverterState, 2, $CONFIG.INV2_STS, $INV2._commStatus, $INV_DATA.INV2_Data_Valid, $INV_DATA.INV2_P, $INV_DATA.INV2_PF, $INV_DATA.INV2_HZ, $INV_DATA.INV2_DY, $INV_DATA.INV2_TY);
    addInverterMetrics(values, inverterState, 3, $CONFIG.INV3_STS, $INV3._commStatus, $INV_DATA.INV3_Data_Valid, $INV_DATA.INV3_P, $INV_DATA.INV3_PF, $INV_DATA.INV3_HZ, $INV_DATA.INV3_DY, $INV_DATA.INV3_TY);
    addInverterMetrics(values, inverterState, 4, $CONFIG.INV4_STS, $INV4._commStatus, $INV_DATA.INV4_Data_Valid, $INV_DATA.INV4_P, $INV_DATA.INV4_PF, $INV_DATA.INV4_HZ, $INV_DATA.INV4_DY, $INV_DATA.INV4_TY);
    addInverterMetrics(values, inverterState, 5, $CONFIG.INV5_STS, $INV5._commStatus, $INV_DATA.INV5_Data_Valid, $INV_DATA.INV5_P, $INV_DATA.INV5_PF, $INV_DATA.INV5_HZ, $INV_DATA.INV5_DY, $INV_DATA.INV5_TY);
    addInverterMetrics(values, inverterState, 6, $CONFIG.INV6_STS, $INV6._commStatus, $INV_DATA.INV6_Data_Valid, $INV_DATA.INV6_P, $INV_DATA.INV6_PF, $INV_DATA.INV6_HZ, $INV_DATA.INV6_DY, $INV_DATA.INV6_TY);

    if (inverterState.expected === 0) {
        if (meterComplete && meterExpected > 0) {
            addMetric(values, "solar_power", "Solar power (no enabled inverter)", 0, "kW");
        }
    } else if (inverterState.complete && inverterState.valid === inverterState.expected) {
        addMetric(values, "solar_power", "Combined solar power", inverterState.solarPower, "kW");
    } else {
        quality = "partial";
    }

    // Match native TOTAL_LOAD = TOTAL_GRID + TOTAL_GEN + TOTAL_SOLAR.
    // Never publish a total when an enabled source is offline or unverified.
    if (meterComplete && meterExpected > 0 &&
        inverterState.complete && inverterState.valid === inverterState.expected) {
        var totalLoad = meterPower + inverterState.solarPower;
        addMetric(values, "load_power", "Total load (GRID + GEN + solar)", totalLoad, "kW");
        addMetric(values, "active_power", "Total load (GRID + GEN + solar)", totalLoad, "kW");
    }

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
    var jsonBody = JSON.stringify(payload);
    var jsonBytes = utf8ByteLength(jsonBody);
    if (jsonBytes < 1 || jsonBytes > 65536) {
        edgeLog("Upload skipped. JSON body length is outside the Edge 64 KiB limit.");
        return;
    }
    options.method = "post";
    options.url = EDGE_URL;
    options.headers = {
        "Accept": "application/json",
        "Content-Type": "application/json; charset=UTF-8",
        "Content-Length": String(jsonBytes),
        "Connection": "close",
        "X-API-Key": API_TOKEN
    };
    options.data = jsonBody;
    options.success = onEdgeResponse;
    try { Common.Ajax(options); }
    catch (e) { edgeLog("Ajax exception: " + String(e.message)); }
}

pushToAutomatrixEdge();
