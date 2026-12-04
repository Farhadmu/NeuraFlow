# NeuraFlow — Water Loss & Leak Prioritization Command Platform (NeuraHack 2026)

**Build. Fuse. Prioritize. Deploy. Observe.**

NeuraFlow is an end-to-end decision-support platform for water utility operations centers (modeled for WASA-style urban DMA networks). It ingests imperfect multi-stream telemetry, extends short starter baselines transparently, fuses 4 independent AI/ML intelligence roles through an uncertainty-aware policy engine, enforces human-in-the-loop crew dispatch guardrails, and supports live replay of all five competition scenarios (A–E) plus failure resilience modes.

## Key Capabilities

- **5-Module Modular Intelligence Pipeline**:
  1. **Role 1 — Temporal & NRW Anomaly (`role1_temporal.py`)**: 28-day baseline comparison, apparent loss (`inflow_kl - metered_consumption_kl`), tabular upper CUSUM drift detection, and `scikit-learn` Isolation Forest multivariate outlier scoring. Distinguishes physical leaks, billing-batch artifacts, heat demand surges, and combined heat+leak stress.
  2. **Role 2 — Hydraulic & Operational Stress (`role2_hydraulic.py`)**: Per-DMA pressure drop severity, sensor `feed_status` (`live`/`stale`/`offline`) + staleness delay (isolated per DMA from global ingest status), and open work-order SLA/age pressure.
  3. **Role 3 — Citizen Report NLP (`role3_nlp.py`)**: Multilingual Bangla (`bn`), English (`en`), and Banglish (`mixed`) script & lexicon detection, TF-IDF character n-gram + canonical token clustering/deduplication, landmark-to-DMA gazetteer matching with ambiguity flagging, and viral burst dampening.
  4. **Role 4 — Transparent MCDA Impact & Crew-Constrained Ranker (`role4_impact.py`)**: Deterministic linear multi-criteria ranking with explicit factor contributions, real shift-window + `max_jobs_per_shift` + crew-type compatibility (`crew_scheduler.py`), evidence-coverage confidence, and simplified `fallback_rule_ranker`.
  5. **Role 5 — Evidence Fusion & Uncertainty Policy Engine (`role5_fusion.py`)**: Resolves signal conflicts (e.g., report flood vs flat metrics → verification-first), caps confidence and enters per-DMA degraded mode on stale/offline sensors, produces bilingual English + Bangla alerts bound strictly to stored metrics, and never auto-dispatches crews.
- **Full Operator Command UI (Next.js + TypeScript + Tailwind + Recharts + Leaflet)**:
  - Ranked Priority Queue & Multi-Role Evidence Inspector (`/`)
  - DMA Time-Series & NRW Analytics (`/dmas`)
  - Interactive Leaflet GIS Map with critical sites & geocoded reports (`/map`)
  - Case Workflow (`open → acknowledged → assigned → in_progress → escalated / closed`) with human-review guardrails & Audit JSON Export (`/cases`)
  - Multilingual Citizen Report Stream & Live Submission (`/reports`)
  - Scenario A–E Replay + Resilience Fault-Injection Console (`/scenarios`)
  - Ingestion Audit, Offline Validation (`ground_truth_tag` & `holdout_injection.csv`), and System Health/Logs (`/system`)

## Quick Start (Docker Compose — Single Command)

```bash
cp .env.example .env   # Set POSTGRES_PASSWORD, ADMIN_DEMO_KEY, OPERATOR_API_KEY
docker compose up --build
```
- Frontend UI: `http://localhost:3000`
- Backend API & Swagger Docs: `http://localhost:8000/docs`
- Health Check: `http://localhost:8000/health`

## Local Development (Without Docker)

### 1. Backend (FastAPI + PostgreSQL)
```bash
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# Linux/Mac: source .venv/bin/activate
pip install -r backend/requirements.txt
cp backend/.env.example backend/.env
# Configure DATABASE_URL in backend/.env (Supabase PostgreSQL or local PostgreSQL)
cd backend
alembic upgrade head
python scripts/import_datapack.py --test-invalid --validate-offline
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (Next.js)
```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

## Documentation Index

- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture (`ingest → roles → fusion → app → monitoring`), API reference, and database schema.
- [DATA_NOTE.md](DATA_NOTE.md) — Baseline extension methodology, Data_Pack quirks, assumptions, and holdout separation.
- [RESPONSIBLE_AI.md](RESPONSIBLE_AI.md) — Human-review boundaries, safe language guardrails, false-positive analysis, and failure behavior.
- [DEPLOYMENT.md](DEPLOYMENT.md) — Supabase PostgreSQL, Render backend, and Vercel frontend deployment & exact environment variables.
- [TEST_REPORT.md](TEST_REPORT.md) — Observed unit/integration, scenario, frontend build, and concurrency load-test results.
