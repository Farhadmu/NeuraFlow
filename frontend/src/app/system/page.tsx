"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Cpu, FileWarning, FlaskConical, RefreshCw, Server, Terminal } from "lucide-react";
import { api } from "@/lib/api";
import type { HealthResponse, IngestLogItem } from "@/lib/types";

export default function SystemHealthPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null);
  const [ingestLogs, setIngestLogs] = useState<IngestLogItem[]>([]);
  const [sysLogs, setSysLogs] = useState<Array<Record<string, unknown>>>([]);
  const [validation, setValidation] = useState<Record<string, unknown> | null>(null);
  const [filterRejected, setFilterRejected] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [h, m, il, sl] = await Promise.all([
        api.health(),
        api.metrics(),
        api.ingestLogs(filterRejected ? "rejected" : undefined),
        api.systemLogs(),
      ]);
      setHealth(h);
      setMetrics(m);
      setIngestLogs(il.logs);
      setSysLogs(sl.logs);
    } finally {
      setLoading(false);
    }
  }, [filterRejected]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleOfflineVal = async () => {
    const res = await api.offlineValidation();
    setValidation(res);
  };

  const entities = (metrics?.entities as Record<string, number>) || {};
  const roleMetrics = (metrics?.intelligence_roles as Record<string, Record<string, unknown>>) || {};
  const ingestMetrics = (metrics?.ingestion as Record<string, unknown>) || {};
  const queueMetrics = (metrics?.prioritization_queue as Record<string, unknown>) || {};
  const caseMetrics = (metrics?.case_workflow as Record<string, unknown>) || {};

  const perClass = (validation?.per_class_metrics as Record<string, Record<string, number | null>>) || {};
  const confMatrix = (validation?.confusion_matrix as { labels: string[]; matrix: number[][] } | undefined);
  const sampleCounts = (validation?.sample_counts as Record<string, number> | undefined);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Server className="h-5 w-5 text-sky-400" />
            Data Ingestion, Offline Validation &amp; System Observability
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Live health probes, role execution timings, PII-redacted logs, and offline holdout precision/recall metrics.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleOfflineVal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-xs font-medium hover:bg-emerald-500/30"
          >
            <FlaskConical className="h-3.5 w-3.5" /> Run Offline Validation
          </button>
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4 text-xs">
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-slate-400">API Status</div>
          <div className="text-lg font-bold text-white mt-1 uppercase">{health?.status || "—"}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Uptime: {health?.uptime_seconds ?? 0}s</div>
        </div>
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-slate-400">HTTP Requests / Avg Latency</div>
          <div className="text-lg font-bold text-white mt-1">
            {String(metrics?.http_requests_total ?? 0)} · {String(metrics?.http_avg_latency_ms ?? 0)} ms
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Queue hits/misses: {String(queueMetrics.cache_hits ?? 0)}/{String(queueMetrics.cache_misses ?? 0)}
          </div>
        </div>
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-slate-400">DMAs / Metric Rows</div>
          <div className="text-lg font-bold text-white mt-1">
            {entities.dmas ?? 0} / {entities.metrics_rows ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">28d synthetic + observed</div>
        </div>
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-slate-400">Cases &amp; Guardrail Blocks</div>
          <div className="text-lg font-bold text-white mt-1">
            {entities.open_cases ?? 0} open · {String(caseMetrics.transitions_total ?? 0)} transitions
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Blocked unsafe actions: {String(caseMetrics.blocked_guardrails ?? 0)}
          </div>
        </div>
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-slate-400">Ingest Accepted / Rejected</div>
          <div className="text-lg font-bold text-white mt-1">
            <span className="text-emerald-400">{String(ingestMetrics.accepted_total ?? 0)}</span> /{" "}
            <span className="text-rose-400">{entities.rejected_ingest_rows ?? 0}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">DB degraded fallbacks: {String(queueMetrics.db_degraded_fallbacks ?? 0)}</div>
        </div>
      </div>

      {/* Role Execution Observability */}
      {Object.keys(roleMetrics).length > 0 && (
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4 sm:p-5 space-y-3">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <Cpu className="h-4 w-4 text-sky-400" /> Intelligence &amp; Fusion Execution Telemetry
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            {Object.entries(roleMetrics).map(([rname, info]) => (
              <div key={rname} className="rounded-lg bg-[#090e1a] border border-slate-800 p-3 space-y-1">
                <div className="font-semibold text-sky-300 uppercase text-[11px]">{rname}</div>
                <div className="text-white font-mono">
                  {String(info.runs ?? 0)} runs · {String(info.avg_duration_ms ?? 0)} ms avg
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  Last: {String(info.last_status ?? "—")} (down: {String(info.unavailable ?? 0)})
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Offline Validation Results */}
      {validation && (
        <div className="rounded-xl bg-[#0d1424] border border-emerald-500/35 p-4 sm:p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              Offline Validation (n={sampleCounts?.total_evaluated ?? 0}: {sampleCounts?.baseline_labeled_count ?? 0} baseline +{" "}
              {sampleCounts?.holdout_synthetic_count ?? 0} synthetic holdout) — Accuracy:{" "}
              {Math.round(Number(validation.overall_accuracy || 0) * 100)}%
            </span>
            <span className="text-[11px] text-slate-400">{String(validation.offline_only_notice)}</span>
          </div>

          <p className="text-[11px] text-amber-200/90 bg-amber-950/30 border border-amber-500/30 rounded-lg px-3 py-2">
            {String(validation.synthetic_holdout_disclosure)}
          </p>

          {/* Per-Class Precision / Recall / F1 + Confusion Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="overflow-x-auto">
              <div className="font-semibold text-slate-300 mb-1.5">Per-Class Precision / Recall / F1</div>
              <table className="w-full text-left font-mono text-[11px] bg-[#090e1a] border border-slate-800 rounded">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-2.5 py-1.5">Class</th>
                    <th className="px-2.5 py-1.5">Support</th>
                    <th className="px-2.5 py-1.5">Prec</th>
                    <th className="px-2.5 py-1.5">Recall</th>
                    <th className="px-2.5 py-1.5">F1</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {Object.entries(perClass).map(([cls, m]) => (
                    <tr key={cls}>
                      <td className="px-2.5 py-1.5 text-white">{cls}</td>
                      <td className="px-2.5 py-1.5">{m.support ?? 0}</td>
                      <td className="px-2.5 py-1.5">{m.precision ?? "—"}</td>
                      <td className="px-2.5 py-1.5">{m.recall ?? "—"}</td>
                      <td className="px-2.5 py-1.5 text-emerald-300">{m.f1 ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {confMatrix && (
              <div className="overflow-x-auto">
                <div className="font-semibold text-slate-300 mb-1.5">Confusion Matrix (Rows=Actual, Cols=Predicted)</div>
                <table className="w-full text-left font-mono text-[11px] bg-[#090e1a] border border-slate-800 rounded">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-2 py-1.5">Actual \ Pred</th>
                      {confMatrix.labels.map((l) => (
                        <th key={l} className="px-2 py-1.5">{l.slice(0, 8)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {confMatrix.labels.map((lbl, rIdx) => (
                      <tr key={lbl}>
                        <td className="px-2 py-1.5 text-slate-300">{lbl}</td>
                        {confMatrix.matrix[rIdx].map((val, cIdx) => (
                          <td key={cIdx} className={`px-2 py-1.5 ${rIdx === cIdx && val > 0 ? "text-emerald-400 font-bold" : "text-slate-400"}`}>
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="font-semibold text-slate-300 mb-1.5">Baseline Labeled Rows</div>
              <div className="space-y-1 font-mono text-[11px]">
                {((validation.baseline_labeled_results as Array<Record<string, unknown>>) || []).map((r, i) => (
                  <div key={i} className="rounded bg-[#090e1a] border border-slate-800 px-2.5 py-1.5 flex justify-between">
                    <span>
                      {String(r.dma_id)} · gt={String(r.ground_truth_tag)}
                    </span>
                    <span className={r.matched ? "text-emerald-400" : "text-rose-400"}>
                      pred={String(r.predicted_classification)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="font-semibold text-slate-300 mb-1.5">Synthetic Holdout Injection Test</div>
              <div className="space-y-1 font-mono text-[11px]">
                {((validation.holdout_injection_results as Array<Record<string, unknown>>) || []).map((r, i) => (
                  <div key={i} className="rounded bg-[#090e1a] border border-slate-800 px-2.5 py-1.5 flex justify-between">
                    <span>
                      {String(r.dma_id)} (nf={String(r.night_flow_kl_h)}) · gt={String(r.ground_truth_tag)}
                    </span>
                    <span className={r.matched ? "text-emerald-400" : "text-rose-400"}>
                      pred={String(r.predicted_classification)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Ingest Logs */}
      <div className="rounded-xl bg-[#0d1424] border border-slate-800 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <FileWarning className="h-4 w-4 text-amber-400" /> Data Ingestion &amp; Rejection Audit Logs (PII Redacted)
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={filterRejected}
              onChange={(e) => setFilterRejected(e.target.checked)}
              className="rounded border-slate-600 bg-slate-900"
            />
            Rejected rows only
          </label>
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-900/70 text-slate-400 text-[11px] uppercase sticky top-0">
              <tr>
                <th className="px-4 py-2">Time</th>
                <th className="px-4 py-2">Source</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Record</th>
                <th className="px-4 py-2">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {ingestLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-400">{l.ts}</td>
                  <td className="px-4 py-2 font-mono text-slate-300">{l.source_file}</td>
                  <td className="px-4 py-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                        l.status === "rejected"
                          ? "bg-rose-500/20 text-rose-300"
                          : l.status === "partial"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/20 text-emerald-300"
                      }`}
                    >
                      {l.status}
                    </span>
                  </td>
                  <td className="px-4 py-2 font-mono text-slate-300">
                    {l.record_id || (l.row_number ? `row #${l.row_number}` : "—")}
                  </td>
                  <td className="px-4 py-2 text-slate-300">{l.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Structured System Logs */}
      <div className="rounded-xl bg-[#0d1424] border border-slate-800 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-800 text-sm font-semibold text-white flex items-center gap-2">
          <Terminal className="h-4 w-4 text-sky-400" /> Structured Application Logs (PII Redacted)
        </div>
        <div className="p-4 bg-[#080d19] font-mono text-[11px] space-y-1 max-h-64 overflow-y-auto">
          {sysLogs.map((log, i) => (
            <div key={i} className="text-slate-300">
              <span className="text-slate-500">{String(log.ts)}</span>{" "}
              <span className={log.level === "ERROR" ? "text-rose-400" : log.level === "WARNING" ? "text-amber-400" : "text-sky-400"}>
                [{String(log.level)}]
              </span>{" "}
              <span className="text-slate-400">{String(log.logger)}:</span> {String(log.message)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
