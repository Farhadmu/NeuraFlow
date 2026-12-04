"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Play, RotateCcw, ShieldAlert, Zap } from "lucide-react";
import { api } from "@/lib/api";
import type { PriorityQueueResponse } from "@/lib/types";
import { ConfidenceBadge, PatternBadge } from "@/components/StatusBadges";

const SCENARIOS = [
  {
    id: "A",
    title: "Scenario A — Billing-Cycle Consumption Spike",
    file: "scenario_a_billing_spike/dma_metrics_overlay.csv",
    expected: "Distinguish billing_batch artifact on DMA-JTR-002 (negative apparent loss, flat night flow) from physical loss.",
  },
  {
    id: "B",
    title: "Scenario B — Duplicate Citizen Report Flood",
    file: "scenario_b_report_flood/citizen_reports_burst.csv + dma_metrics_overlay.csv",
    expected: "10 burst reports on DMA-DHN-003 while metrics stay flat → deduplicate, lower hydraulic confidence, verification-first.",
  },
  {
    id: "C",
    title: "Scenario C — Stale / Delayed Pressure Ingest",
    file: "scenario_c_stale_pressure/pressure_feed_status.json",
    expected: "DMA-GUL-014 stale, DMA-MDP-007 offline, retain original observation_ts, enter degraded mode, never claim high certainty.",
  },
  {
    id: "D",
    title: "Scenario D — Heat Demand Surge + Real Physical Leak",
    file: "scenario_d_combined_stress/dma_metrics_overlay.csv",
    expected: "DMA-MDP-007 exhibits multi-cause combined_leak_and_demand narrative separating daytime surge from night-flow leak.",
  },
  {
    id: "E",
    title: "Scenario E — Work Order Closed & Metrics Normalize",
    file: "scenario_e_case_closure/work_order_update.json + dma_metrics_normalize.csv",
    expected: "Close WO-8831 preserving crew_lead_night, audit case closure, ingest normalized DMA-GUL-014 metrics, refresh rank.",
  },
];

