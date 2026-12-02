// AUTOMATRIX HMI AIO — generic HMI Edge push (Haiwell ES3)
// No native tag names are assumed. Keep both gates false until the actual
// HMI AIO variable map is bound, locally compiled and a real sample accepted.
var EDGE_URL = "http://192.168.100.189:8081/api/ingest";
var EDGE_API_TOKEN = "PASTE_THE_EDGE_INGEST_TOKEN_HERE";
var EDGE_SITE = "Main Site";
var EDGE_SOURCE = "Haiwell-HMI-AIO";
var EDGE_PUSH_ENABLED = false;
var EDGE_MAPPING_CONFIRMED = false;
var EDGE_MAX_PAYLOAD_BYTES = 65536;
var EDGE_MAX_METRICS = 100;
var EDGE_MAX_RETRIES = 2;
var EDGE_EVENT_SEQUENCE = 0;
var EDGE_IN_FLIGHT = false;

// HMI AIO NATIVE VARIABLE ADAPTER — only place to bind local tags.
// It intentionally returns null until the real native variable map is known.
// Do not paste PV-DG tags here or create legacy variables to satisfy this.
var HMI_AIO_NATIVE_ADAPTER = {
    readSnapshot: function () {
        return null;
    }
};

function edgeLog(message) {
    try {
        if (typeof Common !== "undefined" && Common.logger &&
            typeof Common.logger.log === "function") {
            Common.logger.log("%s %s", "[AUTOMATRIX EDGE]", String(message));
        }
    } catch (ignored) {
    }
}

function edgeIsArray(value) {
    return Object.prototype.toString.call(value) === "[object Array]";
}

function edgeIsFiniteNumber(value) {
    return typeof value === "number" && isFinite(value);
}

function edgeTrim(value) {
    return String(value).replace(/^\s+|\s+$/g, "");
}

function edgeValidKey(value) {
    return /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(String(value));
}

function edgeUtf8ByteLength(value) {
    var bytes = 0;
    var index = 0;
    var code = 0;
    var next = 0;
    for (index = 0; index < value.length; index = index + 1) {
        code = value.charCodeAt(index);
        if (code < 128) {
            bytes = bytes + 1;
        } else if (code < 2048) {
            bytes = bytes + 2;
        } else if (code >= 55296 && code <= 56319 && index + 1 < value.length) {
            next = value.charCodeAt(index + 1);
            if (next >= 56320 && next <= 57343) {
                bytes = bytes + 4;
                index = index + 1;
            } else {
                bytes = bytes + 3;
            }
        } else {
            bytes = bytes + 3;
        }
    }
    return bytes;
}

