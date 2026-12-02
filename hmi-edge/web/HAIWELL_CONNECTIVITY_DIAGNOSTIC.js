// =====================================================================
// AUTOMATRIX HMI EDGE — SINGLE CONNECTIVITY + JSON POST DIAGNOSTIC
// ES3-compatible. Run ONCE in Haiwell Script Editor, not cyclically.
// No native HMI tags are referenced. No API token or measurements sent.
//
// Test order:
//   1) GET 192.168.100.189:8082/api/health  -> expect HTTP 200
//   2) POST 192.168.100.189:8081/api/ingest -> expect HTTP 401
//
// IMPORTANT: Captured Haiwell Common.Ajax source forwards options.data
// directly to requestUtil. This probe passes a plain JS object in data;
// it does NOT pass JSON.stringify(payload) as the request body.
// The POST contains an empty values object and no token, so it must be
// rejected before POLLER.ingest and cannot create a historian sample.
// Port 8081 is POST-only ingest; port 8082 is read-only WebView/health.
// =====================================================================

function edgeDiagLog(message) {
    try {
        Common.logger.log("[AUTOMATRIX EDGE DIAG] " + String(message));
    } catch (e) {
    }
}

function edgeDiagStatus(err, res) {
    var status = "unknown";
    var source = "";

    if (res !== null && typeof res !== "undefined") {
        try {
            if (typeof res.status !== "undefined") {
                status = String(res.status);
            } else if (typeof res.statusCode !== "undefined") {
                status = String(res.statusCode);
            }
        } catch (statusError) {
        }
    }

    if (err) {
        source = String(err);
        var match = source.match(/Status Code:\s*(\d{3})/i);
        if (match) {
            status = match[1];
        }
    }
    return status;
}

function edgeDiagValue(res, data) {
    if (data !== null && typeof data !== "undefined") {
        return data;
    }
    if (typeof res === "string") {
        return res;
    }
    return null;
}

function edgeDiagParse(value) {
    if (value === null || typeof value === "undefined") {
        return null;
    }
    if (typeof value === "string") {
        try {
            return JSON.parse(value);
        } catch (parseError) {
            return null;
        }
    }
    return value;
}

function edgeDiagRaw(value) {
    if (value === null || typeof value === "undefined") {
        return "";
    }
    if (typeof value === "string") {
        return value;
    }
    try {
        return JSON.stringify(value);
    } catch (e) {
        return String(value);
    }
}

// -------------------- TEST 2: JSON POST + AUTH --------------------

function edgeDiagPostCallback(err, res, data) {
    var status = edgeDiagStatus(err, res);
    var value = edgeDiagValue(res, data);
    var raw = edgeDiagRaw(value);

    if (err) {
        edgeDiagLog("POST callback error: " + String(err));
    }
    edgeDiagLog("POST callback received; HTTP status=" + status + "; callback args=" + String(arguments.length));
    if (res !== null && typeof res !== "undefined") {
        edgeDiagLog("POST response metadata=" + edgeDiagRaw(res).substring(0, 500));
    }
    if (data !== null && typeof data !== "undefined") {
        edgeDiagLog("POST response data=" + edgeDiagRaw(data).substring(0, 500));
    }
    if (raw !== "") {
        edgeDiagLog("POST response=" + raw.substring(0, 500));
    }

    if (status === "401") {
        edgeDiagLog("PASS: JSON body parsed; missing API token correctly rejected. No historian sample accepted.");
    } else if (status === "403") {
        edgeDiagLog("CHECK: JSON reached Edge, but server ingest token is not configured. No historian sample accepted.");
    } else if (status === "409") {
        edgeDiagLog("CHECK: JSON reached Edge, but server is not in Haiwell HMI Push mode. No historian sample accepted.");
    } else if (status === "400") {
        edgeDiagLog("FAIL: Edge still received an empty/invalid JSON body. Check Haiwell requestUtil data serialization.");
    } else if (status === "404") {
        edgeDiagLog("FAIL: /api/ingest route not found; verify Windows Edge release and port 8081.");
    } else if (status === "200") {
        edgeDiagLog("FAIL: Unexpected unauthenticated HTTP 200. Stop and inspect Edge authentication immediately.");
    } else if (err) {
        edgeDiagLog("FAIL: POST did not return the expected auth response.");
    } else {
        edgeDiagLog("CHECK: POST callback shape/status unknown; inspect callback values above.");
    }
}

function edgeDiagUtf8Length(value) {
    var bytes = 0;
    var i = 0;
    var code = 0;
    var next = 0;

    for (i = 0; i < value.length; i++) {
        code = value.charCodeAt(i);
        if (code < 128) {
            bytes += 1;
        } else if (code < 2048) {
            bytes += 2;
        } else if (code >= 55296 && code <= 56319 && i + 1 < value.length) {
            next = value.charCodeAt(i + 1);
            if (next >= 56320 && next <= 57343) {
                bytes += 4;
                i++;
            } else {
                bytes += 3;
            }
        } else {
            bytes += 3;
        }
    }
    return bytes;
}

