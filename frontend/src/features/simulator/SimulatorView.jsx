import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, ArrowRightLeft, BatteryCharging, ChevronLeft, ChevronRight, CircleAlert, CircleCheck,
  CirclePlus, Clock, Cpu, Database, Download, Gauge, Layers, LayoutGrid, List,
  LoaderCircle, Network, Play, Power, RadioTower, RefreshCw, Save, Search, Settings2,
  Square, Stethoscope, Sun, Upload, Wifi, Zap,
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorBanner, EmptyState, KeyValue } from "@/components/common/Feedback";
import { Field, Select, SwitchRow } from "@/components/common/FormControls";
import { SearchableSelect } from "@/components/common/SearchableSelect";
import { api } from "@/lib/api";
import { RtuControls } from "./RtuControls";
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

const REGISTER_FUNCTION_CODES = Object.freeze({
  COIL: 1,
  DISCRETE_INPUT: 2,
  HOLDING_REGISTER: 3,
  INPUT_REGISTER: 4,
});

function buildReadPlanPreview(device) {
  const blocks = Array.isArray(device?.readBlocks) ? device.readBlocks : [];
  const maxReadQuantity = Math.max(
    1,
    Math.min(125, Number(
      device?.options?.maxReadQuantity ?? 125,
    ) || 125),
  );
  const previousByType = new Map();
  const gaps = [];
  const batches = [];
  let totalValues = 0;

  for (const block of blocks) {
    const isWordArea = ["HOLDING_REGISTER", "INPUT_REGISTER"].includes(block.registerType);
    const limit = isWordArea ? maxReadQuantity : 2000;
    const previous = previousByType.get(block.registerType);
    if (previous && block.address > previous.address + previous.length) {
      gaps.push({
        registerType: block.registerType,
        start: previous.address + previous.length,
        end: block.address - 1,
        length: block.address - previous.address - previous.length,
      });
    }
    previousByType.set(block.registerType, block);

    for (let offset = 0; offset < block.length; offset += limit) {
      const quantity = Math.min(limit, block.length - offset);
      batches.push({
        registerType: block.registerType,
        functionCode: REGISTER_FUNCTION_CODES[block.registerType] || null,
        address: block.address + offset,
        quantity,
      });
      totalValues += quantity;
    }
  }

  return { batches, gaps, totalValues, maxReadQuantity };
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  const firstCode = text.charCodeAt(0);
  if ("=+-@".includes(text[0] || "") || firstCode === 9 || firstCode === 13) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function formatUptime(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(Number(milliseconds || 0) / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return days > 0
    ? `${days}d ${hours}h ${minutes}m`
    : hours > 0
      ? `${hours}h ${minutes}m`
      : minutes > 0
        ? `${minutes}m ${seconds}s`
        : `${seconds}s`;
}

// Rows rendered in the live values table before asking the user to filter.
const VALUE_ROW_LIMIT = 300;
const DEVICE_PAGE_SIZE = 6;

const simulatorIdentifier = (key) => `${key}-simulator`;

function DeviceTypeIcon({ device, className = "h-5 w-5" }) {
  const role = device?.capabilities?.role;
  const meterKind = device?.capabilities?.meterKind;
  const Icon = role === "inverter" ? Sun
    : role === "meter" ? (meterKind === "dc" ? BatteryCharging : Gauge)
    : role === "controller" ? Cpu : Network;
  return <Icon className={className} aria-hidden="true" />;
}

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
    maxReadQuantity: String(
      device.options?.maxReadQuantity
        ?? (String(previous.maxReadQuantity ?? "").trim()
          ? previous.maxReadQuantity
          : 125),
    ),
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
  const [rtuStatus, setRtuStatus] = useState({});
  useEffect(() => {
    let cancelled = false;
    let timer;
    const refresh = async () => {
      try {
        if (!document.hidden) {
          const result = await api.getSimulatorRtu();
          if (!cancelled) setRtuStatus(result.data || {});
        }
      } catch { /* TCP remains usable when serial status is unavailable. */ }
      finally { if (!cancelled) timer = setTimeout(refresh, 3000); }
    };
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);
  const updateRtu = (key, data) => setRtuStatus(current => ({ ...current, [key]: data }));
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
  const [valuesKey, setValuesKey] = useState("");
  const [valuesFilter, setValuesFilter] = useState("");
  const [deviceSearch, setDeviceSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [configurationFilter, setConfigurationFilter] = useState("all");
  const [viewMode, setViewMode] = useState("grid");
  const [devicePage, setDevicePage] = useState(1);
  const [configuringDeviceKey, setConfiguringDeviceKey] = useState(null);
  const [selectedDeviceKeys, setSelectedDeviceKeys] = useState([]);
  const [diagnosticsKey, setDiagnosticsKey] = useState("");
  const [diagnosticLogs, setDiagnosticLogs] = useState([]);
  const [diagnosticLoading, setDiagnosticLoading] = useState(false);
  const [diagnosticError, setDiagnosticError] = useState("");
  const [probeResult, setProbeResult] = useState(null);
  const importInputRef = useRef(null);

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
  const preferredValuesKey =
    deviceEntries.find(([, device]) => device.state === "RUNNING")?.[0] ||
    deviceEntries.find(([, device]) => device.configured === true)?.[0] ||
    deviceEntries[0]?.[0] || "";
  const activeValuesKey = deviceKeys.includes(valuesKey) ? valuesKey : preferredValuesKey;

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

  useEffect(() => {
    if (!diagnosticsKey) {
      setDiagnosticLogs([]);
      setDiagnosticError("");
      setProbeResult(null);
      return undefined;
    }
    document.getElementById("simulator-diagnostics")?.scrollIntoView({ behavior: "smooth", block: "start" });
    const linked = linkedDevices[diagnosticsKey];
    if (!linked?._id) {
      setDiagnosticLogs([]);
      setDiagnosticError("");
      return undefined;
    }
    let cancelled = false;
    setDiagnosticLoading(true);
    setDiagnosticError("");
    api.listCommunicationLogs(linked._id, { page: 1, limit: 10 })
      .then((response) => {
        if (!cancelled) setDiagnosticLogs(response.data || []);
      })
      .catch((loadError) => {
        if (!cancelled) setDiagnosticError(loadError?.message || "Unable to load communication history.");
      })
      .finally(() => {
        if (!cancelled) setDiagnosticLoading(false);
      });
    return () => { cancelled = true; };
  }, [diagnosticsKey, linkedDevices]);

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
      if (stateFilter === "ERROR") {
        if (!(state === "ERROR" || Boolean(device.lastError?.message))) return false;
      } else if (stateFilter !== "all" && state !== stateFilter) return false;
      if (configurationFilter === "configured" && device.configured !== true) return false;
      if (configurationFilter === "setup" && device.configured === true) return false;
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
  }, [deviceEntries, deviceSearch, roleFilter, stateFilter, configurationFilter]);

  const devicePageCount = Math.max(1, Math.ceil(filteredDeviceEntries.length / DEVICE_PAGE_SIZE));
  const visibleDeviceEntries = filteredDeviceEntries.slice(
    (devicePage - 1) * DEVICE_PAGE_SIZE,
    devicePage * DEVICE_PAGE_SIZE,
  );
  const devicePageStart = filteredDeviceEntries.length === 0 ? 0 : (devicePage - 1) * DEVICE_PAGE_SIZE + 1;
  const devicePageEnd = Math.min(devicePage * DEVICE_PAGE_SIZE, filteredDeviceEntries.length);

  useEffect(() => {
    setDevicePage(1);
  }, [deviceSearch, roleFilter, stateFilter, configurationFilter]);

  useEffect(() => {
    if (devicePage > devicePageCount) setDevicePage(devicePageCount);
  }, [devicePage, devicePageCount]);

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
    const effectiveMaxReadQuantity = maxReadQuantity === ""
      ? Number(125)
      : Number(maxReadQuantity);
    payload.options = { ...payload.options, maxReadQuantity: effectiveMaxReadQuantity };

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

  const toggleDeviceSelection = (deviceKey, checked) => {
    setSelectedDeviceKeys((current) => checked
      ? [...new Set([...current, deviceKey])]
      : current.filter((key) => key !== deviceKey));
  };

  const visibleDeviceKeys = visibleDeviceEntries.map(([key]) => key);
  const visibleSelectedCount = visibleDeviceKeys.filter((key) => selectedDeviceKeys.includes(key)).length;
  const allVisibleSelected = visibleDeviceKeys.length > 0 && visibleSelectedCount === visibleDeviceKeys.length;

  const toggleVisibleSelection = (checked) => {
    setSelectedDeviceKeys((current) => checked
      ? [...new Set([...current, ...visibleDeviceKeys])]
      : current.filter((key) => !visibleDeviceKeys.includes(key)));
  };

  const bulkPower = async (action) => {
    const selected = selectedDeviceKeys.filter((key) => status?.devices?.[key]);
    const eligible = selected.filter((key) => {
      const device = status.devices[key];
      return action === "start"
        ? device.configured === true && device.state !== "RUNNING"
        : device.state === "RUNNING" || device.enabled === true;
    });
    if (eligible.length === 0) {
      notify(action === "start"
        ? "Select at least one configured, stopped device to start."
        : "No selected devices need to be stopped.", "error");
      return;
    }

    setWorking((current) => ({ ...current, fleet: action }));
    const succeeded = [];
    const failed = [];
    try {
      // Sequential requests avoid SQLite write contention and shared-listener races.
      for (const key of eligible) {
        try {
          const response = action === "start"
            ? await api.startSimulatorDevice(key)
            : await api.stopSimulatorDevice(key);
          if (response?.data) {
            setStatus((current) => current ? ({
              ...current,
              devices: { ...current.devices, [key]: response.data },
            }) : current);
          }
          succeeded.push(deviceLabel(status?.devices?.[key]));
        } catch (operationError) {
          failed.push(`${deviceLabel(status?.devices?.[key])}: ${operationError?.message || "operation failed"}`);
        }
      }
      await load();
      setSelectedDeviceKeys([]);
      notify(
        `${succeeded.length} device(s) ${action === "start" ? "started" : "stopped"}.${failed.length ? ` Failed: ${failed.join("; ")}` : ""}`,
        failed.length ? "error" : "success",
      );
    } finally {
      setWorking((current) => {
        const next = { ...current };
        delete next.fleet;
        return next;
      });
    }
  };

  const exportConfiguration = async () => {
    setWorking((current) => ({ ...current, fleet: "export" }));
    try {
      const rtuResponse = await api.getSimulatorRtu();
      const exportedDevices = Object.fromEntries(
        deviceEntries.map(([key, device]) => {
          const maxReadQuantity = Number(
            device.options?.maxReadQuantity
              ?? device.capabilities?.profile?.maxReadQuantity
              ?? 125,
          );
          return [key, {
            configured: device.configured === true,
            host: device.host,
            port: device.port,
            unitId: device.unitId,
            unitIds: device.unitIds || [device.unitId],
            updateIntervalMs: device.updateIntervalMs,
            options: { ...(device.options || {}), maxReadQuantity },
            // Desired power state is informational; restore never imports it.
            desiredEnabled: device.enabled === true,
          }];
        }),
      );
      const exportedRtu = Object.fromEntries(
        Object.entries(rtuResponse.data || {})
          .filter(([, state]) => state?.configured === true && state.settings)
          .map(([key, state]) => {
            const settings = state.settings;
            return [key, {
              path: settings.path,
              baudRate: Number(settings.baudRate),
              parity: settings.parity,
              stopBits: Number(settings.stopBits),
              maxReadQuantity: Number(settings.maxReadQuantity ?? 125),
              unitIds: [...(settings.unitIds || [])],
              // Informational only. Restore preserves the destination's RTU ON/OFF state.
              desiredEnabled: state.enabled === true,
            }];
          }),
      );
      const backup = {
        application: "Automatrix Simulator",
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        devices: exportedDevices,
        rtu: exportedRtu,
      };
      downloadFile(
        `automatrix-simulator-config-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
        JSON.stringify(backup, null, 2),
        "application/json;charset=utf-8",
      );
      const tcpCount = Object.values(exportedDevices).filter((device) => device.configured).length;
      notify(`Exported ${tcpCount} TCP and ${Object.keys(exportedRtu).length} RTU configurations. Restore preserves this PC's existing ON/OFF states.`);
    } catch (exportError) {
      notify(exportError?.message || "Unable to export simulator configuration.", "error");
    } finally {
      setWorking((current) => {
        const next = { ...current };
        delete next.fleet;
        return next;
      });
    }
  };

  const importConfiguration = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setWorking((current) => ({ ...current, fleet: "import" }));
    const allowedOptionKeys = [
      "ratingKw", "availabilityPct", "loadKw", "mpptCount", "stringCount",
      "ratedCurrentA", "ratedVoltageV", "ratedFrequencyHz", "zeroFillGaps", "maxReadQuantity",
    ];
    let planned = [];
    let plannedRtu = [];
    try {
      const backup = JSON.parse(await file.text());
      const schemaVersion = Number(backup?.schemaVersion);
      if (![1, 2].includes(schemaVersion) || !backup.devices || typeof backup.devices !== "object" || Array.isArray(backup.devices)) {
        throw new Error("Unsupported simulator backup format. Expected schemaVersion 1 or 2.");
      }
      if (schemaVersion === 2 && backup.rtu !== undefined
        && (!backup.rtu || typeof backup.rtu !== "object" || Array.isArray(backup.rtu))) {
        throw new Error("Invalid RTU configuration section in simulator backup.");
      }

      const currentResponse = await api.getSimulator();
      const currentByKey = currentResponse.data?.devices || {};
      planned = Object.entries(backup.devices)
        .filter(([, config]) => config?.configured === true)
        .map(([key, config]) => {
          const current = currentByKey[key];
          if (!current) throw new Error(`Unknown simulator profile: ${key}.`);
          if (config.host && config.host !== current.host) {
            throw new Error(`${key}: backup bind address differs from this PC. Shared bind address is managed globally and was not changed.`);
          }
          if (config.port && Number(config.port) !== Number(current.port)) {
            throw new Error(`${key}: backup TCP port differs from this PC. Shared TCP port is managed globally and was not changed.`);
          }
          const rawUnitIds = (Array.isArray(config.unitIds) ? config.unitIds : [config.unitId]).map(Number);
          if (new Set(rawUnitIds).size !== rawUnitIds.length) {
            throw new Error(`${key}: duplicate Slave IDs are not allowed in a backup.`);
          }
          const unitIds = rawUnitIds.sort((a, b) => a - b);
          const unitId = Number(config.unitId ?? unitIds[0]);
          if (!unitIds.length || unitIds.some((id) => !Number.isInteger(id) || id < 1 || id > 247) || !unitIds.includes(unitId)) {
            throw new Error(`${key}: invalid or missing Slave ID assignment.`);
          }
          const updateIntervalMs = Number(config.updateIntervalMs ?? current.updateIntervalMs);
          if (!Number.isInteger(updateIntervalMs) || updateIntervalMs < 250 || updateIntervalMs > 60000) {
            throw new Error(`${key}: update interval must be 250–60000 ms.`);
          }
          const options = Object.fromEntries(
            allowedOptionKeys
              .filter((optionKey) => config.options && Object.prototype.hasOwnProperty.call(config.options, optionKey))
              .map((optionKey) => [optionKey, config.options[optionKey]]),
          );
          if (options.maxReadQuantity !== undefined && (!Number.isInteger(Number(options.maxReadQuantity)) || Number(options.maxReadQuantity) < 1 || Number(options.maxReadQuantity) > 125)) {
            throw new Error(`${key}: Max read quantity must be 1–125.`);
          }
          if (options.maxReadQuantity !== undefined) options.maxReadQuantity = Number(options.maxReadQuantity);
          else options.maxReadQuantity = Number(125);
          return {
            key,
            payload: {
              unitId,
              unitIds,
              updateIntervalMs,
              ...(Object.keys(options).length ? { options } : {}),
            },
          };
        });

      if (schemaVersion === 2 && backup.rtu && Object.keys(backup.rtu).length > 0) {
        const currentRtuResponse = await api.getSimulatorRtu();
        const currentRtuByKey = currentRtuResponse.data || {};
        plannedRtu = Object.entries(backup.rtu).map(([key, config]) => {
          if (!currentByKey[key] || !Object.prototype.hasOwnProperty.call(currentRtuByKey, key)) {
            throw new Error(`Unknown RTU simulator profile: ${key}.`);
          }
          if (!config || typeof config !== "object" || Array.isArray(config)) {
            throw new Error(`${key}: RTU backup settings must be an object.`);
          }
          const path = String(config.path || "").trim();
          const unixPortName = path.startsWith("/dev/") ? path.slice(5) : "";
          const validUnixPort = /^(ttyUSB[0-9]+|ttyACM[0-9]+|cu[.][A-Za-z0-9_.-]+|tty[.][A-Za-z0-9_.-]+)$/i.test(unixPortName);
          if (!/^COM[1-9][0-9]*$/i.test(path) && !validUnixPort) {
            throw new Error(`${key}: unsupported RTU serial port path.`);
          }
          const baudRate = Number(config.baudRate);
          const parity = config.parity;
          const stopBits = Number(config.stopBits);
          const maxReadQuantity = Number(config.maxReadQuantity ?? 125);
          const unitIds = Array.isArray(config.unitIds) ? config.unitIds.map(Number).sort((a, b) => a - b) : [];
          if (![1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200].includes(baudRate)
            || !["none", "even", "odd"].includes(parity)
            || ![1, 2].includes(stopBits)) {
            throw new Error(`${key}: invalid RTU baud rate, parity or stop bits.`);
          }
          if (!Number.isInteger(maxReadQuantity) || maxReadQuantity < 1 || maxReadQuantity > 125) {
            throw new Error(`${key}: RTU max read quantity must be 1–125.`);
          }
          if (!unitIds.length || unitIds.length > 247
            || unitIds.some((id) => !Number.isInteger(id) || id < 1 || id > 247)
            || new Set(unitIds).size !== unitIds.length) {
            throw new Error(`${key}: RTU Slave IDs must be unique integers from 1 to 247.`);
          }
          return {
            key,
            payload: {
              path: /^com/i.test(path) ? path.toUpperCase() : path,
              baudRate,
              parity,
              stopBits,
              maxReadQuantity,
              unitIds,
            },
          };
        });

        // Validate imported settings together with destination settings that are
        // not included in the backup. IDs are unique per physical serial bus.
        const effectiveRtu = new Map(
          Object.entries(currentRtuByKey)
            .filter(([, state]) => state?.configured === true && state.settings)
            .map(([key, state]) => [key, state.settings]),
        );
        for (const { key, payload } of plannedRtu) effectiveRtu.set(key, payload);
        const buses = new Map();
        for (const [key, settings] of effectiveRtu) {
          const busKey = /^com/i.test(settings.path) ? settings.path.toUpperCase() : settings.path;
          let bus = buses.get(busKey);
          if (!bus) {
            bus = { baudRate: settings.baudRate, parity: settings.parity, stopBits: settings.stopBits, owners: new Map() };
            buses.set(busKey, bus);
          } else if (bus.baudRate !== settings.baudRate || bus.parity !== settings.parity || bus.stopBits !== settings.stopBits) {
            throw new Error(`RTU profiles sharing ${settings.path} must use identical baud rate, parity and stop bits.`);
          }
          for (const unitId of settings.unitIds || []) {
            if (bus.owners.has(unitId)) {
              throw new Error(`RTU Slave ID ${unitId} is assigned to both ${bus.owners.get(unitId)} and ${key} on ${settings.path}.`);
            }
            bus.owners.set(unitId, key);
          }
        }
      }

      if (planned.length === 0 && plannedRtu.length === 0) {
        throw new Error("The backup contains no configured TCP or RTU devices to restore.");
      }

      const plannedByKey = new Map(planned.map((entry) => [entry.key, entry.payload]));
      const owners = new Map();
      const currentOwners = new Map();
      for (const [key, current] of Object.entries(currentByKey)) {
        for (const unitId of (current.unitIds || [current.unitId])) {
          currentOwners.set(unitId, key);
        }
        const effectiveIds = plannedByKey.get(key)?.unitIds || current.unitIds || [current.unitId];
        for (const unitId of effectiveIds) {
          if (owners.has(unitId)) {
            throw new Error(`Slave ID ${unitId} would be assigned to both ${owners.get(unitId)} and ${key}. Resolve the duplicate before importing.`);
          }
          owners.set(unitId, key);
        }
      }
      for (const { key, payload } of planned) {
        for (const unitId of payload.unitIds) {
          const currentOwner = currentOwners.get(unitId);
          if (currentOwner && currentOwner !== key && plannedByKey.has(currentOwner)) {
            const ownerTarget = plannedByKey.get(currentOwner).unitIds;
            if (!ownerTarget.includes(unitId)) {
              throw new Error(`Slave ID ${unitId} is currently held by ${currentOwner}. To avoid an unsafe temporary duplicate, reassign that profile first, then retry the restore.`);
            }
          }
        }
      }

      const previous = new Map(planned.map(({ key }) => {
        const current = currentByKey[key];
        return [key, {
          unitId: current.unitId,
          unitIds: current.unitIds || [current.unitId],
          updateIntervalMs: current.updateIntervalMs,
          ...(Object.keys(current.options || {}).length ? { options: current.options } : {}),
        }];
      }));
      const applied = [];
      try {
        for (const { key, payload } of planned) {
          await api.updateSimulatorDevice(key, payload);
          applied.push(key);
        }
        if (plannedRtu.length > 0) {
          const rtuPayload = Object.fromEntries(plannedRtu.map(({ key, payload }) => [key, payload]));
          const rtuResult = await api.importSimulatorRtuConfiguration(rtuPayload);
          setRtuStatus(rtuResult.data || {});
        }
      } catch (restoreError) {
        const rollbackFailures = [];
        for (const key of applied.reverse()) {
          try {
            await api.updateSimulatorDevice(key, previous.get(key));
          } catch (rollbackError) {
            rollbackFailures.push(`${key}: ${rollbackError?.message || "rollback failed"}`);
          }
        }
        const rollbackMessage = rollbackFailures.length
          ? ` TCP rollback also failed for ${rollbackFailures.join("; ")}.`
          : " Previously applied TCP configurations were restored.";
        throw new Error(`Restore stopped: ${restoreError?.message || "unknown error"}.${rollbackMessage}`);
      }

      await load();
      if (plannedRtu.length > 0) {
        const refreshedRtu = await api.getSimulatorRtu();
        setRtuStatus(refreshedRtu.data || {});
      }
      const restoredParts = [];
      if (planned.length > 0) restoredParts.push(`${planned.length} TCP device(s)`);
      if (plannedRtu.length > 0) restoredParts.push(`${plannedRtu.length} RTU serial profile(s)`);
      const legacyNote = schemaVersion === 1 ? " Legacy TCP-only backup; existing RTU settings were left unchanged." : "";
      notify(`Restored ${restoredParts.join(" and ")}. Existing TCP and RTU ON/OFF states were preserved.${legacyNote}`);
    } catch (restoreError) {
      notify(restoreError?.message || "Unable to restore simulator configuration.", "error");
    } finally {
      setWorking((current) => {
        const next = { ...current };
        delete next.fleet;
        return next;
      });
    }
  };

  const exportLiveValues = () => {
    if (selectedValues.length === 0) return;
    const rows = [
      ["Register key", "Register name", "Address", "Data type", "Value", "Unit", "Raw words", "Sampled at"],
      ...selectedValues.map((value) => [
        value.registerKey,
        value.registerName,
        value.address,
        value.dataType,
        value.value,
        value.unit,
        (value.rawValues || []).join(" "),
        value.sampledAt ? new Date(value.sampledAt).toISOString() : "",
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    downloadFile(`simulator-${activeValuesKey}-registers.csv`, `\uFEFF${csv}`, "text/csv;charset=utf-8");
  };

  const testConnection = async (deviceKey) => {
    const linked = linkedDevices[deviceKey];
    if (!linked?._id) {
      notify("Create the linked EMS device first to run an actual Modbus polling test.", "error");
      return;
    }
    if (linked.isEnabled !== true || linked.polling?.enabled !== true || !linked.registerProfile) {
      notify("Enable this linked EMS device and its polling profile before running the connection test.", "error");
      return;
    }
    setWorking((current) => ({ ...current, [deviceKey]: "probe" }));
    setProbeResult(null);
    try {
      const response = await api.pollDevice(linked._id);
      setProbeResult({ deviceKey, ...response.data });
      await load();
      const logs = await api.listCommunicationLogs(linked._id, { page: 1, limit: 10 });
      setDiagnosticLogs(logs.data || []);
      notify(
        `Modbus test passed: ${deviceLabel(status?.devices?.[deviceKey])}, ${response.data?.decodedCount ?? 0} decoded registers, ${response.data?.durationMs ?? 0} ms.`,
      );
    } catch (probeError) {
      setProbeResult({ deviceKey, error: probeError?.message || "Modbus connection test failed." });
      notify(probeError?.message || "Modbus connection test failed.", "error");
      try {
        const logs = await api.listCommunicationLogs(linked._id, { page: 1, limit: 10 });
        setDiagnosticLogs(logs.data || []);
      } catch {
        // Keep the original probe failure visible.
      }
    } finally {
      setWorking((current) => {
        const next = { ...current };
        delete next[deviceKey];
        return next;
      });
    }
  };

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
  const configuredCount = deviceEntries.filter(([, device]) => device.configured === true).length;
  const stoppedCount = deviceEntries.filter(([, device]) => device.state === "STOPPED").length;
  const errorCount = deviceEntries.filter(([, device]) => device.state === "ERROR" || Boolean(device.lastError?.message)).length;
  const selectedValuesDevice = status?.devices?.[activeValuesKey];
  const selectedValuesRunning = selectedValuesDevice?.state === "RUNNING";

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
    <div className="mx-auto w-full max-w-[1760px] space-y-5 overflow-x-hidden">
      <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{error ? "Simulator API unavailable" : pollError ? "Connection degraded" : status ? "Simulator API online" : "Connecting to simulator"}</span>
            <span className="text-xs text-slate-400">Shared Modbus TCP · Port {status?.devices?.em500?.port ?? MODBUS_TCP_PORT}</span>
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Smart Energy Simulator</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">Operate inverter, meter and controller profiles over Modbus TCP or independent RS485 / RTU connections. Only explicitly enabled, configured profiles are started.</p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          <div className="text-xs text-slate-500 sm:mr-2 sm:text-right"><p className="font-medium text-slate-700">Last updated</p><p>{lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString() : "Waiting for first sync"}</p></div>
          <Button variant="outline" onClick={() => void load()} disabled={refreshing || loading} className="h-10">{refreshing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh</Button>
          <Button onClick={addSimulatorDevices} disabled={Boolean(working.create) || deviceEntries.length === 0} className="h-10">{working.create ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CirclePlus className="h-4 w-4" />}{working.create ? "Adding devices…" : "Add EMS devices"}</Button>
        </div>
      </section>

      <ErrorBanner message={error} />
      {pollError && <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /><span>Live status may be stale. Automatic refresh will retry: {pollError}</span></div>}

      {deviceEntries.length > 0 && (
        <section aria-label="Simulator fleet summary" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {[
            { label: "Total devices", value: deviceEntries.length, icon: Layers, tone: "blue", onClick: () => { setStateFilter("all"); setConfigurationFilter("all"); setRoleFilter("all"); setDeviceSearch(""); setDevicePage(1); } },
            { label: "Configured", value: configuredCount, icon: Settings2, tone: "violet", onClick: () => { setConfigurationFilter(configurationFilter === "configured" ? "all" : "configured"); setStateFilter("all"); } },
            { label: "Running", value: runningCount, icon: Play, tone: "green", onClick: () => { setStateFilter(stateFilter === "RUNNING" ? "all" : "RUNNING"); setConfigurationFilter("all"); } },
            { label: "Stopped", value: stoppedCount, icon: Square, tone: "slate", onClick: () => { setStateFilter(stateFilter === "STOPPED" ? "all" : "STOPPED"); setConfigurationFilter("all"); } },
            { label: "Errors", value: errorCount, icon: CircleAlert, tone: "red", onClick: () => { setStateFilter(stateFilter === "ERROR" ? "all" : "ERROR"); setConfigurationFilter("all"); } },
          ].map(({ label, value, icon: Icon, tone, onClick }) => (
            <button key={label} type="button" onClick={onClick} className={`group flex min-w-0 items-center gap-3 rounded-2xl border p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:p-4 ${
              tone === "blue" ? "border-blue-100 bg-blue-50/80" : tone === "violet" ? "border-violet-100 bg-violet-50/80" : tone === "green" ? "border-emerald-100 bg-emerald-50/80" : tone === "red" ? "border-rose-100 bg-rose-50/80" : "border-slate-200 bg-slate-50"
            }`}>
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white shadow-sm ${tone === "blue" ? "text-blue-600" : tone === "violet" ? "text-violet-600" : tone === "green" ? "text-emerald-600" : tone === "red" ? "text-rose-600" : "text-slate-600"}`}><Icon className="h-5 w-5" /></span>
              <span className="min-w-0"><span className="block text-2xl font-bold leading-none tracking-tight text-slate-950 tabular-nums">{value}</span><span className="mt-1 block truncate text-xs font-medium text-slate-600">{label}</span></span>
            </button>
          ))}
        </section>
      )}

      {loading && deviceEntries.length === 0 && (
        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <Card key={index} className="animate-pulse rounded-2xl border-slate-200"><CardHeader className="space-y-3 p-4"><div className="h-12 w-12 rounded-xl bg-slate-200" /><div className="h-4 w-2/5 rounded bg-slate-200" /><div className="h-3 w-3/5 rounded bg-slate-100" /><div className="h-16 rounded-xl bg-slate-100" /></CardHeader></Card>)}</div>
      )}
      {!loading && error && deviceEntries.length === 0 && <EmptyState title="Unable to load simulators" description="The simulator status request failed. Check the API connection and retry." action={<Button variant="outline" onClick={() => void load()}>Retry</Button>} />}
      {!loading && !error && deviceEntries.length === 0 && <EmptyState title="No simulator devices found" description="The simulator API returned an empty device catalogue. Check the backend runtime and reload." action={<Button variant="outline" onClick={() => void load()}>Retry</Button>} />}

      {deviceEntries.length > 0 && (
        <Card className="rounded-2xl border-slate-200 shadow-sm">
          <CardContent className="space-y-4 p-3 sm:p-4">
            <div className="flex flex-col gap-2 rounded-xl bg-slate-50 p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={(event) => toggleVisibleSelection(event.target.checked)}
                    aria-label="Select all visible devices"
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  Select visible ({visibleSelectedCount}/{visibleDeviceKeys.length})
                </label>
                <Badge variant="outline" className="bg-white">{selectedDeviceKeys.length} selected</Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => void bulkPower("start")} disabled={!selectedDeviceKeys.length || Boolean(working.fleet)}>
                  {working.fleet === "start" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}Start selected
                </Button>
                <Button size="sm" variant="destructive" onClick={() => void bulkPower("stop")} disabled={!selectedDeviceKeys.length || Boolean(working.fleet)}>
                  {working.fleet === "stop" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}Stop selected
                </Button>
                <Button size="sm" variant="outline" onClick={exportConfiguration} disabled={Boolean(working.fleet)}>
                  <Download className="h-4 w-4" />Export config
                </Button>
                <Button size="sm" variant="outline" onClick={() => importInputRef.current?.click()} disabled={Boolean(working.fleet)}>
                  <Upload className="h-4 w-4" />Import config
                </Button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={importConfiguration}
                  aria-label="Import simulator configuration JSON"
                />
                {selectedDeviceKeys.length > 0 && (
                  <Button size="sm" variant="ghost" onClick={() => setSelectedDeviceKeys([])}>Clear selection</Button>
                )}
              </div>
            </div>
            <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
            <div className="min-w-0 flex-1"><label htmlFor="simulator-device-search" className="mb-1.5 block text-xs font-semibold text-slate-600">Search devices</label><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input id="simulator-device-search" value={deviceSearch} onChange={(event) => setDeviceSearch(event.target.value)} placeholder="Name, manufacturer, model, IP or Slave ID…" className="h-10 rounded-xl pl-9" aria-label="Search simulator devices" /></div></div>
            <Field label="Device type" className="min-w-0 xl:w-40"><Select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} options={[{ value: "all", label: "All device types" }, { value: "inverter", label: "Inverters" }, { value: "meter", label: "Meters" }, { value: "controller", label: "Controllers" }]} /></Field>
            <Field label="Runtime status" className="min-w-0 xl:w-40"><Select value={stateFilter} onChange={(event) => setStateFilter(event.target.value)} options={[{ value: "all", label: "All statuses" }, { value: "RUNNING", label: "Running" }, { value: "STOPPED", label: "Stopped" }, { value: "ERROR", label: "Error" }]} /></Field>
            <Field label="Configuration" className="min-w-0 xl:w-40"><Select value={configurationFilter} onChange={(event) => setConfigurationFilter(event.target.value)} options={[{ value: "all", label: "All configurations" }, { value: "configured", label: "Configured" }, { value: "setup", label: "Setup required" }]} /></Field>
            <div className="flex items-center justify-between gap-3 xl:justify-end"><span className="text-xs text-slate-500">{filteredDeviceEntries.length} of {deviceEntries.length} devices</span><div className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <Button type="button" size="icon" variant={viewMode === "grid" ? "default" : "ghost"} aria-pressed={viewMode === "grid"} onClick={() => setViewMode("grid")} title="Grid view" aria-label="Grid view" className="h-8 w-9 rounded-lg"><LayoutGrid className="h-4 w-4" /></Button>
              <Button type="button" size="icon" variant={viewMode === "list" ? "default" : "ghost"} aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")} title="List view" aria-label="List view" className="h-8 w-9 rounded-lg"><List className="h-4 w-4" /></Button>
            </div></div>
            </div>
          </CardContent>
        </Card>
      )}

      {deviceEntries.length > 0 && (
        <div className={viewMode === "grid" ? "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" : "grid grid-cols-1 gap-3"}>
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
                      setConfigurationFilter("all");
                      setDevicePage(1);
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            </Card>
          ) : visibleDeviceEntries.map(([key, deviceStatus]) => {
          const running = deviceStatus.state === "RUNNING";
          const hasError = deviceStatus.state === "ERROR" || Boolean(deviceStatus.lastError?.message);
          const configured = deviceStatus.configured === true;
          const desiredEnabled = deviceStatus.enabled === true;
          const configuredUnitIds = Array.isArray(deviceStatus.unitIds) && deviceStatus.unitIds.length > 0
            ? deviceStatus.unitIds.map(Number)
            : [Number(deviceStatus.unitId)].filter(Number.isInteger);
          const activeUnitIds = Array.isArray(deviceStatus.activeUnitIds)
            ? deviceStatus.activeUnitIds.map(Number)
            : running && configured && desiredEnabled
              ? configuredUnitIds
              : [];
          const visibleActiveUnitIds = activeUnitIds.slice(0, 5);
          const busy = Boolean(working[key] || working.fleet);
          const communication = deviceStatus.communication || {};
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
            <Dialog key={key} open={configuringDeviceKey === key} onOpenChange={(open) => setConfiguringDeviceKey(open ? key : null)}>
              <Card data-testid={`simulator-card-${key}`} className="group overflow-hidden rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lg focus-within:ring-2 focus-within:ring-blue-500/20">

              <CardHeader className="min-w-0 space-y-0 gap-4 p-4 sm:p-4">
                <div className="flex min-w-0 items-start gap-3">
                  <label className="mt-3 inline-flex shrink-0 items-center" title={`Select ${deviceLabel(deviceStatus)}`}>
                    <input
                      type="checkbox"
                      checked={selectedDeviceKeys.includes(key)}
                      onChange={(event) => toggleDeviceSelection(key, event.target.checked)}
                      aria-label={`Select ${deviceLabel(deviceStatus)}`}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                  </label>
                  <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ring-1 ring-inset ${isInverter ? "bg-amber-50 text-amber-600 ring-amber-100" : isMeter ? "bg-blue-50 text-blue-600 ring-blue-100" : "bg-violet-50 text-violet-600 ring-violet-100"}`}><DeviceTypeIcon device={deviceStatus} className="h-6 w-6" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><CardTitle className="min-w-0 text-[15px] font-bold leading-snug tracking-tight text-slate-950">{deviceLabel(deviceStatus)}</CardTitle>
                      <Badge className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide shadow-none ${running ? "border border-emerald-200 bg-emerald-50 text-emerald-700" : hasError ? "border border-rose-200 bg-rose-50 text-rose-700" : "border border-slate-200 bg-slate-100 text-slate-600"}`}>{running ? "Running" : hasError ? "Error" : "Stopped"}</Badge>
                      <Badge className={`rounded-full border px-2 py-1 text-[9px] font-semibold shadow-none ${running ? "border-sky-200 bg-sky-50 text-sky-700" : "border-slate-200 bg-white text-slate-500"}`}>TCP {deviceStatus.connectionState || "STOPPED"}</Badge>
                    </div>
                    <CardDescription className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-5 text-slate-500"><span>{roleLabel}</span><span>·</span><span className="font-mono">{capabilities?.profile?.identifier || key}</span>{linked && <span className="font-semibold text-emerald-700">· EMS linked</span>}</CardDescription>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold shadow-none ${configured ? "border-sky-200 bg-sky-50 text-sky-700" : "border-amber-200 bg-amber-50 text-amber-800"}`}>{configured ? <CircleCheck className="mr-1 h-3 w-3" /> : <CircleAlert className="mr-1 h-3 w-3" />}{configured ? "Configured" : "Setup required"}</Badge>
                  <Badge className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold shadow-none ${desiredEnabled ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-50 text-slate-500"}`}><Power className="mr-1 h-3 w-3" />Desired {desiredEnabled ? "ON" : "OFF"}</Badge>
                  {conflictWith && <Badge className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[10px] text-rose-700 shadow-none"><CircleAlert className="mr-1 h-3 w-3" />Slave ID conflict</Badge>}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div
                    data-testid={`active-slave-ids-${key}`}
                    data-active-slave-ids={activeUnitIds.join(",")}
                    aria-label={`Active Slave IDs for ${deviceLabel(deviceStatus)}`}
                    className={`min-w-0 rounded-xl px-2.5 py-2 ring-1 ring-inset ${activeUnitIds.length > 0 ? "bg-emerald-50/80 ring-emerald-100" : "bg-slate-50 ring-slate-100"}`}
                  >
                    <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      <Network className="h-3 w-3" />Active Slave IDs
                      <span className="ml-auto rounded-full bg-white px-1.5 py-0.5 font-mono text-[9px] text-slate-600">{activeUnitIds.length}</span>
                    </p>
                    {activeUnitIds.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1" title={activeUnitIds.join(", ")}>
                        {visibleActiveUnitIds.map((unitId) => (
                          <Badge
                            key={unitId}
                            className="rounded-md border border-emerald-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800 shadow-none"
                            title={unitId === Number(deviceStatus.unitId) ? "Primary EMS polling Slave ID" : `Active Slave ID ${unitId}`}
                          >
                            {unitId}{unitId === Number(deviceStatus.unitId) ? " · P" : ""}
                          </Badge>
                        ))}
                        {activeUnitIds.length > visibleActiveUnitIds.length && (
                          <Badge
                            variant="outline"
                            className="rounded-md border-emerald-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-emerald-800"
                            title={activeUnitIds.slice(visibleActiveUnitIds.length).join(", ")}
                          >
                            +{activeUnitIds.length - visibleActiveUnitIds.length}
                          </Badge>
                        )}
                      </div>
                    ) : (
                      <p className="mt-1.5 text-xs font-semibold text-slate-500">None active</p>
                    )}
                    <p className="mt-1 truncate text-[10px] text-slate-500" title={configuredUnitIds.join(", ")}>
                      Selected: {configuredUnitIds.length > 0 ? configuredUnitIds.join(", ") : "—"}
                    </p>
                  </div>
                  <div className="min-w-0 rounded-xl bg-slate-50 px-2.5 py-2 ring-1 ring-inset ring-slate-100"><p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400"><Wifi className="h-3 w-3" />Bind address</p><p className="mt-1 truncate text-xs font-bold text-slate-800" title={deviceStatus.host}>{deviceStatus.host || "—"}</p></div>
                  <div className="min-w-0 rounded-xl bg-slate-50 px-2.5 py-2 ring-1 ring-inset ring-slate-100"><p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400"><RadioTower className="h-3 w-3" />TCP port</p><p className="mt-1 text-sm font-bold text-slate-800">{deviceStatus.port ?? MODBUS_TCP_PORT}</p></div>
                  <div className="min-w-0 rounded-xl bg-slate-50 px-2.5 py-2 ring-1 ring-inset ring-slate-100"><p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400"><Database className="h-3 w-3" />Registers</p><p className="mt-1 text-sm font-bold text-slate-800">{deviceStatus.servedRegisterCount ?? 0}<span className="font-medium text-slate-400"> / {deviceStatus.registerCount ?? 0}</span></p></div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0 rounded-xl bg-white px-2.5 py-2 ring-1 ring-inset ring-slate-100"><p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400"><Activity className="h-3 w-3" />Last request</p><p className="mt-1 truncate text-xs font-semibold text-slate-700">{deviceStatus.lastRequestAt ? new Date(deviceStatus.lastRequestAt).toLocaleTimeString() : "No request yet"}</p></div>
                  <div className="min-w-0 rounded-xl bg-white px-2.5 py-2 ring-1 ring-inset ring-slate-100"><p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400"><Clock className="h-3 w-3" />Last tick</p><p className="mt-1 truncate text-xs font-semibold text-slate-700">{deviceStatus.lastTickAt ? new Date(deviceStatus.lastTickAt).toLocaleTimeString() : "Not started"}</p></div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="min-w-0 rounded-xl bg-slate-50 px-2.5 py-2"><p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Requests</p><p className="mt-1 truncate text-sm font-bold tabular-nums text-slate-800">{communication.totalRequests ?? 0}</p></div>
                  <div className="min-w-0 rounded-xl bg-slate-50 px-2.5 py-2"><p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Success</p><p className="mt-1 truncate text-sm font-bold tabular-nums text-slate-800">{communication.totalRequests ? `${Math.round((communication.successfulRequests / communication.totalRequests) * 100)}%` : "—"}</p></div>
                  <div className="min-w-0 rounded-xl bg-slate-50 px-2.5 py-2"><p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Avg response</p><p className="mt-1 truncate text-sm font-bold tabular-nums text-slate-800">{communication.averageDurationMs == null ? "—" : `${communication.averageDurationMs} ms`}</p></div>
                </div>
                {(deviceStatus.lastError?.message || communication.lastError?.message) && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="min-w-0 break-words">{deviceStatus.lastError?.message || communication.lastError?.message}</span>
                  </div>
                )}
                <div className="space-y-3 border-t border-slate-100 pt-3">
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-4 text-slate-600">{configured ? desiredEnabled ? "Saved and enabled · eligible for automatic restart recovery." : "Saved configuration · device remains OFF until you start it." : "Configure this profile and save it before starting."}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl" onClick={() => setDiagnosticsKey(key)}><Stethoscope className="h-4 w-4" />Diagnostics</Button>
                    <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl" onClick={() => setConfiguringDeviceKey(key)}><Settings2 className="h-4 w-4" />Configure</Button>
                    <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl" onClick={() => { setValuesKey(key); document.getElementById("simulator-live-values")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}><Activity className="h-4 w-4" />Live values</Button>
                    {running ? <Button type="button" variant="destructive" size="sm" className="h-9 rounded-xl" onClick={() => stop(key)} disabled={busy}>{working[key] === "stop" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}{working[key] === "stop" ? "Stopping…" : "Stop"}</Button> : <Button type="button" size="sm" className="h-9 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => start(key)} disabled={busy || !configured}>{working[key] === "start" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}{working[key] === "start" ? "Starting…" : desiredEnabled ? "Retry start" : "Start"}</Button>}
                    {desiredEnabled && !running && <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl" onClick={() => stop(key)} disabled={busy}>{working[key] === "stop" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}Disable</Button>}
                  </div>
                </div>
                <RtuControls deviceKey={key} device={deviceStatus} state={rtuStatus[key]} onChange={updateRtu} />
              </CardHeader>
              </Card>
              <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-4xl overflow-y-auto rounded-2xl border-slate-200 p-0 sm:max-h-[88vh]">
                <DialogHeader className="sticky top-0 z-10 border-b border-slate-200 bg-white px-5 py-4 pr-12 text-left">
                  <DialogTitle className="flex items-center gap-2 text-lg font-bold text-slate-950"><span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-700"><DeviceTypeIcon device={deviceStatus} className="h-5 w-5" /></span>Configure {deviceLabel(deviceStatus)}</DialogTitle>
                  <DialogDescription>Connection, register profile and simulation settings. Saving configuration does not start the device.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4 px-5 py-5">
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
                  <Field
                    label="Max read quantity"
                    hint={`Effective limit: ${form.maxReadQuantity || 125} words per read; maximum 125. Clear the field to restore the default of 125.`}
                  >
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
                  <Button variant="outline" size="sm" onClick={async () => { const result = await save(key); if (result) setConfiguringDeviceKey(null); }} disabled={busy || Boolean(conflictWith) || !(form.unitIds || []).length}>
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
                </div>
              </DialogContent>
            </Dialog>
          );
        })}
        </div>
      )}

      {diagnosticsKey && status?.devices?.[diagnosticsKey] && (() => {
        const diagnosticDevice = status.devices[diagnosticsKey];
        const communication = diagnosticDevice.communication || {};
        const perUnit = diagnosticDevice.unitIds || [diagnosticDevice.unitId];
        const readPlan = buildReadPlanPreview(diagnosticDevice);
        const linked = linkedDevices[diagnosticsKey];
        return (
          <Card id="simulator-diagnostics" className="scroll-mt-24 overflow-hidden rounded-2xl border-slate-200 shadow-sm">
            <CardHeader className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/80 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2 text-base font-bold text-slate-950">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-100 text-violet-700"><Stethoscope className="h-5 w-5" /></span>
                  Connection diagnostics
                </CardTitle>
                <CardDescription className="mt-1">{deviceLabel(diagnosticDevice)} · {diagnosticDevice.host}:{diagnosticDevice.port} · Slave IDs {(diagnosticDevice.unitIds || [diagnosticDevice.unitId]).join(", ")}</CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className={diagnosticDevice.connectionState === "LISTENING" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : diagnosticDevice.connectionState === "ERROR" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-slate-200 bg-white text-slate-600"}>
                  TCP {diagnosticDevice.connectionState || diagnosticDevice.state}
                </Badge>
                <Button
                  size="sm"
                  onClick={() => void testConnection(diagnosticsKey)}
                  disabled={!linked?._id || linked.isEnabled !== true || linked.polling?.enabled !== true || !linked.registerProfile || Boolean(working[diagnosticsKey]) || Boolean(working.fleet)}
                  title={!linked?._id ? "Add EMS devices first" : "Run a real Modbus poll against this simulator"}
                >
                  {working[diagnosticsKey] === "probe" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Stethoscope className="h-4 w-4" />}
                  {working[diagnosticsKey] === "probe" ? "Testing…" : "Test connection"}
                </Button>
                <Button size="icon" variant="ghost" aria-label="Close diagnostics" onClick={() => setDiagnosticsKey("")}><span aria-hidden="true">×</span></Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-5 p-4 sm:p-5">
              {!linked?._id && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Create the linked EMS device to enable an actual Modbus polling test and communication history.
                </div>
              )}
              {probeResult?.deviceKey === diagnosticsKey && (
                <div className={`rounded-xl border px-3 py-2 text-sm ${probeResult.error ? "border-rose-200 bg-rose-50 text-rose-700" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`} role="status">
                  {probeResult.error
                    ? probeResult.error
                    : `Last test passed · ${probeResult.decodedCount} registers decoded · ${probeResult.batchCount} batches · ${probeResult.durationMs} ms`}
                </div>
              )}
              {diagnosticError && <ErrorBanner message={diagnosticError} />}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: "Requests", value: communication.totalRequests ?? 0 },
                  { label: "Success rate", value: communication.totalRequests ? `${Math.round((communication.successfulRequests / communication.totalRequests) * 100)}%` : "—" },
                  { label: "Average response", value: communication.averageDurationMs == null ? "—" : `${communication.averageDurationMs} ms` },
                  { label: "Runtime uptime", value: formatUptime(diagnosticDevice.uptimeMs) },
                ].map((metric) => (
                  <div key={metric.label} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{metric.label}</p>
                    <p className="mt-1 truncate text-lg font-bold tabular-nums text-slate-900">{metric.value}</p>
                  </div>
                ))}
              </div>

              <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">Slave ID health</h3>
                  <span className="text-xs text-slate-500">Per-ID request and response counters</span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-[620px] w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr><th className="px-3 py-2">Slave ID</th><th className="px-3 py-2">Requests</th><th className="px-3 py-2">OK / Failed</th><th className="px-3 py-2">Last FC</th><th className="px-3 py-2">Last response</th><th className="px-3 py-2">Latency</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {perUnit.map((unitId) => {
                        const stats = communication.perUnitId?.[String(unitId)] || {};
                        return (
                          <tr key={unitId}>
                            <td className="px-3 py-2 font-mono font-semibold">{unitId}</td>
                            <td className="px-3 py-2 tabular-nums">{stats.totalRequests ?? 0}</td>
                            <td className="px-3 py-2 tabular-nums"><span className="text-emerald-700">{stats.successfulRequests ?? 0}</span> / <span className="text-rose-700">{stats.failedRequests ?? 0}</span></td>
                            <td className="px-3 py-2 font-mono">{stats.lastFunctionCode ? `FC${String(stats.lastFunctionCode).padStart(2, "0")}` : "—"}</td>
                            <td className="px-3 py-2">{stats.lastResponseAt ? new Date(stats.lastResponseAt).toLocaleTimeString() : "—"}</td>
                            <td className="px-3 py-2 tabular-nums">{stats.lastDurationMs == null ? "—" : `${stats.lastDurationMs} ms`}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {communication.lastError?.message && (
                  <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span><strong>{communication.lastError.code}</strong> · {communication.lastError.message}</span>
                  </div>
                )}
              </section>

              <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">Read plan preview</h3>
                  <Badge variant="outline">{readPlan.batches.length} batches · {readPlan.totalValues} values · max {readPlan.maxReadQuantity}</Badge>
                </div>
                <p className="text-xs text-slate-500">Preview uses the device profile's effective batch limit. Gaps are intentionally kept in separate reads.</p>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-[540px] w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr><th className="px-3 py-2">Batch</th><th className="px-3 py-2">Function</th><th className="px-3 py-2">Address</th><th className="px-3 py-2">Quantity</th><th className="px-3 py-2">Register area</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {readPlan.batches.slice(0, 80).map((batch, index) => (
                        <tr key={`${batch.registerType}-${batch.address}`}>
                          <td className="px-3 py-2 tabular-nums">{index + 1}</td>
                          <td className="px-3 py-2 font-mono">FC{String(batch.functionCode).padStart(2, "0")}</td>
                          <td className="px-3 py-2 font-mono">{batch.address}</td>
                          <td className="px-3 py-2 tabular-nums">{batch.quantity}</td>
                          <td className="px-3 py-2">{batch.registerType}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {readPlan.batches.length > 80 && <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">Showing first 80 of {readPlan.batches.length} batches.</p>}
                </div>
                {readPlan.gaps.length > 0 && (
                  <p className="text-xs text-amber-700">{readPlan.gaps.length} register gap(s) detected; the planner avoids crossing unmapped addresses.</p>
                )}
              </section>

              <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">Recent communication history</h3>
                  <span className="text-xs text-slate-500">Latest 10 records</span>
                </div>
                {diagnosticLoading ? (
                  <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-4 text-xs text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />Loading communication history…</div>
                ) : !linked?._id ? (
                  <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">No linked EMS device yet.</p>
                ) : diagnosticLogs.length === 0 ? (
                  <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">No communication records yet. Run Test connection to create the first record.</p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="min-w-[620px] w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                        <tr><th className="px-3 py-2">Time</th><th className="px-3 py-2">Operation</th><th className="px-3 py-2">Outcome</th><th className="px-3 py-2">Batches</th><th className="px-3 py-2">Registers</th><th className="px-3 py-2">Duration</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {diagnosticLogs.map((log) => (
                          <tr key={log._id || `${log.timestamp}-${log.operation}`}>
                            <td className="whitespace-nowrap px-3 py-2">{new Date(log.timestamp).toLocaleString()}</td>
                            <td className="px-3 py-2">{log.operation} · {log.source}</td>
                            <td className="px-3 py-2"><Badge className={log.outcome === "SUCCESS" ? "bg-emerald-50 text-emerald-700" : log.outcome === "PARTIAL_SUCCESS" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700"}>{log.outcome}</Badge></td>
                            <td className="px-3 py-2 tabular-nums">{log.request?.batchCount ?? "—"}</td>
                            <td className="px-3 py-2 tabular-nums">{log.response?.decodedCount ?? log.request?.registerCount ?? "—"}</td>
                            <td className="px-3 py-2 tabular-nums">{log.durationMs == null ? "—" : `${log.durationMs} ms`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </CardContent>
          </Card>
        );
      })()}

      {filteredDeviceEntries.length > 0 && devicePageCount > 1 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-medium text-slate-500">
            Showing <span className="font-semibold text-slate-800">{devicePageStart}–{devicePageEnd}</span> of <span className="font-semibold text-slate-800">{filteredDeviceEntries.length}</span> devices
          </p>
          <nav className="flex items-center justify-center gap-1" aria-label="Device pages">
            <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-lg" aria-label="Previous device page" disabled={devicePage <= 1} onClick={() => setDevicePage((page) => Math.max(1, page - 1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            {Array.from({ length: devicePageCount }, (_, index) => index + 1).map((page) => (
              <Button key={page} type="button" size="sm" variant={devicePage === page ? "default" : "ghost"} className="h-9 min-w-9 rounded-lg px-2.5" aria-current={devicePage === page ? "page" : undefined} onClick={() => setDevicePage(page)}>
                {page}
              </Button>
            ))}
            <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-lg" aria-label="Next device page" disabled={devicePage >= devicePageCount} onClick={() => setDevicePage((page) => Math.min(devicePageCount, page + 1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </nav>
        </div>
      )}

      {deviceEntries.length > 0 && (
        <Card id="simulator-live-values" className="scroll-mt-24 overflow-hidden rounded-2xl border-slate-200 shadow-sm">
          <CardHeader className="space-y-0 gap-3 border-b border-slate-100 bg-slate-50/80 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-base font-bold text-slate-950"><span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-100 text-blue-700"><Activity className="h-5 w-5" /></span>Live register values <Badge variant="outline" className="rounded-full bg-white">{selectedValues.length}</Badge></CardTitle>
              <CardDescription className="mt-1">Live snapshot from one selected simulator. Polling pauses when this page is hidden.</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 ${selectedValuesRunning ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-600"}`}><span className={`h-1.5 w-1.5 rounded-full ${selectedValuesRunning ? "bg-emerald-500" : "bg-slate-400"}`} />{selectedValuesRunning ? "Device running" : "Device stopped"}</span>
              <span>Auto refresh · 3 seconds</span>
              <Button size="sm" variant="outline" onClick={exportLiveValues} disabled={selectedValues.length === 0}><Download className="h-4 w-4" />Export CSV</Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-end gap-4">
              <Field label="Device" className="min-w-0 flex-1">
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
              <Field label="Find register" className="min-w-0 flex-1">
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
                    : selectedValuesRunning
                      ? "This simulator is running but has not published a register snapshot yet."
                      : selectedValuesDevice?.configured
                        ? "This device is stopped. Start it to begin serving live register values."
                        : "Configure and save this device before starting it and viewing live values."
                }
                action={valuesFilter
                  ? <Button variant="outline" onClick={() => setValuesFilter("")}>Clear register filter</Button>
                  : selectedValuesDevice?.configured
                    ? <Button onClick={() => void start(activeValuesKey)} disabled={Boolean(working[activeValuesKey])}><Play className="h-4 w-4" />Start selected device</Button>
                    : <Button variant="outline" onClick={() => setConfiguringDeviceKey(activeValuesKey)}><Settings2 className="h-4 w-4" />Configure device</Button>}
              />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-[680px] w-full text-left text-sm" aria-label="Live register values">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Register</th>
                      <th className="px-3 py-2">Address</th>
                      <th className="px-3 py-2">Data type</th>
                      <th className="px-3 py-2 text-right">Value</th>
                      <th className="px-3 py-2">Raw words</th>
                      <th className="px-3 py-2">Sampled at</th>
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
                        <td className="px-3 py-1.5 font-mono text-xs text-slate-500">{value.dataType || "—"}</td>
                        <td className="px-3 py-1.5 text-right font-mono">
                          {formatValue(value.value)} <span className="text-xs text-slate-400">{value.unit || ""}</span>
                        </td>
                        <td className="px-3 py-1.5 font-mono text-xs text-slate-500">{value.rawValues?.join(", ")}</td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-xs text-slate-500">{value.sampledAt ? new Date(value.sampledAt).toLocaleTimeString() : "—"}</td>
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
