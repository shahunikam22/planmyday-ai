"""Hugging Face zero-shot classification (DeBERTa-v3-small) with honest embedding fallback."""

from __future__ import annotations

import threading
from typing import Any

import numpy as np

from app.config import get_settings
from app.genai.embeddings import embedding_service

DEFAULT_INTENT_LABELS = [
    "food",
    "heritage",
    "nature",
    "cafes",
    "art",
    "shopping",
    "adventure",
    "wellness",
    "entertainment",
    "science",
]


class ClassifierService:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._pipe: Any = None
        self._checked = False
        self._mode = "embedding-similarity-fallback"
        self._error: str | None = None

    def _peek(self) -> None:
        settings = get_settings()
        if not settings.enable_local_ml:
            self._mode = "embedding-similarity-fallback"
            self._error = "ENABLE_LOCAL_ML=false"
            self._checked = True
            return
        try:
            import importlib.util

            if importlib.util.find_spec("transformers") is None or importlib.util.find_spec("torch") is None:
                self._mode = "embedding-similarity-fallback"
                self._error = "transformers/torch not installed (optional requirements-ml.txt)"
                self._checked = True
                return
        except Exception:
            pass
        self._mode = "embedding-similarity-fallback"
        self._error = "Zero-shot HF model installed but not yet loaded (click 'Load Neural Models' in GenAI Lab)."

    def retry_load_neural(self) -> dict:
        settings = get_settings()
        if not settings.enable_local_ml:
            return self.get_status()
        with self._lock:
            self._checked = True
            try:
                from transformers import pipeline

                self._pipe = pipeline(
                    "zero-shot-classification",
                    model=settings.hf_classifier_model,
                )
                self._mode = "huggingface-zero-shot-nli"
                self._error = None
            except Exception as exc:
                self._pipe = None
                self._mode = "embedding-similarity-fallback"
                self._error = f"{type(exc).__name__}: {str(exc)[:180]}"
        return self.get_status()

    def get_status(self) -> dict:
        if not self._checked:
            self._peek()
        settings = get_settings()
        return {
            "mode": self._mode,
            "is_neural": self._pipe is not None,
            "model_name": settings.hf_classifier_model if self._pipe is not None else "cosine-similarity-fallback",
            "configured_hf_model": settings.hf_classifier_model,
            "note": (
                "Real Hugging Face zero-shot NLI classification active."
                if self._pipe is not None
                else (
                    "Using cosine similarity over embeddings + keyword cues as fallback because "
                    "the DeBERTa zero-shot model isn't loaded yet."
                )
            ),
            "load_error": self._error,
        }

    def classify(self, text: str, candidate_labels: list[str] | None = None) -> dict:
        if not self._checked:
            self._peek()
        labels = [lbl.strip() for lbl in (candidate_labels or DEFAULT_INTENT_LABELS) if lbl.strip()]
        if not labels:
            labels = list(DEFAULT_INTENT_LABELS)

        if self._pipe is not None:
            raw = self._pipe(text, labels, multi_label=True)
            scores = [
                {"label": lbl, "score": round(float(sc), 4)}
                for lbl, sc in zip(raw["labels"], raw["scores"])
            ]
            return {
                "text": text,
                "mode": self._mode,
                "is_neural": True,
                "model_name": get_settings().hf_classifier_model,
                "predictions": scores,
                "top_labels": [s["label"] for s in scores[:3] if s["score"] >= 0.35] or [scores[0]["label"]],
            }

        # Honest fallback: embedding cosine similarity + exact keyword signal
        low = text.lower()
        keyword_map = {
            "food": ("food", "eat", "snack", "biryani", "misal", "chaat", "street", "dinner", "lunch", "breakfast"),
            "heritage": ("heritage", "history", "fort", "palace", "temple", "cave", "monument", "old city"),
            "nature": ("nature", "park", "garden", "lake", "hill", "sunset", "beach", "trail", "walk", "sea"),
            "cafes": ("cafe", "café", "coffee", "tea", "chai", "bakery", "bookshop", "dessert"),
            "art": ("art", "museum", "gallery", "painting", "craft", "culture", "photo"),
            "shopping": ("shop", "shopping", "market", "bazaar", "mall", "souvenir"),
            "adventure": ("exciting", "adventure", "hike", "trek", "climb", "thrill", "active", "cycle"),
            "wellness": ("calm", "relax", "peaceful", "quiet", "wellness", "unwind", "chill"),
            "entertainment": ("exciting", "fun", "game", "board game", "bowling", "arcade", "friends", "party"),
            "science": ("science", "planetarium", "space", "tech", "learn", "museum", "ai", "robots"),
        }

        text_vec = embedding_service.embed_query(text)
        label_texts = [f"Day outing activity about {lbl}: {' '.join(keyword_map.get(lbl.lower(), (lbl,)))}" for lbl in labels]
        label_vecs = embedding_service.embed_texts(label_texts)
        sims = np.dot(label_vecs, text_vec)

        scored = []
        for lbl, sim in zip(labels, sims):
            kw_hits = sum(1 for kw in keyword_map.get(lbl.lower(), (lbl.lower(),)) if kw in low)
            raw_score = max(0.0, float(sim)) + 0.18 * kw_hits
            scored.append((lbl, min(0.99, round(raw_score, 4))))

        scored.sort(key=lambda x: x[1], reverse=True)
        # Normalize lightly for clean display
        max_sc = max((s for _, s in scored), default=1.0) or 1.0
        preds = [{"label": lbl, "score": round(min(0.98, sc / max(max_sc, 0.5)), 4)} for lbl, sc in scored]
        top_labels = [p["label"] for p in preds[:3] if p["score"] >= 0.45] or [preds[0]["label"]]

        return {
            "text": text,
            "mode": self._mode,
            "is_neural": False,
            "model_name": f"embedding-similarity-fallback ({embedding_service.mode})",
            "predictions": preds,
            "top_labels": top_labels,
        }


classifier_service = ClassifierService()
