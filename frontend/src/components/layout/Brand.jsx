import { Zap } from "lucide-react";

export function Brand({ compact = false }) {
  return (
    <div className={compact
      ? "flex min-w-0 items-center gap-2.5"
      : "flex items-center gap-3 border-b border-white/10 px-5 py-5"
    }>
      <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-blue-500 to-cyan-400 text-white shadow-lg shadow-blue-950/30 ${compact ? "" : "ring-1 ring-white/15"}`}>
        <Zap className="h-5 w-5 fill-current" />
      </div>
      <div className="min-w-0">
        <p className={`truncate text-[15px] font-extrabold tracking-[0.08em] ${compact ? "text-slate-950" : "text-white"}`}>AUTOMATRIX</p>
        <p className={`truncate text-[10px] font-medium tracking-wide ${compact ? "text-slate-500" : "text-slate-400"}`}>Smart Energy Platform</p>
      </div>
    </div>
  );
}
