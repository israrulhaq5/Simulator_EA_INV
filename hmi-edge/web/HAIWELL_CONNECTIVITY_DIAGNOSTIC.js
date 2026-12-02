// =====================================================================
// AUTOMATRIX HMI EDGE — ONE-SHOT CONNECTIVITY DIAGNOSTIC
// ES3-compatible. Run ONCE in Haiwell Script Editor, not cyclically.
// Sends a deliberately unauthenticated probe; expected HTTP 401.
// This verifies HMI -> Edge TCP/8081, JSON.stringify and Ajax callbacks.
// It cannot create a historian sample and contains no production token.
// =====================================================================

function diagnosticLog(message) {
    try {
        Common.logger.log("[AUTOMATRIX EDGE DIAG] " + String(message));
    } catch (e) {
    }
}

function diagnosticGroup(groupName, group, fields) {
    var i;
    var value;
    if (group === null || typeof group === "undefined") {
        diagnosticLog(groupName + " group unavailable");
        return;
    }
    for (i = 0; i < fields.length; i++) {
        try {
            value = group[fields[i]];
        } catch (readError) {
            value = "READ_ERROR";
        }
        diagnosticLog(groupName + "." + fields[i] + "=" + String(value));
    }
}

function diagnosticNativeTagSnapshot() {
    var i;
    var inverterGroups;
    var inverterNames;
    var inverterDataFields = ["Data_Valid", "P", "PF", "HZ", "DY", "TY"];

    diagnosticLog("---- READ-ONLY NATIVE TAG SNAPSHOT ----");

    diagnosticGroup("$CONFIG", typeof $CONFIG !== "undefined" ? $CONFIG : null,
        ["ANALYZER", "GRID_STS", "GEN1_STS", "INV1_STS", "INV2_STS", "INV3_STS", "INV4_STS", "INV5_STS", "INV6_STS"]);
    diagnosticGroup("$Wapda", typeof $Wapda !== "undefined" ? $Wapda : null,
        ["_commStatus", "TARIFF_STATUS"]);
    diagnosticGroup("$Gen", typeof $Gen !== "undefined" ? $Gen : null,
        ["_commStatus"]);
    diagnosticGroup("$GRID", typeof $GRID !== "undefined" ? $GRID : null,
        ["V12", "V23", "V31", "A1", "A2", "A3", "P1", "P2", "P3", "PT", "Q1", "Q2", "Q3", "QT", "PF1", "PF2", "PF3", "PFT", "HZ", "Grid_IMP", "Grid_EXP"]);
    diagnosticGroup("$GEN", typeof $GEN !== "undefined" ? $GEN : null,
        ["V12", "V23", "V31", "A1", "A2", "A3", "P1", "P2", "P3", "PT", "Q1", "Q2", "Q3", "QT", "PF1", "PF2", "PF3", "PFT", "HZ", "Grid_IMP", "Grid_EXP"]);

    inverterGroups = [
        typeof $INV1 !== "undefined" ? $INV1 : null,
        typeof $INV2 !== "undefined" ? $INV2 : null,
        typeof $INV3 !== "undefined" ? $INV3 : null,
        typeof $INV4 !== "undefined" ? $INV4 : null,
        typeof $INV5 !== "undefined" ? $INV5 : null,
        typeof $INV6 !== "undefined" ? $INV6 : null
    ];
    inverterNames = ["$INV1", "$INV2", "$INV3", "$INV4", "$INV5", "$INV6"];

    for (i = 0; i < 6; i++) {
        diagnosticGroup(inverterNames[i], inverterGroups[i], ["_commStatus"]);
    }

    diagnosticGroup("$INV_DATA", typeof $INV_DATA !== "undefined" ? $INV_DATA : null, [
        "INV1_Data_Valid", "INV1_P", "INV1_PF", "INV1_HZ", "INV1_DY", "INV1_TY",
        "INV2_Data_Valid", "INV2_P", "INV2_PF", "INV2_HZ", "INV2_DY", "INV2_TY",
        "INV3_Data_Valid", "INV3_P", "INV3_PF", "INV3_HZ", "INV3_DY", "INV3_TY",
        "INV4_Data_Valid", "INV4_P", "INV4_PF", "INV4_HZ", "INV4_DY", "INV4_TY",
        "INV5_Data_Valid", "INV5_P", "INV5_PF", "INV5_HZ", "INV5_DY", "INV5_TY",
        "INV6_Data_Valid", "INV6_P", "INV6_PF", "INV6_HZ", "INV6_DY", "INV6_TY"
    ]);
    diagnosticLog("---- END NATIVE TAG SNAPSHOT ----");
}

