"""End-to-end tests for catalog (>=50 activities), plan generation, edit, save, share, chat commands, delete."""

from fastapi.testclient import TestClient

from app.main import app


def test_catalog_has_at_least_50_sample_activities():
    with TestClient(app) as client:
        meta = client.get("/api/activities/meta")
        assert meta.status_code == 200
        data = meta.json()
        assert data["total_activities"] >= 50
        assert data["is_sample_data"] is True

        acts = client.get("/api/activities?city=Pune")
        assert acts.status_code == 200
        assert len(acts.json()) >= 15

        goa_acts = client.get("/api/activities?city=Goa")
        assert goa_acts.status_code == 200
        assert len(goa_acts.json()) >= 10


def test_goa_plan_generation():
    with TestClient(app) as client:
        gen = client.post(
            "/api/plans/generate",
            json={
                "prompt": "Sunset beach, Fontainhas walk and coastal snacks in Goa under ₹1,000 for 3 friends"
            },
        )
        assert gen.status_code == 201, gen.text
        plan = gen.json()
        assert plan["city"] == "Goa"
        assert plan["group_size"] == 4
        assert plan["computed_group_cost_inr"] <= 1000
        assert len(plan["items"]) >= 2
        client.delete(f"/api/plans/{plan['id']}")


def test_pune_example_plan_and_all_7_chat_commands():
    with TestClient(app) as client:
        gen = client.post(
            "/api/plans/generate",
            json={
                "prompt": "I have ₹1,000, five hours and three friends. Plan something exciting in Pune."
            },
        )
        assert gen.status_code == 201, gen.text
        plan = gen.json()
        plan_id = plan["id"]

        assert plan["city"] == "Pune"
        assert plan["budget_total_inr"] == 1000
        assert plan["group_size"] == 4  # user + 3 friends
        assert plan["duration_hours"] == 5.0
        assert len(plan["items"]) >= 2
        assert plan["computed_group_cost_inr"] <= 1000
        assert plan["computed_total_minutes"] <= 300
        assert len(plan["rag_sources"]) >= 1
        assert len(plan["agent_trace"]) >= 4
        assert plan["validation"]["computed_by"] == "python_arithmetic_engine"

        # Save + Share
        saved = client.post(f"/api/plans/{plan_id}/save")
        assert saved.status_code == 200
        assert saved.json()["is_saved"] is True

        share = client.post(f"/api/plans/{plan_id}/share")
        assert share.status_code == 200
        token = share.json()["share_token"]
        public = client.get(f"/api/plans/shared/{token}")
        assert public.status_code == 200
        assert public.json()["id"] == plan_id

        # All 7 chat commands
        for cmd in ("explain", "add", "replace", "alternative", "cheaper", "rainy-day", "shorter"):
            r = client.post(
                f"/api/chat/{plan_id}/message",
                json={"message": f"Please make it {cmd}", "command_hint": cmd},
            )
            assert r.status_code == 200, f"cmd={cmd} failed: {r.text}"
            body = r.json()
            assert body["command_executed"] == cmd
            assert len(body["assistant_message"]["tool_trace"]) >= 3

        # Confirm rainy-day turned on
        final_plan = client.get(f"/api/plans/{plan_id}").json()
        assert final_plan["rainy_day_mode"] is True

        # History retrieved
        hist = client.get(f"/api/chat/{plan_id}/messages")
        assert hist.status_code == 200
        assert len(hist.json()) == 14

        # Delete
        deleted = client.delete(f"/api/plans/{plan_id}")
        assert deleted.status_code == 200
        assert client.get(f"/api/plans/{plan_id}").status_code == 404
