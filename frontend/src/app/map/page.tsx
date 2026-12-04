"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Map as MapIcon, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import type { CitizenReport, DMAInfo, PriorityQueueItem } from "@/lib/types";
import { ConfidenceBadge, PatternBadge } from "@/components/StatusBadges";

const DmaMap = dynamic(() => import("@/components/DmaMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[560px] rounded-xl border border-slate-800 bg-slate-900/60 flex items-center justify-center text-sm text-slate-400">
      Loading interactive GIS map...
    </div>
  ),
});

export default function MapPage() {
  const [dmas, setDmas] = useState<DMAInfo[]>([]);
  const [queue, setQueue] = useState<PriorityQueueItem[]>([]);
  const [reports, setReports] = useState<CitizenReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [d, q, r] = await Promise.all([api.dmas(), api.queue(), api.reports()]);
      setDmas(d.dmas);
      setQueue(q.queue);
      setReports(r.reports);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load GIS data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <MapIcon className="h-5 w-5 text-sky-400" />
            Interactive DMA &amp; Critical-Site Map
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Solid polygons from <span className="font-mono">dma_boundaries.geojson</span>; dashed boxes are clearly labeled synthetic centroid bounds.
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 transition"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Map
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-200">{error}</div>
      )}

      {/* Map Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-2.5">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-rose-500/70 border border-rose-400" /> High Risk (≥70)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-amber-500/70 border border-amber-400" /> Degraded / Stale Feed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-sky-500/70 border border-sky-400" /> Nominal / Low
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-emerald-500 border border-white" /> Critical Site (Clinic/School/Hospital)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-fuchsia-400 border border-purple-500" /> Geocoded Citizen Report
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8">
          <DmaMap dmas={dmas} queue={queue} reports={reports} />
        </div>

        <div className="xl:col-span-4 rounded-xl bg-[#0d1424] border border-slate-800 p-4 space-y-3 max-h-[560px] overflow-y-auto">
          <h3 className="text-sm font-semibold text-white">Zone Spatial Risk Summary</h3>
          {queue.map((q) => {
            const dma = dmas.find((d) => d.dma_id === q.dma_id);
            return (
              <div key={q.dma_id} className="rounded-lg bg-[#090e1a] border border-slate-800 p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">
                    #{q.rank} {q.dma_id}
                  </span>
                  <span className="font-mono text-sky-300">{q.priority_score.toFixed(1)}</span>
                </div>
                <div className="text-slate-400">{q.dma_name}</div>
                <div className="flex flex-wrap gap-1.5">
                  <PatternBadge pattern={q.pattern_type} />
                  <ConfidenceBadge score={q.confidence_score} label={q.confidence_label} degraded={q.degraded_mode} />
                </div>
                <div className="text-[11px] text-slate-500">
                  Critical sites: {dma?.critical_sites.length || 0} · Polygon:{" "}
                  {dma?.boundary_is_generated ? "Synthetic Box" : "Data_Pack GeoJSON"}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
