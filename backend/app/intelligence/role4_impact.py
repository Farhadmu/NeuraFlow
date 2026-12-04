from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import numpy as np
from sklearn.linear_model import Ridge

from app.intelligence.contracts import RoleOutput, confidence_label_from_score


def _fit_interpretable_impact_model() -> Ridge:
    """
    Fit a small interpretable Ridge regression prior on synthetic operational cost-benefit
    domain anchors (NRW kL uplift, population exposure, critical site count, SLA urgency,
    hydraulic + temporal + NLP signals). Never uses ground_truth_tag.
    """
    # Features: [nrw_uplift_norm, pop_norm, crit_site_norm, sla_urgency_norm, role1_risk, role2_risk, role3_risk]
    X = np.array([
        [0.05, 0.30, 0.00, 0.05, 0.10, 0.10, 0.05],
        [0.15, 0.50, 0.33, 0.20, 0.15, 0.20, 0.55],
        [0.45, 0.70, 0.67, 0.65, 0.68, 0.60, 0.60],
        [0.85, 0.90, 0.33, 0.45, 0.88, 0.75, 0.40],
        [0.60, 0.65, 1.00, 0.80, 0.72, 0.65, 0.65],
        [0.02, 0.40, 0.33, 0.10, 0.14, 0.15, 0.15],
        [0.35, 0.85, 0.33, 0.35, 0.55, 0.45, 0.20],
    ], dtype=float)
    y = np.array([12.0, 34.0, 74.0, 88.0, 86.0, 16.0, 56.0], dtype=float)
    model = Ridge(alpha=1.0)
    model.fit(X, y)
    return model


_IMPACT_MODEL = _fit_interpretable_impact_model()


