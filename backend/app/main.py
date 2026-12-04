from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.routers import admin, auth, users, video, processing, shares, exports, quizzes, insights

# Schema is now managed by Alembic migrations (backend/alembic/versions/),
# not by calling Base.metadata.create_all() here. Run `alembic upgrade head`
# to apply pending migrations before starting the app; see
# backend/alembic/README or PROJECT_STATUS.md for the day-to-day workflow.

app = FastAPI(
    title="ClipMind AI API",
    description="AI-powered video summarization & key moments detection platform",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # Lets the browser read the file name of downloads (PDF/Word exports).
    expose_headers=["Content-Disposition"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(video.router)
app.include_router(processing.router)
app.include_router(shares.router)
app.include_router(exports.router)
app.include_router(quizzes.router)
app.include_router(insights.router)
app.include_router(admin.router)
app.include_router(admin.public_router)


@app.get("/api/health", tags=["health"])
def health_check():
    return {"status": "ok", "service": "clipmind-ai-backend"}