function edgeDiagRunPost() {
    var payload = {};
    var options = {};
    var jsonCheck = "";
    var jsonBytes = 0;

    payload.site = "HMI-EDGE-DIAGNOSTIC";
    payload.source = "Haiwell-HMI-Diagnostic";
    payload.timestamp = new Date().getTime();
    payload.event_id = "hmi-edge-auth-probe-" + String(payload.timestamp);
    payload.quality = "partial";
    payload.values = {};

    // Build a raw JSON string. The captured Common.Ajax wrapper forwards
    // options.data to requestUtil, but the Edge server requires Content-Length.
    // Explicit length prevents a chunked/unknown-length request being treated
    // as an empty body by BaseHTTPRequestHandler._read_json().
    try {
        jsonCheck = JSON.stringify(payload);
    } catch (jsonError) {
        edgeDiagLog("FAIL: JSON.stringify failed locally: " + String(jsonError));
        return;
    }

    if (typeof jsonCheck !== "string" || jsonCheck.length < 2) {
        edgeDiagLog("FAIL: JSON.stringify did not produce a JSON string.");
        return;
    }

    jsonBytes = edgeDiagUtf8Length(jsonCheck);
    if (jsonBytes < 1 || jsonBytes > 65536) {
        edgeDiagLog("FAIL: JSON UTF-8 body length outside Edge limit: " + String(jsonBytes));
        return;
    }

    options.method = "POST";
    options.url = "http://192.168.100.189:8081/api/ingest";
    options.headers = {
        "Accept": "application/json",
        "Content-Type": "application/json; charset=UTF-8",
        "Content-Length": String(jsonBytes),
        "Connection": "close"
    };
    options.data = jsonCheck;
    options.success = edgeDiagPostCallback;

    edgeDiagLog("PASS: Local JSON.stringify check; UTF-8 Content-Length=" + String(jsonBytes));
    edgeDiagLog("POST sends raw JSON string with explicit Content-Length; token omitted; values empty.");
    edgeDiagLog("Sending one unauthenticated POST to 192.168.100.189:8081/api/ingest.");

    try {
        Common.Ajax(options);
        edgeDiagLog("Common.Ajax POST dispatched; expected HTTP 401 if HMI Push and server token are configured.");
    } catch (ajaxError) {
        edgeDiagLog("FAIL: Common.Ajax POST threw: " + String(ajaxError));
    }
}

// -------------------- TEST 1: GET HEALTH --------------------

function edgeDiagHealthCallback(err, res, data) {
    var status = edgeDiagStatus(err, res);
    var value = edgeDiagValue(res, data);
    var parsed = edgeDiagParse(value);

    if (err) {
        edgeDiagLog("GET callback error: " + String(err));
    }
    edgeDiagLog("GET health callback received; HTTP status=" + status);

    if (parsed && parsed.ok === true && parsed.app === "Automatrix HMI Edge") {
        edgeDiagLog("PASS: Haiwell reached Automatrix HMI Edge /api/health.");
        edgeDiagLog("Edge version=" + String(parsed.version));
        edgeDiagRunPost();
    } else if (status === "200") {
        edgeDiagLog("CHECK: HTTP 200 received but health JSON shape was not recognized.");
        edgeDiagLog("Response=" + edgeDiagRaw(value).substring(0, 500));
    } else if (status === "403") {
        edgeDiagLog("FAIL: HMI source IP is not authorized for the read-only WebView listener.");
    } else if (status === "404") {
        edgeDiagLog("FAIL: Health route not found on port 8082; verify deployed Edge release.");
    } else if (err) {
        edgeDiagLog("FAIL: GET health did not succeed; POST skipped.");
    } else {
        edgeDiagLog("FAIL: Health response not recognized; POST skipped.");
        edgeDiagLog("Response=" + edgeDiagRaw(value).substring(0, 500));
    }
}

function runAutomatrixHmiEdgeDiagnostic() {
    var options = {};

    if (typeof JSON === "undefined" || typeof JSON.stringify !== "function") {
        edgeDiagLog("FAIL: JSON.stringify is unavailable in this Haiwell script context.");
        return;
    }
    if (typeof Common === "undefined" || typeof Common.Ajax !== "function") {
        edgeDiagLog("FAIL: Common.Ajax is unavailable in this script context.");
        return;
    }

    options.method = "get";
    options.url = "http://192.168.100.189:8082/api/health";
    options.headers = {
        "Accept": "application/json",
        "Accept-Encoding": "identity",
        "User-Agent": "HaiwellHMI/3.x HMI-Edge-Diagnostic"
    };
    options.success = edgeDiagHealthCallback;

    edgeDiagLog("Starting combined diagnostic: GET health first, then one safe unauthenticated JSON POST.");
    edgeDiagLog("GET /api/health -> 192.168.100.189:8082.");

    try {
        Common.Ajax(options);
        edgeDiagLog("Common.Ajax GET dispatched; expected HTTP 200.");
    } catch (ajaxError) {
        edgeDiagLog("FAIL: Common.Ajax GET threw: " + String(ajaxError));
    }
}

runAutomatrixHmiEdgeDiagnostic();
