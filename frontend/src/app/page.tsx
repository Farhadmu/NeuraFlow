"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Filter,
  Languages,
  RefreshCw,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";
import { api } from "@/lib/api";
import type { CrewInfo, PriorityQueueItem, PriorityQueueResponse } from "@/lib/types";
import { CaseStatusBadge, ConfidenceBadge, PatternBadge } from "@/components/StatusBadges";

type QueueFilter = "all" | "high" | "degraded" | "review";

export default function CommandOverviewPage() {
  const [data, setData] = useState<PriorityQueueResponse | null>(null);
  const [crews, setCrews] = useState<CrewInfo[]>([]);
  const [selectedDmaId, setSelectedDmaId] = useState<string | null>(null);
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [search, setSearch] = useState("");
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

  const queue = data?.queue || [];
  const filteredQueue = queue.filter((item) => {
    if (filter === "high" && item.priority_score < 55) return false;
    if (filter === "degraded" && !item.degraded_mode) return false;
    if (filter === "review" && !item.review_required) return false;
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      return (
        item.dma_id.toLowerCase().includes(s) ||
        item.dma_name.toLowerCase().includes(s) ||
        item.pattern_type.toLowerCase().includes(s)
      );
    }
    return true;
  });

  const selected: PriorityQueueItem | undefined =
    queue.find((x) => x.dma_id === selectedDmaId) || filteredQueue[0] || queue[0];

  const handleCreateCase = async (item: PriorityQueueItem) => {
    setCreatingCase(true);
    setError(null);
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

  const highRiskCount = queue.filter((x) => x.priority_score >= 55).length;
  const degradedCount = queue.filter((x) => x.degraded_mode).length;
  const reviewCount = queue.filter((x) => x.review_required).length;
  const availableCrews = crews.filter((c) => c.status === "available" && c.in_shift !== false && (c.remaining_capacity ?? 1) > 0);
  const totalRemCap = availableCrews.reduce((acc, c) => acc + (c.remaining_capacity ?? c.max_jobs_per_shift), 0);

  const selectedFactorContribs =
    (selected?.roles.role4_impact.contributing_signals.factor_contributions as Record<string, number> | undefined) ||
    {};

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl md:text-2xl font-bold text-white tracking-tight">
            Water Loss &amp; Leak Prioritization Command
          </h1>
          <p className="text-xs md:text-sm text-slate-400 mt-0.5">
            Shift Clock: <span className="font-mono text-slate-300">{data?.reference_clock_utc}</span> ·{" "}
            {data?.ambiguous_reports_pending_review ? (
              <Link href="/reports" className="text-amber-300 underline">
                {data.ambiguous_reports_pending_review} ambiguous report(s) pending review
              </Link>
            ) : (
              "All citizen reports mapped"
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {data?.degraded_db_snapshot && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
          <span>{data.degraded_reason}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl bg-[#0d1424] border border-slate-800/90 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>High-Priority DMAs</span>
            <AlertTriangle className="h-4 w-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-1">
            {highRiskCount} <span className="text-xs font-normal text-slate-400">/ {queue.length} DMAs</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">MCDA + 4-role fused score ≥ 55</div>
        </div>

        <div className="rounded-xl bg-[#0d1424] border border-slate-800/90 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Per-DMA Degraded Feeds</span>
            <Cpu className="h-4 w-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-1">{degradedCount}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            Live DMAs stay unaffected when others degrade
          </div>
        </div>

        <div className="rounded-xl bg-[#0d1424] border border-slate-800/90 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Human Review Required</span>
            <ShieldCheck className="h-4 w-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-1">{reviewCount}</div>
          <div className="text-[11px] text-slate-500 mt-1">Explicit verify_human_review required</div>
        </div>

        <div className="rounded-xl bg-[#0d1424] border border-slate-800/90 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Shift Crew Capacity</span>
            <Users className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-1">
            {totalRemCap} slot(s) <span className="text-xs font-normal text-slate-400">({availableCrews.length} crew)</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1 truncate">
            {availableCrews.map((c) => `${c.crew_id} (${c.remaining_capacity}/${c.max_jobs_per_shift})`).join(", ") ||
              "No eligible crew on shift"}
          </div>
        </div>
      </div>

      {/* Main Split: Priority Queue (Left) + Explainable Evidence Panel (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Ranked Priority Queue */}
        <div className="xl:col-span-7 rounded-xl bg-[#0d1424] border border-slate-800/90 overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800/90 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">Ranked Investigation Queue</h2>
                <p className="text-xs text-slate-400">
                  Select any DMA to inspect factor weights, disagreements, crew eligibility, and Bangla summary
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-400">{data?.policy_version}</span>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 text-xs text-slate-400 mr-1">
                <Filter className="h-3.5 w-3.5" />
              </div>
              {(
                [
                  ["all", `All (${queue.length})`],
                  ["high", `High (${highRiskCount})`],
                  ["degraded", `Degraded (${degradedCount})`],
                  ["review", `Review (${reviewCount})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setFilter(key)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                    filter === key
                      ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                      : "bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200"
                  }`}
                >
                  {label}
                </button>
              ))}
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter DMA or pattern..."
                className="ml-auto px-2.5 py-1 rounded-md bg-slate-900 border border-slate-700 text-xs text-white w-full sm:w-44 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {filteredQueue.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No DMAs match the current filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {filteredQueue.map((item) => {
                const isSelected = selected?.dma_id === item.dma_id;
                return (
                  <button
                    key={item.dma_id}
                    onClick={() => setSelectedDmaId(item.dma_id)}
                    className={`w-full text-left px-4 sm:px-5 py-3.5 transition flex flex-col gap-2 ${
                      isSelected ? "bg-sky-500/10 border-l-2 border-l-sky-400" : "hover:bg-slate-800/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="h-7 w-7 shrink-0 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-bold text-white">
                          #{item.rank}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white flex flex-wrap items-center gap-x-2">
                            <span>{item.dma_id}</span>
                            <span className="text-xs font-normal text-slate-400 truncate">· {item.dma_name}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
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

                      <div className="text-right shrink-0">
                        <div className="text-lg font-bold text-white tabular-nums">
                          {item.priority_score.toFixed(1)}
                        </div>
                        <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden mt-0.5 ml-auto">
                          <div
                            className={`h-full rounded-full ${
                              item.priority_score >= 70
                                ? "bg-rose-500"
                                : item.priority_score >= 45
                                ? "bg-amber-400"
                                : "bg-sky-400"
                            }`}
                            style={{ width: `${Math.min(100, item.priority_score)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 sm:pl-10">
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
              <div className="rounded-xl bg-[#0d1424] border border-slate-800/90 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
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
                    <span className="text-slate-500">Evidence:</span>{" "}
                    {Number(selected.roles.role1_temporal.contributing_signals.night_flow_pct_vs_baseline ?? 0) >= 0 ? "+" : ""}
                    {Number(selected.roles.role1_temporal.contributing_signals.night_flow_pct_vs_baseline ?? 0).toFixed(1)}% night flow vs 28d baseline ·{" "}
                    {Number(selected.roles.role3_nlp.contributing_signals.total_reports ?? 0)} report(s) ({Number(selected.roles.role3_nlp.contributing_signals.unique_clusters ?? 0)} cluster) ·{" "}
                    {Number(selected.roles.role2_hydraulic.contributing_signals.open_work_orders_count ?? 0)} open WO (oldest {Number(selected.roles.role2_hydraulic.contributing_signals.oldest_open_wo_days ?? 0).toFixed(0)}d)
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
                  <div>
                    <span className="text-slate-500">Crew fit:</span>{" "}
                    {String(selected.roles.role4_impact.recommended_next_action)}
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

                {/* Transparent MCDA Ranking Factor Contributions */}
                {Object.keys(selectedFactorContribs).length > 0 && (
                  <div className="rounded-lg bg-[#090e1a] border border-slate-800 p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-200">
                        Transparent Ranking Factors ({selected.roles.role4_impact.result_classification})
                      </span>
                      <span className="font-mono text-sky-400">
                        {String(selected.roles.role4_impact.details.priority_score_0_100 ?? selected.priority_score)} / 100
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {Object.entries(selectedFactorContribs).map(([factor, val]) => (
                        <div key={factor} className="text-[11px]">
                          <div className="flex justify-between text-slate-400 mb-0.5">
                            <span>{factor.replace(/_/g, " ")}</span>
                            <span className="font-mono text-slate-200">+{Number(val).toFixed(1)}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-sky-400 rounded-full"
                              style={{ width: `${Math.min(100, (Number(val) / 26) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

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
                      · Crew: <span className="text-white">{selected.case_summary.assigned_crew_id || "Pending"}</span>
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
              <div className="rounded-xl bg-[#0d1424] border border-slate-800/90 p-4 sm:p-5 space-y-3">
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
                      <div className="flex flex-wrap items-center justify-between gap-2">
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
