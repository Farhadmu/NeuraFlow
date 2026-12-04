from __future__ import annotations

import csv
import io
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging_config import get_recent_logs, log_event
from app.db.models import (
    CaseAuditLog,
    CitizenReport,
    Crew,
    CriticalSite,
    DMA,
    DMAMetric,
    IngestLog,
    LandmarkGazetteer,
    OperationalCase,
    PressureEvent,
    SensorStatus,
    SystemState,
    WorkOrder,
)
from app.db.session import check_db_health, get_db
from app.ingestion.loader import (
    _refresh_report_enrichment,
    _set_system_state,
    apply_scenario_replay,
    get_system_state,
    ingest_metrics_csv_rows,
    ingest_reports_csv_rows,
    load_baseline_datapack,
    process_invalid_ingest_file,
)
from app.services.prioritization_service import (
    compute_priority_queue,
    invalidate_queue_cache,
    run_offline_validation,
)

router = APIRouter()

# Runtime observability counters
APP_START_TIME = time.monotonic()
REQUEST_METRICS: Dict[str, Any] = {
    "total_requests": 0,
    "error_count": 0,
    "latency_ms_sum": 0.0,
}


class CreateCaseRequest(BaseModel):
    dma_id: str
    title: Optional[str] = None
    owner: str = Field(..., min_length=2)
    notes: Optional[str] = None


class CaseTransitionRequest(BaseModel):
    action: str  # verify_human_review | acknowledge | assign | start_progress | escalate | close
    actor: str = Field(..., min_length=2)
    owner: Optional[str] = None
    assigned_crew_id: Optional[str] = None
    assignee_role: Optional[str] = None
    resolution_code: Optional[str] = None
    notes: Optional[str] = None
    force_crew_override: bool = False


class ResilienceToggleRequest(BaseModel):
    model_service_unavailable: Optional[bool] = None
    disabled_roles: Optional[List[str]] = None
    simulate_db_degraded: Optional[bool] = None


class MetricIngestBatchRequest(BaseModel):
    source_file: str = "api_manual_ingest"
    rows: List[Dict[str, Any]]


class ReportIngestBatchRequest(BaseModel):
    source_file: str = "api_citizen_submit"
    rows: List[Dict[str, Any]]


class ResolveReportDMARequest(BaseModel):
    dma_id: str
    actor: str = "Operator"


@router.get("/health")
@router.get("/api/v1/health")
def health_check(db: Session = Depends(get_db)) -> Dict[str, Any]:
    db_ok, db_err = check_db_health()
    ingest_state = {"global_ingest_status": "unknown", "active_scenarios": []}
    resilience = {"model_service_unavailable": False, "disabled_roles": [], "simulate_db_degraded": False}
    if db_ok:
        try:
            ingest_state = get_system_state(db, "ingest_status", ingest_state)
            resilience = get_system_state(db, "resilience_flags", resilience)
        except Exception:
            pass
    uptime_s = round(time.monotonic() - APP_START_TIME, 1)
    status = "ok"
    if not db_ok or resilience.get("simulate_db_degraded"):
        status = "degraded"
    elif ingest_state.get("global_ingest_status") in ("degraded", "down") or resilience.get("model_service_unavailable") or resilience.get("disabled_roles"):
        status = "degraded"

    return {
        "status": status,
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "policy_version": settings.POLICY_VERSION,
        "model_version": settings.MODEL_VERSION,
        "database": {"connected": db_ok, "error": db_err},
        "global_ingest_status": ingest_state.get("global_ingest_status", "ok"),
        "active_scenarios": ingest_state.get("active_scenarios", []),
        "resilience": resilience,
        "uptime_seconds": uptime_s,
        "ts": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }


