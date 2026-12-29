import os
import sys
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api.database import get_database_backend, lifespan
from api.dependencies import DbSession
from api.routers import (
    auth_router,
    events_router,
    members_router,
    memories_router,
    notifications_router,
    rules_router,
)
from api.services import get_upload_dir


def _get_cors_origins() -> list[str]:
    origins = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5500,http://127.0.0.1:5500,http://localhost:8000,http://127.0.0.1:8000",
        ).split(",")
        if origin.strip()
    ]
    vercel_url = os.getenv("VERCEL_URL", "").strip()
    if vercel_url:
        origin = vercel_url if vercel_url.startswith("http") else f"https://{vercel_url}"
        if origin not in origins:
            origins.append(origin)
    return origins


app = FastAPI(
    title="steamCam API — Cổng cộng đồng Hội Bé Cam",
    version="1.1.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

if (ROOT / "css").is_dir():
    app.mount("/css", StaticFiles(directory=ROOT / "css"), name="css")
if (ROOT / "html").is_dir():
    app.mount("/html", StaticFiles(directory=ROOT / "html"), name="html")
if (ROOT / "img").is_dir():
    app.mount("/img", StaticFiles(directory=ROOT / "img"), name="img")
if (ROOT / "js").is_dir():
    app.mount("/js", StaticFiles(directory=ROOT / "js"), name="js")

UPLOAD_DIR = get_upload_dir()
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")


@app.get("/api/health")
def health_check(db: DbSession):
    db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "database": get_database_backend(),
    }


app.include_router(auth_router)
app.include_router(members_router)
app.include_router(rules_router)
app.include_router(events_router)
app.include_router(notifications_router)
app.include_router(memories_router)


@app.get("/", include_in_schema=False)
def serve_index():
    return RedirectResponse(url="/html/dang_nhap.html")
