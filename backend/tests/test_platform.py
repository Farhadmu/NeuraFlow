from __future__ import annotations

import os
import sys
from pathlib import Path

# Force isolated test DB via SQLite fallback for unit/integration CI without external Postgres
TEST_DB_PATH = Path(__file__).resolve().parent / "test_neurahack.db"
if TEST_DB_PATH.exists():
    TEST_DB_PATH.unlink()

os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"
os.environ["ALLOW_SQLITE_FALLBACK"] = "true"

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest
from fastapi.testclient import TestClient

from app.db.session import SessionLocal, init_db
from app.ingestion.loader import load_baseline_datapack
from app.intelligence.role3_nlp import detect_language, resolve_report_dma
from app.main import app


@pytest.fixture(scope="module")
def client():
    init_db()
    with SessionLocal() as db:
        load_baseline_datapack(db, reset=True, extend_history=True)
    with TestClient(app) as c:
        yield c
    if TEST_DB_PATH.exists():
        try:
            TEST_DB_PATH.unlink()
        except OSError:
            pass


def test_health_and_metrics(client: TestClient):
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["database"]["connected"] is True
    assert body["policy_version"]
    assert body["model_version"]

    m = client.get("/metrics")
    assert m.status_code == 200
    assert m.json()["entities"]["dmas"] == 8
    assert m.json()["entities"]["metrics_rows"] > 17  # 17 original + 28d * 8 generated


def test_extended_history_marked_generated(client: TestClient):
    r = client.get("/api/v1/dmas/DMA-GUL-014/metrics")
    assert r.status_code == 200
    data = r.json()
    assert data["generated_points"] == 28
    assert data["observed_points"] == 4
    assert all(p["is_generated"] is True for p in data["series"][:28])
    assert all(p["is_generated"] is False for p in data["series"][28:])


def test_invalid_ingest_rejection_and_logging(client: TestClient):
    r = client.post("/api/v1/ingest/invalid-test")
    assert r.status_code == 200
    res = r.json()
    assert res["accepted"] == 0
    assert res["rejected"] == 6
    reasons = " | ".join(x["reason"] for x in res["rejected_rows"])
    assert "DMA-XXX-999" in reasons
    assert "unknown_flag" in reasons

    logs = client.get("/api/v1/ingest/logs?status=rejected")
    assert logs.status_code == 200
    assert logs.json()["total"] >= 6


def test_multilingual_nlp_and_ambiguous_landmark():
    assert detect_language("মোহাম্মদপুর বেড়িবাধে পানির চাপ খুব কম", "bn") == "bn"
    assert detect_language("Mirpur 10 e shower e pani kom", "en") == "mixed"
    assert detect_language("Low pressure near Beribadh WASA line", "en") == "en"

    gazetteer = [
        {"dma_id": "DMA-MDP-007", "landmark": "Mirpur-10", "aliases": ["Mirpur-10", "Mirpur 10"]},
        {"dma_id": "DMA-MDP-019", "landmark": "Mirpur-12", "aliases": ["Mirpur-12", "Mirpur 12"]},
    ]
    dma_id, status, _ = resolve_report_dma({"text": "Mirpur e pani kom", "landmark": "Mirpur"}, gazetteer)
    assert dma_id is None
    assert status == "ambiguous_review_required"


def test_baseline_queue_and_offline_validation(client: TestClient):
    q = client.get("/api/v1/prioritization/queue").json()
    assert len(q["queue"]) == 8
    top_dmas = [x["dma_id"] for x in q["queue"][:2]]
    assert "DMA-MDP-007" in top_dmas
    assert "DMA-GUL-014" in top_dmas

    # Verify Bangla alert & all 4 role outputs are present
    top = q["queue"][0]
    assert set(top["roles"].keys()) == {"role1_temporal", "role2_hydraulic", "role3_nlp", "role4_impact"}
    assert "এলাকায়" in top["bangla_alert"]

    # Offline validation uses ground_truth_tag + holdout_injection.csv
    val = client.get("/api/v1/validation/offline").json()
    assert val["overall_accuracy"] >= 0.85
    assert len(val["holdout_injection_results"]) == 2


def test_scenario_a_billing_spike(client: TestClient):
    client.post("/api/v1/scenarios/reset")
    r = client.post("/api/v1/scenarios/A/replay")
    assert r.status_code == 200
    q = r.json()["after_queue"]["queue"]
    jtr = next(x for x in q if x["dma_id"] == "DMA-JTR-002")
    assert jtr["pattern_type"] == "billing_batch_artifact"
    assert jtr["priority_score"] <= 20.0
    assert jtr["recommended_next_action"] == "billing_audit_verify_meter_batch"


def test_scenario_b_report_flood_verification_first(client: TestClient):
    client.post("/api/v1/scenarios/reset")
    r = client.post("/api/v1/scenarios/B/replay")
    assert r.status_code == 200
    q = r.json()["after_queue"]["queue"]
    dhn = next(x for x in q if x["dma_id"] == "DMA-DHN-003")
    assert dhn["pattern_type"] == "report_driven_suspicion"
    assert dhn["recommended_next_action"] == "verification_first_field_check"
    assert dhn["review_required"] is True
    assert dhn["confidence_score"] <= 0.50
    assert len(dhn["signal_disagreements"]) >= 1
    assert dhn["roles"]["role3_nlp"]["contributing_signals"]["total_reports"] == 11
    assert dhn["roles"]["role3_nlp"]["contributing_signals"]["duplicate_reports"] >= 5


