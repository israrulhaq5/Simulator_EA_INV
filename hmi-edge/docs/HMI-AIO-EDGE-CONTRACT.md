# HMI AIO → Automatrix HMI Edge integration contract

**Contract version:** 1.0  
**Status:** generic script, contract and exact-head software CI PASS; native production mapping and authenticated real sample pending  
**Target:** blank native HMI AIO.hwdev  
**Edge endpoint:** http://192.168.100.189:8081/api/ingest

## Source audit and separation

- PR #44 is the Windows deployment/SQLite ACL and HTTP probe hardening baseline. Its installer changes are retained.
- PR #46 is a historical PV-DG implementation reference. Its native adapter is not valid for the blank HMI AIO project.
- The active HMI AIO script has no PV-DG group, tag or configuration-variable references.
- The native Haiwell project is not changed by this repository work.
- Existing Windows config, token, SQLite files, listeners and deployed services are outside this change.

## Versioned payload

The deployed Edge v2 ingest endpoint accepts a JSON object with these fields:

| Field | Type | Rule |
|---|---|---|
| schema_version | string | Contract version, currently 1.0 |
| site | string | Site identity, max 64 characters |
| source | string | HMI/source identity, max 48 characters |
| timestamp | number | Unix epoch milliseconds |
| event_id | string | Stable unique identity for one snapshot and all its retries |
| quality | string | good, partial or bad |
| values | object | Keyed metric map; 1–100 valid metrics |

Each values entry uses the metric key as its stable identifier and contains:

~~~json
{
  "active_power": {
    "value": 12.5,
    "unit": "kW",
    "label": "Active power"
  }
}
~~~

Metric keys follow ^[A-Za-z][A-Za-z0-9_]{0,39}$. Values must be finite JSON numbers; booleans, strings, null and missing values are not measurements. Units are limited to 12 characters and labels to 48 characters. The values property is the deployed API's name for the metrics map; this preserves compatibility with the installed Windows Edge release without a backend or database migration.

## Request framing and authentication

- Method: POST
- URL: http://192.168.100.189:8081/api/ingest
- Transport: Haiwell Common.Ajax(options)
- Body: raw JSON.stringify(payload) string
- Content-Type: application/json; charset=UTF-8
- Content-Length: UTF-8 byte count, not JavaScript character count
- Connection: close
- X-API-Key: private HMI Edge ingest token; configure locally, never commit or log it
- Maximum body: 65,536 UTF-8 bytes
- Maximum metrics: 100

The request format follows the verified Haiwell Common.Ajax callback/option shape already used by the installed Edge integration. The script handles the callback as success(error, response, data).

## Missing values and quality

- Null, undefined, non-number, invalid-key and duplicate-key metrics are omitted.
- A sample marked good is downgraded to partial if any requested metric is missing/invalid.
- An explicit numeric zero is retained; the script never manufactures a zero for a missing tag.
- If no valid metrics remain, no request is sent.
- Source-declared partial or bad quality is never upgraded.
- No derived totals or averages are fabricated by the transport. Add only metrics the native project actually calculates and validates.

## Retry and duplicate behavior

- Transient callback errors, HTTP 408/429 and HTTP 5xx responses are retried at most twice after the initial attempt. HTTP status is parsed from response objects, error objects (`status`/`statusCode`) and Haiwell error strings.
- Validation/authentication failures such as HTTP 400/401 and other terminal 4xx responses are not retried.
- Every retry reuses the exact serialized body and original event_id.
- Edge deduplication acknowledges an already accepted event as duplicate=true; that acknowledgement is terminal and is not retried.
- Only one request may be in flight per script runtime.
- Logs contain outcome summaries only; token, body and raw response are never logged.

## Native adapter boundary

The script's only native mapping point is HMI_AIO_NATIVE_ADAPTER.readSnapshot(). It currently returns null, so the default artifact compiles without assumptions about native variables and cannot transmit fabricated values.

After the owner supplies the actual HMI AIO variable map, edit only this adapter to return site, source, timestamp, quality and an array of { key, value, unit, label } records. Actual native values only; unavailable values remain null/undefined.

Do not add old PV-DG variables to HMI AIO. Do not enable the push/mapping flags until the adapter uses real local tags, the project compiles and a one-shot authenticated sample is verified.

## Current owner-side acceptance evidence — 2026-12-02

- The actual Haiwell runtime has read the test variable EDGE_TEST.TestValue; changing test values appeared in the adapter log and local JSON payload construction (262–263 bytes). This is a test probe, not the production variable map.
- Actual Haiwell GET /api/health on port 8082 returned HTTP 200.
- The one-shot tokenless JSON POST to port 8081 returned HTTP 401 after Edge parsed the JSON body and rejected the missing API token. It contained no measurements and created no sample.
- Exact-head self-hosted Mac Backend CI [46864973555](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864973555) PASS on branch head `15d6956d902770702c96cad51f5c43af89d58243`; Chromium browser acceptance [46864861557](https://github.com/israrulhaq5/Simulator_EA_INV/actions/runs/46864861557) PASS on HMI Edge subtree head `a35a6d3059bd14d2acf51aefd4963520afcd76f1`.
- The native Drive folder now contains updated .hwdev and .hwrun artifacts, but their presence is not accepted as compiler evidence without the Haiwell compile result/log.

No authenticated production POST has been accepted. Keep both production gates false until native compile, actual production tag binding and a manually triggered authenticated real sample are verified and the owner approves.

## Local HMI import and compile

1. Open the blank HMI AIO.hwdev project in Haiwell.
2. Create a new JavaScript Script Task and import the complete contents of HAIWELL_AJAX_INTEGRATION.js from hmi-edge/web/.
3. Keep EDGE_PUSH_ENABLED = false and EDGE_MAPPING_CONFIRMED = false. Do not configure the production token yet.
4. Compile the native project. The unbound adapter has no references to undefined native variables.
5. Supply/confirm the actual HMI AIO variable map. Update only HMI_AIO_NATIVE_ADAPTER.readSnapshot() with those exact variable names and verified units.
6. Configure the private token locally (never in Git), verify one manual snapshot and one authenticated accepted payload.
7. Only after the first real sample appears on Edge and the owner approves, set both gates true and schedule the cyclic task. Do not enable unattended cyclic push before acceptance.

**Local compile and first authenticated real-sample acceptance are owner-side checks.** Automated Mac tests cannot compile the proprietary .hwdev project or prove that the panel's native variable names exist.


## PMO continuation — local authentication handoff (2026-12-02)

- [Verified local credential handoff and field acceptance](../../docs/hmi-edge/LOCAL-AUTH-HANDOFF.md). Existing token location confirmed from installer and server source; no credential retrieved, printed or rotated by PMO.
- Native test-variable runtime and JSON generation are accepted as probe evidence only. Full current native compile, real production tag map and authenticated genuine sample remain pending.
- Manual authenticated acceptance with scheduler OFF is distinct from approval of unattended cyclic push. Do not save a plaintext credential in shared/synced project artifacts.
- Windows installer currently prints the credential; source hardening remains open. No Windows configuration, database, native project or Simulator service changed.
