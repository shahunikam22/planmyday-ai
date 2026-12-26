"""FAISS Vector Database with Approximate Nearest-Neighbour (HNSW) & Exact comparison."""

from __future__ import annotations

import json
import threading
import time
from typing import Any

import faiss
import numpy as np
from sqlalchemy.orm import Session

from app.config import DATA_DIR
from app.genai.embeddings import embedding_service
from app.models import Activity, KnowledgeDoc

INDEX_PATH = DATA_DIR / "faiss_hnsw.index"
META_PATH = DATA_DIR / "faiss_meta.json"


def _activity_to_text(act: Activity) -> str:
    tags = ", ".join(act.tags or [])
    highlights = "; ".join(act.highlights or [])
    indoor = "indoor rainy-day safe" if act.rainy_day_friendly else "outdoor"
    price = "free" if act.estimated_cost_per_person_inr == 0 else f"₹{act.estimated_cost_per_person_inr} per person"
    return (
        f"{act.name}. City: {act.city}. Area: {act.area}. Category: {act.category}. "
        f"{act.description} Highlights: {highlights}. Tags: {tags}. "
        f"Setting: {indoor}. Energy: {act.energy_level}. Time: {act.best_time_of_day}. "
        f"Sample cost: {price}. Duration: {act.duration_minutes} minutes."
    )


def _doc_to_text(doc: KnowledgeDoc) -> str:
    return f"{doc.title}. City: {doc.city}. Topic: {doc.topic}. {doc.content}"


class FaissVectorStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._hnsw_index: faiss.IndexHNSWFlat | None = None
        self._exact_index: faiss.IndexFlatIP | None = None
        self._meta: list[dict[str, Any]] = []
        self._dim: int = 0
        self._built_with_mode: str = ""
        self._hnsw_m: int = 32
        self._ef_construction: int = 64

    def build_from_db(self, db: Session) -> dict[str, Any]:
        """Build both ANN (IndexHNSWFlat) and exact (IndexFlatIP) FAISS indices."""
        activities = db.query(Activity).order_by(Activity.id).all()
        docs = db.query(KnowledgeDoc).order_by(KnowledgeDoc.id).all()

        texts: list[str] = []
        meta: list[dict[str, Any]] = []

        for act in activities:
            texts.append(_activity_to_text(act))
            meta.append(
                {
                    "vector_id": len(meta),
                    "source_id": act.id,
                    "doc_type": "activity",
                    "city": act.city,
                    "category": act.category,
                    "title": act.name,
                    "area": act.area,
                    "rainy_day_friendly": act.rainy_day_friendly,
                    "is_indoor": act.is_indoor,
                    "estimated_cost_per_person_inr": act.estimated_cost_per_person_inr,
                    "duration_minutes": act.duration_minutes,
                    "snippet": act.description,
                    "source_label": f"Sample Activity Catalog · {act.price_source_label}",
                    "is_sample_data": True,
                }
            )

        for doc in docs:
            texts.append(_doc_to_text(doc))
            meta.append(
                {
                    "vector_id": len(meta),
                    "source_id": doc.id,
                    "doc_type": "knowledge",
                    "city": doc.city,
                    "category": doc.topic,
                    "title": doc.title,
                    "area": doc.city,
                    "rainy_day_friendly": None,
                    "is_indoor": None,
                    "estimated_cost_per_person_inr": None,
                    "duration_minutes": None,
                    "snippet": doc.content,
                    "source_label": doc.source_label,
                    "is_sample_data": doc.is_sample_data,
                }
            )

        if not texts:
            return {"ntotal": 0, "dimension": 0}

        vectors = embedding_service.embed_texts(texts)
        vectors = np.ascontiguousarray(vectors, dtype=np.float32)
        faiss.normalize_L2(vectors)
        dim = int(vectors.shape[1])

        hnsw = faiss.IndexHNSWFlat(dim, self._hnsw_m, faiss.METRIC_INNER_PRODUCT)
        hnsw.hnsw.efConstruction = self._ef_construction
        hnsw.hnsw.efSearch = 32
        hnsw.add(vectors)

        exact = faiss.IndexFlatIP(dim)
        exact.add(vectors)

        with self._lock:
            self._hnsw_index = hnsw
            self._exact_index = exact
            self._meta = meta
            self._dim = dim
            self._built_with_mode = embedding_service.mode

        # Persist ANN index + metadata to disk for transparency/restarts
        try:
            faiss.write_index(hnsw, str(INDEX_PATH))
            META_PATH.write_text(
                json.dumps(
                    {
                        "dimension": dim,
                        "embedding_mode": self._built_with_mode,
                        "hnsw_m": self._hnsw_m,
                        "items": meta,
                    },
                    indent=2,
                ),
                encoding="utf-8",
            )
        except Exception:
            pass

        return self.get_stats()

    def ensure_ready(self, db: Session) -> None:
        if self._hnsw_index is None or self._built_with_mode != embedding_service.mode:
            self.build_from_db(db)

    def get_stats(self) -> dict[str, Any]:
        return {
            "library": f"faiss-cpu {getattr(faiss, '__version__', 'installed')}",
            "ann_index_type": "IndexHNSWFlat (Hierarchical Navigable Small World)",
            "exact_index_type": "IndexFlatIP (Exact brute-force baseline)",
            "metric": "Cosine similarity (Inner Product on L2-normalized vectors)",
            "hnsw_m": self._hnsw_m,
            "ef_construction": self._ef_construction,
            "dimension": self._dim,
            "ntotal": len(self._meta),
            "activity_vectors": sum(1 for m in self._meta if m["doc_type"] == "activity"),
            "knowledge_vectors": sum(1 for m in self._meta if m["doc_type"] == "knowledge"),
            "embedding_mode": self._built_with_mode,
            "persisted_index_exists": INDEX_PATH.exists(),
        }

    def search(
        self,
        db: Session,
        query: str,
        top_k: int = 6,
        city: str | None = None,
        doc_type: str | None = None,
        rainy_only: bool = False,
        max_cost_per_person: int | None = None,
        ef_search: int = 32,
        compare_exact: bool = False,
    ) -> dict[str, Any]:
        self.ensure_ready(db)
        assert self._hnsw_index is not None and self._exact_index is not None

        qvec = embedding_service.embed_query(query).reshape(1, -1).astype(np.float32)
        qvec = np.ascontiguousarray(qvec)
        faiss.normalize_L2(qvec)

        fetch_k = min(len(self._meta), max(top_k * 5, 30))

        self._hnsw_index.hnsw.efSearch = max(8, min(128, int(ef_search)))
        t0 = time.perf_counter()
        ann_scores, ann_ids = self._hnsw_index.search(qvec, fetch_k)
        ann_ms = (time.perf_counter() - t0) * 1000.0

        def _filter_results(scores_row: np.ndarray, ids_row: np.ndarray) -> list[dict[str, Any]]:
            out: list[dict[str, Any]] = []
            for score, idx in zip(scores_row, ids_row):
                if idx < 0 or idx >= len(self._meta):
                    continue
                item = self._meta[int(idx)]
                if doc_type and item["doc_type"] != doc_type:
                    continue
                if city and item["city"].lower() != city.lower():
                    if not (doc_type is None and item["doc_type"] == "knowledge" and item["city"] == "All"):
                        continue
                if rainy_only and item["doc_type"] == "activity" and not item["rainy_day_friendly"]:
                    continue
                if (
                    max_cost_per_person is not None
                    and item["doc_type"] == "activity"
                    and item["estimated_cost_per_person_inr"] is not None
                    and item["estimated_cost_per_person_inr"] > max_cost_per_person
                ):
                    continue
                out.append(
                    {
                        **item,
                        "similarity_score": round(float(score), 4),
                        "rank": len(out) + 1,
                    }
                )
                if len(out) >= top_k:
                    break
            return out

        ann_results = _filter_results(ann_scores[0], ann_ids[0])
        response: dict[str, Any] = {
            "query": query,
            "search_method": "FAISS IndexHNSWFlat (ANN)",
            "embedding_mode": self._built_with_mode,
            "ef_search": int(ef_search),
            "ann_latency_ms": round(ann_ms, 3),
            "results": ann_results,
        }

        if compare_exact:
            t1 = time.perf_counter()
            exact_scores, exact_ids = self._exact_index.search(qvec, fetch_k)
            exact_ms = (time.perf_counter() - t1) * 1000.0
            exact_results = _filter_results(exact_scores[0], exact_ids[0])
            ann_set = {r["source_id"] for r in ann_results}
            exact_set = {r["source_id"] for r in exact_results}
            recall = len(ann_set & exact_set) / max(1, len(exact_set))
            response["exact_comparison"] = {
                "exact_method": "FAISS IndexFlatIP (Brute Force)",
                "exact_latency_ms": round(exact_ms, 3),
                "recall_at_k": round(recall, 4),
                "overlap_count": len(ann_set & exact_set),
                "exact_results": exact_results,
            }

        return response


vector_store = FaissVectorStore()