def test_scenario_c_stale_pressure_degraded_mode(client: TestClient):
    client.post("/api/v1/scenarios/reset")
    r = client.post("/api/v1/scenarios/C/replay")
    assert r.status_code == 200
    after = r.json()["after_queue"]
    assert after["global_ingest_status"] == "degraded"
    gul = next(x for x in after["queue"] if x["dma_id"] == "DMA-GUL-014")
    mdp = next(x for x in after["queue"] if x["dma_id"] == "DMA-MDP-007")
    assert gul["degraded_mode"] is True
    assert mdp["degraded_mode"] is True
    assert gul["confidence_label"] != "high"
    assert mdp["confidence_label"] != "high"
    assert gul["review_required"] is True
    assert mdp["review_required"] is True
    assert gul["roles"]["role1_temporal"]["details"]["observation_ts"] == "2025-12-01T00:00:00Z"
    assert gul["roles"]["role1_temporal"]["details"]["overlay_ts"] == "2025-12-01T18:00:00Z"


def test_scenario_d_combined_heat_and_leak(client: TestClient):
    client.post("/api/v1/scenarios/reset")
    r = client.post("/api/v1/scenarios/D/replay")
    assert r.status_code == 200
    mdp = next(x for x in r.json()["after_queue"]["queue"] if x["dma_id"] == "DMA-MDP-007")
    assert mdp["pattern_type"] == "combined_leak_and_demand"
    assert mdp["rank"] == 1


def test_scenario_e_case_closure_and_rank_refresh(client: TestClient):
    client.post("/api/v1/scenarios/reset")
    r = client.post("/api/v1/scenarios/E/replay")
    assert r.status_code == 200
    gul = next(x for x in r.json()["after_queue"]["queue"] if x["dma_id"] == "DMA-GUL-014")
    assert gul["case_summary"]["status"] == "closed"
    assert gul["case_summary"]["assignee_role"] == "crew_lead_night"
    assert gul["case_summary"]["resolution_code"] == "leak_repaired"
    assert gul["priority_score"] <= 20.0


def test_case_workflow_and_human_review_guardrail(client: TestClient):
    client.post("/api/v1/scenarios/reset")
    # CASE-MDP-007 starts open with review_required=True and human_reviewed=False
    blocked = client.post(
        "/api/v1/cases/CASE-MDP-007/transition",
        json={"action": "assign", "actor": "Shift Lead", "assigned_crew_id": "CREW-N1"},
    )
    assert blocked.status_code == 409

    # Complete human review verification first
    ok_rev = client.post(
        "/api/v1/cases/CASE-MDP-007/transition",
        json={"action": "verify_human_review", "actor": "Shift Lead", "notes": "Reviewed CUSUM + pressure drop"},
    )
    assert ok_rev.status_code == 200

    # Busy crew should be rejected without override
    busy_err = client.post(
        "/api/v1/cases/CASE-MDP-007/transition",
        json={"action": "assign", "actor": "Shift Lead", "assigned_crew_id": "CREW-N2"},
    )
    assert busy_err.status_code == 409

    # Assign available CREW-N1 succeeds
    ok_assign = client.post(
        "/api/v1/cases/CASE-MDP-007/transition",
        json={"action": "assign", "actor": "Shift Lead", "owner": "Shift Lead A", "assigned_crew_id": "CREW-N1"},
    )
    assert ok_assign.status_code == 200
    assert ok_assign.json()["status"] == "assigned"

    audit = client.get("/api/v1/cases/CASE-MDP-007/audit-export")
    assert audit.status_code == 200
    assert len(audit.json()["audit_history"]) >= 3


def test_resilience_fallbacks(client: TestClient):
    client.post("/api/v1/scenarios/reset")
    # 1. Model service unavailable -> fallback ranker
    client.post("/api/v1/resilience/toggle", json={"model_service_unavailable": True})
    q1 = client.get("/api/v1/prioritization/queue").json()
    assert q1["queue"][0]["roles"]["role4_impact"]["result_classification"] == "fallback_rule_ranker"
    assert q1["queue"][0]["review_required"] is True

    # 2. One role unavailable -> fuse remaining roles
    client.post(
        "/api/v1/resilience/toggle",
        json={"model_service_unavailable": False, "disabled_roles": ["role2_hydraulic"]},
    )
    q2 = client.get("/api/v1/prioritization/queue").json()
    assert "role2_hydraulic" in q2["queue"][0]["missing_roles"]
    assert q2["queue"][0]["degraded_mode"] is True

    # 3. DB degraded cached snapshot fallback
    client.post(
        "/api/v1/resilience/toggle",
        json={"disabled_roles": [], "simulate_db_degraded": True},
    )
    q3 = client.get("/api/v1/prioritization/queue").json()
    assert q3["degraded_db_snapshot"] is True

    # Restore clean state
    client.post(
        "/api/v1/resilience/toggle",
        json={"model_service_unavailable": False, "disabled_roles": [], "simulate_db_degraded": False},
    )
