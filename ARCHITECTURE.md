# Architecture — NeuraFlow Water Loss & Leak Prioritization Command Platform

## End-to-End Pipeline

```mermaid
flowchart LR
  subgraph Ingest ["1. Data Ingestion & Validation"]
    DP["Data_Pack CSV / GeoJSON / JSON"] --> VAL["JSON Schema & Domain Validator"]
    VAL -->|Valid| EXT["28d Baseline Extender (is_generated=true)"]
    VAL -->|Invalid| REJ["ingest_logs (status=rejected)"]
    EXT --> PG[("Supabase PostgreSQL")]
  end

  subgraph Roles ["2. Independent Intelligence Roles"]
    PG --> R1["Role 1: Temporal & NRW<br/>(Baseline, CUSUM, IsolationForest)"]
    PG --> R2["Role 2: Hydraulic & Ops<br/>(Pressure Events, Stale Sensors, WO SLA)"]
    PG --> R3["Role 3: Citizen NLP (BN/EN/Mixed)<br/>(TF-IDF Clustering, Gazetteer, Dampening)"]
    R1 & R2 & R3 --> R4["Role 4: Impact & Crew Ranker<br/>(Ridge / Fallback Ranker, Critical Sites)"]
  end

  subgraph Fusion ["3. Policy & Evidence Fusion"]
    R1 & R2 & R3 & R4 --> R5["Role 5: Fusion Policy Engine<br/>(Conflict Resolution, Degraded Mode,<br/>Confidence Cap, Bangla Summary)"]
    R5 -->|DB Outage Fallback| CACHE["Read-Only Cached Snapshot"]
  end

  subgraph App ["4. Operator Application & Workflow"]
    R5 --> API["FastAPI REST API (/api/v1/*)"]
    API --> UI["Next.js Command Center<br/>(Queue, Recharts, Leaflet Map, Cases)"]
    UI -->|Human Review & Assign| GUARD["No Auto-Dispatch Guardrail"]
    GUARD --> AUDIT[("case_audit_logs")]
  end

  subgraph Monitor ["5. Observability & Replay"]
    API --> OBS["/health, /metrics, Redacted Logs"]
    API --> SCEN["Scenario Replay A–E & Fault Injection"]
    PG -->|Offline Only| VALOFF["Offline Validation (ground_truth_tag + holdout)"]
  end
```

## Service Components

| Layer | Stack | Responsibility |
|-------|-------|----------------|
| **Database** | Supabase PostgreSQL + Alembic | Persistent storage for DMAs, metrics (with `is_generated`, `observation_ts`, `overlay_ts`), citizen reports, work orders, crews, critical sites, cases, `case_audit_logs`, and `ingest_logs`. |
| **Backend API** | Python FastAPI + SQLAlchemy + Scikit-learn | Schema validation, Data_Pack loader, 5 intelligence modules, case transition guardrails, scenario replay engine, health/metrics, and cached snapshot fallback. |
| **Frontend UI** | Next.js 15 (TypeScript) + Tailwind + Recharts + Leaflet | Operator dashboard with ranked queue, evidence explanation, Bangla alerts, time-series charts, interactive map, case management, and scenario replay console. |

## Key API Endpoints

Full interactive OpenAPI docs are served at `/docs` and `/redoc`.

- `GET /health`, `GET /api/v1/health` — DB connectivity, policy/model versions, global ingest status, active scenarios, and resilience flags.
- `GET /metrics`, `GET /api/v1/metrics` — HTTP request counts, 5xx errors, mean latency, and entity counts.
- `GET /api/v1/prioritization/queue` — Executes Roles 1–5 across all 8 DMAs and returns ranked priorities, factor breakdowns, signal disagreements, caveats, and Bangla alerts.
- `GET /api/v1/dmas`, `GET /api/v1/dmas/{dma_id}/metrics` — DMA metadata, GeoJSON boundaries, and full time series.
- `GET /api/v1/cases`, `POST /api/v1/cases`, `POST /api/v1/cases/{case_id}/transition`, `GET /api/v1/cases/{case_id}/audit-export` — Human-owned case lifecycle and immutable audit history.
- `GET /api/v1/reports`, `POST /api/v1/ingest/reports`, `POST /api/v1/reports/{report_id}/resolve-dma` — Multilingual citizen report stream and manual ambiguity resolution.
- `POST /api/v1/ingest/baseline`, `POST /api/v1/ingest/invalid-test`, `POST /api/v1/ingest/metrics`, `GET /api/v1/ingest/logs` — Data ingestion and rejection audit log.
- `POST /api/v1/scenarios/{A|B|C|D|E}/replay`, `POST /api/v1/scenarios/reset` — Deterministic competition scenario replay.
- `POST /api/v1/resilience/toggle`, `GET /api/v1/resilience/state` — Fault-injection toggles for Model Unavailable, Role Down, and DB Cache Snapshot modes.
- `GET /api/v1/validation/offline` — Offline-only evaluation against `ground_truth_tag` and `holdout_injection.csv`.
