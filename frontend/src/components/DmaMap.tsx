"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import type { CitizenReport, DMAInfo, PriorityQueueItem } from "@/lib/types";

interface DmaMapProps {
  dmas: DMAInfo[];
  queue: PriorityQueueItem[];
  reports: CitizenReport[];
}

export default function DmaMap({ dmas, queue, reports }: DmaMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current, {
      center: [23.775, 90.388],
      zoom: 12,
    });
    mapRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const queueByDma = new Map(queue.map((q) => [q.dma_id, q]));

    dmas.forEach((dma) => {
      const q = queueByDma.get(dma.dma_id);
      const score = q?.priority_score ?? 20;
      const color =
        q?.degraded_mode
          ? "#f59e0b"
          : score >= 70
          ? "#f43f5e"
          : score >= 45
          ? "#fb923c"
          : "#38bdf8";

      if (dma.boundary_geojson) {
        const layer = L.geoJSON(dma.boundary_geojson as GeoJSON.GeoJsonObject, {
          style: {
            color,
            weight: dma.boundary_is_generated ? 1.5 : 2.5,
            dashArray: dma.boundary_is_generated ? "5, 5" : undefined,
            fillColor: color,
            fillOpacity: 0.22,
          },
        }).addTo(map);

        layer.bindPopup(`
          <div style="font-size:12px;line-height:1.4;color:#0f172a;">
            <strong>${dma.dma_id}</strong> (${dma.name})<br/>
            Rank: #${q?.rank ?? "-"} | Score: ${score.toFixed(1)}<br/>
            Pattern: ${q?.pattern_type ?? "nominal"}<br/>
            Confidence: ${q?.confidence_label ?? "n/a"} (${Math.round((q?.confidence_score ?? 0) * 100)}%)<br/>
            Polygon: ${dma.boundary_is_generated ? "Synthetic Centroid Box" : "Data_Pack GeoJSON"}
          </div>
        `);
      }

      // Critical Sites inside DMA
      dma.critical_sites.forEach((site) => {
        const marker = L.circleMarker([site.lat, site.lon], {
          radius: 7,
          color: "#ffffff",
          weight: 2,
          fillColor: site.site_type === "hospital" ? "#ef4444" : site.site_type === "clinic" ? "#f97316" : "#10b981",
          fillOpacity: 0.95,
        }).addTo(map);
        marker.bindPopup(`
          <div style="font-size:12px;color:#0f172a;">
            <strong>${site.name}</strong><br/>
            Type: ${site.site_type.toUpperCase()} | ${dma.dma_id}
          </div>
        `);
      });
    });

    // Geocoded Citizen Reports
    reports.forEach((r) => {
      if (r.lat != null && r.lon != null) {
        const repMarker = L.circleMarker([r.lat, r.lon], {
          radius: 5,
          color: "#a855f7",
          weight: 1.5,
          fillColor: "#e879f9",
          fillOpacity: 0.85,
        }).addTo(map);
        repMarker.bindPopup(`
          <div style="font-size:12px;color:#0f172a;max-width:220px;">
            <strong>${r.report_id}</strong> (${r.detected_language || r.raw_language})<br/>
            "${r.text}"<br/>
            Cluster: ${r.cluster_id || "-"} · DMA: ${r.resolved_dma_id || "Unmapped"}
          </div>
        `);
      }
    });

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [dmas, queue, reports]);

  return <div ref={containerRef} className="w-full h-[560px] rounded-xl overflow-hidden border border-slate-800" />;
}