function diagnosticResponse(err, res, data) {
    var status = "unknown";
    var body = "";

    try {
        if (res && typeof res.status !== "undefined") {
            status = String(res.status);
        } else if (res && typeof res.statusCode !== "undefined") {
            status = String(res.statusCode);
        } else if (res && typeof res.responseCode !== "undefined") {
            status = String(res.responseCode);
        }
    } catch (statusError) {
    }

    try {
        if (typeof data !== "undefined" && data !== null) {
            body = String(data);
        } else if (res && typeof res.responseText !== "undefined") {
            body = String(res.responseText);
        }
    } catch (bodyError) {
    }

    if (err) {
        diagnosticLog("Ajax callback reported error: " + String(err));
    }

    diagnosticLog("Ajax callback received; HTTP status=" + status);
    if (body !== "") {
        diagnosticLog("Response body=" + body);
    }

    if (status === "401" || body.indexOf("Invalid HMI API token") >= 0) {
        diagnosticLog("PASS: HMI reached the protected ingest endpoint; no sample was stored.");
    } else if (status === "403" || body.indexOf("source IP is not allowed") >= 0) {
        diagnosticLog("FAIL: HMI source IP is not in the ingest allowlist.");
    } else if (status === "409") {
        diagnosticLog("FAIL: Edge is not configured for HMI Push mode.");
    } else if (status === "404") {
        diagnosticLog("FAIL: ingest path/listener mismatch.");
    } else if (status === "400") {
        diagnosticLog("FAIL: Edge rejected diagnostic JSON; inspect response body.");
    } else if (status === "unknown") {
        diagnosticLog("CHECK: callback arrived but firmware response status shape is unknown; inspect callback values.");
    }
}

function runHmiEdgeConnectivityDiagnostic() {
    var testJson;
    var options = {};

    if (typeof JSON === "undefined" || typeof JSON.stringify !== "function") {
        diagnosticLog("FAIL: JSON.stringify is not available in this Haiwell runtime.");
        return;
    }

    if (typeof Common === "undefined" || typeof Common.Ajax !== "function") {
        diagnosticLog("FAIL: Common.Ajax is not available in this script context.");
        return;
    }

    try {
        testJson = JSON.stringify({
            site: "HMI-EDGE-DIAGNOSTIC",
            source: "Haiwell-HMI",
            timestamp: new Date().getTime(),
            event_id: "diagnostic-no-auth-" + String(new Date().getTime()),
            quality: "partial",
            values: {}
        });
    } catch (jsonError) {
        diagnosticLog("FAIL: JSON.stringify threw an exception: " + String(jsonError));
        return;
    }

    if (typeof testJson !== "string" || testJson.length < 2) {
        diagnosticLog("FAIL: JSON.stringify did not return a JSON string.");
        return;
    }

    diagnosticNativeTagSnapshot();
    diagnosticLog("JSON.stringify PASS; sending one unauthenticated probe to Edge.");

    options.method = "post";
    options.url = "http://192.168.100.189:8081/api/ingest";
    options.headers = {
        "Accept": "application/json",
        "Content-Type": "application/json"
    };
    options.data = testJson;
    options.success = diagnosticResponse;
    options.error = diagnosticResponse;

    try {
        Common.Ajax(options);
        diagnosticLog("Common.Ajax dispatched. Expected response: HTTP 401 (invalid/missing token).");
    } catch (ajaxError) {
        diagnosticLog("FAIL: Common.Ajax threw an exception: " + String(ajaxError));
    }
}

runHmiEdgeConnectivityDiagnostic();
