# Responsible AI & Operational Safety Note (`RESPONSIBLE_AI.md`)

## 1. Core Operational Guardrails

NeuraFlow is designed strictly as a **human-in-the-loop decision-support system**, never an autonomous actuator:

1. **No Auto-Dispatch on Uncertain Evidence**:
   - The backend enforces `auto_dispatch_allowed = False` across all fused results.
   - In `/api/v1/cases/{case_id}/transition`, attempting to `assign` a crew to a case where `review_required=True` and `human_reviewed=False` is **rejected with HTTP 409 Conflict** until an operator explicitly completes `verify_human_review`.
2. **No High Certainty on Stale or Missing Data**:
   - When `sensor.feed_status` is `stale` or `offline`, or `data_quality_flags` contains `stale`/`estimated`, or an intelligence role is unavailable, Role 5 Fusion enters `degraded_mode = True`, caps confidence (`<= 0.52`, never `high`), sets `review_required = True`, and surfaces exact `last_live_at` and `observation_ts` timestamps.
3. **No Illegal-Use Verdicts or Punitive Actions**:
   - `work_orders.type = "illegal_connection_review"` is treated strictly as an inspection category, never a finding or proof of theft.
   - The platform never alters customer billing, never shuts off water valves, and never labels a zone as confirmed fraud.
   - All classification labels use safe operational wording: `suspected loss`, `needs verification`, `unusual pattern`, `billing_batch_artifact`.
4. **Evidence-Bound Bilingual Summaries**:
   - Bangla and English alert narratives are template-generated directly from stored numerical metrics (`night_flow_pct_vs_baseline`, `current_apparent_loss_kl`, `total_reports`, `delay_minutes`) so readings are never fabricated.
5. **PII Redaction**:
   - Structured application logs pass through `redact_pii()` to mask phone numbers and email addresses before storage.

## 2. False-Positive & Ambiguity Handling

| Risk | How NeuraFlow Mitigates False Positives |
|------|----------------------------------------|
| **Billing-batch spike** (Scenario A) | Detects `billing_batch` flag and negative apparent loss (`inflow_kl - metered_consumption_kl < 0`) with flat night flow → classifies as `billing_batch_artifact`, routes to billing audit, suppresses excavation priority. |
| **Social-media / duplicate report flood** (Scenario B) | Clusters reports across Bangla/English/Banglish, dampens duplicate counts logarithmically, flags conflict against flat DMA metrics, lowers hydraulic confidence, and recommends `verification_first_field_check`. |
| **Daytime heat demand surge** (Scenario D) | Separates proportional daytime inflow + metered rise (demand surge) from sustained night-flow + apparent-loss rise (physical leak). |
| **Ambiguous landmark text** | Generic mentions like `"Mirpur"` alone without block/sector are marked `ambiguous_review_required` for operator confirmation instead of silently assigning to `DMA-MDP-007` or `DMA-MDP-019`. |

## 3. Graceful Degradation Modes

- **Model Service Unavailable**: Role 4 switches to `fallback_rule_ranker`, sets `review_required = True`, and surfaces a degraded banner in the UI.
- **Single Intelligence Role Down**: Role 5 fuses the remaining available roles, appends the missing role name to `missing_roles`, caps confidence, and flags for manual inspection.
- **Database Outage**: Serves the last verified read-only queue snapshot from memory with `degraded_db_snapshot = True`.
