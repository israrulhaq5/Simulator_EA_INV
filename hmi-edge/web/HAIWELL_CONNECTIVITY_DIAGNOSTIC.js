// =====================================================================
// AUTOMATRIX HMI EDGE — ONE-SHOT CONNECTIVITY DIAGNOSTIC
// ES3-compatible. Run ONCE in Haiwell Script Editor, not cyclically.
// Sends a deliberately unauthenticated probe; expected HTTP 401.
// This verifies HMI -> Edge TCP/8081, JSON.stringify and Ajax callbacks.
// It deliberately references NO native HMI tags: safe before variable import.
// It cannot create a historian sample and contains no production token.
// =====================================================================

function diagnosticLog(message) {
    try {
        Common.logger.log("[AUTOMATRIX EDGE DIAG] " + String(message));
    } catch (e) {
    }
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

    diagnosticLog("JSON.stringify PASS; no native tags required; sending one unauthenticated probe to Edge.");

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
