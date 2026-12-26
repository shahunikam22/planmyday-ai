"""Cited RAG pipeline combining FAISS HNSW ANN search + grounded answer synthesis."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.genai.gemini_client import gemini_service
from app.genai.prompt_templates import PROMPT_TEMPLATES
from app.genai.vector_store import vector_store


def retrieve_context(
    db: Session,
    query: str,
    city: str | None = None,
    top_k: int = 5,
    rainy_only: bool = False,
) -> dict:
    search_out = vector_store.search(
        db=db,
        query=query,
        top_k=top_k,
        city=city,
        doc_type=None,
        rainy_only=rainy_only,
        compare_exact=False,
    )
    sources = [
        {
            "source_id": r["source_id"],
            "doc_type": r["doc_type"],
            "title": r["title"],
            "city": r["city"],
            "source_label": r["source_label"],
            "snippet": r["snippet"],
            "similarity_score": r["similarity_score"],
            "is_sample_data": r["is_sample_data"],
        }
        for r in search_out["results"]
    ]
    context_text = "\n\n".join(
        f"[{s['source_id']}] {s['title']} ({s['city']} · {s['source_label']}):\n{s['snippet']}"
        for s in sources
    )
    return {
        "query": query,
        "search_method": search_out["search_method"],
        "embedding_mode": search_out["embedding_mode"],
        "ann_latency_ms": search_out["ann_latency_ms"],
        "sources": sources,
        "context_text": context_text,
    }


def answer_with_rag(
    db: Session,
    question: str,
    city: str | None = None,
    top_k: int = 5,
) -> dict:
    retrieved = retrieve_context(db=db, query=question, city=city, top_k=top_k)
    tpl = PROMPT_TEMPLATES["rag_qa_grounded_v1"]
    rendered_prompt = tpl["user_template"].format(
        question=question,
        context_chunks=retrieved["context_text"] or "No matching sources found.",
    )

    llm_answer, mode, err = gemini_service.generate_text(
        system_instruction=tpl["system"],
        user_content=rendered_prompt,
    )

    if llm_answer:
        answer = llm_answer
    elif not retrieved["sources"]:
        answer = "No relevant documents or activities were found in the sample knowledge base."
    else:
        lines = [
            "Based strictly on the top retrieved sample sources (Demo Mode extractive RAG — no fabricated claims):"
        ]
        for s in retrieved["sources"][:3]:
            lines.append(f"• {s['title']} ({s['city']}): {s['snippet']} [{s['source_id']}]")
        answer = "\n".join(lines)

    return {
        "question": question,
        "answer": answer,
        "mode": mode,
        "error": err,
        "prompt_template": tpl["name"],
        "search_method": retrieved["search_method"],
        "embedding_mode": retrieved["embedding_mode"],
        "ann_latency_ms": retrieved["ann_latency_ms"],
        "sources": retrieved["sources"],
    }
