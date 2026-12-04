"use client";

import React from "react";

export function ConfidenceBadge({
  score,
  label,
  degraded,
}: {
  score: number;
  label: string;
  degraded?: boolean;
}) {
  const pct = Math.round(score * 100);
  const styles =
    label === "high" && !degraded
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
      : label === "medium"
      ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
      : "bg-rose-500/15 text-rose-300 border-rose-500/40";

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${styles}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label.toUpperCase()} ({pct}%)
      {degraded ? " · DEGRADED" : ""}
    </span>
  );
}

export function PatternBadge({ pattern }: { pattern: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    night_flow_uplift_plus_report_cluster: {
      label: "Leak Uplift + Reports",
      cls: "bg-rose-500/15 text-rose-300 border-rose-500/40",
    },
    night_flow_uplift_and_apparent_loss: {
      label: "Suspected Physical Loss",
      cls: "bg-rose-500/15 text-rose-300 border-rose-500/40",
    },
    combined_leak_and_demand: {
      label: "Heat Demand + Leak",
      cls: "bg-orange-500/15 text-orange-300 border-orange-500/40",
    },
    report_driven_suspicion: {
      label: "Report Flood (Verify First)",
      cls: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    },
    billing_batch_artifact: {
      label: "Billing Batch Artifact",
      cls: "bg-sky-500/15 text-sky-300 border-sky-500/40",
    },
    heat_demand_surge: {
      label: "Heat Demand Surge",
      cls: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
    },
    degraded_partial_intelligence: {
      label: "Partial Intelligence",
      cls: "bg-purple-500/15 text-purple-300 border-purple-500/40",
    },
    nominal_or_low_suspicion: {
      label: "Nominal Baseline",
      cls: "bg-slate-700/40 text-slate-300 border-slate-600/50",
    },
  };
  const item = map[pattern] || {
    label: pattern.replace(/_/g, " "),
    cls: "bg-slate-700/40 text-slate-300 border-slate-600/50",
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium border ${item.cls}`}>
      {item.label}
    </span>
  );
}

export function CaseStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    open: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    acknowledged: "bg-sky-500/15 text-sky-300 border-sky-500/40",
    assigned: "bg-indigo-500/15 text-indigo-300 border-indigo-500/40",
    in_progress: "bg-cyan-500/15 text-cyan-300 border-cyan-500/40",
    escalated: "bg-rose-500/15 text-rose-300 border-rose-500/40",
    closed: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold uppercase tracking-wide border ${
        map[status] || "bg-slate-700/40 text-slate-300 border-slate-600"
      }`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}
