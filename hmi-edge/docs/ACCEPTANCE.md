# Acceptance

Software acceptance requires original 18 tests, browser navigation/charts/analytics/history/configuration, simulated HMI Push and stale state, CSV download. Exact-head Mac CI required after commit. Native HMI runtime and physical device/OS/network/service acceptance are separate and not inferred from synthetic tests.


Windows LAN deployment acceptance additionally verifies Python compilation and unit tests before install, automatic startup/restart task, loopback-only admin binding, HMI-IP-only ingest/WebView listeners, ingest token rejection, read-only WebView POST rejection, SQLite `PRAGMA quick_check`, and preservation of any pre-existing Simulator listeners on ports 8080 and 502. Physical HMI WebView and first real payload acceptance remain a separate on-device step.