@router.get("/metrics")
@router.get("/api/v1/metrics")
def prometheus_and_json_metrics(db: Session = Depends(get_db)) -> Dict[str, Any]:
    db_ok, _ = check_db_health()
    counts = {"dmas": 0, "metrics_rows": 0, "reports": 0, "open_cases": 0, "rejected_ingest_rows": 0}
    if db_ok:
        try:
            counts["dmas"] = db.query(DMA).count()
            counts["metrics_rows"] = db.query(DMAMetric).count()
            counts["reports"] = db.query(CitizenReport).count()
            counts["open_cases"] = db.query(OperationalCase).filter(OperationalCase.status != "closed").count()
            counts["rejected_ingest_rows"] = db.query(IngestLog).filter(IngestLog.status == "rejected").count()
        except Exception:
            pass
    total = max(1, REQUEST_METRICS["total_requests"])
    return {
        "uptime_seconds": round(time.monotonic() - APP_START_TIME, 1),
        "http_requests_total": REQUEST_METRICS["total_requests"],
        "http_errors_total": REQUEST_METRICS["error_count"],
        "http_avg_latency_ms": round(REQUEST_METRICS["latency_ms_sum"] / total, 2),
        "entities": counts,
    }


@router.get("/api/v1/prioritization/queue")
def get_priority_queue(db: Session = Depends(get_db)) -> Dict[str, Any]:
    return compute_priority_queue(db)


@router.get("/api/v1/dmas")
def list_dmas(db: Session = Depends(get_db)) -> Dict[str, Any]:
    dmas = db.query(DMA).order_by(DMA.dma_id.asc()).all()
    sites = db.query(CriticalSite).all()
    sensors = db.query(SensorStatus).all()
    metrics = db.query(DMAMetric).order_by(DMAMetric.ts.asc()).all()

    sites_by_dma: Dict[str, List[Dict[str, Any]]] = {}
    for s in sites:
        sites_by_dma.setdefault(s.dma_id, []).append(
            {"site_id": s.site_id, "name": s.name, "site_type": s.site_type, "lat": s.lat, "lon": s.lon}
        )

    sensors_by_dma: Dict[str, List[Dict[str, Any]]] = {}
    for sn in sensors:
        sensors_by_dma.setdefault(sn.dma_id, []).append(
            {
                "sensor_id": sn.sensor_id,
                "feed_status": sn.feed_status,
                "last_live_at": sn.last_live_at.isoformat().replace("+00:00", "Z"),
            }
        )

    latest_by_dma: Dict[str, DMAMetric] = {}
    for m in metrics:
        latest_by_dma[m.dma_id] = m

    items = []
    for d in dmas:
        lm = latest_by_dma.get(d.dma_id)
        apparent_loss = (
            round(lm.inflow_kl - lm.metered_consumption_kl, 2)
            if (lm and lm.inflow_kl is not None)
            else None
        )
        items.append(
            {
                "dma_id": d.dma_id,
                "name": d.name,
                "zone_code": d.zone_code,
                "centroid_lat": d.centroid_lat,
                "centroid_lon": d.centroid_lon,
                "population_est": d.population_est,
                "pipe_km_est": d.pipe_km_est,
                "boundary_geojson": d.boundary_geojson,
                "boundary_is_generated": d.boundary_is_generated,
                "critical_sites": sites_by_dma.get(d.dma_id, []),
                "sensors": sensors_by_dma.get(d.dma_id, []),
                "latest_metric": (
                    {
                        "ts": lm.ts.isoformat().replace("+00:00", "Z"),
                        "observation_ts": (lm.observation_ts or lm.ts).isoformat().replace("+00:00", "Z"),
                        "overlay_ts": lm.overlay_ts.isoformat().replace("+00:00", "Z") if lm.overlay_ts else None,
                        "metered_consumption_kl": lm.metered_consumption_kl,
                        "night_flow_kl_h": lm.night_flow_kl_h,
                        "inflow_kl": lm.inflow_kl,
                        "apparent_loss_kl": apparent_loss,
                        "data_quality_flags": lm.data_quality_flags,
                        "is_generated": lm.is_generated,
                    }
                    if lm
                    else None
                ),
            }
        )
    return {"dmas": items}


