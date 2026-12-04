# Test & Load-Test Report (`TEST_REPORT.md`)

All tests below were executed directly against the implemented codebase in this repository.

## 1. Automated Backend Suite (`pytest backend/tests -v`)

- **Command**: `.venv\Scripts\python.exe -m pytest backend\tests -v`
- **Result**: **16 passed, 0 failed** in `7.93s`

### Covered Test Categories
1. **Intelligence Role Unit Tests (`backend/tests/test_intelligence_roles.py`)**:
   - `test_role1_distinguishes_billing_vs_leak_vs_heat`: Verifies Role 1 separates `billing_batch_artifact`, `heat_demand_surge`, and `physical_leak_suspected` using 28d baseline, apparent loss, CUSUM, and Isolation Forest.
   - `test_role2_lowers_confidence_on_stale_and_offline_sensors`: Verifies Role 2 drops confidence to `low`, sets `is_degraded=True`, and flags `human_review_required=True` on offline/stale sensors.
   - `test_role3_banglish_clustering_and_dampening`: Verifies multilingual Bangla/English/Banglish detection, landmark-to-DMA mapping, cross-lingual clustering, and duplicate burst dampening.
   - `test_role5_fusion_handles_conflict_and_missing_role`: Verifies Role 5 detects conflict when reports burst against flat metrics while Role 2 is unavailable, enforces `review_required=True`, and disables auto-dispatch.
2. **Platform, Ingestion, Scenarios & Resilience Integration Tests (`backend/tests/test_platform.py`)**:
   - `test_health_and_metrics`: Checks `/health` and `/metrics` report 8 DMAs and extended metrics rows.
   - `test_extended_history_marked_generated`: Verifies `DMA-GUL-014` contains 28 `is_generated=True` rows and 4 untouched `is_generated=False` observed rows.
   - `test_invalid_ingest_rejection_and_logging`: Executes `samples/invalid_ingest.csv` and verifies `accepted=0`, `rejected=6` with logged reasons (`DMA-XXX-999`, `unknown_flag`, invalid timestamps, negative/non-numeric values, empty DMA).
   - `test_multilingual_nlp_and_ambiguous_landmark`: Verifies Banglish detection (`mixed`) and `"Mirpur"` ambiguity flagged `ambiguous_review_required`.
   - `test_baseline_queue_and_offline_validation`: Verifies ranked queue, Bangla alert output, and offline validation (`ground_truth_tag` + `holdout_injection.csv`).
   - `test_scenario_a_billing_spike`: Verifies `DMA-JTR-002` classifies as `billing_batch_artifact` with low priority (`<= 20.0`) and billing audit action.
   - `test_scenario_b_report_flood_verification_first`: Verifies `DMA-DHN-003` handles 10 burst reports with `pattern_type=report_driven_suspicion`, `recommended_next_action=verification_first_field_check`, `confidence_score <= 0.50`, and explicit signal disagreement.
   - `test_scenario_c_stale_pressure_degraded_mode`: Verifies `global_ingest_status=degraded`, `DMA-GUL-014` stale + `DMA-MDP-007` offline, confidence never `high`, and preserved `observation_ts=2025-12-01T00:00:00Z` with `overlay_ts=2025-12-01T18:00:00Z`.
   - `test_scenario_d_combined_heat_and_leak`: Verifies `DMA-MDP-007` multi-cause classification `combined_leak_and_demand` at Rank #1.
   - `test_scenario_e_case_closure_and_rank_refresh`: Verifies `WO-8831` closes cleanly, preserves `assignee_role=crew_lead_night`, closes case in audit history, ingests normalized metrics, and drops `DMA-GUL-014` priority (`<= 20.0`).
   - `test_case_workflow_and_human_review_guardrail`: Verifies HTTP 409 block on crew assignment prior to `verify_human_review`, HTTP 409 block on busy `CREW-N2`, successful assignment to available `CREW-N1`, and audit export.
   - `test_resilience_fallbacks`: Verifies Model Service Unavailable (`fallback_rule_ranker`), Role 2 Unavailable (`missing_roles` + fused remaining roles), and DB Outage Cached Snapshot (`degraded_db_snapshot=True`).

## 2. Frontend TypeScript & Production Build (`frontend/`)

- **Commands**:
  - `npx tsc --noEmit` → **0 errors**
  - `npm run build` (`Next.js 15.5.29`) → **Compiled and built cleanly** for all 7 routes (`/`, `/cases`, `/dmas`, `/map`, `/reports`, `/scenarios`, `/system`).

## 3. Live End-to-End Verification & Concurrency Load Test

- **Script**: `.venv\Scripts\python.exe backend\scripts\e2e_and_load_verify.py` (against live Uvicorn FastAPI server)
- **Live E2E Checks**:
  - `health_status`: `"ok"`
  - `dmas_count`: `8`
  - `offline_validation_accuracy`: `1.0` (100% on baseline labeled rows + `holdout_injection.csv`)
  - `invalid_ingest`: `accepted=0`, `rejected=6`
  - `Scenario B` + `Scenario C` replay: `DMA-DHN-003` → `report_driven_suspicion`; `global_ingest_status` → `degraded`

### Concurrency Load Test Results (120 requests, 12 concurrent workers)

| Endpoint | Total Req | Concurrency | Success | Errors | RPS | Mean (ms) | p50 (ms) | p95 (ms) | p99 (ms) |
|----------|-----------|-------------|---------|--------|-----|-----------|----------|----------|----------|
| `GET /api/v1/prioritization/queue` | 120 | 12 | 120 | 0 (0.0%) | 110.23 | 102.63 | 98.81 | 150.74 | 170.31 |
| `GET /health` | 120 | 12 | 120 | 0 (0.0%) | 92.22 | 119.08 | 115.93 | 204.03 | 235.69 |

## 4. Known Limitations

- Load test above was executed locally against single-worker Uvicorn + SQLite test engine with queue response caching active on unchanged state (`invalidate_queue_cache()` clears immediately on any write/replay). Cold cache miss latency on first computation across 8 DMAs is ~170–250 ms; production latency on Render + Supabase PostgreSQL depends on network RTT between Render Singapore and Supabase region.
- Production deployment to Render and Vercel requires the user's Supabase `DATABASE_URL` and Render/Vercel account authorization (see `DEPLOYMENT.md`).
