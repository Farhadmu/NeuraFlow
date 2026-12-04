from __future__ import annotations

import json
import logging
import re
from collections import deque
from datetime import datetime, timezone
from typing import Any, Deque, Dict, List

# Ring buffer of recent structured logs exposed cleanly via /api/v1/system/logs
LOG_BUFFER: Deque[Dict[str, Any]] = deque(maxlen=500)

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"(?:\+?880|0)1[3-9]\d{8}")


def redact_pii(text: str) -> str:
    """Redact potential email addresses or phone numbers from logs."""
    if not text:
        return text
    text = _EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    text = _PHONE_RE.sub("[REDACTED_PHONE]", text)
    return text


class StructuredJsonHandler(logging.Handler):
    def emit(self, record: logging.LogRecord) -> None:
        try:
            msg = redact_pii(record.getMessage())
            entry: Dict[str, Any] = {
                "ts": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                "level": record.levelname,
                "logger": record.name,
                "message": msg,
            }
            extra_data = getattr(record, "extra_data", None)
            if isinstance(extra_data, dict):
                entry["data"] = {
                    k: redact_pii(str(v)) if isinstance(v, str) else v
                    for k, v in extra_data.items()
                }
            LOG_BUFFER.append(entry)
        except Exception:
            pass


def setup_logging(level: int = logging.INFO) -> None:
    root = logging.getLogger()
    root.setLevel(level)
    if not any(isinstance(h, StructuredJsonHandler) for h in root.handlers):
        json_handler = StructuredJsonHandler()
        root.addHandler(json_handler)
    if not any(isinstance(h, logging.StreamHandler) for h in root.handlers):
        stream = logging.StreamHandler()
        formatter = logging.Formatter(
            "%(asctime)s | %(levelname)s | %(name)s | %(message)s"
        )
        stream.setFormatter(formatter)
        root.addHandler(stream)


def log_event(logger_name: str, message: str, level: str = "INFO", **kwargs: Any) -> None:
    logger = logging.getLogger(logger_name)
    lvl = getattr(logging, level.upper(), logging.INFO)
    logger.log(lvl, message, extra={"extra_data": kwargs})


def get_recent_logs(limit: int = 100, level: str | None = None) -> List[Dict[str, Any]]:
    items = list(LOG_BUFFER)
    if level:
        items = [x for x in items if x.get("level") == level.upper()]
    return list(reversed(items[-limit:]))
