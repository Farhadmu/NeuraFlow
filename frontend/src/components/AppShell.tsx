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
  KeyRound,
  LayoutDashboard,
  Lock,
  Map as MapIcon,
  Menu,
  MessageSquareText,
  PlayCircle,
  RefreshCw,
  Server,
  ShieldAlert,
  Unlock,
  X,
} from "lucide-react";
import { api, clearStoredAuth, getStoredRole, setStoredAuth } from "@/lib/api";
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
  const [mobileOpen, setMobileOpen] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [authRole, setAuthRole] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [verifyingKey, setVerifyingKey] = useState(false);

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
    setAuthRole(getStoredRole());
    const onAuthRequired = (ev: Event) => {
      const custom = ev as CustomEvent<string>;
      setAuthError(custom.detail || "Operator or Admin API key required for this action.");
      setAuthModalOpen(true);
    };
    window.addEventListener("neuraflow:auth-required", onAuthRequired);
    return () => window.removeEventListener("neuraflow:auth-required", onAuthRequired);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    loadHealth();
    const id = setInterval(loadHealth, 15000);
    return () => clearInterval(id);
  }, [pathname]);

  const handleVerifyKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim()) return;
    setVerifyingKey(true);
    setAuthError(null);
    try {
      const res = await api.verifyKey(keyInput.trim());
      setStoredAuth(keyInput.trim(), res.role);
      setAuthRole(res.role);
      setKeyInput("");
      setAuthModalOpen(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Invalid credentials");
    } finally {
      setVerifyingKey(false);
    }
  };

  const handleLock = () => {
    clearStoredAuth();
    setAuthRole("");
  };

  const isDegraded =
    healthErr ||
    !health ||
    health.status !== "ok" ||
    health.global_ingest_status !== "ok" ||
    health.resilience?.model_service_unavailable ||
    (health.resilience?.disabled_roles?.length ?? 0) > 0 ||
    health.resilience?.simulate_db_degraded;

  const SidebarContent = () => (
    <>
      <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-400">
            <Droplets className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">NeuraFlow</div>
            <div className="text-[11px] text-slate-400">NRW &amp; Leak Command</div>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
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
          <span className="font-mono text-slate-300">{health?.policy_version || "v1.3"}</span>
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <span>Model</span>
          <span className="font-mono text-slate-300">{health?.model_version || "mcda-v1.2"}</span>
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
    </>
  );

  return (
    <div className="min-h-screen flex bg-[#070b14] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="w-64 shrink-0 border-r border-slate-800/80 bg-[#0a101d] hidden md:flex flex-col sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-[#0a101d] border-r border-slate-800 flex flex-col h-full">
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Command Status Bar */}
        <header className="h-14 border-b border-slate-800/80 bg-[#0a101d]/95 backdrop-blur px-3 sm:px-4 md:px-6 flex items-center justify-between gap-2 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-lg border border-slate-800 text-slate-300 hover:bg-slate-800"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="md:hidden font-bold text-sm text-white truncate">NeuraFlow</span>
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 truncate">
              <Cpu className="h-3.5 w-3.5 text-sky-400 shrink-0" />
              <span>Multi-Role Fusion Engine</span>
              <span className="text-slate-600">|</span>
              <span className="truncate">NeuraHack 2026 Water Utility Command</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {health?.active_scenarios && health.active_scenarios.length > 0 && (
              <span className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                Scenarios: {health.active_scenarios.join(", ")}
              </span>
            )}

            {/* Operator / Admin Auth Unlock Pill */}
            {authRole ? (
              <button
                onClick={handleLock}
                title="Click to lock operator session"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 transition"
              >
                <Unlock className="h-3 w-3" />
                <span className="hidden sm:inline">{authRole.toUpperCase()}</span>
              </button>
            ) : (
              <button
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700 hover:border-sky-500/40 hover:text-white transition"
              >
                <Lock className="h-3 w-3 text-sky-400" />
                <span className="hidden sm:inline">Unlock Operator</span>
              </button>
            )}

            {isDegraded ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/40">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {healthErr ? "API Offline" : `GLOBAL: ${(health?.global_ingest_status || "DEGRADED").toUpperCase()}`}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                <Activity className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">SYSTEM LIVE</span>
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

        {/* Operator Key Modal */}
        {authModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
            <form
              onSubmit={handleVerifyKey}
              className="w-full max-w-md rounded-2xl bg-[#0d1424] border border-slate-700 p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-sky-400" /> Operator / Admin Authorization
                </h3>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Read-only views work without credentials. Enter your Operator or Admin API key to perform case transitions, scenario replays, or resilience toggles (stored in browser session only).
              </p>
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Enter X-API-Key..."
                required
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-500"
              />
              {authError && <div className="text-xs text-rose-400">{authError}</div>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(false)}
                  className="px-3 py-2 rounded-lg bg-slate-800 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={verifyingKey}
                  className="px-4 py-2 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 disabled:opacity-50"
                >
                  {verifyingKey ? "Verifying..." : "Unlock Session"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Active Fault / Global Degraded Banner */}
        {(health?.resilience?.model_service_unavailable ||
          (health?.resilience?.disabled_roles?.length ?? 0) > 0 ||
          health?.resilience?.simulate_db_degraded ||
          health?.global_ingest_status === "degraded") && (
          <div className="bg-amber-950/60 border-b border-amber-500/30 px-4 md:px-6 py-2 flex flex-wrap items-center gap-3 text-xs text-amber-200">
            <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
            <span className="font-semibold">System Notice:</span>
            {health?.global_ingest_status === "degraded" && (
              <span>Global pressure ingest is degraded (only DMAs with stale/offline feeds are capped; LIVE DMAs stay unaffected).</span>
            )}
            {health?.resilience?.model_service_unavailable && (
              <span>Primary ranker offline — fallback rule ranker + human review active.</span>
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

        <main className="flex-1 p-3 sm:p-4 md:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
