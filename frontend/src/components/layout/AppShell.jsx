import { useState } from "react";
import {
  ArrowRightLeft,
  Cpu,
  FileCog,
  FlaskConical,
  Gauge,
  Menu,
  Network,
  Radio,
  RefreshCw,
  X,
  Zap,
} from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { HealthDot } from "@/components/common/Feedback";
import { Brand } from "./Brand";

const NAV_ITEMS = [
  { path: "/", label: "Operations", icon: Gauge, end: true },
  { path: "/devices", label: "Devices", icon: Network },
  { path: "/profiles", label: "Register profiles", icon: FileCog },
  { path: "/gateway", label: "Forwarding gateway", icon: ArrowRightLeft, end: true },
  { path: "/gateway/traffic", label: "Traffic analyzer", icon: Radio },
  { path: "/simulator", label: "Simulator", icon: FlaskConical },
  { path: "/zero-export", label: "Zero export", icon: Zap },
  { path: "/system", label: "System", icon: Cpu },
];

function pageTitle(pathname) {
  if (pathname.startsWith("/devices/") && pathname.split("/").length > 2) return "Device telemetry";
  if (pathname.startsWith("/devices")) return "Device fleet";
  if (pathname.startsWith("/profiles")) return "Register profiles";
  if (pathname.startsWith("/gateway/traffic")) return "Modbus traffic analyzer";
  if (pathname.startsWith("/gateway")) return "Forwarding gateway";
  if (pathname.startsWith("/simulator")) return "Smart Energy Simulator";
  if (pathname.startsWith("/zero-export")) return "Zero export controller";
  if (pathname.startsWith("/system")) return "System health";
  return "Operations center";
}

export function AppShell({ health, scheduler, refreshing, onRefresh, children }) {
  const { pathname } = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f4f7fb] text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-[#071b34] text-white shadow-xl shadow-slate-900/10 lg:flex">
        <Brand />
        <Navigation />
        <div className="mt-auto space-y-3 p-3">
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-3">
            <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">System health</p>
            <HealthLine healthy={Boolean(health?.database?.connected)} label="Database" value={health?.database?.connected ? "Connected" : "Unavailable"} />
            <div className="mt-2"><HealthLine healthy={Boolean(scheduler?.running)} label="Polling scheduler" value={scheduler?.running ? `${scheduler.activePolls} active polls` : "Idle"} /></div>
          </div>
          <div className="px-2 pb-1 text-[11px] text-slate-500">Automatrix · Industrial EMS</div>
        </div>
      </aside>

      <main className="min-h-screen min-w-0 lg:pl-60">
        <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/95 px-3 backdrop-blur-xl sm:px-5 lg:px-8">
          <div className="flex min-w-0 items-center gap-3 lg:hidden">
            <button type="button" onClick={() => setMobileNavOpen((open) => !open)} aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileNavOpen} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm">
              {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Brand compact />
          </div>
          <div className="hidden min-w-0 lg:block">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Automatrix · Smart Energy Platform</p>
            {!pathname.startsWith("/simulator") && <h1 className="truncate text-base font-bold tracking-tight text-slate-900">{pageTitle(pathname)}</h1>}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:flex">
              <HealthDot healthy={Boolean(health?.database?.connected)} />
              {health?.database?.connected ? "System online" : "System offline"}
            </div>
            {!pathname.startsWith("/simulator") && (
              <Button variant="outline" size="sm" onClick={onRefresh} disabled={refreshing} className="h-9 rounded-xl border-slate-200">
                <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">Refresh</span>
              </Button>
            )}
          </div>
        </header>

        {mobileNavOpen && (
          <div className="border-b border-slate-200 bg-white px-3 py-3 shadow-sm lg:hidden">
            <Navigation mobile onNavigate={() => setMobileNavOpen(false)} />
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <HealthDot healthy={Boolean(health?.database?.connected)} />
              <span>{health?.database?.connected ? "Database connected" : "Backend unavailable"}</span>
              <span className="ml-auto text-slate-400">{scheduler?.running ? `${scheduler.activePolls} polls` : "Scheduler idle"}</span>
            </div>
          </div>
        )}

        <div className="mx-auto w-full max-w-[1800px] min-w-0 px-3 py-4 sm:px-5 sm:py-5 lg:px-7 lg:py-7">
          {children}
        </div>
      </main>
    </div>
  );
}

function HealthLine({ healthy, label, value }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-2 text-xs text-slate-300"><HealthDot healthy={healthy} />{label}</span>
      <span className={`shrink-0 text-[11px] font-semibold ${healthy ? "text-emerald-300" : "text-amber-300"}`}>{value}</span>
    </div>
  );
}

function Navigation({ mobile = false, onNavigate }) {
  return (
    <nav className={mobile ? "grid grid-cols-2 gap-2" : "flex-1 space-y-1 px-3 py-5"} aria-label="Main navigation">
      {NAV_ITEMS.map(({ path, label, icon: Icon, end }) => (
        <NavLink key={path} to={path} end={end} onClick={onNavigate}
          className={({ isActive }) => mobile
            ? `flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors ${isActive ? "bg-blue-600 text-white shadow-sm shadow-blue-950/20" : "bg-slate-50 text-slate-700 hover:bg-slate-100"}`
            : `flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition-all ${isActive ? "bg-blue-600 text-white shadow-md shadow-blue-950/25" : "text-slate-300 hover:bg-white/10 hover:text-white"}`}
        >
          <Icon className={mobile ? "h-4 w-4 shrink-0" : "h-[17px] w-[17px] shrink-0"} />
          <span className="truncate">{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