function edgeBuildPayload(snapshot) {
    var payload = {};
    var values = {};
    var metrics;
    var metric;
    var key;
    var unit;
    var label;
    var quality;
    var timestamp;
    var site;
    var source;
    var count = 0;
    var missing = false;
    var index;

    if (!snapshot || typeof snapshot !== "object") {
        return null;
    }
    metrics = snapshot.metrics;
    if (!edgeIsArray(metrics) || metrics.length < 1 ||
        metrics.length > EDGE_MAX_METRICS) {
        return null;
    }

    quality = snapshot.quality;
    if (quality !== "good" && quality !== "partial" && quality !== "bad") {
        quality = "partial";
    }

    for (index = 0; index < metrics.length; index = index + 1) {
        metric = metrics[index];
        if (!metric || typeof metric !== "object") {
            missing = true;
            continue;
        }
        key = edgeTrim(metric.key === null || typeof metric.key === "undefined" ? "" : metric.key);
        if (!edgeValidKey(key) || Object.prototype.hasOwnProperty.call(values, key)) {
            missing = true;
            continue;
        }
        if (!edgeIsFiniteNumber(metric.value)) {
            missing = true;
            continue;
        }
        unit = metric.unit === null || typeof metric.unit === "undefined" ? "" : edgeTrim(metric.unit);
        label = metric.label === null || typeof metric.label === "undefined" ? key : edgeTrim(metric.label);
        if (unit.length > 12) {
            unit = unit.substring(0, 12);
            missing = true;
        }
        if (label.length > 48) {
            label = label.substring(0, 48);
        }
        values[key] = { value: metric.value, unit: unit, label: label };
        count = count + 1;
    }

    if (count < 1) {
        return null;
    }
    if (missing && quality === "good") {
        quality = "partial";
    }

    timestamp = edgeIsFiniteNumber(snapshot.timestamp) ? snapshot.timestamp : (new Date()).getTime();
    site = snapshot.site === null || typeof snapshot.site === "undefined" ? EDGE_SITE : edgeTrim(snapshot.site);
    source = snapshot.source === null || typeof snapshot.source === "undefined" ? EDGE_SOURCE : edgeTrim(snapshot.source);
    if (site.length < 1) {
        site = EDGE_SITE;
        quality = "partial";
    }
    if (source.length < 1) {
        source = EDGE_SOURCE;
        quality = "partial";
    }
    if (site.length > 64) {
        site = site.substring(0, 64);
        quality = "partial";
    }
    if (source.length > 48) {
        source = source.substring(0, 48);
        quality = "partial";
    }

    EDGE_EVENT_SEQUENCE = EDGE_EVENT_SEQUENCE + 1;
    payload.schema_version = "1.0";
    payload.site = site;
    payload.source = source;
    payload.timestamp = timestamp;
    payload.event_id = source + "-" + String(timestamp) + "-" + String(EDGE_EVENT_SEQUENCE);
    payload.quality = quality;
    // The installed Edge v2 API calls its keyed metrics map "values".
    payload.values = values;
    return payload;
}

// Haiwell may place the HTTP status in the error string instead of response.
function edgeResponseStatus(error, response, result) {
    var candidates = [response, result, error];
    var candidate;
    var status;
    var index;
    var message = "";

    for (index = 0; index < candidates.length; index = index + 1) {
        candidate = candidates[index];
        if (!candidate || typeof candidate !== "object") {
            continue;
        }
        status = candidate.status;
        if (typeof status === "undefined" || status === null) {
            status = candidate.statusCode;
        }
        if (typeof status === "undefined" || status === null) {
            status = candidate.responseCode;
        }
        if (typeof status === "string" && /^\d{3}$/.test(status)) {
            status = Number(status);
        }
        if (edgeIsFiniteNumber(status) && status >= 100 && status <= 599) {
            return status;
        }
    }

    // Haiwell may report HTTP failures in the first callback argument
    // (for example, "Status Code: 401") without a response object.
    if (error) {
        message = String(error);
        var match = message.match(/Status Code:\s*(\d{3})/i);
        if (!match) {
            match = message.match(/HTTP(?:\s+status)?[\s:=]+(\d{3})/i);
        }
        if (match) {
            return Number(match[1]);
        }
    }
    return 0;
}

function edgeRetryable(error, response, result) {
    var status = edgeResponseStatus(error, response, result);
    if (status === 408 || status === 429) {
        return true;
    }
    if (status >= 500 && status <= 599) {
        return true;
    }
    if (status >= 400 && status < 500) {
        return false;
    }
    if (error) {
        return true;
    }
    return false;
}

