// ================================================================
// AUTOMATRIX HMI EDGE — HAIWELL COMMON.AJAX DATA PUSH
// ES3-compatible pattern based on the owner's supplied Common.Ajax example.
// Run this task periodically (recommended initial interval: 5 seconds).
// ================================================================

var EDGE_URL = "http://EDGE-IP/api/ingest"; // Replace EDGE-IP with the installed edge address.
var API_TOKEN = "REPLACE_WITH_THE_SAME_TOKEN_CONFIGURED_IN_EDGE_SETTINGS";
var SITE_NAME = "Main Site";
var HMI_MAPPING_CONFIRMED = false; // Set true only after binding every value to real HMI tags.

// IMPORTANT:
// Replace the values below with the actual Haiwell external-register tag values
// available in your project/script task. These example numbers are placeholders,
// NOT real meter readings and NOT register addresses.
// Do not invent register mappings; use the exact tags already configured in HMI.
var HMI_VALUES = {
    grid_voltage: 230.5,
    grid_current: 12.4,
    active_power: 7.25,
    frequency: 50.01,
    power_factor: 0.96,
    grid_power: 7.25,
    solar_power: 4.80,
    generator_power: 0.00,
    load_power: 12.05,
    energy_import: 1250.25,
    energy_export: 382.10
};

function edgeLog(message) {
    try {
        Common.logger.log("%s %s", "[AUTOMATRIX EDGE PUSH]", String(message));
    } catch (e) {}
}

function onEdgeResponse(err, res, data) {
    if (err) {
        edgeLog("Upload failed: " + String(err));
        return;
    }

    var result = data;
    if (typeof data === "string") {
        try {
            result = JSON.parse(data);
        } catch (parseError) {
            edgeLog("Response parse error: " + String(parseError));
            return;
        }
    }

    if (!result || result.ok !== true) {
        edgeLog("Edge rejected payload: " + String(data));
        return;
    }

    if (result.duplicate === true) {
        edgeLog("Duplicate sample ignored.");
        return;
    }

    edgeLog("Upload accepted; metrics=" + String(result.metrics));
}

function pushToAutomatrixEdge() {
    if (HMI_MAPPING_CONFIRMED !== true) {
        edgeLog("Upload disabled: map HMI_VALUES to real external-register tags, then set HMI_MAPPING_CONFIRMED=true.");
        return;
    }

    var payload = {};
    payload.site = SITE_NAME;
    payload.source = "Haiwell-HMI";
    payload.timestamp = new Date().getTime();
    payload.quality = "good";
    payload.values = HMI_VALUES;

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

    Common.Ajax(options);
}

pushToAutomatrixEdge();
