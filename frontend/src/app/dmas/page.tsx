"use client";

import React, { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, BarChart3, Clock, Database } from "lucide-react";
import { api } from "@/lib/api";
import type { DMAInfo, MetricPoint } from "@/lib/types";

export default function DMAMonitoringPage() {
  const [dmas, setDmas] = useState<DMAInfo[]>([]);
  const [selectedId, setSelectedId] = useState<string>("DMA-GUL-014");
  const [series, setSeries] = useState<MetricPoint[]>([]);
  const [counts, setCounts] = useState({ total: 0, generated: 0, observed: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const dmaParam = params.get("dma");
    if (dmaParam) setSelectedId(dmaParam);

    api
      .dmas()
      .then((res) => {
        setDmas(res.dmas);
        if (!dmaParam && res.dmas.length > 0) {
          setSelectedId((prev) => prev || res.dmas[0].dma_id);
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load DMAs"));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    setLoading(true);
    api
      .dmaMetrics(selectedId)
      .then((res) => {
        setSeries(res.series);
        setCounts({
          total: res.total_points,
          generated: res.generated_points,
          observed: res.observed_points,
        });
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load DMA metrics"))
      .finally(() => setLoading(false));
  }, [selectedId]);

  const currentDma = dmas.find((d) => d.dma_id === selectedId);
  const latest = series[series.length - 1];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-sky-400" />
            DMA Time-Series &amp; NRW Baseline Analytics
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            28-day synthetic historical baseline (<span className="text-sky-300">is_generated=true</span>) + live observed Data_Pack &amp; scenario overlays
          </p>
        </div>

        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#0d1424] border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-500"
        >
          {dmas.map((d) => (
            <option key={d.dma_id} value={d.dma_id}>
              {d.dma_id} — {d.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* DMA Metadata Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Population / Pipe Length</div>
          <div className="text-lg font-bold text-white mt-1">
            {currentDma ? `${currentDma.population_est.toLocaleString()} · ${currentDma.pipe_km_est} km` : "—"}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {currentDma?.critical_sites.length || 0} critical site(s) in zone
          </div>
        </div>

        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Latest Night Flow</div>
          <div className="text-lg font-bold text-white mt-1">
            {latest ? `${latest.night_flow_kl_h.toFixed(1)} kL/h` : "—"}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Minimum overnight flow indicator</div>
        </div>

        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Latest Apparent Loss</div>
          <div
            className={`text-lg font-bold mt-1 ${
              latest && (latest.apparent_loss_kl ?? 0) < 0
                ? "text-sky-400"
                : latest && (latest.apparent_loss_kl ?? 0) > 45
                ? "text-rose-400"
                : "text-white"
            }`}
          >
            {latest && latest.apparent_loss_kl !== null ? `${latest.apparent_loss_kl.toFixed(1)} kL/d` : "—"}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            inflow_kl − metered_consumption_kl (negative = billing artifact)
          </div>
        </div>

        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>History Composition</span>
            <Database className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <div className="text-lg font-bold text-white mt-1">
            {counts.observed} obs + {counts.generated} gen
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Flags: {latest?.data_quality_flags.join(" | ") || "—"}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-5">
          <h3 className="text-sm font-semibold text-white mb-1">
            DMA Inflow vs Metered Consumption (kL/day)
          </h3>
          <p className="text-xs text-slate-400 mb-4">
            Physical leaks widen inflow above metered consumption; billing_batch spikes metered above inflow.
          </p>
          <div className="h-72">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Loading chart...</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="date_label" tick={{ fill: "#94a3b8", fontSize: 10 }} minTickGap={20} />
                  <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#0b1220", borderColor: "#334155", fontSize: "12px" }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Area
                    type="monotone"
                    dataKey="inflow_kl"
                    name="Inflow (kL/d)"
                    stroke="#38bdf8"
                    fill="#38bdf8"
                    fillOpacity={0.15}
                  />
                  <Area
                    type="monotone"
                    dataKey="metered_consumption_kl"
                    name="Metered (kL/d)"
                    stroke="#a78bfa"
                    fill="#a78bfa"
                    fillOpacity={0.12}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-5">
          <h3 className="text-sm font-semibold text-white mb-1">
            Night Flow (kL/h) &amp; Apparent Loss (kL/d)
          </h3>
          <p className="text-xs text-slate-400 mb-4">
            Sustained night-flow + apparent-loss uplift triggers Role 1 CUSUM &amp; Isolation Forest alerts.
          </p>
          <div className="h-72">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Loading chart...</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="date_label" tick={{ fill: "#94a3b8", fontSize: 10 }} minTickGap={20} />
                  <YAxis yAxisId="left" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#0b1220", borderColor: "#334155", fontSize: "12px" }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar yAxisId="left" dataKey="apparent_loss_kl" name="Apparent Loss (kL/d)" fill="#f43f5e" />
                  <Bar yAxisId="right" dataKey="night_flow_kl_h" name="Night Flow (kL/h)" fill="#f59e0b" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Observation Provenance Table (last 12 rows) */}
      <div className="rounded-xl bg-[#0d1424] border border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Clock className="h-4 w-4 text-sky-400" /> Recent Metric Rows &amp; Provenance
          </h3>
          <span className="text-xs text-slate-400">Showing latest 12 of {series.length} observations</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-900/70 text-slate-400 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-2.5">Timestamp (UTC)</th>
                <th className="px-4 py-2.5">Inflow (kL)</th>
                <th className="px-4 py-2.5">Metered (kL)</th>
                <th className="px-4 py-2.5">Night Flow (kL/h)</th>
                <th className="px-4 py-2.5">Apparent Loss</th>
                <th className="px-4 py-2.5">Quality Flags</th>
                <th className="px-4 py-2.5">Origin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {series
                .slice(-12)
                .reverse()
                .map((row, i) => (
                  <tr key={i} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2.5 font-mono text-slate-300">
                      <div>{row.ts}</div>
                      {row.overlay_ts && (
                        <div className="text-[10px] text-amber-400 flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3" /> retained obs_ts={row.observation_ts}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{row.inflow_kl?.toFixed(1) ?? "—"}</td>
                    <td className="px-4 py-2.5 tabular-nums">{row.metered_consumption_kl.toFixed(1)}</td>
                    <td className="px-4 py-2.5 tabular-nums">{row.night_flow_kl_h.toFixed(1)}</td>
                    <td className="px-4 py-2.5 tabular-nums font-medium">
                      {row.apparent_loss_kl !== null ? `${row.apparent_loss_kl.toFixed(1)} kL` : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-mono">
                        {row.data_quality_flags.join("|")}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {row.is_generated ? (
                        <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                          Generated 28d Baseline
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          Observed ({row.source})
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
