"""PlanMyDay AI — FastAPI entrypoint (also serves prebuilt React SPA when available)."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import PROJECT_ROOT, get_settings
from app.database import SessionLocal, init_db
from app.genai.gemini_client import gemini_service
from app.genai.vector_store import vector_store
from app.routers import activities, auth, chat, genai_lab, plans, settings as settings_router
from app.seed_data import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    with SessionLocal() as db:
        seed_database(db)
        vector_store.build_from_db(db)
    yield


settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    description=settings.app_tagline,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(activities.router)
app.include_router(plans.router)
app.include_router(chat.router)
app.include_router(genai_lab.router)
app.include_router(settings_router.router)


@app.get("/api/health")
def health():
    gem = gemini_service.get_status()
    return {
        "status": "ok",
        "app": settings.app_name,
        "tagline": settings.app_tagline,
        "mode": gem["mode"],
        "gemini_model": gem["configured_model"],
        "database_backend": "sqlite" if settings.resolved_database_url.startswith("sqlite") else "postgresql-or-other",
    }


# Serve prebuilt React SPA (frontend/dist) so start.bat needs ONLY Python installed!
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")
    images_dir = FRONTEND_DIST / "images"
    if images_dir.exists():
        app.mount("/images", StaticFiles(directory=str(images_dir)), name="images")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            return {"detail": "Not found"}
        candidate = (FRONTEND_DIST / full_path).resolve()
        if full_path and candidate.is_file() and str(candidate).startswith(str(FRONTEND_DIST.resolve())):
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
