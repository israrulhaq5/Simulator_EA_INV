import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRightLeft,
  CirclePlus,
  FlaskConical,
  LoaderCircle,
  Play,
  Power,
  Save,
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
import { api } from "@/lib/api";
import { formatValue } from "@/lib/formatters";

// One shared Modbus TCP port; each device profile can own multiple explicit Slave IDs.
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
            Choose one or more IDs. IDs assigned to another simulator on this endpoint are disabled.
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

export function SimulatorView({ devices, profiles, notify, onForwardProfile }) {
  const [status, setStatus] = useState(null);
  const [forms, setForms] = useState({});
  const [values, setValues] = useState({});
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [valuesKey, setValuesKey] = useState("em500");
  const [valuesFilter, setValuesFilter] = useState("");

  // Devices exactly as the backend runtime reports them, ordered by Unit ID.
  const deviceEntries = useMemo(
    () =>
      Object.entries(status?.devices || {}).sort(
        ([, left], [, right]) => Number(left.unitId) - Number(right.unitId),
      ),
    [status],
  );
  const deviceKeys = useMemo(() => deviceEntries.map(([key]) => key), [deviceEntries]);

  const load = useCallback(async () => {
    try {
      const response = await api.getSimulator();
      setStatus(response.data);
      setForms((current) => {
        const next = { ...current };
        for (const [key, device] of Object.entries(response.data.devices || {})) {
          next[key] = formFromStatus(device, current[key]);
        }
        return next;
      });
      setError("");
    } catch (loadError) {
      setError(loadError?.message || "Unable to load the simulator status.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Live telemetry + status polling for every device the backend exposes.
  useEffect(() => {
    if (deviceKeys.length === 0) return undefined;
    let cancelled = false;
    let timer;
    let failures = 0;

    const tick = async () => {
      if (cancelled) return;
      if (!document.hidden) {
        try {
          const [statusResponse, ...entries] = await Promise.all([
            api.getSimulator(),
            ...deviceKeys.map(async (key) => [
              key,
              await api.getSimulatorValues(key).then((response) => response.data || []),
            ]),
          ]);
          if (!cancelled) {
            setStatus(statusResponse.data);
            setValues(Object.fromEntries(entries));
          }
          failures = 0;
        } catch {
          failures += 1;
        }
      }
      // Back off when the backend is down: 3s normally, 15s after failures.
      timer = setTimeout(tick, failures >= 3 ? 15000 : 3000);
    };

    timer = setTimeout(tick, 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [deviceKeys]);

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
        deviceKeys.map((key) => [
          key,
          devices.find((device) => device.identifier === simulatorIdentifier(key)),
        ]),
      ),
    [devices, deviceKeys],
  );

  // Every selected Slave ID must belong to exactly one profile on a shared endpoint.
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

  const run = async (deviceKey, operation, successMessage) => {
    setWorking(deviceKey);
    setError("");
    try {
      const response = await operation();
      const deviceStatus = response.data;
      setStatus((current) => ({
        ...current,
        devices: { ...current?.devices, [deviceKey]: deviceStatus },
      }));
      const synced = response.meta?.syncedDevice;
      notify(
        synced
          ? `${successMessage} (linked EMS device ${synced.identifier} synced to the primary Slave ID.)`
          : successMessage,
      );
      return response;
    } catch (operationError) {
      setError(operationError?.message || "Simulator operation failed.");
      notify(operationError?.message || "Simulator operation failed.", "error");
      return null;
    } finally {
      setWorking("");
    }
  };

  const save = (deviceKey) => {
    const form = forms[deviceKey];
    const device = status?.devices?.[deviceKey];
    const selectedUnitIds = [...new Set((form.unitIds || []).map(Number))].sort((a, b) => a - b);
    if (selectedUnitIds.length === 0) {
      notify("Select at least one Modbus Slave ID.", "error");
      return undefined;
    }
    if (unitConflicts[deviceKey]) {
      const conflict = unitConflicts[deviceKey];
      notify(
        `Slave ID ${conflict.unitId} is already assigned to ${deviceLabel(status?.devices?.[conflict.deviceKey])} on TCP port ${form.port}.`,
        "error",
      );
      return undefined;
    }
    const payload = {
      host: form.host.trim(),
      port: Number(form.port),
      unitId: selectedUnitIds.includes(Number(form.unitId)) ? Number(form.unitId) : selectedUnitIds[0],
      unitIds: selectedUnitIds,
      updateIntervalMs: Number(form.updateIntervalMs),
    };
    if (device?.capabilities?.role === "inverter") {
      payload.options = {
        ratingKw: Number(form.ratingKw),
        availabilityPct: Number(form.availabilityPct),
        ...(deviceKey === 'knox' ? { mpptCount: Number(form.mpptCount), stringCount: Number(form.stringCount) } : {}),
      };
    }
    if (device?.capabilities?.role === "meter" && device?.capabilities?.meterKind !== "dc") {
      const loadKw = Number(form.loadKw);
      payload.options = {
        loadKw,
        ...(deviceKey === 'iskra-mc3x0x' ? {
          ratedCurrentA: Number(form.ratedCurrentA),
          ratedVoltageV: Number(form.ratedVoltageV),
          ratedFrequencyHz: Number(form.ratedFrequencyHz),
        } : {}),
      };
      // Every inverter mirrors the same grid point; keep their load in sync.
      for (const [key, other] of deviceEntries) {
        if (other.capabilities?.role === "inverter") {
          void api.updateSimulatorDevice(key, { options: { loadKw } }).catch(() => undefined);
        }
      }
    }
    const maxReadQuantity = form.maxReadQuantity.trim();
    if (maxReadQuantity !== "") {
      payload.options = { ...payload.options, maxReadQuantity: Number(maxReadQuantity) };
    }
    return run(
      deviceKey,
      () => api.updateSimulatorDevice(deviceKey, payload),
      `${deviceLabel(device)} settings saved.`,
    );
  };

  const start = (deviceKey) =>
    run(deviceKey, () => api.startSimulatorDevice(deviceKey), `${deviceLabel(status?.devices?.[deviceKey])} started.`);
  const stop = (deviceKey) =>
    run(deviceKey, () => api.stopSimulatorDevice(deviceKey), `${deviceLabel(status?.devices?.[deviceKey])} stopped.`);

  const control = (deviceKey, payload, message) =>
    run(deviceKey, () => api.controlSimulatorDevice(deviceKey, payload), message);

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

  const setField = (deviceKey, field, value) =>
    setForms((current) => ({
      ...current,
      [deviceKey]: { ...current[deviceKey], [field]: value },
    }));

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
    setWorking("create");
    try {
      for (const [key, device] of deviceEntries) {
        if (linkedDevices[key]) continue;
        const port = Number(device.port);
        const unitId = Number(device.unitId);
        const occupied = devices.find(
          (existing) =>
            existing.connection?.protocol === "TCP" &&
            ["127.0.0.1", "localhost"].includes(existing.connection?.host) &&
            Number(existing.connection?.port) === port &&
            Number(existing.unitId) === unitId,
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
          connection: { protocol: "TCP", host: "127.0.0.1", port },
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
      setWorking("");
    }
  };

  const forward = async (profile) => {
    if (!profile) {
      notify("Restore the built-in profile before forwarding it.", "error");
      return;
    }
    await onForwardProfile(profile);
  };

  /** Toggle the EM500 tariff register (8448): 0 = off, 1 = on. */
  const setTariff = async (enabled) => {
    const deviceRef = linkedDevices.em500;
    if (!deviceRef) {
      notify("Create the EM500 simulator device first.", "error");
      return;
    }
    setWorking("em500");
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
      setWorking("");
    }
  };

  const tariffValue = values.em500?.find((value) => value.registerKey === "tariff_enable")?.value;
  const runningCount = deviceEntries.filter(([, device]) => device.state === "RUNNING").length;

  const selectedValues = values[valuesKey] || [];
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
            {deviceEntries.length} simulated Modbus TCP devices ({runningCount} running) share one TCP
            listener on port {status?.devices?.em500?.port ?? MODBUS_TCP_PORT}. Assign one or more unique Slave IDs to each profile;
            every selected ID returns that device&apos;s own register map and simulated values.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={addSimulatorDevices} disabled={Boolean(working) || deviceEntries.length === 0}>
            {working === "create" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CirclePlus className="h-4 w-4" />}
            Add simulator devices
          </Button>
          <Button variant="outline" onClick={load} disabled={Boolean(working)}>
            <Save className="h-4 w-4" /> Reload status
          </Button>
        </div>
      </section>

      <ErrorBanner message={error} />

      {deviceEntries.length === 0 && !error && (
        <EmptyState title="Loading simulators" description="Waiting for the backend simulator status." />
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        {deviceEntries.map(([key, deviceStatus]) => {
          const running = deviceStatus.state === "RUNNING";
          const busy = working === key;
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
          return (
            <Card key={key} data-testid={`simulator-card-${key}`}>
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <FlaskConical className="h-4 w-4" /> {deviceLabel(deviceStatus)}
                    </CardTitle>
                    <CardDescription>
                      Profile <span className="font-mono">{capabilities?.profile?.identifier || "—"}</span>
                      {" · "}
                      {describeCapabilities(capabilities)}
                    </CardDescription>
                  </div>
                  <Badge className={running ? "bg-emerald-600 text-white" : deviceStatus.state === "ERROR" ? "bg-rose-600 text-white" : "bg-slate-500 text-white"}>
                    {deviceStatus.state || "STOPPED"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-3 text-sm">
                  <span className="font-mono">
                    {deviceStatus.host}:{deviceStatus.port}
                  </span>
                  <span>·</span>
                  <span>Slave IDs: {(deviceStatus.unitIds || [deviceStatus.unitId]).join(", ")}</span>
                  {isInverter && controlState?.limitPercent !== undefined && (
                    <>
                      <span>·</span>
                      <span>
                        {absoluteWatts
                          ? `limit ${controlState.fixedPowerLimitKw ? `${controlState.fixedPowerLimitKw} kW` : "none"}`
                          : `${Math.round(controlState.limitPercent * 10) / 10}% limit`}
                      </span>
                    </>
                  )}
                  <span>·</span>
                  <span className={linked ? "text-emerald-700" : "text-slate-400"}>
                    {linked ? `EMS: ${linked.identifier}` : "No linked EMS device"}
                  </span>
                  {deviceStatus.lastError?.message && (
                    <span className="w-full text-rose-700">{deviceStatus.lastError.message}</span>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field
                    label="Modbus Slave IDs"
                    hint={conflictWith
                      ? `Slave ID ${conflictWith.unitId} is already assigned to ${deviceLabel(status?.devices?.[conflictWith.deviceKey])}.`
                      : `Primary EMS Slave ID: ${form.unitId}. Select additional IDs (1–247); each responds with this device's register map on the shared TCP listener.`}
                  >
                    <UnitIdMultiSelect
                      value={form.unitIds || [Number(form.unitId)]}
                      primaryId={Number(form.unitId)}
                      onChange={(unitIds) => setUnitIds(key, unitIds)}
                      occupiedBy={occupiedUnitIds}
                    />
                  </Field>
                  <Field label="Shared TCP port" hint="All simulator devices use the same Modbus TCP listener. Slave ID selects the device profile.">
                    <Input type="number" value={form.port} readOnly aria-readonly="true" />
                  </Field>
                  <Field label="Update (ms)">
                    <Input
                      type="number"
                      min="250"
                      max="60000"
                      value={form.updateIntervalMs}
                      onChange={(event) => setField(key, "updateIntervalMs", event.target.value)}
                    />
                  </Field>
                  {isInverter && (
                    <>
                      <Field label="Solar rating (kW)">
                        <Input
                          type="number"
                          min="0.1"
                          value={form.ratingKw}
                          onChange={(event) => setField(key, "ratingKw", event.target.value)}
                        />
                      </Field>
                      <Field label="Solar availability (%)" hint="Simulated irradiance.">
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          value={form.availabilityPct}
                          onChange={(event) => setField(key, "availabilityPct", event.target.value)}
                        />
                      </Field>
                      {key === 'knox' && (
                        <>
                          <Field label="MPPT count" hint="1–10; inactive PV channels return zero.">
                            <Input type="number" min="1" max="10" value={form.mpptCount} onChange={(event) => setField(key, "mpptCount", event.target.value)} />
                          </Field>
                          <Field label="PV string count" hint="1–32; controls string-current telemetry.">
                            <Input type="number" min="1" max="32" value={form.stringCount} onChange={(event) => setField(key, "stringCount", event.target.value)} />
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
                        <Input type="number" min="1" step="1" value={form.ratedCurrentA} onChange={(event) => setField(key, "ratedCurrentA", event.target.value)} />
                      </Field>
                      <Field label="Rated voltage (V)">
                        <Input type="number" min="1" step="0.1" value={form.ratedVoltageV} onChange={(event) => setField(key, "ratedVoltageV", event.target.value)} />
                      </Field>
                      <Field label="Rated frequency (Hz)">
                        <Input type="number" min="1" step="0.01" value={form.ratedFrequencyHz} onChange={(event) => setField(key, "ratedFrequencyHz", event.target.value)} />
                      </Field>
                    </>
                  )}
                  <Field label="Max read quantity" hint="1–125; empty = profile default.">
                    <Input
                      type="number"
                      min="1"
                      max="125"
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
                        {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                        Write limit
                      </Button>
                    </div>
                    {powerControl.enableRegister && (
                      <SwitchRow
                        label="Power-limit control enabled"
                        description={`Register ${powerControl.enableRegister.address}: the limit is only applied while enabled.`}
                        checked={Boolean(controlState?.powerControlEnabled)}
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
                        description="Register 8448 (0x2100): ON = 1, OFF = 0"
                        checked={Number(tariffValue) === 1}
                        onCheckedChange={setTariff}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => save(key)} disabled={busy || Boolean(conflictWith) || !(form.unitIds || []).length}>
                    <Save className="h-4 w-4" /> Save
                  </Button>
                  {running ? (
                    <Button variant="destructive" size="sm" onClick={() => stop(key)} disabled={busy}>
                      {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}
                      Stop
                    </Button>
                  ) : (
                    <Button size="sm" onClick={() => start(key)} disabled={busy}>
                      {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                      Start
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => forward(profile)}
                    disabled={!linked || !profile || Boolean(working)}
                    title={linked ? "Add this profile to the forwarding gateway at the same addresses." : "Create the simulator device first."}
                  >
                    <ArrowRightLeft className="h-4 w-4" /> Forward profile
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-500 sm:grid-cols-4">
                  <KeyValue label="Registers" value={`${deviceStatus.servedRegisterCount ?? 0} / ${deviceStatus.registerCount ?? 0}`} />
                  <KeyValue label="Ticks" value={deviceStatus.tickCount ?? 0} />
                  <KeyValue label="Last request" value={deviceStatus.lastRequestAt ? new Date(deviceStatus.lastRequestAt).toLocaleTimeString() : "—"} />
                  <KeyValue label="Last tick" value={deviceStatus.lastTickAt ? new Date(deviceStatus.lastTickAt).toLocaleTimeString() : "—"} />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {deviceEntries.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4" /> Live values
              <Badge variant="outline">{selectedValues.length}</Badge>
            </CardTitle>
            <CardDescription>Snapshot served by the selected simulator; refreshes every three seconds.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <Field label="Device" className="min-w-[260px] flex-1">
                <Select
                  value={valuesKey}
                  onChange={(event) => setValuesKey(event.target.value)}
                  options={deviceEntries.map(([key, device]) => ({
                    value: key,
                    label: `Unit ${device.unitId} — ${deviceLabel(device)} (${(values[key] || []).length})`,
                  }))}
                />
              </Field>
              <Field label="Filter" className="min-w-[200px] flex-1">
                <Input
                  value={valuesFilter}
                  placeholder="Key, name or address"
                  onChange={(event) => setValuesFilter(event.target.value)}
                />
              </Field>
            </div>
            {filteredValues.length === 0 ? (
              <EmptyState title="No values" description="Start this simulator device (or clear the filter) to see values." />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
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
