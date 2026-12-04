"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Briefcase,
  Cpu,
  Droplets,
  FileWarning,
  LayoutDashboard,
  Map as MapIcon,
  MessageSquareText,
  PlayCircle,
  RefreshCw,
  Server,
  ShieldAlert,
} from "lucide-react";
import { api } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";

const NAV_ITEMS = [
  { href: "/", label: "Command Queue", icon: LayoutDashboard },
  { href: "/dmas", label: "DMA Analytics", icon: BarChart3 },
  { href: "/map", label: "GIS Network Map", icon: MapIcon },
  { href: "/cases", label: "Cases & Crews", icon: Briefcase },
  { href: "/reports", label: "Citizen NLP", icon: MessageSquareText },
  { href: "/scenarios", label: "Scenarios & Resilience", icon: PlayCircle },
  { href: "/system", label: "Ingest & Health", icon: Server },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthErr, setHealthErr] = useState<string | null>(null);

  const loadHealth = async () => {
    try {
      const h = await api.health();
      setHealth(h);
      setHealthErr(null);
    } catch (e) {
      setHealthErr(e instanceof Error ? e.message : "Backend unreachable");
    }
  };

  useEffect(() => {
    loadHealth();
    const id = setInterval(loadHealth, 15000);
    return () => clearInterval(id);
  }, [pathname]);

  const isDegraded =
    healthErr ||
    !health ||
    health.status !== "ok" ||
    health.global_ingest_status !== "ok" ||
    health.resilience?.model_service_unavailable ||
    (health.resilience?.disabled_roles?.length ?? 0) > 0 ||
    health.resilience?.simulate_db_degraded;

  return (
    <div className="min-h-screen flex bg-[#070b14] text-slate-100">
      {/* Left Navigation Sidebar */}
      <aside className="w-64 shrink-0 border-r border-slate-800/80 bg-[#0a101d] flex flex-col hidden md:flex">
        <div className="px-5 py-4 border-b border-slate-800/80 flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-400">
            <Droplets className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">NeuraFlow</div>
            <div className="text-[11px] text-slate-400">NRW &amp; Leak Command</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  active
                    ? "bg-sky-500/15 text-sky-300 border border-sky-500/30"
                    : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-2 text-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span>Policy</span>
            <span className="font-mono text-slate-300">{health?.policy_version || "v1.2"}</span>
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <span>Model</span>
            <span className="font-mono text-slate-300">{health?.model_version || "v1.1"}</span>
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <span>DB Status</span>
            <span className={health?.database?.connected ? "text-emerald-400 font-medium" : "text-rose-400 font-medium"}>
              {health?.database?.connected ? "Connected" : "Offline"}
            </span>
          </div>
          <div className="pt-2 text-[11px] text-slate-500 leading-snug">
            Human-in-the-loop safety active. Auto-dispatch disabled.
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Command Status Bar */}
        <header className="h-14 border-b border-slate-800/80 bg-[#0a101d]/90 backdrop-blur px-4 md:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <span className="md:hidden text-sky-400 font-bold text-sm">NeuraFlow</span>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar md:hidden">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-2 py-1 rounded text-xs whitespace-nowrap ${
                    pathname === item.href ? "bg-sky-500/20 text-sky-300" : "text-slate-400"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </div>
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-400">
              <Cpu className="h-3.5 w-3.5 text-sky-400" />
              <span>Multi-Role Fusion Engine</span>
              <span className="text-slate-600">|</span>
              <span>NeuraHack 2026 Water Utility Command</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {health?.active_scenarios && health.active_scenarios.length > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                Scenarios: {health.active_scenarios.join(", ")}
              </span>
            )}

            {isDegraded ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/40">
                <AlertTriangle className="h-3.5 w-3.5" />
                {healthErr
                  ? "API Unreachable"
                  : `DEGRADED (${health?.global_ingest_status || "fault"})`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                <Activity className="h-3.5 w-3.5" />
                SYSTEM LIVE
              </span>
            )}

            <button
              onClick={loadHealth}
              title="Refresh system health"
              className="p-1.5 rounded-lg border border-slate-700/70 text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Active Fault / Degraded Banner */}
        {(health?.resilience?.model_service_unavailable ||
          (health?.resilience?.disabled_roles?.length ?? 0) > 0 ||
          health?.resilience?.simulate_db_degraded ||
          health?.global_ingest_status === "degraded") && (
          <div className="bg-amber-950/60 border-b border-amber-500/30 px-4 md:px-6 py-2 flex flex-wrap items-center gap-3 text-xs text-amber-200">
            <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
            <span className="font-semibold">Degraded Mode Active:</span>
            {health?.global_ingest_status === "degraded" && (
              <span>Pressure ingest degraded (stale/offline sensors flagged; confidence capped).</span>
            )}
            {health?.resilience?.model_service_unavailable && (
              <span>ML ranker offline — deterministic fallback ranker + human review active.</span>
            )}
            {(health?.resilience?.disabled_roles?.length ?? 0) > 0 && (
              <span>Disabled roles: {health?.resilience?.disabled_roles.join(", ")} — fusing remaining roles.</span>
            )}
            {health?.resilience?.simulate_db_degraded && (
              <span>DB/Cache Outage Simulation — serving cached read-only snapshot.</span>
            )}
          </div>
        )}

        {healthErr && (
          <div className="bg-rose-950/60 border-b border-rose-500/30 px-4 md:px-6 py-2 flex items-center gap-2 text-xs text-rose-200">
            <FileWarning className="h-4 w-4 text-rose-400 shrink-0" />
            <span>Cannot reach backend API ({healthErr}). Check NEXT_PUBLIC_API_BASE_URL or start FastAPI server.</span>
          </div>
        )}

        <main className="flex-1 p-4 md:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
