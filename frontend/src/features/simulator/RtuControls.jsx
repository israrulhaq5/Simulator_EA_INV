import { useEffect, useState } from "react";
import { Cable, RefreshCw, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Select } from "@/components/common/FormControls";
import { api } from "@/lib/api";

export function RtuControls({ deviceKey, device, state, onChange }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({});
  const [ports, setPorts] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [portError, setPortError] = useState("");
  const [values, setValues] = useState([]);
  const running = state?.state === "RUNNING";
  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const scan = async () => {
    setPortError("");
    try { setPorts((await api.listSimulatorSerialPorts()).data || []); }
    catch (e) { setPortError(e.message); }
  };
  const show = () => {
    const config = state?.settings;
    setForm({
      path: config?.path || "",
      baudRate: String(config?.baudRate || 9600),
      parity: config?.parity || "even",
      stopBits: String(config?.stopBits || 1),
      maxReadQuantity: String(config?.maxReadQuantity ?? 125),
      unitIds: (config?.unitIds || device.unitIds || [device.unitId]).join(", "),
    });
    setError("");
    setValues([]);
    setOpen(true);
    void scan();
  };
  useEffect(() => {
    if (!open || !running) return undefined;
    let cancelled = false;
    const refresh = async () => {
      try {
        const result = await api.getSimulatorRtuValues(deviceKey);
        if (!cancelled) setValues(result.data || []);
      } catch (e) { if (!cancelled) setError(e.message); }
    };
    void refresh();
    const timer = setInterval(refresh, 3000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [deviceKey, open, running]);
  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      let result;
      if (action === "save") {
        const ids = form.unitIds.split(",").map(value => value.trim());
        if (ids.some(id => !/^\d+$/.test(id))) throw new Error("Enter comma-separated Slave IDs (1–247).");
        result = await api.configureSimulatorRtu(deviceKey, {
          path: form.path, baudRate: Number(form.baudRate), parity: form.parity,
          stopBits: Number(form.stopBits), unitIds: ids.map(Number), maxReadQuantity: Number(form.maxReadQuantity),
        });
      } else result = await (action === "start" ? api.startSimulatorRtu(deviceKey) : api.stopSimulatorRtu(deviceKey));
      onChange(deviceKey, result.data);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return (
    <div data-testid={`rtu-controls-${deviceKey}`} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-semibold text-slate-700"><Cable className="h-4 w-4" /> RS485 / RTU</span>
        <span className={running ? "text-xs font-semibold text-emerald-700" : "text-xs text-slate-500"}>{state?.state || "Not loaded"}</span>
      </div>
      {state?.settings && (
        <div className="space-y-1">
          <p className="break-words text-xs text-slate-600">{state.settings.path} · {state.settings.baudRate} baud · Desired {state.enabled ? "ON" : "OFF"}</p>
          <p data-testid={`rtu-active-slave-ids-${deviceKey}`} className="break-words text-xs text-slate-600">
            <span className="font-semibold">{running ? "Active RTU Slave IDs" : "Configured RTU Slave IDs"}:</span>{" "}
            {(running ? (state.activeUnitIds || state.settings.unitIds) : state.settings.unitIds).join(", ") || "—"}
          </p>
        </div>
      )}
      {state?.error && <p role="alert" className="break-words text-xs text-rose-700">{state.error}</p>}
      {error && !open && <p role="alert" className="break-words text-xs text-rose-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={show} disabled={busy}>RTU setup / live</Button>
        <Button type="button" size="sm" variant={running ? "destructive" : "default"} disabled={busy || !state?.configured} onClick={() => void run(running ? "stop" : "start")}>
          {running ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}{running ? "Stop RTU" : "Start RTU"}
        </Button>
        {!running && state?.enabled && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run("stop")}>Disable RTU</Button>}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>RS485 / Modbus RTU — {device.deviceType}</DialogTitle>
            <DialogDescription>Independent serial slave. TCP settings and TCP power state are not changed.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">USB serial adapter on simulator host</span><Button type="button" size="sm" variant="outline" onClick={() => void scan()}><RefreshCw className="h-4 w-4" />Scan</Button></div>
            {portError && <p role="alert" className="text-xs text-amber-700">{portError}</p>}
            {!portError && ports.length === 0 && <p className="text-xs text-slate-500">No USB serial ports detected. Plug in the RS485-to-USB adapter and scan again, or enter its COM/device path manually.</p>}
            <Field label="Serial port">
              <Input value={form.path || ""} onChange={e => update("path", e.target.value)} placeholder="COM3 or /dev/ttyUSB0" disabled={running || busy} list={`rtu-ports-${deviceKey}`} />
              <datalist id={`rtu-ports-${deviceKey}`}>{ports.map(port => <option key={port.path} value={port.path}>{port.friendlyName || port.manufacturer || port.path}</option>)}</datalist>
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Baud rate"><Select value={form.baudRate || "9600"} disabled={running || busy} onChange={e => update("baudRate", e.target.value)} options={[1200,2400,4800,9600,19200,38400,57600,115200].map(value => ({value:String(value),label:String(value)}))} /></Field>
              <Field label="Parity"><Select value={form.parity || "even"} disabled={running || busy} onChange={e => update("parity", e.target.value)} options={["none","even","odd"].map(value => ({value,label:value}))} /></Field>
              <Field label="Stop bits"><Select value={form.stopBits || "1"} disabled={running || busy} onChange={e => update("stopBits", e.target.value)} options={[{value:"1",label:"1"},{value:"2",label:"2"}]} /></Field>
            </div>
            <Field label="RTU Slave IDs" hint="Comma-separated, 1–247. Every profile on the same adapter must use the same line settings and unique IDs. Data bits: 8.">
              <Input value={form.unitIds || ""} onChange={e => update("unitIds", e.target.value)} disabled={running || busy} />
            </Field>
            <Field label="Max read quantity" hint="Default 125 words; lower only for device-specific tests.">
              <Input type="number" min="1" max="125" step="1" value={form.maxReadQuantity || ""} onChange={e => update("maxReadQuantity", e.target.value)} disabled={running || busy} />
            </Field>
            <p className="text-xs text-slate-500">RTU has its own simulation instance. Simulation inputs are copied from the profile's current TCP configuration when RTU starts; later TCP changes do not alter the running RTU instance.</p>
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={() => void run("save")} disabled={busy || running || !form.path}>Save RTU setup</Button>
              <Button type="button" variant={running ? "destructive" : "outline"} onClick={() => void run(running ? "stop" : "start")} disabled={busy || !state?.configured}>{running ? "Stop RTU" : "Start saved setup"}</Button>
            </div>
            {running && <div className="space-y-2 rounded-xl border p-3">
              <p className="text-sm font-semibold">RTU live registers · {values.length}</p>
              <p className="text-xs text-slate-600">Requests: {state?.communication?.totalRequests ?? 0} · Failed: {state?.communication?.failedRequests ?? 0}</p>
              <div className="max-h-64 overflow-auto"><table className="w-full text-left text-xs"><thead><tr><th>Address</th><th>Register</th><th>Value</th></tr></thead><tbody>{values.map((value,i) => <tr key={value.registerKey || i} className="border-t"><td className="py-1">{value.address}</td><td className="py-1">{value.registerName || value.registerKey || 'Register'}</td><td className="py-1">{String(value.value ?? "—")} {value.unit}</td></tr>)}</tbody></table></div>
            </div>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
