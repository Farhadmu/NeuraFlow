"""Start local FastAPI server, run live E2E API verification + concurrency load test, and print JSON report."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.load_test import run_load_test


def main() -> None:
    root = Path(__file__).resolve().parents[2]
    db_file = root / "backend" / "e2e_verify.db"
    if db_file.exists():
        db_file.unlink()

    env = os.environ.copy()
    env["APP_ENV"] = "development"
    env["DATABASE_URL"] = f"sqlite:///{db_file.as_posix()}"
    env["ALLOW_SQLITE_FALLBACK"] = "true"
    env["PYTHONPATH"] = str(root / "backend")

    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8011",
        ],
        cwd=str(root / "backend"),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    base = "http://127.0.0.1:8011"
    try:
        # Wait for health
        for _ in range(30):
            try:
                r = httpx.get(f"{base}/health", timeout=2.0)
                if r.status_code == 200:
                    break
            except Exception:
                pass
            time.sleep(0.5)

        health = httpx.get(f"{base}/health", timeout=5.0).json()
        queue_res = httpx.get(f"{base}/api/v1/prioritization/queue", timeout=10.0).json()
        offline_val = httpx.get(f"{base}/api/v1/validation/offline", timeout=10.0).json()
        invalid_res = httpx.post(f"{base}/api/v1/ingest/invalid-test", timeout=10.0).json()

        # Live replay B + C together
        httpx.post(f"{base}/api/v1/scenarios/reset", timeout=15.0).raise_for_status()
        b_res = httpx.post(f"{base}/api/v1/scenarios/B/replay", timeout=15.0).json()
        c_res = httpx.post(f"{base}/api/v1/scenarios/C/replay", timeout=15.0).json()

        # Reset back to clean baseline before load test
        httpx.post(f"{base}/api/v1/scenarios/reset", timeout=15.0).raise_for_status()

        # Concurrency load test: 120 requests across 12 concurrent workers
        load_queue = run_load_test(base, "/api/v1/prioritization/queue", total_requests=120, concurrency=12)
        load_health = run_load_test(base, "/health", total_requests=120, concurrency=12)

        report = {
            "health_status": health["status"],
            "dmas_count": len(queue_res["queue"]),
            "offline_validation_accuracy": offline_val["overall_accuracy"],
            "invalid_ingest_accepted": invalid_res["accepted"],
            "invalid_ingest_rejected": invalid_res["rejected"],
            "scenario_b_dhn_pattern": next(
                x["pattern_type"] for x in b_res["after_queue"]["queue"] if x["dma_id"] == "DMA-DHN-003"
            ),
            "scenario_c_global_status": c_res["after_queue"]["global_ingest_status"],
            "load_test_queue": load_queue,
            "load_test_health": load_health,
        }
        print(json.dumps(report, indent=2))
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        if db_file.exists():
            try:
                db_file.unlink()
            except OSError:
                pass


if __name__ == "__main__":
    main()
