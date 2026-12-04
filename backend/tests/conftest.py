"""
Test setup. Runs against a real PostgreSQL database (default: clipmind_test on
localhost:5432), because the models use Postgres types (UUID, ARRAY, JSON).

    TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/clipmind_test pytest

The database is migrated to the latest Alembic revision once, and every table
is emptied before each test. The AI pipeline is replaced with a no-op so tests
don't need Whisper, ffmpeg or a Groq key.
"""
import os
import sys

import pytest

TEST_DB = os.environ.get("TEST_DATABASE_URL", "postgresql://clipmind:clipmind@localhost:5432/clipmind_test")
os.environ["DATABASE_URL"] = TEST_DB  # must be set before the app is imported

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND_DIR)

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.core.database import SessionLocal, engine  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402
from app.services import storage as storage_module  # noqa: E402

TABLES = ["quiz_attempts", "quizzes", "video_shares", "audit_logs", "processing_jobs", "transcripts", "videos", "platform_settings", "users"]


@pytest.fixture(scope="session", autouse=True)
def _migrate():
    cwd = os.getcwd()
    os.chdir(BACKEND_DIR)
    try:
        cfg = Config(os.path.join(BACKEND_DIR, "alembic.ini"))
        command.upgrade(cfg, "head")
    finally:
        os.chdir(cwd)
    yield


@pytest.fixture(autouse=True)
def _clean(tmp_path, monkeypatch):
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE " + ", ".join(TABLES) + " CASCADE"))
    # Uploaded files go to a temp folder, and the AI pipeline does nothing.
    monkeypatch.setattr(storage_module, "_backend_instance", storage_module.LocalStorageBackend(str(tmp_path / "uploads")))
    import app.routers.video as video_router
    monkeypatch.setattr(video_router, "_run_processing_pipeline", lambda *a, **k: None)
    monkeypatch.setattr(video_router, "_download_and_process_youtube", lambda *a, **k: None)
    yield


@pytest.fixture
def client():
    from app.main import app
    with TestClient(app) as c:
        yield c


def make_user(email, role=UserRole.CONTENT_CREATOR, password="password123", active=True, name="Test User"):
    db = SessionLocal()
    try:
        user = User(full_name=name, email=email, hashed_password=hash_password(password), role=role, is_active=active)
        db.add(user)
        db.commit()
        db.refresh(user)
        return user
    finally:
        db.close()


def login(client, email, password="password123"):
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def admin_headers(client):
    make_user("admin@example.com", UserRole.ADMINISTRATOR, name="Ada Admin")
    return login(client, "admin@example.com")


@pytest.fixture
def creator_headers(client):
    make_user("creator@example.com", UserRole.CONTENT_CREATOR, name="Cara Creator")
    return login(client, "creator@example.com")
