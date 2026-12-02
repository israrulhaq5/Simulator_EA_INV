// =====================================================================
// AUTOMATRIX HMI EDGE — HAIWELL HTTP HEALTH DIAGNOSTIC
// ES3-compatible. Run ONCE in Haiwell Script Editor, not cyclically.
// This GET test requires no native HMI variables and sends no payload.
// Port 8081 is POST-only ingest. The read-only GET health route is on 8082.
// It verifies HMI -> Windows Edge TCP/8082, Common.Ajax and callback data.
// =====================================================================

function diagnosticLog(message) {
    try {
        Common.logger.log("[AUTOMATRIX EDGE DIAG] " + String(message));
    } catch (e) {
    }
}

function diagnosticHealthCallback(err, res, data) {
    var responseData = null;
    var status = "unknown";
    var raw = "";

    // The captured Haiwell Common.Ajax implementation forwards only
    // options.success to requestUtil. Errors arrive in its first argument.
    if (typeof res !== "undefined" && res !== null) {
        try {
            if (typeof res.status !== "undefined") {
                status = String(res.status);
            } else if (typeof res.statusCode !== "undefined") {
                status = String(res.statusCode);
            }
        } catch (statusError) {
        }
    }

    if (typeof data !== "undefined" && data !== null) {
        responseData = data;
    } else if (typeof res === "string") {
        responseData = res;
    } else if (typeof err === "string") {
        raw = err;
    }

    if (err) {
        diagnosticLog("Common.Ajax callback error: " + String(err));
        raw = raw || String(err);
        var statusMatch = raw.match(/Status Code:\\s*(\\d{3})/i);
        if (statusMatch) {
            status = statusMatch[1];
        }
    }

    if (responseData !== null) {
        if (typeof responseData === "string") {
            raw = responseData;
            try {
                responseData = JSON.parse(responseData);
            } catch (parseError) {
                diagnosticLog("FAIL: Health response is not valid JSON: " + String(parseError));
                diagnosticLog("Raw response: " + raw);
                return;
            }
        }
    }

    diagnosticLog("Health callback received; HTTP status=" + status);

    if (responseData && responseData.ok === true &&
        responseData.app === "Automatrix HMI Edge") {
        diagnosticLog("PASS: Haiwell reached Automatrix HMI Edge /api/health.");
        diagnosticLog("Edge version=" + String(responseData.version));
    } else if (raw.indexOf("Status Code:403") >= 0) {
        diagnosticLog("FAIL: HMI source IP is not authorized for the read-only WebView listener.");
    } else if (raw.indexOf("Status Code:404") >= 0) {
        diagnosticLog("FAIL: Health route was not found on the read-only WebView listener; verify deployed release.");
    } else if (raw.indexOf("Status Code:400") >= 0) {
        diagnosticLog("FAIL: Edge returned HTTP 400 to a body-free GET; inspect URL/method.");
    } else if (err) {
        diagnosticLog("FAIL: HTTP health request did not succeed. Review callback error above.");
    } else {
        diagnosticLog("CHECK: callback arrived; inspect response fields above.");
        if (raw !== "") {
            diagnosticLog("Raw callback data=" + raw);
        }
    }
}

function runHmiEdgeHealthDiagnostic() {
    var options = {};

    if (typeof Common === "undefined" || typeof Common.Ajax !== "function") {
        diagnosticLog("FAIL: Common.Ajax is not available in this script context.");
        return;
    }

    options.method = "get";
    options.url = "http://192.168.100.189:8082/api/health";
    options.headers = {
        "Accept": "application/json",
        "Accept-Encoding": "identity",
        "User-Agent": "HaiwellHMI/3.x HMI-Edge-Diagnostic"
    };
    options.success = diagnosticHealthCallback;

    diagnosticLog("Sending body-free GET /api/health to read-only HMI WebView listener 192.168.100.189:8082.");

    try {
        Common.Ajax(options);
        diagnosticLog("Common.Ajax GET dispatched; expected HTTP 200.");
    } catch (ajaxError) {
        diagnosticLog("FAIL: Common.Ajax threw an exception: " + String(ajaxError));
    }
}

runHmiEdgeHealthDiagnostic();