export default function ScenariosAndResiliencePage() {
  const [queue, setQueue] = useState<PriorityQueueResponse | null>(null);
  const [beforeRanks, setBeforeRanks] = useState<
    Record<string, { rank: number; score: number; confidence: number; pattern: string }> | null
  >(null);
  const [running, setRunning] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [invalidTestRes, setInvalidTestRes] = useState<Record<string, unknown> | null>(null);

  const loadQueue = async () => {
    const q = await api.queue();
    setQueue(q);
  };

  useEffect(() => {
    loadQueue();
  }, []);

  const handleReplay = async (sid: string) => {
    setRunning(sid);
    setStatusMsg(null);
    try {
      const res = await api.replayScenario(sid);
      setBeforeRanks(res.before);
      setQueue(res.after_queue);
      setStatusMsg({ type: "ok", text: `Replayed Scenario ${sid} cleanly.` });
    } catch (e) {
      setStatusMsg({ type: "err", text: e instanceof Error ? e.message : "Scenario replay failed" });
    } finally {
      setRunning(null);
    }
  };

  const handleReplayBC = async () => {
    setRunning("BC");
    setStatusMsg(null);
    try {
      await api.resetScenarios();
      const bRes = await api.replayScenario("B");
      setBeforeRanks(bRes.before);
      const cRes = await api.replayScenario("C");
      setQueue(cRes.after_queue);
      setStatusMsg({ type: "ok", text: "Reset baseline and replayed Scenarios B + C together for judge inspection." });
    } catch (e) {
      setStatusMsg({ type: "err", text: e instanceof Error ? e.message : "B+C replay failed" });
    } finally {
      setRunning(null);
    }
  };

  const handleReset = async () => {
    setRunning("RESET");
    setBeforeRanks(null);
    setStatusMsg(null);
    try {
      await api.resetScenarios();
      await loadQueue();
      setStatusMsg({ type: "ok", text: "Reset all tables cleanly back to Data_Pack baseline + 28d extended history." });
    } catch (e) {
      setStatusMsg({ type: "err", text: e instanceof Error ? e.message : "Reset failed" });
    } finally {
      setRunning(null);
    }
  };

  const handleToggleResilience = async (patch: {
    model_service_unavailable?: boolean;
    disabled_roles?: string[];
    simulate_db_degraded?: boolean;
  }) => {
    setStatusMsg(null);
    try {
      await api.toggleResilience(patch);
      await loadQueue();
    } catch (e) {
      setStatusMsg({ type: "err", text: e instanceof Error ? e.message : "Resilience toggle failed" });
    }
  };

  const handleInvalidIngest = async () => {
    setStatusMsg(null);
    try {
      const res = await api.runInvalidIngestTest();
      setInvalidTestRes(res);
    } catch (e) {
      setStatusMsg({ type: "err", text: e instanceof Error ? e.message : "Invalid ingest test failed" });
    }
  };

  const resFlags = queue?.resilience_flags;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Zap className="h-5 w-5 text-sky-400" />
            Scenario Replay (A–E) &amp; Resilience Fault-Injection
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Replay competition scenarios from <span className="font-mono">Data_Pack/scenarios/</span> and demonstrate failure-safe degradation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleReplayBC}
            disabled={running !== null}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 text-xs font-medium hover:bg-indigo-500/30 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" /> Replay B + C Together
          </button>
          <button
            onClick={handleReset}
            disabled={running !== null}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium hover:bg-slate-700 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Baseline
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center gap-2 ${
            statusMsg.type === "ok"
              ? "border-sky-500/40 bg-sky-950/40 text-sky-200"
              : "border-rose-500/40 bg-rose-950/40 text-rose-200"
          }`}
        >
          {statusMsg.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 text-sky-400 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Scenarios A-E Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {SCENARIOS.map((sc) => {
          const isActive = queue?.active_scenarios.includes(sc.id);
          return (
            <div
              key={sc.id}
              className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                isActive ? "bg-indigo-950/30 border-indigo-500/40" : "bg-[#0d1424] border-slate-800"
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">{sc.title}</span>
                  {isActive && (
                    <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[10px] font-semibold">
                      ACTIVE
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-slate-400">{sc.file}</div>
                <p className="text-xs text-slate-300 leading-relaxed">{sc.expected}</p>
              </div>
              <button
                onClick={() => handleReplay(sc.id)}
                disabled={running !== null}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {running === sc.id ? `Replaying ${sc.id}...` : `Replay Scenario ${sc.id}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Live Queue Impact Table (with Before/After Diff) */}
      {queue && (
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Live Queue &amp; Replay Impact</h3>
            <span className="text-xs text-slate-400">
              Global Ingest: <strong className="text-white">{queue.global_ingest_status.toUpperCase()}</strong>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-900/70 text-slate-400 text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-2.5">Rank</th>
                  <th className="px-4 py-2.5">DMA</th>
                  <th className="px-4 py-2.5">Score</th>
                  <th className="px-4 py-2.5">Pattern</th>
                  <th className="px-4 py-2.5">Confidence</th>
                  <th className="px-4 py-2.5">Next Step / Caveats</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {queue.queue.map((item) => {
                  const prev = beforeRanks?.[item.dma_id];
                  return (
                    <tr key={item.dma_id}>
                      <td className="px-4 py-2.5 font-bold text-white">
                        #{item.rank}
                        {prev && prev.rank !== item.rank && (
                          <span className="ml-1.5 text-[10px] font-normal text-sky-400">(was #{prev.rank})</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-white">{item.dma_id}</div>
                        <div className="text-[11px] text-slate-400">{item.dma_name}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-white">
                        {item.priority_score.toFixed(1)}
                        {prev && Math.abs(prev.score - item.priority_score) >= 0.5 && (
                          <div className="text-[10px] text-slate-400">was {prev.score.toFixed(1)}</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <PatternBadge pattern={item.pattern_type} />
                      </td>
                      <td className="px-4 py-2.5">
                        <ConfidenceBadge
                          score={item.confidence_score}
                          label={item.confidence_label}
                          degraded={item.degraded_mode}
                        />
                      </td>
                      <td className="px-4 py-2.5 max-w-sm">
                        <div className="text-slate-200">{item.next_step_label}</div>
                        {item.caveats.map((c, idx) => (
                          <div key={idx} className="text-[11px] text-amber-300 mt-0.5">
                            {c}
                          </div>
                        ))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Resilience Fault-Injection Console */}
      <div className="rounded-xl bg-[#0d1424] border border-amber-500/30 p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
          <ShieldAlert className="h-4 w-4 text-amber-400" />
          Resilience &amp; Failure-Mode Demonstration Controls
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <button
            onClick={() =>
              handleToggleResilience({ model_service_unavailable: !resFlags?.model_service_unavailable })
            }
            className={`p-3 rounded-lg border text-left transition ${
              resFlags?.model_service_unavailable
                ? "bg-amber-500/20 border-amber-400 text-amber-100"
                : "bg-[#090e1a] border-slate-800 text-slate-300 hover:border-slate-600"
            }`}
          >
            <div className="font-semibold">1. Model Service Unavailable</div>
            <div className="text-[11px] text-slate-400 mt-1">
              {resFlags?.model_service_unavailable ? "ACTIVE: Fallback rule ranker" : "Click to trigger fallback ranker"}
            </div>
          </button>

          <button
            onClick={() => {
              const cur = resFlags?.disabled_roles || [];
              const next = cur.includes("role2_hydraulic")
                ? cur.filter((x) => x !== "role2_hydraulic")
                : [...cur, "role2_hydraulic"];
              handleToggleResilience({ disabled_roles: next });
            }}
            className={`p-3 rounded-lg border text-left transition ${
              resFlags?.disabled_roles?.includes("role2_hydraulic")
                ? "bg-amber-500/20 border-amber-400 text-amber-100"
                : "bg-[#090e1a] border-slate-800 text-slate-300 hover:border-slate-600"
            }`}
          >
            <div className="font-semibold">2. Hydraulic Role Down</div>
            <div className="text-[11px] text-slate-400 mt-1">
              {resFlags?.disabled_roles?.includes("role2_hydraulic")
                ? "ACTIVE: Fusing remaining 3 roles"
                : "Click to drop Role 2 & fuse remaining"}
            </div>
          </button>

          <button
            onClick={() => handleToggleResilience({ simulate_db_degraded: !resFlags?.simulate_db_degraded })}
            className={`p-3 rounded-lg border text-left transition ${
              resFlags?.simulate_db_degraded
                ? "bg-amber-500/20 border-amber-400 text-amber-100"
                : "bg-[#090e1a] border-slate-800 text-slate-300 hover:border-slate-600"
            }`}
          >
            <div className="font-semibold">3. DB / Cache Outage Snapshot</div>
            <div className="text-[11px] text-slate-400 mt-1">
              {resFlags?.simulate_db_degraded ? "ACTIVE: Serving cached snapshot" : "Click to test read-only snapshot"}
            </div>
          </button>

          <button
            onClick={handleInvalidIngest}
            className="p-3 rounded-lg border bg-[#090e1a] border-slate-800 text-slate-300 hover:border-rose-500/50 text-left transition"
          >
            <div className="font-semibold text-rose-300">4. Run invalid_ingest.csv</div>
            <div className="text-[11px] text-slate-400 mt-1">
              Rejects &amp; logs all 6 malformed rows cleanly
            </div>
          </button>
        </div>

        {invalidTestRes && (
          <div className="rounded-lg bg-[#090e1a] border border-rose-500/30 p-3 text-xs space-y-1.5">
            <div className="font-semibold text-rose-300 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" />
              invalid_ingest.csv Result: Accepted={String(invalidTestRes.accepted)} · Rejected={String(invalidTestRes.rejected)}
            </div>
            <ul className="space-y-1 text-slate-300 font-mono text-[11px]">
              {((invalidTestRes.rejected_rows as Array<Record<string, unknown>>) || []).map((row, idx) => (
                <li key={idx}>
                  Row {String(row.row_number)} ({String(row.dma_id || "empty")}): {String(row.reason)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
