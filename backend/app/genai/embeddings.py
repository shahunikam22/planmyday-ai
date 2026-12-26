"""Embedding service: Sentence Transformers (all-MiniLM-L6-v2) with transparent 384-d fallback."""

from __future__ import annotations

import hashlib
import re
import threading
from typing import Any

import numpy as np

from app.config import get_settings

EMBEDDING_DIM = 384
_TOKEN_RE = re.compile(r"[a-z0-9]+")


def _hashed_ngram_embed(text: str, dim: int = EMBEDDING_DIM) -> np.ndarray:
    """Deterministic L2-normalized 384-d hashed word + char-trigram vector (no neural model needed).

    Clearly labelled as fallback when sentence-transformers isn't installed or loaded.
    """
    vec = np.zeros(dim, dtype=np.float32)
    low = (text or "").lower()
    tokens = _TOKEN_RE.findall(low)
    for tok in tokens:
        h = int(hashlib.blake2b(f"w:{tok}".encode("utf-8"), digest_size=8).hexdigest(), 16)
        idx = h % dim
        sign = 1.0 if ((h >> 32) & 1) == 0 else -1.0
        vec[idx] += sign * 1.4
        # Sub-word char trigrams capture fuzzy stems (e.g. walk/walking, museum/museums)
        if len(tok) >= 4:
            padded = f"<{tok}>"
            for i in range(len(padded) - 2):
                tri = padded[i : i + 3]
                th = int(hashlib.blake2b(f"c:{tri}".encode("utf-8"), digest_size=8).hexdigest(), 16)
                tidx = th % dim
                tsign = 1.0 if ((th >> 32) & 1) == 0 else -1.0
                vec[tidx] += tsign * 0.45
    norm = float(np.linalg.norm(vec))
    if norm > 1e-8:
        vec /= norm
    return vec


class EmbeddingService:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._model: Any = None
        self._mode: str = "not_initialized"
        self._error: str | None = None
        self._dim: int = EMBEDDING_DIM
        self._checked_neural = False

    def _try_init_neural(self) -> None:
        settings = get_settings()
        if not settings.enable_local_ml:
            self._mode = "fallback-hashed-ngram-384d"
            self._error = "ENABLE_LOCAL_ML=false in .env"
            self._checked_neural = True
            return

        with self._lock:
            if self._checked_neural:
                return
            self._checked_neural = True
            try:
                from sentence_transformers import SentenceTransformer

                model = SentenceTransformer(settings.hf_embedding_model)
                self._model = model
                dim = model.get_sentence_embedding_dimension()
                self._dim = int(dim) if dim else EMBEDDING_DIM
                self._mode = "huggingface-sentence-transformers"
                self._error = None
            except Exception as exc:
                self._model = None
                self._dim = EMBEDDING_DIM
                self._mode = "fallback-hashed-ngram-384d"
                self._error = f"{type(exc).__name__}: {str(exc)[:180]}"

    def retry_load_neural(self) -> dict:
        with self._lock:
            self._checked_neural = False
        self._try_init_neural()
        return self.get_status()

    def get_status(self) -> dict:
        if not self._checked_neural:
            # Peek lightly without blocking startup with huge downloads if not installed
            self._peek_availability()
        settings = get_settings()
        return {
            "mode": self._mode,
            "is_neural": self._model is not None,
            "model_name": settings.hf_embedding_model if self._model is not None else "hashed-ngram-384d (fallback)",
            "configured_hf_model": settings.hf_embedding_model,
            "dimension": self._dim,
            "note": (
                "Real Hugging Face Sentence Transformers embeddings active."
                if self._model is not None
                else (
                    "Using deterministic 384-d hashed word/trigram vectors inside FAISS HNSW "
                    "because sentence-transformers isn't loaded yet. Install backend/requirements-ml.txt "
                    "and click 'Load Neural Models' in GenAI Lab for true transformer embeddings."
                )
            ),
            "load_error": self._error,
        }

    def _peek_availability(self) -> None:
        settings = get_settings()
        if not settings.enable_local_ml:
            self._mode = "fallback-hashed-ngram-384d"
            self._error = "ENABLE_LOCAL_ML=false"
            self._checked_neural = True
            return
        try:
            import importlib.util

            if importlib.util.find_spec("sentence_transformers") is None:
                self._mode = "fallback-hashed-ngram-384d"
                self._error = "sentence-transformers not installed (optional requirements-ml.txt)"
                self._checked_neural = True
                return
        except Exception:
            pass
        # Defer heavy download/load until explicitly triggered or already cached
        self._mode = "fallback-hashed-ngram-384d"
        self._error = "Neural model installed but not yet loaded (trigger via GenAI Lab to download/load)."

    def embed_texts(self, texts: list[str]) -> np.ndarray:
        if not self._checked_neural:
            self._peek_availability()
        if self._model is not None:
            vecs = self._model.encode(texts, normalize_embeddings=True, convert_to_numpy=True)
            return np.asarray(vecs, dtype=np.float32)
        return np.vstack([_hashed_ngram_embed(t, self._dim) for t in texts]).astype(np.float32)

    def embed_query(self, query: str) -> np.ndarray:
        return self.embed_texts([query])[0]

    @property
    def dimension(self) -> int:
        return self._dim

    @property
    def mode(self) -> str:
        if not self._checked_neural:
            self._peek_availability()
        return self._mode

    @property
    def is_neural(self) -> bool:
        return self._model is not None


embedding_service = EmbeddingService()