function edgeHandleResponse(error, response, data, payload, body, attempt) {
    var result = data;
    var shouldRetry = false;

    if (error) {
        edgeLog("Transport callback reported an error.");
        shouldRetry = edgeRetryable(error, response, null);
        if (!shouldRetry) {
            edgeLog("Edge rejected the HMI AIO sample; check status and configuration.");
        }
    } else {
        if (typeof result === "string") {
            try {
                result = JSON.parse(result);
            } catch (parseError) {
                edgeLog("Edge returned an unreadable response.");
                shouldRetry = true;
            }
        } else if (typeof result === "undefined" && response &&
                   typeof response === "object" &&
                   (response.ok === true || response.ok === false)) {
            result = response;
        }

        if (!shouldRetry && result && result.ok === true) {
            if (result.duplicate === true) {
                edgeLog("Duplicate event acknowledged; no additional retry.");
            } else {
                edgeLog("Edge accepted the HMI AIO sample.");
            }
            EDGE_IN_FLIGHT = false;
            return;
        }
        if (!shouldRetry) {
            shouldRetry = edgeRetryable(null, response, result);
            if (!shouldRetry) {
                edgeLog("Edge rejected the HMI AIO sample; check status and configuration.");
            }
        }
    }

    EDGE_IN_FLIGHT = false;
    if (shouldRetry && attempt < EDGE_MAX_RETRIES) {
        edgeLog("Retrying the same event with its original event ID.");
        edgeTransmit(payload, body, attempt + 1);
        return;
    }
    if (shouldRetry) {
        edgeLog("Retry limit reached; the next scheduled run may send a new sample.");
    }
}

function edgeTransmit(payload, body, attempt) {
    var options = {};
    var completed = false;
    if (EDGE_IN_FLIGHT) {
        return;
    }
    if (typeof Common === "undefined" || typeof Common.Ajax !== "function") {
        edgeLog("Common.Ajax is unavailable; upload skipped.");
        return;
    }

    EDGE_IN_FLIGHT = true;
    options.method = "post";
    options.url = EDGE_URL;
    options.headers = {
        "Accept": "application/json",
        "Content-Type": "application/json; charset=UTF-8",
        "Content-Length": String(edgeUtf8ByteLength(body)),
        "Connection": "close",
        "X-API-Key": EDGE_API_TOKEN
    };
    options.data = body;
    options.success = function (error, response, data) {
        if (completed) {
            return;
        }
        completed = true;
        edgeHandleResponse(error, response, data, payload, body, attempt);
    };
    try {
        Common.Ajax(options);
    } catch (ajaxError) {
        if (!completed) {
            completed = true;
            edgeHandleResponse(ajaxError, null, null, payload, body, attempt);
        }
    }
}

function pushToAutomatrixEdge() {
    var snapshot;
    var payload;
    var body;
    var bytes;

    if (EDGE_PUSH_ENABLED !== true || EDGE_MAPPING_CONFIRMED !== true) {
        edgeLog("Push disabled. Keep disabled until the HMI AIO adapter is mapped and verified.");
        return;
    }
    if (EDGE_API_TOKEN === "PASTE_THE_EDGE_INGEST_TOKEN_HERE" ||
        typeof EDGE_API_TOKEN !== "string" || EDGE_API_TOKEN.length < 16) {
        edgeLog("Push disabled. Configure the private 16+ character token locally.");
        return;
    }
    if (EDGE_IN_FLIGHT) {
        edgeLog("Previous request is still in flight; this cycle is skipped.");
        return;
    }
    if (!HMI_AIO_NATIVE_ADAPTER ||
        typeof HMI_AIO_NATIVE_ADAPTER.readSnapshot !== "function") {
        edgeLog("Native adapter is not configured; upload skipped.");
        return;
    }
    try {
        snapshot = HMI_AIO_NATIVE_ADAPTER.readSnapshot();
    } catch (adapterError) {
        edgeLog("Native adapter read failed; upload skipped.");
        return;
    }

    payload = edgeBuildPayload(snapshot);
    if (!payload) {
        edgeLog("No valid native metrics; upload skipped without zero substitution.");
        return;
    }
    body = JSON.stringify(payload);
    bytes = edgeUtf8ByteLength(body);
    if (bytes < 1 || bytes > EDGE_MAX_PAYLOAD_BYTES) {
        edgeLog("Payload is outside the configured 64 KiB request limit.");
        return;
    }
    edgeTransmit(payload, body, 0);
}

// One invocation takes one snapshot and performs bounded retries.
// Schedule cyclic execution only after local compile and first real sample.
pushToAutomatrixEdge();
