"""Integration tests for auth lifecycle: signup, login, me, logout revocation, password reset."""

import uuid

from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.main import app
from app.models import User


def test_full_auth_lifecycle():
    email = f"workshop_tester_{uuid.uuid4().hex[:10]}@example.com"
    password = "StrongPassword123!"

    try:
        with TestClient(app) as client:
            resp = client.post(
                "/api/auth/signup",
                json={"email": email, "full_name": "Test Student", "password": password},
            )
            assert resp.status_code == 201, resp.text
            token = resp.json()["access_token"]
            headers = {"Authorization": f"Bearer {token}"}

            # /me works
            me = client.get("/api/auth/me", headers=headers)
            assert me.status_code == 200
            assert me.json()["email"] == email

            # Update preferences
            upd = client.put(
                "/api/settings/preferences",
                headers=headers,
                json={"default_city": "Mumbai", "default_budget_inr": 1500, "theme": "dark"},
            )
            assert upd.status_code == 200
            assert upd.json()["default_city"] == "Mumbai"
            assert upd.json()["theme"] == "dark"

            # Password reset request + confirm
            rr = client.post("/api/auth/password-reset/request", json={"email": email})
            assert rr.status_code == 200
            raw_reset = rr.json().get("dev_reset_token")
            assert raw_reset

            new_pw = "NewStrongPass456!"
            conf = client.post(
                "/api/auth/password-reset/confirm",
                json={"token": raw_reset, "new_password": new_pw},
            )
            assert conf.status_code == 200

            # Old password rejected, new password accepted
            bad = client.post("/api/auth/login", json={"email": email, "password": "WrongPassword"})
            assert bad.status_code == 401
            good = client.post("/api/auth/login", json={"email": email, "password": new_pw})
            assert good.status_code == 200
            new_token = good.json()["access_token"]

            # Logout revokes token server-side
            lo = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {new_token}"})
            assert lo.status_code == 200
            after = client.get("/api/auth/me", headers={"Authorization": f"Bearer {new_token}"})
            assert after.status_code == 401
    finally:
        with SessionLocal() as db:
            row = db.query(User).filter(User.email == email).first()
            if row is not None:
                db.delete(row)
                db.commit()
