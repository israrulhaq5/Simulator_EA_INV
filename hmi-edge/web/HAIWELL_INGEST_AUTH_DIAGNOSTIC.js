// =====================================================================
// AUTOMATRIX HMI EDGE — ONE-SHOT JSON INGEST/AUTH DIAGNOSTIC
// ES3-compatible. Run ONCE in Haiwell Script Editor, not cyclically.
// Sends a valid JSON body without an API token to the ingest-only port.
// It cannot authenticate or create a historian sample.
// Expected: HTTP 401 when HMI Push mode and a server token are configured.
// =====================================================================

function ingestDiagnosticLog(message) {
    try {
        Common.logger.log("[AUTOMATRIX EDGE DIAG] " + String(message));
    } catch (e) {
    }
}

function ingestDiagnosticCallback(err, res, data) {
    var status = "unknown";
    var raw = "";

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

    if (typeof data === "string") {
        raw = data;
    } else if (typeof err !== "undefined" && err !== null) {
        raw = String(err);
    } else if (typeof res === "string") {
        raw = res;
    }

    if (err) {
        ingestDiagnosticLog("Common.Ajax callback error: " + String(err));
        var statusMatch = raw.match(/Status Code:\s*(\d{3})/i);
        if (statusMatch) {
            status = statusMatch[1];
        }
    }

    ingestDiagnosticLog("Ingest callback received; HTTP status=" + status);

    if (status === "401" || raw.indexOf("Status Code:401") >= 0) {
        ingestDiagnosticLog("PASS: Valid JSON reached /api/ingest; Edge rejected the missing token as expected. No historian sample was accepted.");
    } else if (status === "403" || raw.indexOf("Status Code:403") >= 0) {
        ingestDiagnosticLog("CHECK: JSON reached Edge, but no ingest token is configured server-side. No historian sample was accepted.");
    } else if (status === "409" || raw.indexOf("Status Code:409") >= 0) {
        ingestDiagnosticLog("CHECK: JSON reached Edge, but the server is not in Haiwell HMI Push mode. No historian sample was accepted.");
    } else if (status === "400" || raw.indexOf("Status Code:400") >= 0) {
        ingestDiagnosticLog("FAIL: Edge rejected the request body as invalid or empty JSON. Inspect Common.Ajax serialization.");
    } else if (status === "404" || raw.indexOf("Status Code:404") >= 0) {
        ingestDiagnosticLog("FAIL: /api/ingest was not found. Confirm the request uses port 8081, not the read-only WebView port 8082.");
    } else if (status === "200" || raw.indexOf("Status Code:200") >= 0) {
        ingestDiagnosticLog("FAIL: Unexpected HTTP 200 without a token. Stop testing and inspect Edge authentication; this diagnostic must never be accepted.");
    } else if (err) {
        ingestDiagnosticLog("FAIL: POST did not reach an expected authentication response. Review the callback error above.");
    } else {
        ingestDiagnosticLog("CHECK: callback received; inspect HTTP status and response above.");
        if (raw !== "") {
            ingestDiagnosticLog("Response=" + raw);
        }
    }
}

function runHmiEdgeIngestDiagnostic() {
    var options = {};
    var payload = {};

    if (typeof Common === "undefined" || typeof Common.Ajax !== "function") {
        ingestDiagnosticLog("FAIL: Common.Ajax is not available in this script context.");
        return;
    }

    // Valid minimal JSON, intentionally no token and no measurements.
    payload.site = "HMI-EDGE-DIAGNOSTIC";
    payload.source = "Haiwell-HMI-Diagnostic";
    payload.timestamp = new Date().getTime();
    payload.event_id = "hmi-edge-auth-probe-" + String(payload.timestamp);
    payload.quality = "partial";
    payload.values = {};

    options.method = "post";
    options.url = "http://192.168.100.189:8081/api/ingest";
    options.headers = {
        "Accept": "application/json",
        "Content-Type": "application/json"
    };
    options.data = JSON.stringify(payload);
    options.success = ingestDiagnosticCallback;

    ingestDiagnosticLog("Sending one valid JSON POST without API token to 192.168.100.189:8081/api/ingest. No measurements or credentials included.");

    try {
        Common.Ajax(options);
        ingestDiagnosticLog("Common.Ajax POST dispatched; expected HTTP 401 when HMI Push and server token are configured.");
    } catch (ajaxError) {
        ingestDiagnosticLog("FAIL: Common.Ajax threw an exception: " + String(ajaxError));
    }
}

runHmiEdgeIngestDiagnostic();