@router.get("/api/v1/dmas/{dma_id}/metrics")
def get_dma_metrics(dma_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    dma = db.get(DMA, dma_id)
    if not dma:
        raise HTTPException(status_code=404, detail=f"DMA {dma_id} not found")
    rows = (
        db.query(DMAMetric)
        .filter(DMAMetric.dma_id == dma_id)
        .order_by(DMAMetric.ts.asc())
        .all()
    )
    series = []
    for r in rows:
        apparent_loss = (
            round(r.inflow_kl - r.metered_consumption_kl, 2)
            if r.inflow_kl is not None
            else None
        )
        series.append(
            {
                "ts": r.ts.isoformat().replace("+00:00", "Z"),
                "date_label": r.ts.strftime("%m-%d %H:%M") if r.ts.hour != 0 else r.ts.strftime("%b %d"),
                "metered_consumption_kl": r.metered_consumption_kl,
                "night_flow_kl_h": r.night_flow_kl_h,
                "inflow_kl": r.inflow_kl,
                "apparent_loss_kl": apparent_loss,
                "data_quality_flags": r.data_quality_flags,
                "is_generated": r.is_generated,
                "source": r.source,
                "observation_ts": (r.observation_ts or r.ts).isoformat().replace("+00:00", "Z"),
                "overlay_ts": r.overlay_ts.isoformat().replace("+00:00", "Z") if r.overlay_ts else None,
            }
        )
    return {
        "dma_id": dma.dma_id,
        "name": dma.name,
        "total_points": len(series),
        "generated_points": sum(1 for x in series if x["is_generated"]),
        "observed_points": sum(1 for x in series if not x["is_generated"]),
        "series": series,
    }


@router.get("/api/v1/cases")
def list_cases(db: Session = Depends(get_db)) -> Dict[str, Any]:
    cases = db.query(OperationalCase).order_by(OperationalCase.updated_at.desc()).all()
    audits = db.query(CaseAuditLog).order_by(CaseAuditLog.ts.desc()).all()
    audit_by_case: Dict[str, List[Dict[str, Any]]] = {}
    for a in audits:
        audit_by_case.setdefault(a.case_id, []).append(
            {
                "id": a.id,
                "wo_id": a.wo_id,
                "actor": a.actor,
                "action": a.action,
                "previous_status": a.previous_status,
                "new_status": a.new_status,
                "details": a.details,
                "ts": a.ts.isoformat().replace("+00:00", "Z"),
            }
        )

    return {
        "cases": [
            {
                "case_id": c.case_id,
                "dma_id": c.dma_id,
                "linked_wo_id": c.linked_wo_id,
                "title": c.title,
                "status": c.status,
                "owner": c.owner,
                "assigned_crew_id": c.assigned_crew_id,
                "assignee_role": c.assignee_role,
                "pattern_type": c.pattern_type,
                "priority_rank": c.priority_rank,
                "priority_score": c.priority_score,
                "confidence_score": c.confidence_score,
                "confidence_label": c.confidence_label,
                "review_required": c.review_required,
                "human_reviewed": c.human_reviewed,
                "recommended_next_action": c.recommended_next_action,
                "resolution_code": c.resolution_code,
                "notes": c.notes,
                "opened_at": c.opened_at.isoformat().replace("+00:00", "Z"),
                "updated_at": c.updated_at.isoformat().replace("+00:00", "Z"),
                "closed_at": c.closed_at.isoformat().replace("+00:00", "Z") if c.closed_at else None,
                "audit_trail": audit_by_case.get(c.case_id, []),
            }
            for c in cases
        ]
    }


@router.post("/api/v1/cases")
def create_case(payload: CreateCaseRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    dma = db.get(DMA, payload.dma_id)
    if not dma:
        raise HTTPException(status_code=404, detail=f"DMA {payload.dma_id} not found")

    q = compute_priority_queue(db)
    match = next((x for x in q["queue"] if x["dma_id"] == payload.dma_id), None)

    now = datetime.now(timezone.utc)
    cid = f"CASE-{payload.dma_id.replace('DMA-', '')}-{uuid.uuid4().hex[:4].upper()}"
    case = OperationalCase(
        case_id=cid,
        dma_id=payload.dma_id,
        title=payload.title or f"{payload.dma_id} Investigation ({match['pattern_type'] if match else 'manual'})",
        status="open",
        owner=payload.owner,
        pattern_type=match["pattern_type"] if match else "unusual_pattern",
        priority_rank=match["rank"] if match else None,
        priority_score=match["priority_score"] if match else 50.0,
        confidence_score=match["confidence_score"] if match else 0.5,
        confidence_label=match["confidence_label"] if match else "medium",
        review_required=match["review_required"] if match else True,
        human_reviewed=False,
        recommended_next_action=match["recommended_next_action"] if match else "verify_first",
        notes=payload.notes,
        evidence_snapshot=match,
        opened_at=now,
        updated_at=now,
    )
    db.add(case)
    db.add(
        CaseAuditLog(
            case_id=cid,
            dma_id=payload.dma_id,
            actor=payload.owner,
            action="created",
            previous_status=None,
            new_status="open",
            details={"priority_score": case.priority_score, "pattern_type": case.pattern_type},
            ts=now,
        )
    )
    db.commit()
    invalidate_queue_cache()
    log_event("cases", f"Created case {cid}", case_id=cid, dma_id=payload.dma_id, owner=payload.owner)
    return {"case_id": cid, "status": case.status, "owner": case.owner}


@router.get("/api/v1/cases/{case_id}/audit-export")
def export_case_audit(case_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    case = db.get(OperationalCase, case_id)
    if not case:
        raise HTTPException(status_code=404, detail=f"Case {case_id} not found")
    logs = (
        db.query(CaseAuditLog)
        .filter(CaseAuditLog.case_id == case_id)
        .order_by(CaseAuditLog.ts.asc())
        .all()
    )
    return {
        "exported_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "policy_version": settings.POLICY_VERSION,
        "case": {
            "case_id": case.case_id,
            "dma_id": case.dma_id,
            "linked_wo_id": case.linked_wo_id,
            "title": case.title,
            "status": case.status,
            "owner": case.owner,
            "assigned_crew_id": case.assigned_crew_id,
            "assignee_role": case.assignee_role,
            "pattern_type": case.pattern_type,
            "priority_score": case.priority_score,
            "confidence_score": case.confidence_score,
            "confidence_label": case.confidence_label,
            "review_required": case.review_required,
            "human_reviewed": case.human_reviewed,
            "recommended_next_action": case.recommended_next_action,
            "resolution_code": case.resolution_code,
            "notes": case.notes,
        },
        "audit_history": [
            {
                "id": a.id,
                "ts": a.ts.isoformat().replace("+00:00", "Z"),
                "actor": a.actor,
                "action": a.action,
                "previous_status": a.previous_status,
                "new_status": a.new_status,
                "details": a.details,
            }
            for a in logs
        ],
    }


@router.post("/api/v1/cases/{case_id}/transition")
def transition_case(case_id: str, req: CaseTransitionRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    case = db.get(OperationalCase, case_id)
    if not case:
        raise HTTPException(status_code=404, detail=f"Case {case_id} not found")

    now = datetime.now(timezone.utc)
    prev_status = case.status
    action = req.action.strip().lower()

    if action == "verify_human_review":
        case.human_reviewed = True
        case.review_required = False
        if req.owner:
            case.owner = req.owner
        if req.notes:
            case.notes = req.notes
        new_status = case.status

    elif action == "acknowledge":
        new_status = "acknowledged"
        case.human_reviewed = True
        if req.owner:
            case.owner = req.owner
        if req.notes:
            case.notes = req.notes

    elif action == "assign":
        # Guardrail: Prevent dispatch/assignment when human review is required and not yet completed!
        if case.review_required and not case.human_reviewed:
            raise HTTPException(
                status_code=409,
                detail=(
                    "Human review guardrail: This case has low/uncertain confidence or conflicting signals "
                    "(review_required=true). Complete human review verification before dispatching a crew."
                ),
            )
        if req.assigned_crew_id:
            crew = db.get(Crew, req.assigned_crew_id)
            if not crew:
                raise HTTPException(status_code=404, detail=f"Crew {req.assigned_crew_id} not found")
            if crew.status != "available" and not req.force_crew_override:
                raise HTTPException(
                    status_code=409,
                    detail=f"Crew {crew.crew_id} ({crew.crew_name}) is currently '{crew.status}'. Choose an available crew or pass force_crew_override.",
                )
            case.assigned_crew_id = crew.crew_id
            case.assignee_role = req.assignee_role or crew.assignee_role
        elif req.assignee_role:
            case.assignee_role = req.assignee_role
        if req.owner:
            case.owner = req.owner
        new_status = "assigned"
        if case.linked_wo_id:
            wo = db.get(WorkOrder, case.linked_wo_id)
            if wo:
                wo.status = "assigned"
                if case.assignee_role:
                    wo.assignee_role = case.assignee_role

    elif action == "start_progress":
        new_status = "in_progress"
        if case.linked_wo_id:
            wo = db.get(WorkOrder, case.linked_wo_id)
            if wo:
                wo.status = "in_progress"

    elif action == "escalate":
        new_status = "escalated"
        case.review_required = True
        if req.owner:
            case.owner = req.owner
        if req.notes:
            case.notes = req.notes
        if case.linked_wo_id:
            wo = db.get(WorkOrder, case.linked_wo_id)
            if wo:
                wo.status = "escalated"

    elif action == "close":
        new_status = "closed"
        case.closed_at = now
        case.resolution_code = req.resolution_code or "verified_resolved"
        if req.notes:
            case.notes = req.notes
        if case.linked_wo_id:
            wo = db.get(WorkOrder, case.linked_wo_id)
            if wo:
                wo.status = "closed"
                wo.closed_at = now
                wo.resolution_code = case.resolution_code
                wo.notes = case.notes
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported action '{req.action}'")

    case.status = new_status
    case.updated_at = now
    db.add(
        CaseAuditLog(
            case_id=case.case_id,
            wo_id=case.linked_wo_id,
            dma_id=case.dma_id,
            actor=req.actor,
            action=action,
            previous_status=prev_status,
            new_status=new_status,
            details={
                "owner": case.owner,
                "assigned_crew_id": case.assigned_crew_id,
                "assignee_role": case.assignee_role,
                "resolution_code": case.resolution_code,
                "notes": req.notes,
            },
            ts=now,
        )
    )
    db.commit()
    invalidate_queue_cache()
    log_event("cases", f"Case {case_id} transition {prev_status}->{new_status}", action=action, actor=req.actor)
    return {
        "case_id": case.case_id,
        "previous_status": prev_status,
        "status": case.status,
        "owner": case.owner,
        "assigned_crew_id": case.assigned_crew_id,
        "human_reviewed": case.human_reviewed,
        "review_required": case.review_required,
    }


@router.get("/api/v1/reports")
def list_reports(db: Session = Depends(get_db)) -> Dict[str, Any]:
    reports = db.query(CitizenReport).order_by(CitizenReport.ts.desc()).all()
    return {
        "total": len(reports),
        "ambiguous_count": sum(1 for r in reports if r.dma_resolution_status in ("ambiguous_review_required", "unmapped")),
        "reports": [
            {
                "report_id": r.report_id,
                "ts": r.ts.isoformat().replace("+00:00", "Z"),
                "channel": r.channel,
                "text": r.text,
                "raw_language": r.raw_language,
                "detected_language": r.detected_language,
                "landmark": r.landmark,
                "dma_id_hint": r.dma_id_hint,
                "resolved_dma_id": r.resolved_dma_id,
                "dma_resolution_status": r.dma_resolution_status,
                "lat": r.lat,
                "lon": r.lon,
                "duplicate_of": r.duplicate_of,
                "inferred_duplicate_of": r.inferred_duplicate_of,
                "cluster_id": r.cluster_id,
                "report_category": r.report_category,
                "source": r.source,
            }
            for r in reports
        ],
    }


@router.post("/api/v1/reports/{report_id}/resolve-dma")
def resolve_report_dma_manual(
    report_id: str, req: ResolveReportDMARequest, db: Session = Depends(get_db)
) -> Dict[str, Any]:
    rep = db.get(CitizenReport, report_id)
    if not rep:
        raise HTTPException(status_code=404, detail=f"Report {report_id} not found")
    if not db.get(DMA, req.dma_id):
        raise HTTPException(status_code=404, detail=f"DMA {req.dma_id} not found")
    rep.dma_id_hint = req.dma_id
    rep.resolved_dma_id = req.dma_id
    rep.dma_resolution_status = "operator_confirmed"
    _refresh_report_enrichment(db)
    db.commit()
    invalidate_queue_cache()
    log_event("reports", f"Operator mapped report {report_id} -> {req.dma_id}", actor=req.actor)
    return {"report_id": report_id, "resolved_dma_id": req.dma_id, "status": rep.dma_resolution_status}


@router.get("/api/v1/work-orders")
def list_work_orders(db: Session = Depends(get_db)) -> Dict[str, Any]:
    wos = db.query(WorkOrder).order_by(WorkOrder.opened_at.desc()).all()
    return {
        "work_orders": [
            {
                "wo_id": w.wo_id,
                "dma_id": w.dma_id,
                "opened_at": w.opened_at.isoformat().replace("+00:00", "Z"),
                "type": w.type,
                "status": w.status,
                "priority_hint": w.priority_hint,
                "sla_hours_remaining": w.sla_hours_remaining,
                "assignee_role": w.assignee_role,
                "closed_at": w.closed_at.isoformat().replace("+00:00", "Z") if w.closed_at else None,
                "resolution_code": w.resolution_code,
                "notes": w.notes,
                "source": w.source,
            }
            for w in wos
        ]
    }


@router.get("/api/v1/crews")
def list_crews(db: Session = Depends(get_db)) -> Dict[str, Any]:
    crews = db.query(Crew).all()
    return {
        "crews": [
            {
                "crew_id": c.crew_id,
                "crew_name": c.crew_name,
                "crew_type": c.crew_type,
                "assignee_role": c.assignee_role,
                "shift": c.shift,
                "shift_start": c.shift_start.isoformat().replace("+00:00", "Z"),
                "shift_end": c.shift_end.isoformat().replace("+00:00", "Z"),
                "status": c.status,
                "base_zone_code": c.base_zone_code,
                "max_jobs_per_shift": c.max_jobs_per_shift,
            }
            for c in crews
        ]
    }


@router.post("/api/v1/ingest/baseline")
def ingest_baseline(reset: bool = True, extend_history: bool = True, db: Session = Depends(get_db)) -> Dict[str, Any]:
    res = load_baseline_datapack(db, reset=reset, extend_history=extend_history)
    invalidate_queue_cache()
    return res


@router.post("/api/v1/ingest/invalid-test")
def run_invalid_ingest_test(db: Session = Depends(get_db)) -> Dict[str, Any]:
    return process_invalid_ingest_file(db)


@router.post("/api/v1/ingest/metrics")
def ingest_metrics_batch(req: MetricIngestBatchRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    res = ingest_metrics_csv_rows(db, req.rows, source_file=req.source_file, source_tag="api_ingest")
    db.commit()
    invalidate_queue_cache()
    return res


@router.post("/api/v1/ingest/reports")
def ingest_reports_batch(req: ReportIngestBatchRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    res = ingest_reports_csv_rows(db, req.rows, source_file=req.source_file, source_tag="api_ingest")
    db.commit()
    invalidate_queue_cache()
    return res


@router.get("/api/v1/ingest/logs")
def get_ingest_logs(
    status: Optional[str] = Query(default=None),
    limit: int = Query(default=100, le=500),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    q = db.query(IngestLog)
    if status:
        q = q.filter(IngestLog.status == status)
    rows = q.order_by(IngestLog.id.desc()).limit(limit).all()
    return {
        "total": len(rows),
        "logs": [
            {
                "id": r.id,
                "batch_id": r.batch_id,
                "source_file": r.source_file,
                "entity_type": r.entity_type,
                "row_number": r.row_number,
                "record_id": r.record_id,
                "status": r.status,
                "reason": r.reason,
                "raw_payload": r.raw_payload,
                "ts": r.ts.isoformat().replace("+00:00", "Z"),
            }
            for r in rows
        ],
    }


@router.post("/api/v1/scenarios/reset")
def reset_to_baseline(db: Session = Depends(get_db)) -> Dict[str, Any]:
    res = load_baseline_datapack(db, reset=True, extend_history=True)
    invalidate_queue_cache()
    queue = compute_priority_queue(db, bypass_cache=True)
    return {"reset": res, "queue_summary": [{"rank": x["rank"], "dma_id": x["dma_id"], "score": x["priority_score"], "pattern": x["pattern_type"]} for x in queue["queue"]]}


@router.post("/api/v1/scenarios/{scenario_id}/replay")
def replay_scenario(scenario_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    before = compute_priority_queue(db)
    before_ranks = {x["dma_id"]: {"rank": x["rank"], "score": x["priority_score"], "confidence": x["confidence_score"], "pattern": x["pattern_type"]} for x in before["queue"]}
    try:
        replay_res = apply_scenario_replay(db, scenario_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    invalidate_queue_cache()
    after = compute_priority_queue(db, bypass_cache=True)
    return {
        "replay": replay_res,
        "before": before_ranks,
        "after_queue": after,
    }


@router.get("/api/v1/validation/offline")
def offline_validation(db: Session = Depends(get_db)) -> Dict[str, Any]:
    return run_offline_validation(db)


@router.get("/api/v1/resilience/state")
def get_resilience_state(db: Session = Depends(get_db)) -> Dict[str, Any]:
    return get_system_state(
        db,
        "resilience_flags",
        {"model_service_unavailable": False, "disabled_roles": [], "simulate_db_degraded": False},
    )


@router.post("/api/v1/resilience/toggle")
def toggle_resilience(req: ResilienceToggleRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    # Ensure cache is warmed before enabling DB degraded simulation
    compute_priority_queue(db)
    current = get_system_state(
        db,
        "resilience_flags",
        {"model_service_unavailable": False, "disabled_roles": [], "simulate_db_degraded": False},
    )
    if req.model_service_unavailable is not None:
        current["model_service_unavailable"] = req.model_service_unavailable
    if req.disabled_roles is not None:
        current["disabled_roles"] = req.disabled_roles
    if req.simulate_db_degraded is not None:
        current["simulate_db_degraded"] = req.simulate_db_degraded
    _set_system_state(db, "resilience_flags", current)
    db.commit()
    invalidate_queue_cache()
    log_event("resilience", "Updated fault-injection flags", level="WARNING", **current)
    return current


@router.get("/api/v1/system/logs")
def system_logs(limit: int = Query(default=100, le=500), level: Optional[str] = None) -> Dict[str, Any]:
    return {"logs": get_recent_logs(limit=limit, level=level)}
