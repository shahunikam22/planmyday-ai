"""Tests for all 6 GenAI Lab capabilities."""

from fastapi.testclient import TestClient

from app.main import app


def test_genai_lab_endpoints():
    with TestClient(app) as client:
        st = client.get("/api/genai/status")
        assert st.status_code == 200
        s = st.json()
        assert len(s["agent_tools"]) == 8
        assert s["vector_store"]["ntotal"] >= 50
        assert "IndexHNSWFlat" in s["vector_store"]["ann_index_type"]

        # Prompt templates
        tpl = client.get("/api/genai/templates")
        assert tpl.status_code == 200
        assert len(tpl.json()["templates"]) >= 5

        # Structured JSON output validated by Pydantic
        so = client.post(
            "/api/genai/structured-output",
            json={"prompt": "I have ₹1,000, five hours and three friends. Plan something exciting in Pune."},
        )
        assert so.status_code == 200
        vj = so.json()["validated_json"]
        assert vj["city"] == "Pune"
        assert vj["budget_total_inr"] == 1000
        assert vj["group_size"] == 4
        assert vj["duration_hours"] == 5.0

        # Temperature / Top-K / Top-P sampling experiment
        low_t = client.post(
            "/api/genai/sampling",
            json={"prompt": "Afternoon outing in Pune with friends", "temperature": 0.2, "top_k": 5, "top_p": 0.6},
        )
        high_t = client.post(
            "/api/genai/sampling",
            json={"prompt": "Afternoon outing in Pune with friends", "temperature": 1.6, "top_k": 30, "top_p": 0.98},
        )
        assert low_t.status_code == 200 and high_t.status_code == 200
        assert len(low_t.json()["next_token_distribution"]) >= 5
        assert len(high_t.json()["samples"]) == 3

        # Classification
        cls = client.post(
            "/api/genai/classify",
            json={"text": "Indoor board games, cold coffee and museums in Pune"},
        )
        assert cls.status_code == 200
        assert len(cls.json()["predictions"]) >= 5

        # Vector DB ANN search + exact baseline comparison
        vs = client.post(
            "/api/genai/vector-search",
            json={"query": "rainy day museum indoor Pune", "city": "Pune", "top_k": 5, "ef_search": 32},
        )
        assert vs.status_code == 200
        assert len(vs.json()["results"]) == 5
        assert "exact_comparison" in vs.json()
        assert 0.0 <= vs.json()["exact_comparison"]["recall_at_k"] <= 1.0

        # Cited RAG
        rag = client.post(
            "/api/genai/rag",
            json={"question": "How should I stretch ₹1,000 for 4 friends in Pune?", "city": "Pune"},
        )
        assert rag.status_code == 200
        assert len(rag.json()["sources"]) >= 3
        assert "[" in rag.json()["answer"]

        # 8-tool agent
        ag = client.post(
            "/api/genai/agent",
            json={"prompt": "Plan a rainy-day budget outing in Pune", "city": "Pune"},
        )
        assert ag.status_code == 200
        assert len(ag.json()["allowed_tools"]) == 8
        assert len(ag.json()["tool_trace"]) >= 5
