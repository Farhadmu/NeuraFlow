"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Languages, MessageSquareText, RefreshCw, Send } from "lucide-react";
import { api } from "@/lib/api";
import type { CitizenReport, DMAInfo } from "@/lib/types";

export default function CitizenReportsPage() {
  const [reports, setReports] = useState<CitizenReport[]>([]);
  const [dmas, setDmas] = useState<DMAInfo[]>([]);
  const [ambiguousCount, setAmbiguousCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Live submission form
  const [text, setText] = useState("");
  const [landmark, setLandmark] = useState("");
  const [channel, setChannel] = useState("app");
  const [rawLanguage, setRawLanguage] = useState("en");
  const [manualDmaMap, setManualDmaMap] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, dRes] = await Promise.all([api.reports(), api.dmas()]);
      setReports(rRes.reports);
      setAmbiguousCount(rRes.ambiguous_count);
      setDmas(dRes.dmas);
    } catch (e) {
      setMsg({ type: "err", text: e instanceof Error ? e.message : "Failed to load reports" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setMsg(null);
    try {
      const id = `RPT-UI-${Math.floor(1000 + Math.random() * 9000)}`;
      await api.submitReport({
        report_id: id,
        ts: new Date().toISOString(),
        channel,
        text,
        language: rawLanguage,
        landmark: landmark || null,
      });
      setText("");
      setLandmark("");
      setMsg({ type: "ok", text: `Ingested ${id} and executed Role 3 NLP + clustering + gazetteer lookup.` });
      await loadAll();
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Submit failed" });
    }
  };

  const handleResolveDma = async (reportId: string) => {
    const chosen = manualDmaMap[reportId] || dmas[0]?.dma_id;
    if (!chosen) return;
    try {
      await api.resolveReportDma(reportId, chosen, "Control Room Operator");
      setMsg({ type: "ok", text: `Mapped ${reportId} to ${chosen} and updated clusters.` });
      await loadAll();
    } catch (e) {
      setMsg({ type: "err", text: e instanceof Error ? e.message : "Failed to map DMA" });
    }
  };

  const uniqueClusters = new Set(reports.map((r) => r.cluster_id || r.report_id)).size;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <MessageSquareText className="h-5 w-5 text-sky-400" />
            Citizen Report NLP &amp; Deduplication Stream
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Role 3 detects Bangla / English / Banglish regardless of raw language tag, deduplicates bursts, and flags ambiguous landmarks.
          </p>
        </div>
        <button
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {msg && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center gap-2 ${
            msg.type === "ok"
              ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-200"
              : "bg-rose-950/40 border-rose-500/40 text-rose-200"
          }`}
        >
          {msg.type === "ok" ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <AlertTriangle className="h-4 w-4 text-rose-400" />}
          <span>{msg.text}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Total Reports Ingested</div>
          <div className="text-2xl font-bold text-white mt-1">{reports.length}</div>
        </div>
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Unique Issue Clusters</div>
          <div className="text-2xl font-bold text-sky-300 mt-1">{uniqueClusters}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {Math.max(0, reports.length - uniqueClusters)} duplicate/burst report(s) dampened
          </div>
        </div>
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Ambiguous / Unmapped Review</div>
          <div className={`text-2xl font-bold mt-1 ${ambiguousCount > 0 ? "text-amber-300" : "text-emerald-400"}`}>
            {ambiguousCount}
          </div>
        </div>
      </div>

      {/* Interactive Report Test Form */}
      <form
        onSubmit={handleSubmitReport}
        className="rounded-xl bg-[#0d1424] border border-slate-800 p-5 space-y-3"
      >
        <div className="text-sm font-semibold text-white flex items-center gap-2">
          <Languages className="h-4 w-4 text-sky-400" /> Submit Citizen Report (Test Bangla / English / Banglish NLP)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. Mirpur e pani kom OR বেড়িবাঁধে পানির চাপ নেই"
            required
            className="md:col-span-6 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
          />
          <input
            value={landmark}
            onChange={(e) => setLandmark(e.target.value)}
            placeholder="Optional landmark (e.g. Mirpur, Beribadh)"
            className="md:col-span-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
          />
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="md:col-span-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
          >
            <option value="app">app</option>
            <option value="social">social</option>
            <option value="call_center">call_center</option>
            <option value="ward_booth">ward_booth</option>
          </select>
          <select
            value={rawLanguage}
            onChange={(e) => setRawLanguage(e.target.value)}
            className="md:col-span-1 px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
          >
            <option value="en">en</option>
            <option value="bn">bn</option>
            <option value="mixed">mixed</option>
          </select>
          <button
            type="submit"
            className="md:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-sky-500 text-slate-950 font-semibold hover:bg-sky-400 transition"
          >
            <Send className="h-3.5 w-3.5" /> Send
          </button>
        </div>
      </form>

      {/* Report Table */}
      <div className="rounded-xl bg-[#0d1424] border border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-900/70 text-slate-400 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-2.5">ID / Time</th>
                <th className="px-4 py-2.5">Text</th>
                <th className="px-4 py-2.5">Lang (Raw → NLP)</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Cluster / Dup</th>
                <th className="px-4 py-2.5">DMA Resolution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {reports.map((r) => (
                <tr key={r.report_id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2.5 font-mono">
                    <div className="text-sky-300">{r.report_id}</div>
                    <div className="text-[10px] text-slate-500">{r.channel} · {r.ts}</div>
                  </td>
                  <td className="px-4 py-2.5 max-w-xs">
                    <div className="text-white">{r.text}</div>
                    {r.landmark && <div className="text-[11px] text-slate-400">Landmark: {r.landmark}</div>}
                  </td>
                  <td className="px-4 py-2.5 font-mono">
                    <span className="text-slate-400">{r.raw_language}</span> →{" "}
                    <span className="text-emerald-300 font-semibold">{r.detected_language}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">{r.report_category}</span>
                  </td>
                  <td className="px-4 py-2.5 font-mono">
                    <div className="text-slate-200">{r.cluster_id}</div>
                    {(r.duplicate_of || r.inferred_duplicate_of) && (
                      <div className="text-[10px] text-amber-300">
                        dup of {r.duplicate_of || r.inferred_duplicate_of}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    {r.resolved_dma_id ? (
                      <div>
                        <span className="font-semibold text-white">{r.resolved_dma_id}</span>
                        <div className="text-[10px] text-slate-400">{r.dma_resolution_status}</div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={manualDmaMap[r.report_id] || dmas[0]?.dma_id || ""}
                          onChange={(e) => setManualDmaMap({ ...manualDmaMap, [r.report_id]: e.target.value })}
                          className="px-2 py-1 rounded bg-slate-900 border border-amber-500/40 text-[11px] text-white"
                        >
                          {dmas.map((d) => (
                            <option key={d.dma_id} value={d.dma_id}>
                              {d.dma_id}
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={() => handleResolveDma(r.report_id)}
                          className="px-2 py-1 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[11px]"
                        >
                          Assign
                        </button>
                      </div>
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
