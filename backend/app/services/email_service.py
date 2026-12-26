"""Workshop-safe password reset helper (no external SMTP required)."""

from __future__ import annotations

from app.config import DATA_DIR


def deliver_password_reset_link(email: str, raw_token: str) -> dict:
    """In a beginner local workshop with no SMTP server, write the reset link to a local log and return it."""
    reset_log = DATA_DIR / "password_resets_dev.log"
    reset_path = f"/?reset_token={raw_token}"
    entry = f"email={email} | token={raw_token} | link={reset_path}\n"
    with reset_log.open("a", encoding="utf-8") as fh:
        fh.write(entry)
    return {
        "delivery_mode": "local_workshop_preview",
        "note": (
            "No SMTP server is configured in this local workshop build. "
            "Use the reset token below (also saved to backend/data/password_resets_dev.log)."
        ),
        "dev_reset_token": raw_token,
    }