def _ensure_utc(dt: Any) -> Optional[datetime]:
    if dt is None:
        return None
    if isinstance(dt, str):
        s = dt[:-1] + "+00:00" if dt.endswith("Z") else dt
        dt = datetime.fromisoformat(s)
    return dt.astimezone(timezone.utc) if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def analyze_impact_and_priority(
    dma: Dict[str, Any],
    critical_sites: List[Dict[str, Any]],
    crews: List[Dict[str, Any]],
    work_orders: List[Dict[str, Any]],
    role1: RoleOutput,
    role2: RoleOutput,
    role3: RoleOutput,
    reference_clock: datetime,
    model_service_available: bool = True,
) -> RoleOutput:
    """
    Role 4: Impact & Crew-Constrained Priority Intelligence.

    Computes:
    - Estimated NRW loss band (kL/day)
    - Population & critical site exposure (hospitals, clinics, schools)
    - SLA urgency & crew shift constraints (available vs busy vs off_shift)
    - Interpretable ML score (Ridge) OR deterministic Fallback Ranker when model service is unavailable
    """
    pop = int(dma.get("population_est") or 0)
    loss_delta_kl = max(0.0, float(role1.contributing_signals.get("apparent_loss_delta_kl", 0.0)))
    curr_loss_kl = max(0.0, float(role1.details.get("current_apparent_loss_kl", 0.0)))
    nrw_band_low = round(max(0.0, loss_delta_kl * 0.85 if loss_delta_kl > 5 else curr_loss_kl * 0.7), 1)
    nrw_band_high = round(max(nrw_band_low + 4.0, loss_delta_kl * 1.15 if loss_delta_kl > 5 else curr_loss_kl * 1.1), 1)

    # Critical sites impact weight (hospital > clinic > school)
    site_weights = {"hospital": 1.0, "clinic": 0.75, "school": 0.55, "other": 0.35}
    crit_score = 0.0
    crit_names: List[str] = []
    for s in critical_sites:
        crit_score += site_weights.get(str(s.get("site_type", "other")).lower(), 0.35)
        crit_names.append(f"{s['name']} ({s['site_type']})")

    open_wos = [w for w in work_orders if w.get("status") in ("open", "assigned", "in_progress", "escalated")]
    min_sla = min([float(w["sla_hours_remaining"]) for w in open_wos if w.get("sla_hours_remaining") is not None], default=120.0)
    sla_urgency = float(np.clip((96.0 - min_sla) / 96.0, 0.0, 1.0)) if open_wos else 0.10

    # Crew availability check against reference shift clock
    available_crews = []
    busy_crews = []
    zone_code = dma.get("zone_code")
    for c in crews:
        status = c.get("status", "off_shift")
        if status == "available":
            available_crews.append(c)
        elif status == "busy":
            busy_crews.append(c)

    matching_zone_available = [c for c in available_crews if c.get("base_zone_code") == zone_code]
    best_crew = (matching_zone_available or available_crews or [None])[0]

    # Normalize features for Ridge vs Fallback Ranker
    nrw_norm = float(np.clip(loss_delta_kl / 140.0, 0.0, 1.0))
    pop_norm = float(np.clip(pop / 65000.0, 0.0, 1.0))
    crit_norm = float(np.clip(crit_score / 1.8, 0.0, 1.0))

    r1_risk = role1.risk_score if role1.available else 0.35
    r2_risk = role2.risk_score if role2.available else 0.35
    r3_risk = role3.risk_score if role3.available else 0.25

    if model_service_available:
        feats = np.array([[nrw_norm, pop_norm, crit_norm, sla_urgency, r1_risk, r2_risk, r3_risk]], dtype=float)
        raw_score = float(_IMPACT_MODEL.predict(feats)[0])
        ranker_mode = "ml_ridge_ranker"
        conf = 0.84
    else:
        # Deterministic Fallback Ranker (resilience mode when ML model service is down)
        raw_score = 100.0 * (
            0.30 * nrw_norm
            + 0.20 * crit_norm
            + 0.15 * sla_urgency
            + 0.15 * pop_norm
            + 0.10 * r2_risk
            + 0.10 * r3_risk
        )
        ranker_mode = "fallback_rule_ranker"
        conf = 0.44

    priority_score = float(np.clip(raw_score, 5.0, 99.0))
    risk_score = float(np.clip(priority_score / 100.0, 0.05, 0.99))

    evidence = [
        f"Estimated NRW uplift band: {nrw_band_low:.0f}–{nrw_band_high:.0f} kL/day across {pop:,} residents ({dma.get('pipe_km_est', 0)} km pipe)."
    ]
    if crit_names:
        evidence.append(f"Critical sites in DMA: {', '.join(crit_names)}.")
    if available_crews:
        evidence.append(
            f"Crew constraint: {len(available_crews)} crew(s) available on current shift ({', '.join(c['crew_id'] for c in available_crews)}); {len(busy_crews)} busy."
        )
    else:
        evidence.append("Crew constraint: 0 crews currently available on shift; queue rank prioritizes triage.")

    limitations: List[str] = []
    if not model_service_available:
        limitations.append("ML impact ranker unavailable; running deterministic fallback ranker with mandatory human review.")

    return RoleOutput(
        role_name="role4_impact",
        available=model_service_available,
        result_classification=ranker_mode,
        risk_score=risk_score,
        confidence_score=conf,
        confidence_label=confidence_label_from_score(conf),
        supporting_evidence=evidence,
        contributing_signals={
            "nrw_band_kl_day": f"{nrw_band_low:.0f}-{nrw_band_high:.0f}",
            "population_est": pop,
            "critical_sites_count": len(critical_sites),
            "critical_site_score": round(crit_score, 2),
            "sla_urgency_score": round(sla_urgency, 3),
            "available_crews_count": len(available_crews),
            "ranker_mode": ranker_mode,
        },
        limitations=limitations,
        recommended_next_action=(
            f"assign_{best_crew['crew_id']}" if (best_crew and model_service_available) else "human_triage_queue"
        ),
        human_review_required=not model_service_available,
        details={
            "priority_score_0_100": round(priority_score, 2),
            "nrw_band_low_kl_day": nrw_band_low,
            "nrw_band_high_kl_day": nrw_band_high,
            "critical_sites": crit_names,
            "recommended_crew": best_crew,
            "available_crews": [c["crew_id"] for c in available_crews],
        },
    )
