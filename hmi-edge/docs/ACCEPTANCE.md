# Acceptance

Software acceptance requires original 18 tests, browser navigation/charts/analytics/history/configuration, simulated HMI Push and stale state, CSV download. Exact-head Mac CI required after commit. Native HMI runtime and physical device/OS/network/service acceptance are separate and not inferred from synthetic tests.


Windows LAN deployment acceptance additionally verifies Python compilation, unit tests and a disposable authenticated-ingest smoke test before install; the native `AutomatrixHmiEdge` Windows service runs under its dedicated virtual account with Automatic startup and SCM recovery; administration binds only to loopback; HMI Push and read-only WebView listeners are restricted to the HMI source IP; ingest rejects missing tokens; WebView rejects POST/configuration writes; the production config is forced to `hmi_push`; SQLite `PRAGMA quick_check` and service-restart persistence pass; and the existing Simulator HTTP 8080 and Modbus TCP 502 listeners remain reachable. The previous Task Scheduler runner is left disabled. Physical HMI WebView and first real payload acceptance remain a separate on-device step.
