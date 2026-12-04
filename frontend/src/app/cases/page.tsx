"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Download,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import type { CrewInfo, DMAInfo, OperationalCase } from "@/lib/types";
import { CaseStatusBadge } from "@/components/StatusBadges";

export default function CasesPage() {
  const [cases, setCases] = useState<OperationalCase[]>([]);
  const [crews, setCrews] = useState<CrewInfo[]>([]);
  const [dmas, setDmas] = useState<DMAInfo[]>([]);
  const [workOrders, setWorkOrders] = useState<Array<Record<string, unknown>>>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [actor, setActor] = useState("Night Control Coordinator");
  const [selectedCrew, setSelectedCrew] = useState("CREW-N1");
  const [notes, setNotes] = useState("");
  const [resolutionCode, setResolutionCode] = useState("leak_repaired");

  const [newCaseDma, setNewCaseDma] = useState("DMA-DHN-003");
  const [newCaseOwner, setNewCaseOwner] = useState("Night Control Coordinator");
  const [showNewModal, setShowNewModal] = useState(false);

  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, crRes, dRes, wRes] = await Promise.all([
        api.cases(),
        api.crews(),
        api.dmas(),
        api.workOrders(),
      ]);
      setCases(cRes.cases);
      setCrews(crRes.crews);
      setDmas(dRes.dmas);
      setWorkOrders(wRes.work_orders);
      setSelectedId((prev) => prev || cRes.cases[0]?.case_id || null);
    } catch (e) {
      setActionMsg({ type: "err", text: e instanceof Error ? e.message : "Failed to load cases" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selected = cases.find((c) => c.case_id === selectedId) || cases[0];

  const handleTransition = async (action: string, extra?: Record<string, unknown>) => {
    if (!selected) return;
    setActionMsg(null);
    try {
      await api.transitionCase(selected.case_id, {
        action,
        actor,
        notes: notes || undefined,
        ...extra,
      });
      setNotes("");
      setActionMsg({ type: "ok", text: `Action '${action}' recorded in case audit trail.` });
      await loadAll();
    } catch (e) {
      setActionMsg({ type: "err", text: e instanceof Error ? e.message : "Transition blocked" });
    }
  };

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createCase({ dma_id: newCaseDma, owner: newCaseOwner });
      setShowNewModal(false);
      setSelectedId(created.case_id);
      setActionMsg({ type: "ok", text: `Created case ${created.case_id} owned by ${created.owner}.` });
      await loadAll();
    } catch (err) {
      setActionMsg({ type: "err", text: err instanceof Error ? err.message : "Failed to create case" });
    }
  };

  const handleExportAudit = async (caseId: string) => {
    try {
      const data = await api.exportCaseAudit(caseId);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${caseId}_audit.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setActionMsg({ type: "err", text: e instanceof Error ? e.message : "Audit export failed" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-sky-400" />
            Operational Case Management &amp; Crew Dispatch
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Enforces human-review guardrail before crew dispatch, respects shift availability, and maintains immutable audit history.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowNewModal((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-medium hover:bg-emerald-500/30 transition"
          >
            <Plus className="h-3.5 w-3.5" /> New Case
          </button>
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {actionMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center gap-2 ${
            actionMsg.type === "ok"
              ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-200"
              : "bg-rose-950/40 border-rose-500/40 text-rose-200"
          }`}
        >
          {actionMsg.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
          )}
          <span>{actionMsg.text}</span>
        </div>
      )}

      {showNewModal && (
        <form
          onSubmit={handleCreateCase}
          className="rounded-xl bg-[#0d1424] border border-sky-500/30 p-4 flex flex-wrap items-end gap-4"
        >
          <div>
            <label className="block text-xs text-slate-400 mb-1">Target DMA</label>
            <select
              value={newCaseDma}
              onChange={(e) => setNewCaseDma(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            >
              {dmas.map((d) => (
                <option key={d.dma_id} value={d.dma_id}>
                  {d.dma_id} ({d.name})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Case Owner</label>
            <input
              value={newCaseOwner}
              onChange={(e) => setNewCaseOwner(e.target.value)}
              required
              className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white w-56"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 transition"
          >
            Create Case
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Case List */}
        <div className="xl:col-span-5 rounded-xl bg-[#0d1424] border border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 text-sm font-semibold text-white">
            Cases ({cases.length})
          </div>
          <div className="divide-y divide-slate-800/70">
            {cases.map((c) => (
              <button
                key={c.case_id}
                onClick={() => setSelectedId(c.case_id)}
                className={`w-full text-left p-4 transition space-y-1.5 ${
                  selected?.case_id === c.case_id
                    ? "bg-sky-500/10 border-l-2 border-l-sky-400"
                    : "hover:bg-slate-800/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-sky-300">{c.case_id}</span>
                  <CaseStatusBadge status={c.status} />
                </div>
                <div className="text-sm font-semibold text-white">{c.title}</div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                  <span>Owner: {c.owner || "Unassigned"}</span>
                  <span>Crew: {c.assigned_crew_id || "None"}</span>
                  {c.linked_wo_id && <span>WO: {c.linked_wo_id}</span>}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Selected Case Detail & Workflow Controls */}
        <div className="xl:col-span-7 space-y-4">
          {selected ? (
            <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-sky-400">{selected.case_id}</span>
                    <CaseStatusBadge status={selected.status} />
                    {selected.review_required && !selected.human_reviewed && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[11px] text-amber-300">
                        Human Review Required Before Dispatch
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg font-bold text-white mt-1">{selected.title}</h2>
                </div>
                <button
                  onClick={() => handleExportAudit(selected.case_id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200 hover:bg-slate-700 transition"
                >
                  <Download className="h-3.5 w-3.5" /> Audit JSON
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg bg-[#090e1a] border border-slate-800 p-3">
                  <div className="text-slate-400">Owner</div>
                  <div className="font-semibold text-white mt-0.5">{selected.owner || "Unassigned"}</div>
                </div>
                <div className="rounded-lg bg-[#090e1a] border border-slate-800 p-3">
                  <div className="text-slate-400">Assigned Crew / Role</div>
                  <div className="font-semibold text-white mt-0.5">
                    {selected.assigned_crew_id || "—"} ({selected.assignee_role || "none"})
                  </div>
                </div>
                <div className="rounded-lg bg-[#090e1a] border border-slate-800 p-3">
                  <div className="text-slate-400">Priority / Confidence</div>
                  <div className="font-semibold text-white mt-0.5">
                    {selected.priority_score.toFixed(1)} · {selected.confidence_label.toUpperCase()}
                  </div>
                </div>
                <div className="rounded-lg bg-[#090e1a] border border-slate-800 p-3">
                  <div className="text-slate-400">Human Reviewed</div>
                  <div className={`font-semibold mt-0.5 ${selected.human_reviewed ? "text-emerald-400" : "text-amber-300"}`}>
                    {selected.human_reviewed ? "Verified" : "Pending"}
                  </div>
                </div>
              </div>

              {selected.notes && (
                <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3 text-xs text-slate-300">
                  <span className="text-slate-400 font-semibold">Notes:</span> {selected.notes}
                </div>
              )}

              {/* Transition Controls */}
              <div className="rounded-xl bg-[#090e1a] border border-slate-800 p-4 space-y-3">
                <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-sky-400" /> Operator Workflow Actions
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1">Operator Actor</label>
                    <input
                      value={actor}
                      onChange={(e) => setActor(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Crew Selection</label>
                    <select
                      value={selectedCrew}
                      onChange={(e) => setSelectedCrew(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                    >
                      {crews.map((cr) => (
                        <option key={cr.crew_id} value={cr.crew_id}>
                          {cr.crew_id} ({cr.status}) — {cr.crew_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Resolution Code (on Close)</label>
                    <select
                      value={resolutionCode}
                      onChange={(e) => setResolutionCode(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                    >
                      <option value="leak_repaired">leak_repaired</option>
                      <option value="false_positive_billing">false_positive_billing</option>
                      <option value="valve_adjusted">valve_adjusted</option>
                      <option value="meter_recalibrated">meter_recalibrated</option>
                    </select>
                  </div>
                </div>

                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional transition audit note..."
                  className="w-full px-3 py-2 rounded bg-slate-900 border border-slate-700 text-xs text-white"
                />

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    onClick={() => handleTransition("verify_human_review")}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-xs font-medium hover:bg-emerald-500/30"
                  >
                    1. Verify Human Review
                  </button>
                  <button
                    onClick={() => handleTransition("acknowledge", { owner: actor })}
                    className="px-3 py-1.5 rounded-lg bg-sky-500/20 border border-sky-500/40 text-sky-200 text-xs font-medium hover:bg-sky-500/30"
                  >
                    2. Acknowledge
                  </button>
                  <button
                    onClick={() => handleTransition("assign", { owner: actor, assigned_crew_id: selectedCrew })}
                    className="px-3 py-1.5 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 text-xs font-medium hover:bg-indigo-500/30"
                  >
                    3. Assign Crew ({selectedCrew})
                  </button>
                  <button
                    onClick={() => handleTransition("start_progress")}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-200 text-xs font-medium hover:bg-cyan-500/30"
                  >
                    4. In Progress
                  </button>
                  <button
                    onClick={() => handleTransition("escalate")}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200 text-xs font-medium hover:bg-amber-500/30"
                  >
                    Escalate
                  </button>
                  <button
                    onClick={() => handleTransition("close", { resolution_code: resolutionCode })}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs font-medium hover:bg-rose-500/30"
                  >
                    Close Case
                  </button>
                </div>
              </div>

              {/* Audit Trail */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Immutable Audit History ({selected.audit_trail.length})
                </h3>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {selected.audit_trail.map((a) => (
                    <div key={a.id} className="rounded-lg bg-[#090e1a] border border-slate-800 px-3 py-2 text-xs">
                      <div className="flex items-center justify-between text-slate-300">
                        <span className="font-semibold text-white">
                          {a.action} ({a.previous_status || "new"} → {a.new_status})
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">{a.ts}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Actor: {a.actor} {a.wo_id ? `· WO: ${a.wo_id}` : ""}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Crews & Work Orders Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl bg-[#0d1424] border border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 text-sm font-semibold text-white flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-400" /> Shift Crew Availability (crews.csv)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-900/70 text-slate-400 text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-2">Crew</th>
                  <th className="px-4 py-2">Type</th>
                  <th className="px-4 py-2">Shift</th>
                  <th className="px-4 py-2">Workload</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {crews.map((cr) => (
                  <tr key={cr.crew_id}>
                    <td className="px-4 py-2 font-medium text-white">
                      {cr.crew_id} <span className="text-slate-400 font-normal">({cr.crew_name})</span>
                    </td>
                    <td className="px-4 py-2">{cr.crew_type}</td>
                    <td className="px-4 py-2">
                      {cr.shift} {cr.in_shift ? "(on)" : "(off)"}
                    </td>
                    <td className="px-4 py-2 font-mono">
                      {cr.active_jobs ?? 0}/{cr.max_jobs_per_shift} ({cr.remaining_capacity ?? cr.max_jobs_per_shift} free)
                    </td>
                    <td className="px-4 py-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                          cr.status === "available"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : cr.status === "busy"
                            ? "bg-amber-500/15 text-amber-300"
                            : "bg-slate-700/50 text-slate-400"
                        }`}
                      >
                        {cr.status}
                      </span>
                    </td>
                    <td className="px-4 py-2 font-mono text-slate-400">{cr.assignee_role || "null"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl bg-[#0d1424] border border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 text-sm font-semibold text-white">
            Utility Work Orders (work_orders.csv + Scenario E merges)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-900/70 text-slate-400 text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-2">WO ID</th>
                  <th className="px-4 py-2">DMA</th>
                  <th className="px-4 py-2">Type</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2">Assignee Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {workOrders.map((w) => (
                  <tr key={String(w.wo_id)}>
                    <td className="px-4 py-2 font-mono text-sky-300">{String(w.wo_id)}</td>
                    <td className="px-4 py-2">{String(w.dma_id)}</td>
                    <td className="px-4 py-2">{String(w.type)}</td>
                    <td className="px-4 py-2">
                      <CaseStatusBadge status={String(w.status)} />
                    </td>
                    <td className="px-4 py-2 font-mono text-slate-400">{String(w.assignee_role ?? "null")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
