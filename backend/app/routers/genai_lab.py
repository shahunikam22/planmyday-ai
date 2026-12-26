"""GenAI Lab endpoints showcasing all 6 GenAI concepts live and transparently."""

from __future__ import annotations

import time

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.genai.agent import get_tool_manifest, run_agent
from app.genai.classifier import DEFAULT_INTENT_LABELS, classifier_service
from app.genai.embeddings import embedding_service
from app.genai.gemini_client import gemini_service
from app.genai.prompt_templates import list_prompt_templates
from app.genai.rag import answer_with_rag
from app.genai.sampling_lab import sampling_lab_service
from app.genai.vector_store import vector_store
from app.models import GenAILog, User
from app.schemas import (
    AgentRunRequest,
    ClassifyRequest,
    RagQueryRequest,
    SamplingExperimentRequest,
    StructuredTestRequest,
    VectorSearchRequest,
)
from app.security import get_optional_user

router = APIRouter(prefix="/api/genai", tags=["genai-lab"])


@router.get("/status")
def get_genai_status(db: Session = Depends(get_db)):
    vector_store.ensure_ready(db)
    return {
        "gemini": gemini_service.get_status(),
        "embeddings": embedding_service.get_status(),
        "classifier": classifier_service.get_status(),
        "sampling": sampling_lab_service.get_status(),
        "vector_store": vector_store.get_stats(),
        "agent_tools": get_tool_manifest(),
        "default_labels": DEFAULT_INTENT_LABELS,
    }


@router.post("/load-neural")
def load_local_neural_models(db: Session = Depends(get_db)):
    """Attempt to download/load local Hugging Face neural models and rebuild FAISS index."""
    emb = embedding_service.retry_load_neural()
    cls = classifier_service.retry_load_neural()
    smp = sampling_lab_service.retry_load_neural()
    idx = vector_store.build_from_db(db)
    return {"embeddings": emb, "classifier": cls, "sampling": smp, "vector_store": idx}


@router.get("/templates")
def get_templates():
    return {"templates": list_prompt_templates()}


@router.post("/structured-output")
def test_structured_output(payload: StructuredTestRequest, db: Session = Depends(get_db)):
    t0 = time.perf_counter()
    parsed, mode, rendered, err = gemini_service.parse_plan_intent(payload.prompt)
    latency = round((time.perf_counter() - t0) * 1000.0, 2)
    db.add(
        GenAILog(
            feature="structured_output",
            mode=mode,
            model_name=gemini_service.get_status()["configured_model"] if mode == "live-gemini" else "demo-pydantic-parser",
            input_summary=payload.prompt[:200],
            output_summary_json=parsed.model_dump(),
            latency_ms=latency,
        )
    )
    db.commit()
    return {
        "mode": mode,
        "error": err,
        "rendered_prompt": rendered,
        "pydantic_schema": "StructuredPlanIntent",
        "validated_json": parsed.model_dump(),
        "latency_ms": latency,
    }


@router.post("/sampling")
def run_sampling_experiment(payload: SamplingExperimentRequest, db: Session = Depends(get_db)):
    t0 = time.perf_counter()
    res = sampling_lab_service.run_experiment(
        db=db,
        prompt=payload.prompt,
        temperature=payload.temperature,
        top_k=payload.top_k,
        top_p=payload.top_p,
        max_new_tokens=payload.max_new_tokens,
        num_samples=payload.num_samples,
        seed=payload.seed,
    )
    res["latency_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
    return res


@router.post("/classify")
def run_classification(payload: ClassifyRequest):
    return classifier_service.classify(payload.text, payload.candidate_labels)


@router.post("/vector-search")
def run_vector_search(payload: VectorSearchRequest, db: Session = Depends(get_db)):
    out = vector_store.search(
        db=db,
        query=payload.query,
        top_k=payload.top_k,
        city=None if (not payload.city or payload.city.lower() == "all") else payload.city,
        doc_type=None,
        ef_search=payload.ef_search,
        compare_exact=True,
    )
    out["index_stats"] = vector_store.get_stats()
    return out


@router.post("/rag")
def run_rag_query(payload: RagQueryRequest, db: Session = Depends(get_db)):
    t0 = time.perf_counter()
    out = answer_with_rag(
        db=db,
        question=payload.question,
        city=None if (not payload.city or payload.city.lower() == "all") else payload.city,
        top_k=payload.top_k,
    )
    out["latency_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
    db.add(
        GenAILog(
            feature="rag_query",
            mode=out["mode"],
            model_name=out["embedding_mode"],
            input_summary=payload.question[:200],
            output_summary_json={"sources": [s["source_id"] for s in out["sources"]]},
            latency_ms=out["latency_ms"],
        )
    )
    db.commit()
    return out


@router.post("/agent")
def run_agent_demo(
    payload: AgentRunRequest,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    t0 = time.perf_counter()
    out = run_agent(db=db, user=current_user, prompt=payload.prompt, city_hint=payload.city)
    out["latency_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
    db.add(
        GenAILog(
            feature="agent_run",
            mode=out["mode"],
            model_name=out["model_used"],
            input_summary=payload.prompt[:200],
            output_summary_json={"tools_called": [t["tool"] for t in out["tool_trace"]]},
            latency_ms=out["latency_ms"],
        )
    )
    db.commit()
    return out


@router.get("/logs")
def get_recent_logs(db: Session = Depends(get_db)):
    rows = db.query(GenAILog).order_by(GenAILog.created_at.desc()).limit(25).all()
    return [
        {
            "id": r.id,
            "feature": r.feature,
            "mode": r.mode,
            "model_name": r.model_name,
            "input_summary": r.input_summary,
            "output_summary": r.output_summary_json,
            "latency_ms": r.latency_ms,
            "created_at": r.created_at,
        }
        for r in rows
    ]
