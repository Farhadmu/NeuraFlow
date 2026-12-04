"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, FileWarning, FlaskConical, RefreshCw, Server, Terminal } from "lucide-react";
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Server className="h-5 w-5 text-sky-400" />
            Data Ingestion, Offline Validation &amp; System Observability
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Live health probes, PII-redacted structured logs, rejected ingest audit, and offline holdout validation.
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
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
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
          <div className="text-[11px] text-slate-500 mt-0.5">5xx Errors: {String(metrics?.http_errors_total ?? 0)}</div>
        </div>
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-slate-400">DMAs / Metric Rows</div>
          <div className="text-lg font-bold text-white mt-1">
            {entities.dmas ?? 0} / {entities.metrics_rows ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Includes 28d labeled synthetic history</div>
        </div>
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-slate-400">Open Cases</div>
          <div className="text-lg font-bold text-white mt-1">{entities.open_cases ?? 0}</div>
        </div>
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-slate-400">Rejected Ingest Rows</div>
          <div className="text-lg font-bold text-rose-400 mt-1">{entities.rejected_ingest_rows ?? 0}</div>
        </div>
      </div>

      {/* Offline Validation Results */}
      {validation && (
        <div className="rounded-xl bg-[#0d1424] border border-emerald-500/35 p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              Offline Validation (ground_truth_tag + holdout_injection.csv) — Accuracy:{" "}
              {Math.round(Number(validation.overall_accuracy || 0) * 100)}%
            </span>
            <span className="text-[11px] text-slate-400">{String(validation.offline_only_notice)}</span>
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
              <div className="font-semibold text-slate-300 mb-1.5">Holdout Injection Self-Test</div>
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
        <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <FileWarning className="h-4 w-4 text-amber-400" /> Data Ingestion &amp; Rejection Audit Logs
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
