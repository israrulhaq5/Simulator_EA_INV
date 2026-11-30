import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRightLeft,
  CirclePlus,
  FlaskConical,
  LayoutGrid,
  List,
  LoaderCircle,
  Play,
  Power,
  RefreshCw,
  Save,
  Search,
  Square,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ErrorBanner, EmptyState, KeyValue } from "@/components/common/Feedback";
import { Field, Select, SwitchRow } from "@/components/common/FormControls";
import { SearchableSelect } from "@/components/common/SearchableSelect";
import { api } from "@/lib/api";
import { formatValue } from "@/lib/formatters";

// One shared Modbus TCP endpoint; profiles may own multiple explicit Slave IDs.
const MODBUS_TCP_PORT = 502;
const WILDCARD_HOSTS = ["0.0.0.0", "::"];

function hostsOverlap(left, right) {
  return left === right || WILDCARD_HOSTS.includes(left) || WILDCARD_HOSTS.includes(right);
}

function sameEndpoint(left, right) {
  return Number(left.port) === Number(right.port) && hostsOverlap(left.host, right.host);
}
// Rows rendered in the live values table before asking the user to filter.
const VALUE_ROW_LIMIT = 300;

const simulatorIdentifier = (key) => `${key}-simulator`;

function formFromStatus(device, previous = {}) {
  return {
    host: device.host ?? previous.host ?? "0.0.0.0",
    port: String(device.port ?? previous.port ?? MODBUS_TCP_PORT),
    unitId: String(device.unitId ?? previous.unitId ?? ""),
    unitIds: Array.isArray(device.unitIds) && device.unitIds.length > 0
      ? device.unitIds.map(Number)
      : [Number(device.unitId ?? previous.unitId ?? 1)],
    updateIntervalMs: String(device.updateIntervalMs ?? previous.updateIntervalMs ?? 1000),
    ratingKw: String(device.options?.ratingKw ?? previous.ratingKw ?? 100),
    availabilityPct: String(device.options?.availabilityPct ?? previous.availabilityPct ?? 80),
    loadKw: String(device.options?.loadKw ?? previous.loadKw ?? 100),
    mpptCount: String(device.options?.mpptCount ?? previous.mpptCount ?? 4),
    stringCount: String(device.options?.stringCount ?? previous.stringCount ?? 4),
    ratedCurrentA: String(device.options?.ratedCurrentA ?? previous.ratedCurrentA ?? 1000),
    ratedVoltageV: String(device.options?.ratedVoltageV ?? previous.ratedVoltageV ?? 230),
    ratedFrequencyHz: String(device.options?.ratedFrequencyHz ?? previous.ratedFrequencyHz ?? 50),
    maxReadQuantity: String(device.options?.maxReadQuantity ?? previous.maxReadQuantity ?? ""),
    limit: previous.limit ?? "100",
  };
}

