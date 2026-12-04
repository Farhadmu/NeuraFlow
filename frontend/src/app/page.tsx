"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Languages,
  RefreshCw,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";
import { api } from "@/lib/api";
import type { CrewInfo, PriorityQueueItem, PriorityQueueResponse } from "@/lib/types";
import { CaseStatusBadge, ConfidenceBadge, PatternBadge } from "@/components/StatusBadges";

export default function CommandOverviewPage() {
  const [data, setData] = useState<PriorityQueueResponse | null>(null);
  const [crews, setCrews] = useState<CrewInfo[]>([]);
  const [selectedDmaId, setSelectedDmaId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creatingCase, setCreatingCase] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [q, c] = await Promise.all([api.queue(), api.crews()]);
      setData(q);
      setCrews(c.crews);
      setSelectedDmaId((prev) => prev || q.queue[0]?.dma_id || null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load prioritization queue");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selected: PriorityQueueItem | undefined =
    data?.queue.find((x) => x.dma_id === selectedDmaId) || data?.queue[0];

  const handleCreateCase = async (item: PriorityQueueItem) => {
    setCreatingCase(true);
    try {
      await api.createCase({
        dma_id: item.dma_id,
        owner: "Night Control Coordinator",
        notes: `Opened from Priority Queue Rank #${item.rank} (${item.pattern_type}). Next step: ${item.next_step_label}`,
      });
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create case");
    } finally {
      setCreatingCase(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-900/70 border border-slate-800" />
          ))}
        </div>
        <div className="h-96 rounded-xl bg-slate-900/70 border border-slate-800" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-6 text-rose-200 space-y-3">
        <div className="flex items-center gap-2 font-semibold">
          <AlertCircle className="h-5 w-5 text-rose-400" />
          Unable to load Command Queue
        </div>
        <p className="text-sm text-rose-300/90">{error}</p>
        <button
          onClick={loadAll}
          className="px-4 py-2 rounded-lg bg-rose-500/20 border border-rose-500/40 text-sm hover:bg-rose-500/30 transition"
        >
          Retry
        </button>
      </div>
    );
  }

  const queue = data?.queue || [];
  const highRiskCount = queue.filter((x) => x.priority_score >= 55).length;
  const degradedCount = queue.filter((x) => x.degraded_mode).length;
  const reviewCount = queue.filter((x) => x.review_required).length;
  const availableCrews = crews.filter((c) => c.status === "available");

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight">
            Water Loss &amp; Leak Prioritization Command
          </h1>
          <p className="text-xs md:text-sm text-slate-400 mt-0.5">
            Reference Shift Clock: <span className="font-mono text-slate-300">{data?.reference_clock_utc}</span> ·{" "}
            {data?.ambiguous_reports_pending_review ? (
              <Link href="/reports" className="text-amber-300 underline">
                {data.ambiguous_reports_pending_review} ambiguous report(s) pending review
              </Link>
            ) : (
              "All citizen reports mapped"
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/scenarios"
            className="px-3 py-2 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-medium hover:bg-indigo-500/25 transition"
          >
            Scenario Replay (A–E)
          </Link>
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Queue
          </button>
        </div>
      </div>

      {data?.degraded_db_snapshot && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
          <span>{data.degraded_reason}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#0d1424] border border-slate-800/90 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>High-Priority DMAs</span>
            <AlertTriangle className="h-4 w-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-1">
            {highRiskCount} <span className="text-xs font-normal text-slate-400">/ {queue.length} DMAs</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Score ≥ 55 driven by multi-role fusion</div>
        </div>

        <div className="rounded-xl bg-[#0d1424] border border-slate-800/90 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Degraded / Stale Feeds</span>
            <Cpu className="h-4 w-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-1">{degradedCount}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            Confidence capped automatically on stale sensors
          </div>
        </div>

        <div className="rounded-xl bg-[#0d1424] border border-slate-800/90 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Human Review Required</span>
            <ShieldCheck className="h-4 w-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-1">{reviewCount}</div>
          <div className="text-[11px] text-slate-500 mt-1">No auto-dispatch on uncertain signals</div>
        </div>

        <div className="rounded-xl bg-[#0d1424] border border-slate-800/90 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Available Shift Crews</span>
            <Users className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-1">
            {availableCrews.length} <span className="text-xs font-normal text-slate-400">/ {crews.length} total</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1 truncate">
            {availableCrews.map((c) => c.crew_id).join(", ") || "None on current shift"}
          </div>
        </div>
      </div>

      {/* Main Split: Priority Queue (Left) + Explainable Evidence Panel (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Ranked Priority Queue */}
        <div className="xl:col-span-7 rounded-xl bg-[#0d1424] border border-slate-800/90 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800/90 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Ranked Investigation Queue</h2>
              <p className="text-xs text-slate-400">
                Click any DMA row to inspect all 4 intelligence roles, conflicts, and Bangla alert
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-400">{data?.policy_version}</span>
          </div>

          {queue.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No DMAs loaded yet. Use Ingest &amp; Health to load Data_Pack baseline.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {queue.map((item) => {
                const isSelected = selected?.dma_id === item.dma_id;
                return (
                  <button
                    key={item.dma_id}
                    onClick={() => setSelectedDmaId(item.dma_id)}
                    className={`w-full text-left px-5 py-3.5 transition flex flex-col gap-2 ${
                      isSelected ? "bg-sky-500/10 border-l-2 border-l-sky-400" : "hover:bg-slate-800/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <span className="h-7 w-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-bold text-white">
                          #{item.rank}
                        </span>
                        <div>
                          <div className="text-sm font-semibold text-white flex items-center gap-2">
                            <span>{item.dma_id}</span>
                            <span className="text-xs font-normal text-slate-400">· {item.dma_name}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            <PatternBadge pattern={item.pattern_type} />
                            <ConfidenceBadge
                              score={item.confidence_score}
                              label={item.confidence_label}
                              degraded={item.degraded_mode}
                            />
                            {item.review_required && (
                              <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30">
                                Review Required
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-lg font-bold text-white tabular-nums">
                          {item.priority_score.toFixed(1)}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">Score / 100</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pl-10">
                      <span className="truncate">
                        Next: <span className="text-slate-200">{item.next_step_label}</span>
                      </span>
                      {item.case_summary ? (
                        <span className="inline-flex items-center gap-1.5">
                          <CaseStatusBadge status={item.case_summary.status} />
                          <span className="text-[11px] text-slate-300">
                            {item.case_summary.assigned_crew_id || item.case_summary.owner || "Unassigned"}
                          </span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-500">No case opened</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Explainable Decision & Multi-Role Evidence Inspector */}
        <div className="xl:col-span-5 space-y-4">
          {selected ? (
            <>
              <div className="rounded-xl bg-[#0d1424] border border-slate-800/90 p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-sky-400">
                      PRIORITY CASE: {selected.dma_id} | Rank #{selected.rank}
                    </div>
                    <h3 className="text-lg font-bold text-white mt-0.5">{selected.dma_name}</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/dmas?dma=${selected.dma_id}`}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200 hover:bg-slate-700 transition"
                    >
                      Charts
                    </Link>
                    {selected.case_summary ? (
                      <Link
                        href="/cases"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/20 border border-sky-500/40 text-xs font-medium text-sky-200 hover:bg-sky-500/30 transition"
                      >
                        Manage Case <ArrowRight className="h-3 w-3" />
                      </Link>
                    ) : (
                      <button
                        onClick={() => handleCreateCase(selected)}
                        disabled={creatingCase}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-xs font-medium text-emerald-200 hover:bg-emerald-500/30 transition disabled:opacity-50"
                      >
                        <Wrench className="h-3 w-3" />
                        {creatingCase ? "Opening..." : "Open Case"}
                      </button>
                    )}
                  </div>
                </div>

                {/* Structured Decision Summary Card */}
                <div className="rounded-lg bg-[#080d19] border border-slate-800 p-3.5 font-mono text-xs space-y-1.5 text-slate-300">
                  <div>
                    <span className="text-slate-500">Pattern:</span>{" "}
                    <span className="text-white">{selected.pattern_type}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Impact:</span> NRW{" "}
                    {String(selected.roles.role4_impact.contributing_signals.nrw_band_kl_day || "0")} kL/day ·{" "}
                    {String(selected.roles.role4_impact.contributing_signals.critical_sites_count || 0)} critical site(s)
                  </div>
                  <div>
                    <span className="text-slate-500">Next step:</span>{" "}
                    <span className="text-sky-300">{selected.next_step_label}</span>
                  </div>
                  {selected.open_work_orders.length > 0 && (
                    <div>
                      <span className="text-slate-500">Open WOs:</span> {selected.open_work_orders.join(", ")}
                    </div>
                  )}
                  {selected.caveats.map((c, idx) => (
                    <div key={idx} className="text-amber-300">
                      <span className="text-amber-500">Caveat:</span> {c}
                    </div>
                  ))}
                </div>

                {/* Case Ownership Banner if active */}
                {selected.case_summary && (
                  <div className="rounded-lg bg-indigo-950/40 border border-indigo-500/30 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-indigo-200">
                        Active Case: {selected.case_summary.case_id}
                      </span>
                      <CaseStatusBadge status={selected.case_summary.status} />
                    </div>
                    <div className="text-slate-300">
                      Owner: <span className="text-white font-medium">{selected.case_summary.owner || "Unassigned"}</span>{" "}
                      · Crew: <span className="text-white">{selected.case_summary.assigned_crew_id || "Pending"}</span>{" "}
                      · Role: <span className="text-slate-200">{selected.case_summary.assignee_role || "N/A"}</span>
                    </div>
                  </div>
                )}

                {/* Disagreements & Human Decision */}
                {selected.signal_disagreements.length > 0 && (
                  <div className="rounded-lg bg-amber-950/35 border border-amber-500/35 p-3 text-xs space-y-1">
                    <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5" /> Signal Disagreement Detected
                    </div>
                    {selected.signal_disagreements.map((d, i) => (
                      <p key={i} className="text-amber-100/90 leading-relaxed">{d}</p>
                    ))}
                  </div>
                )}

                <div className="text-xs space-y-1.5">
                  <div className="font-semibold text-slate-300">What Humans Still Decide</div>
                  <p className="text-slate-400 leading-relaxed">{selected.human_decision_needed}</p>
                </div>

                <div className="text-xs space-y-1">
                  <div className="font-semibold text-slate-300">Alternatives Considered</div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-400">
                    {selected.alternatives_considered.map((alt, i) => (
                      <li key={i}>{alt}</li>
                    ))}
                  </ul>
                </div>

                {/* Bangla Alert Sample */}
                <div className="rounded-lg bg-slate-900/90 border border-slate-700/70 p-3.5 space-y-1.5">
                  <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                    <Languages className="h-3.5 w-3.5" /> Bangla Operational Summary (Bound to Stored Metrics)
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">{selected.bangla_alert}</p>
                </div>
              </div>

              {/* 4 Intelligence Roles Breakdown */}
              <div className="rounded-xl bg-[#0d1424] border border-slate-800/90 p-5 space-y-3">
                <h4 className="text-sm font-semibold text-white">Intelligence Roles Feeding Fusion</h4>
                <div className="space-y-3">
                  {Object.values(selected.roles).map((role) => (
                    <div
                      key={role.role_name}
                      className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                        role.available
                          ? "bg-[#090e1a] border-slate-800"
                          : "bg-rose-950/20 border-rose-500/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-200 uppercase tracking-wide">
                          {role.role_name.replace("_", " · ")}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px]">
                          {role.available ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
                          )}
                          <span className="font-mono text-slate-300">{role.result_classification}</span>
                        </span>
                      </div>
                      <div className="text-slate-400 flex items-center gap-3">
                        <span>Risk: {(role.risk_score * 100).toFixed(0)}%</span>
                        <span>Conf: {(role.confidence_score * 100).toFixed(0)}%</span>
                      </div>
                      <ul className="space-y-0.5 text-slate-300">
                        {role.supporting_evidence.map((ev, i) => (
                          <li key={i}>• {ev}</li>
                        ))}
                      </ul>
                      {role.limitations.length > 0 && (
                        <div className="text-[11px] text-amber-300/90 pt-0.5">
                          Limitation: {role.limitations[0]}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
