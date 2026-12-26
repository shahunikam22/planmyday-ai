"""Application configuration loaded from environment variables and .env."""

from __future__ import annotations

import secrets
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent
DATA_DIR = BACKEND_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)


def _default_sqlite_url() -> str:
    db_path = (DATA_DIR / "planmyday.db").resolve().as_posix()
    return f"sqlite:///{db_path}"


def _load_or_create_dev_secret() -> str:
    """Persist a random dev JWT secret locally if none is provided in .env."""
    secret_file = DATA_DIR / ".jwt_dev_secret"
    if secret_file.exists():
        val = secret_file.read_text(encoding="utf-8").strip()
        if len(val) >= 32:
            return val
    generated = secrets.token_urlsafe(48)
    secret_file.write_text(generated, encoding="utf-8")
    return generated


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(PROJECT_ROOT / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "PlanMyDay AI"
    app_tagline: str = "Don't just plan your day. Create an experience."

    # Gemini API
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"

    # Local Hugging Face ML models
    enable_local_ml: bool = True
    hf_embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    hf_classifier_model: str = "cross-encoder/nli-deberta-v3-small"
    hf_sampling_model: str = "distilbert/distilgpt2"

    # Security / Auth
    jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 1440

    # Database (SQLite default; PostgreSQL-compatible!)
    database_url: str = ""

    # Weather (Open-Meteo — free, no key required)
    enable_live_weather: bool = True
    weather_timeout_seconds: float = 4.0

    # CORS
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:8000,http://127.0.0.1:8000"
    )

    @property
    def resolved_gemini_api_key(self) -> str:
        return (self.gemini_api_key or "").strip()

    @property
    def has_gemini_key(self) -> bool:
        key = self.resolved_gemini_api_key
        return bool(key) and not key.lower().startswith("your_")

    @property
    def resolved_database_url(self) -> str:
        url = (self.database_url or "").strip()
        if not url:
            return _default_sqlite_url()
        if url.startswith("sqlite:///./"):
            rel = url.replace("sqlite:///./", "", 1)
            return f"sqlite:///{(BACKEND_DIR / rel).resolve().as_posix()}"
        return url

    @property
    def resolved_jwt_secret(self) -> str:
        sec = (self.jwt_secret or "").strip()
        if not sec or sec == "change-this-to-a-long-random-secret-before-deploying":
            return _load_or_create_dev_secret()
        return sec

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def gemini_supports_sampling_params(self) -> bool:
        """Newer Gemini 3.x / 4.x models ignore temperature, top_k, and top_p."""
        m = self.gemini_model.lower()
        return any(prefix in m for prefix in ("gemini-1.", "gemini-2.0"))


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