function UnitIdMultiSelect({ value, primaryId, onChange, occupiedBy = {} }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = Array.isArray(value) ? value : [];
  const ids = Array.from({ length: 247 }, (_, index) => index + 1);
  const needle = search.trim().toLowerCase();
  const visibleIds = ids.filter((unitId) => {
    const owner = occupiedBy[unitId];
    return !needle || String(unitId).includes(needle) || String(owner || "").toLowerCase().includes(needle);
  });
  const toggle = (unitId, checked) => {
    if (checked) {
      onChange([...new Set([...selected, unitId])].sort((a, b) => a - b));
      return;
    }
    if (selected.length === 1) return;
    onChange(selected.filter((candidate) => candidate !== unitId));
  };

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        className="w-full justify-between font-normal"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
      >
        <span>{selected.length} Slave ID{selected.length === 1 ? "" : "s"} selected</span>
        <span className="max-w-[65%] truncate text-xs text-slate-500">
          {selected.join(", ")}
        </span>
      </Button>
      {open && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search Slave ID (1–247)"
              aria-label="Search Slave IDs"
              className="min-w-[180px] flex-1"
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={selected.length <= 1}
              onClick={() => onChange([selected.includes(primaryId) ? primaryId : selected[0]])}
            >
              Keep primary
            </Button>
          </div>
          <div className="grid max-h-48 grid-cols-4 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-6">
            {visibleIds.map((unitId) => {
              const owner = occupiedBy[unitId];
              const checked = selected.includes(unitId);
              return (
                <label
                  key={unitId}
                  className={`flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs ${owner && !checked ? "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400" : "cursor-pointer border-slate-200 hover:bg-slate-50"}`}
                  title={owner && !checked ? `Already assigned to ${owner}` : `Slave ID ${unitId}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={Boolean(owner && !checked)}
                    onChange={(event) => toggle(unitId, event.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="font-mono">{unitId}</span>
                  {owner && !checked && <span className="truncate text-[9px]">used</span>}
                </label>
              );
            })}
            {visibleIds.length === 0 && (
              <p className="col-span-full py-3 text-center text-xs text-slate-500">No matching Slave IDs.</p>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            Select one or more IDs. IDs assigned to another profile are disabled; edit that profile first to free an ID.
            At least one ID must remain selected.
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {selected.map((unitId) => (
          <Badge
            key={unitId}
            variant={unitId === primaryId ? "default" : "secondary"}
            className="font-mono"
            title={unitId === primaryId ? "Primary EMS polling Slave ID" : "Additional Slave ID"}
          >
            {unitId}{unitId === primaryId ? " · primary" : ""}
          </Badge>
        ))}
      </div>
    </div>
  );
}

function deviceLabel(device) {
  return device?.capabilities?.profile?.name || device?.deviceType || device?.key || "Device";
}

function describeCapabilities(capabilities) {
  if (!capabilities) return "";
  const reads = capabilities.readFunctionCodes.map((code) => `FC${String(code).padStart(2, "0")}`).join("/");
  const writes = capabilities.writeFunctionCodes.map((code) => `FC${String(code).padStart(2, "0")}`).join("/");
  return `Reads ${reads}; writes ${writes}.`;
}

export function SimulatorView({ devices, profiles, notify, onForwardProfile, onRefresh }) {
  const [status, setStatus] = useState(null);
  const [forms, setForms] = useState({});
  const [values, setValues] = useState({});
  const valuesRef = useRef(values);
  const [working, setWorking] = useState({});
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const [formErrors, setFormErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [valuesLoading, setValuesLoading] = useState(true);
  const [valuesError, setValuesError] = useState("");
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [valuesKey, setValuesKey] = useState("em500");
  const [valuesFilter, setValuesFilter] = useState("");
  const [deviceSearch, setDeviceSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [viewMode, setViewMode] = useState("grid");
  const [expandedDevices, setExpandedDevices] = useState({});

  useEffect(() => {
    valuesRef.current = values;
  }, [values]);

  // Devices exactly as the backend runtime reports them, ordered by Unit ID.
  const deviceEntries = useMemo(
    () =>
      Object.entries(status?.devices || {}).sort(
        ([, left], [, right]) => Number(left.unitId) - Number(right.unitId),
      ),
    [status],
  );
  const deviceKeys = useMemo(() => deviceEntries.map(([key]) => key), [deviceEntries]);
  const deviceKeysSignature = deviceKeys.join("|");
  const activeValuesKey = deviceKeys.includes(valuesKey)
    ? valuesKey
    : deviceKeys[0] || "";

  const load = useCallback(async ({ initial = false } = {}) => {
    if (initial) setLoading(true);
    else setRefreshing(true);

    try {
      const response = await api.getSimulator();
      const nextDevices = response.data?.devices || {};
      setStatus(response.data);
      setForms((current) => {
        const next = { ...current };
        for (const [key, device] of Object.entries(nextDevices)) {
          next[key] = formFromStatus(device, current[key]);
        }
        return next;
      });
      setError("");
      setPollError("");
      setLastUpdatedAt(Date.now());
    } catch (loadError) {
      setError(loadError?.message || "Unable to load the simulator status.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load({ initial: true });
  }, [load]);

  useEffect(() => {
    if (activeValuesKey && activeValuesKey !== valuesKey) {
      setValuesKey(activeValuesKey);
    }
  }, [activeValuesKey, valuesKey]);

  // Refresh one selected register snapshot plus EM500 tariff state, not all
  // 32 value endpoints. Status and values fail independently.
  useEffect(() => {
    if (!deviceKeysSignature) return undefined;

    let cancelled = false;
    let timer;
    let failures = 0;
    const availableKeys = new Set(deviceKeysSignature.split("|"));
    const valueKeys = [...new Set([activeValuesKey, "em500"].filter((key) => availableKeys.has(key)))];

    setValuesLoading(
      Boolean(activeValuesKey) &&
        !Object.prototype.hasOwnProperty.call(valuesRef.current, activeValuesKey),
    );

    const tick = async () => {
      if (cancelled) return;

      if (!document.hidden) {
        const [statusResult, ...valueResults] = await Promise.allSettled([
          api.getSimulator(),
          ...valueKeys.map((key) => api.getSimulatorValues(key)),
        ]);

        if (cancelled) return;

        const statusOk = statusResult.status === "fulfilled";
        if (statusOk) {
          setStatus(statusResult.value.data);
          setError("");
          setPollError("");
          setLastUpdatedAt(Date.now());
        } else {
          setPollError(statusResult.reason?.message || "Unable to refresh simulator status.");
        }

        let selectedValuesOk = true;
        valueResults.forEach((result, index) => {
          const key = valueKeys[index];
          if (result.status === "fulfilled") {
            setValues((current) => ({
              ...current,
              [key]: result.value.data || [],
            }));
            if (key === activeValuesKey) {
              setValuesLoading(false);
              setValuesError("");
            }
          } else if (key === activeValuesKey) {
            selectedValuesOk = false;
            setValuesLoading(false);
            setValuesError(result.reason?.message || "Unable to refresh register values.");
          }
        });

        failures = statusOk && selectedValuesOk ? 0 : failures + 1;
      }

      timer = setTimeout(tick, failures >= 3 ? 15000 : 3000);
    };

    timer = setTimeout(tick, 750);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [deviceKeysSignature, activeValuesKey]);

  const profileFor = useCallback(
    (key) => {
      const identifier = status?.devices?.[key]?.capabilities?.profile?.identifier;
      return identifier ? profiles.find((profile) => profile.identifier === identifier) : undefined;
    },
    [profiles, status],
  );

  const linkedDevices = useMemo(
    () =>
      Object.fromEntries(
        deviceKeysSignature.split("|").filter(Boolean).map((key) => [
          key,
          devices.find((device) => device.identifier === simulatorIdentifier(key)),
        ]),
      ),
    [devices, deviceKeysSignature],
  );

  // Every selected Slave ID must belong to exactly one profile on the shared endpoint.
  const unitConflicts = useMemo(() => {
    const conflicts = {};
    for (const [key, form] of Object.entries(forms)) {
      const selectedIds = form.unitIds || [Number(form.unitId)];
      for (const [otherKey, other] of Object.entries(forms)) {
        if (otherKey === key || !sameEndpoint(other, form)) continue;
        const otherIds = other.unitIds || [Number(other.unitId)];
        const duplicate = selectedIds.find((unitId) => otherIds.includes(Number(unitId)));
        if (duplicate !== undefined) {
          conflicts[key] = { deviceKey: otherKey, unitId: Number(duplicate) };
          break;
        }
      }
    }
    return conflicts;
  }, [forms]);

  const filteredDeviceEntries = useMemo(() => {
    const needle = deviceSearch.trim().toLowerCase();
    return deviceEntries.filter(([key, device]) => {
      const role = device.capabilities?.role || "other";
      const state = device.state || "STOPPED";
      if (roleFilter !== "all" && role !== roleFilter) return false;
      if (stateFilter !== "all" && state !== stateFilter) return false;
      if (!needle) return true;
      const haystack = [
        key,
        deviceLabel(device),
        device.capabilities?.profile?.identifier,
        device.host,
        device.port,
        device.unitId,
        ...(device.unitIds || []).map(String),
        role,
        state,
      ].filter(Boolean).join(" ").toLowerCase();
      return haystack.includes(needle);
    });
  }, [deviceEntries, deviceSearch, roleFilter, stateFilter]);

  const run = async (deviceKey, operation, successMessage, action = "action") => {
    setWorking((current) => ({ ...current, [deviceKey]: action }));
    setError("");
    try {
      const response = await operation();
      if (response?.data) {
        setStatus((current) => current ? ({
          ...current,
          devices: { ...current.devices, [deviceKey]: response.data },
        }) : current);
      }
      const synced = response?.meta?.syncedDevice;
      const message = synced
        ? `${successMessage} (linked EMS device ${synced.identifier} synced to the primary Slave ID.)`
        : successMessage;
      notify(
        response?.syncWarning ? `${message} ${response.syncWarning}` : message,
        response?.syncWarning ? "error" : "success",
      );
      return response;
    } catch (operationError) {
      setError(operationError?.message || "Simulator operation failed.");
      notify(operationError?.message || "Simulator operation failed.", "error");
      return null;
    } finally {
      setWorking((current) => {
        const next = { ...current };
        delete next[deviceKey];
        return next;
      });
    }
  };

  const save = (deviceKey) => {
    const form = forms[deviceKey];
    const device = status?.devices?.[deviceKey];
    if (!form || !device) return undefined;

    const validationErrors = [];
    const checkNumber = (field, label, min, max, integer = false, optional = false) => {
      const raw = String(form[field] ?? "").trim();
      if (optional && raw === "") return;
      const value = Number(raw);
      if (
        !Number.isFinite(value) ||
        value < min ||
        value > max ||
        (integer && !Number.isInteger(value))
      ) {
        validationErrors.push(`${label} must be ${integer ? "an integer " : ""}between ${min} and ${max}.`);
      }
    };

    if (!form.host.trim()) validationErrors.push("Bind address is required.");
    checkNumber("port", "TCP port", 1, 65535, true);
    const selectedUnitIds = [...new Set((form.unitIds || []).map(Number))].sort((a, b) => a - b);
    if (
      selectedUnitIds.length === 0
      || selectedUnitIds.some((unitId) => !Number.isInteger(unitId) || unitId < 1 || unitId > 247)
    ) {
      validationErrors.push("Select at least one unique Slave ID from 1 to 247.");
    }
    checkNumber("updateIntervalMs", "Update interval", 250, 60000, true);
    if (device.capabilities?.role === "inverter") {
      checkNumber("ratingKw", "Solar rating", 0.1, 100000);
      checkNumber("availabilityPct", "Solar availability", 0, 100);
      if (deviceKey === "knox") {
        checkNumber("mpptCount", "MPPT count", 1, 10, true);
        checkNumber("stringCount", "PV string count", 1, 32, true);
      }
    }
    if (device.capabilities?.role === "meter" && device.capabilities?.meterKind !== "dc") {
      checkNumber("loadKw", "Site load", 0, 100000);
      if (deviceKey === "iskra-mc3x0x") {
        checkNumber("ratedCurrentA", "CT primary rating", 1, 100000);
        checkNumber("ratedVoltageV", "Rated voltage", 1, 1000);
        checkNumber("ratedFrequencyHz", "Rated frequency", 1, 100);
      }
    }
    checkNumber("maxReadQuantity", "Max read quantity", 1, 125, true, true);

    if (validationErrors.length > 0) {
      const message = validationErrors.join(" ");
      setFormErrors((current) => ({ ...current, [deviceKey]: message }));
      notify(message, "error");
      return undefined;
    }
    if (unitConflicts[deviceKey]) {
      const conflict = unitConflicts[deviceKey];
      const message = `Slave ID ${conflict.unitId} is already assigned to ${deviceLabel(status?.devices?.[conflict.deviceKey])} on the shared TCP endpoint.`;
      setFormErrors((current) => ({ ...current, [deviceKey]: message }));
      notify(message, "error");
      return undefined;
    }

    setFormErrors((current) => ({ ...current, [deviceKey]: "" }));
    const payload = {
      host: form.host.trim(),
      port: Number(form.port),
      unitId: selectedUnitIds.includes(Number(form.unitId)) ? Number(form.unitId) : selectedUnitIds[0],
      unitIds: selectedUnitIds,
      updateIntervalMs: Number(form.updateIntervalMs),
    };
    if (device.capabilities?.role === "inverter") {
      payload.options = {
        ratingKw: Number(form.ratingKw),
        availabilityPct: Number(form.availabilityPct),
        ...(deviceKey === "knox" ? {
          mpptCount: Number(form.mpptCount),
          stringCount: Number(form.stringCount),
        } : {}),
      };
    }

    const isGridMeter = device.capabilities?.role === "meter" && device.capabilities?.meterKind !== "dc";
    const loadKw = Number(form.loadKw);
    if (isGridMeter) {
      payload.options = {
        loadKw,
        ...(deviceKey === "iskra-mc3x0x" ? {
          ratedCurrentA: Number(form.ratedCurrentA),
          ratedVoltageV: Number(form.ratedVoltageV),
          ratedFrequencyHz: Number(form.ratedFrequencyHz),
        } : {}),
      };
    }

    const maxReadQuantity = form.maxReadQuantity.trim();
    if (maxReadQuantity !== "") {
      payload.options = { ...payload.options, maxReadQuantity: Number(maxReadQuantity) };
    }

    return run(
      deviceKey,
      async () => {
        const response = await api.updateSimulatorDevice(deviceKey, payload);
        if (!isGridMeter) return response;

        const inverterKeys = deviceEntries
          .filter(([, other]) => other.capabilities?.role === "inverter")
          .map(([key]) => key);
        const syncResults = await Promise.allSettled(
          inverterKeys.map((key) => api.updateSimulatorDevice(key, { options: { loadKw } })),
        );
        const failedKeys = syncResults
          .map((result, index) => result.status === "rejected" ? inverterKeys[index] : null)
          .filter(Boolean);
        return failedKeys.length > 0
          ? {
              ...response,
              syncWarning: `Site load was saved on this meter, but could not be synchronized to: ${failedKeys.join(", ")}.`,
            }
          : response;
      },
      `${deviceLabel(device)} settings saved.`,
      "save",
    );
  };

  const start = (deviceKey) =>
    run(deviceKey, () => api.startSimulatorDevice(deviceKey), `${deviceLabel(status?.devices?.[deviceKey])} started.`, "start");
  const stop = (deviceKey) =>
    run(deviceKey, () => api.stopSimulatorDevice(deviceKey), `${deviceLabel(status?.devices?.[deviceKey])} stopped.`, "stop");

  const control = (deviceKey, payload, message) =>
    run(deviceKey, () => api.controlSimulatorDevice(deviceKey, payload), message, "control");

  const writeLimit = (deviceKey) => {
    const device = status?.devices?.[deviceKey];
    const mode = device?.capabilities?.powerControl?.mode;
    const value = Number(forms[deviceKey]?.limit);
    if (!Number.isFinite(value) || value < 0 || (mode !== "absolute-watts" && value > 100)) {
      notify(mode === "absolute-watts" ? "Enter a non-negative limit in watts." : "Enter a limit between 0 and 100 %.", "error");
      return undefined;
    }
    const payload = mode === "absolute-watts" ? { limitWatts: value } : { limitPercent: value };
    return control(
      deviceKey,
      payload,
      `${deviceLabel(device)}: limit ${value}${mode === "absolute-watts" ? " W" : " %"} written.`,
    );
  };

  const setField = (deviceKey, field, value) => {
    setForms((current) => ({
      ...current,
      [deviceKey]: { ...current[deviceKey], [field]: value },
    }));
    setFormErrors((current) => ({ ...current, [deviceKey]: "" }));
  };

  const setUnitIds = (deviceKey, unitIds) => {
    const normalized = [...new Set(unitIds.map(Number))].sort((a, b) => a - b);
    if (normalized.length === 0) return;
    setForms((current) => ({
      ...current,
      [deviceKey]: {
        ...current[deviceKey],
        unitIds: normalized,
        unitId: String(
          normalized.includes(Number(current[deviceKey]?.unitId))
            ? Number(current[deviceKey].unitId)
            : normalized[0],
        ),
      },
    }));
    setFormErrors((current) => ({ ...current, [deviceKey]: "" }));
  };

  /** Create one linked EMS polling device per simulator, never duplicating an
   *  existing identifier or an occupied host/port/Unit ID endpoint. */
  const addSimulatorDevices = async () => {
    const missing = deviceKeys.filter((key) => !profileFor(key));
    if (missing.length > 0) {
      notify(
        `Missing register profiles for ${missing.map((key) => deviceLabel(status.devices[key])).join(", ")} (restore built-ins).`,
        "error",
      );
      return;
    }
    const created = [];
    const skipped = [];
    setWorking((current) => ({ ...current, create: "create" }));
    try {
      for (const [key, device] of deviceEntries) {
        if (linkedDevices[key]) continue;
        const port = Number(device.port);
        const unitId = Number(device.unitId);
        const assignedUnitIds = device.unitIds || [unitId];
        const simulatorHost = ["0.0.0.0", "::"].includes(device.host) ? "127.0.0.1" : device.host;
        const occupied = devices.find(
          (existing) =>
            existing.connection?.protocol === "TCP" &&
            [simulatorHost, "127.0.0.1", "localhost"].includes(existing.connection?.host) &&
            Number(existing.connection?.port) === port &&
            assignedUnitIds.includes(Number(existing.unitId)),
        );
        if (occupied) {
          skipped.push(`${deviceLabel(device)} (endpoint used by ${occupied.identifier})`);
          continue;
        }
        await api.createDevice({
          identifier: simulatorIdentifier(key),
          name: `${deviceLabel(device)} Simulator`,
          site: "Simulator",
          unitId,
          connection: { protocol: "TCP", host: simulatorHost, port },
          registerProfileId: profileFor(key)._id,
          polling: { enabled: true, intervalMs: 5000, jitterMs: 1000 },
          reconnect: { timeoutMs: 2000, retries: 1, retryDelayMs: 200 },
          tags: ["simulator", key],
        });
        created.push(deviceLabel(device));
      }
      const parts = [];
      if (created.length > 0) parts.push(`Created and polling: ${created.join(", ")}.`);
      if (skipped.length > 0) parts.push(`Skipped: ${skipped.join("; ")}.`);
      notify(parts.length > 0 ? parts.join(" ") : "All simulator devices already exist; open them from the Devices page.", skipped.length > 0 ? "error" : undefined);
    } catch (createError) {
      notify(createError?.message || "Unable to create simulator devices.", "error");
    } finally {
      if (created.length > 0) {
        try {
          await onRefresh?.();
        } catch (refreshError) {
          notify(`Simulator devices were created, but the EMS device list did not refresh: ${refreshError?.message || "refresh failed"}`, "error");
        }
      }
      setWorking((current) => {
        const next = { ...current };
        delete next.create;
        return next;
      });
    }
  };

  const forward = async (deviceKey, profile) => {
    if (!profile) {
      notify("Restore the built-in profile before forwarding it.", "error");
      return;
    }
    setWorking((current) => ({ ...current, [deviceKey]: "forward" }));
    try {
      await onForwardProfile(profile);
    } catch (forwardError) {
      notify(forwardError?.message || "Unable to forward this profile.", "error");
    } finally {
      setWorking((current) => {
        const next = { ...current };
        delete next[deviceKey];
        return next;
      });
    }
  };

  /** Toggle the EM500 tariff register (8448): 0 = off, 1 = on. */
  const setTariff = async (enabled) => {
    const deviceRef = linkedDevices.em500;
    if (!deviceRef) {
      notify("Create the EM500 simulator device first.", "error");
      return;
    }
    setWorking((current) => ({ ...current, em500: "tariff" }));
    try {
      await api.rawWrite(deviceRef._id, {
        registerType: "HOLDING_REGISTER",
        address: 8448,
        values: [enabled ? 1 : 0],
      });
      notify(`Tariff ${enabled ? "ON" : "OFF"} (register 8448 = ${enabled ? 1 : 0}).`);
    } catch (writeError) {
      notify(writeError?.message || "Unable to write the tariff register.", "error");
    } finally {
      setWorking((current) => {
        const next = { ...current };
        delete next.em500;
        return next;
      });
    }
  };

  const tariffValue = values.em500?.find((value) => value.registerKey === "tariff_enable")?.value;
  const runningCount = deviceEntries.filter(([, device]) => device.state === "RUNNING").length;
  const enabledCount = deviceEntries.filter(([, device]) => device.enabled === true).length;
  const configuredCount = deviceEntries.filter(([, device]) => device.configured === true).length;

  const selectedValues = values[activeValuesKey] || [];
  const filteredValues = useMemo(() => {
    const needle = valuesFilter.trim().toLowerCase();
    const rows = needle
      ? selectedValues.filter(
          (value) =>
            String(value.registerKey).toLowerCase().includes(needle) ||
            String(value.registerName).toLowerCase().includes(needle) ||
            String(value.address) === needle,
        )
      : selectedValues;
    return rows;
  }, [selectedValues, valuesFilter]);

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
        <div>
          <p className="text-sm font-medium text-indigo-600">Test without hardware</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Device simulators</h2>
          <p className="mt-2 max-w-3xl text-sm text-slate-500">
            {deviceEntries.length} profiles · {configuredCount} configured · {enabledCount} enabled · {runningCount} running.
            Fresh installs start with every profile OFF. Only saved, explicitly enabled devices use the shared TCP listener on port {status?.devices?.em500?.port ?? MODBUS_TCP_PORT}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={addSimulatorDevices}
            disabled={Boolean(working.create) || deviceEntries.length === 0}
          >
            {working.create ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CirclePlus className="h-4 w-4" />}
            {working.create ? "Creating…" : "Add EMS devices"}
          </Button>
          <Button variant="outline" onClick={() => void load()} disabled={refreshing || loading}>
            {refreshing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {refreshing ? "Refreshing…" : "Reload status"}
          </Button>
        </div>
      </section>

      <ErrorBanner message={error} />
      {pollError && (
        <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Live status may be stale. Automatic refresh will retry: {pollError}
        </div>
      )}
      {lastUpdatedAt && (
        <p className="text-right text-xs text-slate-500">
          Last status update: {new Date(lastUpdatedAt).toLocaleTimeString()}
        </p>
      )}

      {loading && deviceEntries.length === 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }, (_, index) => (
            <Card key={index} className="animate-pulse">
              <CardHeader className="space-y-3">
                <div className="h-4 w-2/5 rounded bg-slate-200" />
                <div className="h-3 w-3/5 rounded bg-slate-100" />
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="h-8 rounded bg-slate-100" />
                <div className="h-8 rounded bg-slate-100" />
                <div className="h-8 w-2/3 rounded bg-slate-100" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {!loading && error && deviceEntries.length === 0 && (
        <EmptyState
          title="Unable to load simulators"
          description="The simulator status request failed. Check the API connection and retry."
          action={<Button variant="outline" onClick={() => void load()}>Retry</Button>}
        />
      )}

      {!loading && !error && deviceEntries.length === 0 && (
        <EmptyState
          title="No simulator devices found"
          description="The simulator API returned an empty device catalogue. Check the backend runtime and reload."
          action={<Button variant="outline" onClick={() => void load()}>Retry</Button>}
        />
      )}

      {deviceEntries.length > 0 && (
        <Card>
          <CardContent className="flex flex-col gap-3 pt-4 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={deviceSearch}
                onChange={(event) => setDeviceSearch(event.target.value)}
                placeholder="Search model, manufacturer, key, port or Slave ID…"
                className="pl-9"
                aria-label="Search simulator devices"
              />
            </div>
            <Field label="Device type" className="min-w-[150px]">
              <Select
                value={roleFilter}
                onChange={(event) => setRoleFilter(event.target.value)}
                options={[
                  { value: "all", label: "All types" },
                  { value: "inverter", label: "Inverters" },
                  { value: "meter", label: "Meters" },
                  { value: "controller", label: "Controllers" },
                ]}
              />
            </Field>
            <Field label="Runtime status" className="min-w-[150px]">
              <Select
                value={stateFilter}
                onChange={(event) => setStateFilter(event.target.value)}
                options={[
                  { value: "all", label: "All statuses" },
                  { value: "RUNNING", label: "Running" },
                  { value: "STOPPED", label: "Stopped" },
                  { value: "ERROR", label: "Error" },
                ]}
              />
            </Field>
            <div className="flex shrink-0 items-center gap-1 self-end rounded-lg border border-slate-200 p-1">
              <Button
                type="button"
                size="sm"
                variant={viewMode === "grid" ? "secondary" : "ghost"}
                aria-pressed={viewMode === "grid"}
                onClick={() => setViewMode("grid")}
                title="Grid view"
              >
                <LayoutGrid className="h-4 w-4" /> Grid
              </Button>
              <Button
                type="button"
                size="sm"
                variant={viewMode === "list" ? "secondary" : "ghost"}
                aria-pressed={viewMode === "list"}
                onClick={() => setViewMode("list")}
                title="List view"
              >
                <List className="h-4 w-4" /> List
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {deviceEntries.length > 0 && (
        <div className={viewMode === "grid" ? "grid gap-5 xl:grid-cols-2" : "grid grid-cols-1 gap-3"}>
          {filteredDeviceEntries.length === 0 ? (
            <Card>
              <EmptyState
                title="No matching simulators"
                description="Try another search term or clear the device type and status filters."
                action={
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDeviceSearch("");
                      setRoleFilter("all");
                      setStateFilter("all");
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            </Card>
          ) : filteredDeviceEntries.map(([key, deviceStatus]) => {
          const running = deviceStatus.state === "RUNNING";
          const configured = deviceStatus.configured === true;
          const desiredEnabled = deviceStatus.enabled === true;
          const busy = Boolean(working[key]);
          const expanded = Boolean(expandedDevices[key]);
          const form = forms[key] || formFromStatus(deviceStatus);
          const capabilities = deviceStatus.capabilities;
          const powerControl = capabilities?.powerControl;
          const controlState = deviceStatus.control;
          const isInverter = capabilities?.role === "inverter";
          const isMeter = capabilities?.role === "meter";
          const isGridMeter = isMeter && capabilities?.meterKind !== "dc";
          const linked = linkedDevices[key];
          const profile = profileFor(key);
          const conflictWith = unitConflicts[key];
          const occupiedUnitIds = Object.fromEntries(
            Object.entries(forms)
              .filter(([otherKey, other]) => otherKey !== key && sameEndpoint(other, form))
              .flatMap(([otherKey, other]) =>
                (other.unitIds || [Number(other.unitId)]).map((unitId) => [
                  Number(unitId),
                  deviceLabel(status?.devices?.[otherKey]),
                ]),
              ),
          );
          const absoluteWatts = powerControl?.mode === "absolute-watts";
          const roleLabel = capabilities?.role === "inverter"
            ? "Inverter"
            : capabilities?.role === "meter"
              ? "Meter"
              : capabilities?.role === "controller"
                ? "Controller"
                : "Device";
          return (
            <Card key={key} data-testid={`simulator-card-${key}`} className="overflow-hidden">
              <CardHeader className="gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-2">
                      <FlaskConical className="h-4 w-4 shrink-0" />
                      <span className="truncate">{deviceLabel(deviceStatus)}</span>
                    </CardTitle>
                    <CardDescription className="mt-1">
                      <span className="font-mono">{capabilities?.profile?.identifier || "—"}</span>
                      {" · "}
                      {describeCapabilities(capabilities)}
                    </CardDescription>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <Badge className={running ? "bg-emerald-600 text-white" : deviceStatus.state === "ERROR" ? "bg-rose-600 text-white" : "bg-slate-500 text-white"}>
                      {deviceStatus.state || "STOPPED"}
                    </Badge>
                    <Badge variant="outline">{roleLabel}</Badge>
                    <Badge className={configured ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800"}>
                      {configured ? "CONFIGURED" : "SETUP REQUIRED"}
                    </Badge>
                    <Badge className={desiredEnabled ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}>
                      DESIRED {desiredEnabled ? "ON" : "OFF"}
                    </Badge>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span className="font-mono">{deviceStatus.host}:{deviceStatus.port}</span>
                    <span>Slave IDs: {(deviceStatus.unitIds || [deviceStatus.unitId]).join(", ")}</span>
                    <span>{deviceStatus.servedRegisterCount ?? 0}/{deviceStatus.registerCount ?? 0} registers</span>
                    {linked && <span className="text-emerald-700">EMS linked</span>}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setExpandedDevices((current) => ({ ...current, [key]: !current[key] }))}
                    aria-expanded={expanded}
                  >
                    {expanded ? "Hide configuration" : "Configure"}
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Listener</p>
                    <p className={`mt-1 text-sm font-semibold ${running ? "text-emerald-700" : deviceStatus.state === "ERROR" ? "text-rose-700" : "text-slate-700"}`}>
                      {running ? "Active · TCP" : deviceStatus.state === "ERROR" ? "Fault" : "Stopped"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Desired state</p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">{desiredEnabled ? "ON · recover on boot" : "OFF · manual start"}</p>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Last Modbus request</p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">
                      {deviceStatus.lastRequestAt ? new Date(deviceStatus.lastRequestAt).toLocaleTimeString() : "No request yet"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Last simulation tick</p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">
                      {deviceStatus.lastTickAt ? new Date(deviceStatus.lastTickAt).toLocaleTimeString() : "Not started"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <p className="text-xs text-slate-500">
                    {configured
                      ? (desiredEnabled
                        ? "Saved configuration · enabled for automatic restart recovery."
                        : "Saved configuration · currently disabled.")
                      : "Setup required · configure this profile and Save before starting it."}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {running ? (
                      <Button variant="destructive" size="sm" onClick={() => stop(key)} disabled={busy}>
                        {working[key] === "stop" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}
                        {working[key] === "stop" ? "Stopping…" : "Stop"}
                      </Button>
                    ) : (
                      <Button size="sm" onClick={() => start(key)} disabled={busy || !configured}>
                        {working[key] === "start" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                        {working[key] === "start" ? "Starting…" : desiredEnabled ? "Retry start" : "Start"}
                      </Button>
                    )}
                    {desiredEnabled && !running && (
                      <Button variant="outline" size="sm" onClick={() => stop(key)} disabled={busy}>
                        Disable
                      </Button>
                    )}
                  </div>
                </div>
                {deviceStatus.lastError?.message && (
                  <p className="text-xs text-rose-700" role="alert">{deviceStatus.lastError.message}</p>
                )}
              </CardHeader>
              {expanded && (
              <CardContent className="space-y-4 border-t border-slate-100 pt-4">
                <ErrorBanner message={formErrors[key]} />
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <Field label="Shared bind address" hint="All profiles use one bind address. Configure it globally with SIMULATOR_BIND_ADDRESS.">
                    <Input type="text" value={form.host} readOnly aria-readonly="true" />
                  </Field>
                  <Field
                    label="Modbus Slave IDs"
                    hint={conflictWith
                      ? `Slave ID ${conflictWith.unitId} is already assigned to ${deviceLabel(status?.devices?.[conflictWith.deviceKey])}.`
                      : `Primary EMS Slave ID: ${form.unitId}. Select additional IDs (1–247); each responds with this profile's register map on the shared listener.`}
                  >
                    <UnitIdMultiSelect
                      value={form.unitIds || [Number(form.unitId)]}
                      primaryId={Number(form.unitId)}
                      onChange={(unitIds) => setUnitIds(key, unitIds)}
                      occupiedBy={occupiedUnitIds}
                    />
                  </Field>
                  <Field label="Shared TCP port" hint="All simulator profiles use the same Modbus TCP listener. Slave ID selects the device profile.">
                    <Input type="number" value={form.port} readOnly aria-readonly="true" />
                  </Field>
                  <Field label="Update interval (ms)">
                    <Input
                      type="number"
                      min="250"
                      max="60000"
                      step="1"
                      value={form.updateIntervalMs}
                      onChange={(event) => setField(key, "updateIntervalMs", event.target.value)}
                    />
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {isInverter && (
                    <>
                      <Field label="Solar rating (kW)">
                        <Input
                          type="number"
                          min="0.1"
                          max="100000"
                          step="0.1"
                          value={form.ratingKw}
                          onChange={(event) => setField(key, "ratingKw", event.target.value)}
                        />
                      </Field>
                      <Field label="Solar availability (%)" hint="Simulated irradiance.">
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={form.availabilityPct}
                          onChange={(event) => setField(key, "availabilityPct", event.target.value)}
                        />
                      </Field>
                      {key === 'knox' && (
                        <>
                          <Field label="MPPT count" hint="1–10; inactive PV channels return zero.">
                            <Input type="number" min="1" max="10" step="1" value={form.mpptCount} onChange={(event) => setField(key, "mpptCount", event.target.value)} />
                          </Field>
                          <Field label="PV string count" hint="1–32; controls string-current telemetry.">
                            <Input type="number" min="1" max="32" step="1" value={form.stringCount} onChange={(event) => setField(key, "stringCount", event.target.value)} />
                          </Field>
                        </>
                      )}
                    </>
                  )}
                  {isGridMeter && (
                    <Field label="Site load (kW)" hint="Grid = load − output of every running inverter.">
                      <Input
                        type="number"
                        min="0"
                        step="0.1"
                        value={form.loadKw}
                        onChange={(event) => setField(key, "loadKw", event.target.value)}
                      />
                    </Field>
                  )}
                  {key === 'iskra-mc3x0x' && (
                    <>
                      <Field label="CT primary rating (A)" hint="Set this to the installed CT primary current rating.">
                        <Input type="number" min="1" max="100000" step="1" value={form.ratedCurrentA} onChange={(event) => setField(key, "ratedCurrentA", event.target.value)} />
                      </Field>
                      <Field label="Rated voltage (V)">
                        <Input type="number" min="1" max="1000" step="0.1" value={form.ratedVoltageV} onChange={(event) => setField(key, "ratedVoltageV", event.target.value)} />
                      </Field>
                      <Field label="Rated frequency (Hz)">
                        <Input type="number" min="1" max="100" step="0.01" value={form.ratedFrequencyHz} onChange={(event) => setField(key, "ratedFrequencyHz", event.target.value)} />
                      </Field>
                    </>
                  )}
                  <Field label="Max read quantity" hint="1–125; empty = profile default.">
                    <Input
                      type="number"
                      min="1"
                      max="125"
                      step="1"
                      value={form.maxReadQuantity}
                      onChange={(event) => setField(key, "maxReadQuantity", event.target.value)}
                    />
                  </Field>
                </div>



                {isInverter && powerControl && (
                  <div className="space-y-3 rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                      <Zap className="h-3.5 w-3.5" /> Power control
                    </p>
                    <div className="flex flex-wrap items-end gap-3">
                      <Field
                        label={absoluteWatts ? "Active power limit (W)" : "Active power limit (%)"}
                        hint={powerControl.limitRegister
                          ? `Register ${powerControl.limitRegister.address} (${powerControl.limitRegister.key}), scale ${powerControl.limitRegister.scaleFactor}.`
                          : undefined}
                        className="min-w-[200px] flex-1"
                      >
                        <Input
                          type="number"
                          min="0"
                          max={absoluteWatts ? undefined : "100"}
                          value={form.limit}
                          onChange={(event) => setField(key, "limit", event.target.value)}
                        />
                      </Field>
                      <Button size="sm" onClick={() => writeLimit(key)} disabled={busy || !running}>
                        {working[key] === "control" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                        {working[key] === "control" ? "Writing…" : "Write limit"}
                      </Button>
                    </div>
                    {powerControl.enableRegister && (
                      <SwitchRow
                        label="Power-limit control enabled"
                        description={`Register ${powerControl.enableRegister.address}: the limit is only applied while enabled.`}
                        checked={Boolean(controlState?.powerControlEnabled)}
                        disabled={busy || !running}
                        onCheckedChange={(checked) =>
                          control(key, { powerControlEnabled: checked }, `${deviceLabel(deviceStatus)}: power control ${checked ? "enabled" : "disabled"}.`)}
                      />
                    )}
                    {powerControl.remoteOnOffRegister && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Power className="h-4 w-4 text-slate-500" />
                        <span className="text-sm">
                          Remote {controlState?.remoteOn ? "ON" : "OFF"} (register {powerControl.remoteOnOffRegister.address})
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy || !running}
                          onClick={() =>
                            control(key, { remoteOn: !controlState?.remoteOn }, `${deviceLabel(deviceStatus)}: remote ${controlState?.remoteOn ? "OFF" : "ON"}.`)}
                        >
                          Turn {controlState?.remoteOn ? "OFF" : "ON"}
                        </Button>
                      </div>
                    )}
                    {!running && <p className="text-[11px] text-slate-500">Start the device to send control commands.</p>}
                  </div>
                )}

                {key === "em500" && (
                  <div className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <div className="min-w-[220px] flex-1">
                      <SwitchRow
                        label="Tariff"
                        description={linked ? "Register 8448 (0x2100): ON = 1, OFF = 0" : "Create the linked EM500 EMS device before writing this register."}
                        checked={Number(tariffValue) === 1}
                        disabled={busy || !linked || !running || valuesLoading}
                        onCheckedChange={setTariff}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => save(key)} disabled={busy || Boolean(conflictWith) || !(form.unitIds || []).length}>
                    {working[key] === "save" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    {working[key] === "save" ? "Saving…" : "Save"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => forward(key, profile)}
                    disabled={!linked || !profile || busy}
                    title={linked ? "Add this profile to the forwarding gateway at the same addresses." : "Create the simulator device first."}
                  >
                    {working[key] === "forward" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ArrowRightLeft className="h-4 w-4" />}
                    {working[key] === "forward" ? "Forwarding…" : "Forward profile"}
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-500 sm:grid-cols-4">
                  <KeyValue label="Registers" value={`${deviceStatus.servedRegisterCount ?? 0} / ${deviceStatus.registerCount ?? 0}`} />
                  <KeyValue label="Ticks" value={deviceStatus.tickCount ?? 0} />
                  <KeyValue label="Last request" value={deviceStatus.lastRequestAt ? new Date(deviceStatus.lastRequestAt).toLocaleTimeString() : "—"} />
                  <KeyValue label="Last tick" value={deviceStatus.lastTickAt ? new Date(deviceStatus.lastTickAt).toLocaleTimeString() : "—"} />
                </div>
              </CardContent>
              )}
            </Card>
          );
        })}
        </div>
      )}

      {deviceEntries.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-4 w-4" /> Live values
              <Badge variant="outline">{selectedValues.length}</Badge>
            </CardTitle>
            <CardDescription>Snapshot served by the selected simulator. Only the selected device and EM500 tariff state are polled; refresh pauses when this page is hidden.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <Field label="Device" className="min-w-[260px] flex-1">
                <SearchableSelect
                  value={activeValuesKey}
                  onChange={(nextValue) => {
                    setValuesKey(nextValue);
                    setValuesFilter("");
                    setValuesError("");
                  }}
                  placeholder="Select a simulator"
                  searchPlaceholder="Search model, manufacturer or Slave ID…"
                  options={deviceEntries.map(([key, device]) => ({
                    value: key,
                    label: `Unit ${device.unitId} — ${deviceLabel(device)}`,
                    description: `${device.state || "STOPPED"} · ${(values[key] || []).length} live values · ${key}`,
                    keywords: [key, device.capabilities?.profile?.identifier, device.host, device.port],
                  }))}
                />
              </Field>
              <Field label="Filter" className="min-w-[200px] flex-1">
                <Input
                  value={valuesFilter}
                  placeholder="Register key, name or address"
                  onChange={(event) => setValuesFilter(event.target.value)}
                  aria-label="Filter register values"
                />
              </Field>
            </div>
            {valuesError && <ErrorBanner message={valuesError} />}
            {valuesLoading ? (
              <div className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-10 text-sm text-slate-500" role="status">
                <LoaderCircle className="h-4 w-4 animate-spin" />
                Loading register values…
              </div>
            ) : filteredValues.length === 0 ? (
              <EmptyState
                title={valuesFilter ? "No matching registers" : "No live values"}
                description={
                  valuesFilter
                    ? "Try another register name, key or address."
                    : status?.devices?.[activeValuesKey]?.state === "RUNNING"
                      ? "This simulator is running but has not published a register snapshot yet."
                      : "Start this simulator device to see its live register values."
                }
                action={valuesFilter ? <Button variant="outline" onClick={() => setValuesFilter("")}>Clear register filter</Button> : undefined}
              />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm" aria-label="Live register values">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Register</th>
                      <th className="px-3 py-2">Address</th>
                      <th className="px-3 py-2 text-right">Value</th>
                      <th className="px-3 py-2">Raw words</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredValues.slice(0, VALUE_ROW_LIMIT).map((value) => (
                      <tr key={value.registerKey}>
                        <td className="px-3 py-1.5">
                          <span className="font-medium">{value.registerName}</span>
                          <span className="ml-2 font-mono text-xs text-slate-400">{value.registerKey}</span>
                        </td>
                        <td className="px-3 py-1.5 font-mono text-xs text-slate-500">
                          {value.address} (0x{Number(value.address).toString(16).toUpperCase().padStart(4, "0")})
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono">
                          {formatValue(value.value)} <span className="text-xs text-slate-400">{value.unit || ""}</span>
                        </td>
                        <td className="px-3 py-1.5 font-mono text-xs text-slate-500">{value.rawValues?.join(", ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredValues.length > VALUE_ROW_LIMIT && (
                  <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">
                    Showing {VALUE_ROW_LIMIT} of {filteredValues.length} registers; use the filter to narrow the list.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
