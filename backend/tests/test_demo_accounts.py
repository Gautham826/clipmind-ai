"""Demo accounts: seeded per role, reset at start-up, protected from changes."""
import pytest

from app.cli import seed_demo
from app.core.config import settings
from app.core.database import SessionLocal
from app.models.user import User, UserRole
from app.services.demo import seed_demo_accounts
from tests.conftest import login


@pytest.fixture
def demo_on(monkeypatch):
    monkeypatch.setattr(settings, "demo_accounts", True)
    monkeypatch.setattr(settings, "demo_password", "ClipMind@Demo1")
    monkeypatch.setattr(settings, "demo_admin_password", "")


def _seed():
    db = SessionLocal()
    try:
        return dict(seed_demo_accounts(db))
    finally:
        db.close()


def _headers(client, email):
    return login(client, email, "ClipMind@Demo1")


def test_seed_creates_one_account_per_role_without_admin(client, demo_on):
    assert _seed() == {"creator@clipmind.demo": "created", "educator@clipmind.demo": "created",
                       "learner@clipmind.demo": "created"}
    db = SessionLocal()
    roles = {u.email: u.role for u in db.query(User).all()}
    db.close()
    assert roles == {"creator@clipmind.demo": UserRole.CONTENT_CREATOR, "educator@clipmind.demo": UserRole.EDUCATOR,
                     "learner@clipmind.demo": UserRole.LEARNER}
    for email in roles:
        assert login(client, email, "ClipMind@Demo1")


def test_admin_only_with_its_own_strong_password(client, demo_on, monkeypatch):
    monkeypatch.setattr(settings, "demo_admin_password", "short")
    with pytest.raises(ValueError):
        _seed()
    monkeypatch.setattr(settings, "demo_admin_password", "ClipMind@Demo1")  # same as public one
    with pytest.raises(ValueError):
        _seed()
    monkeypatch.setattr(settings, "demo_admin_password", "Private-Admin-2026!")
    assert _seed()["admin@clipmind.demo"] == "created"
    h = login(client, "admin@clipmind.demo", "Private-Admin-2026!")
    assert client.get("/api/admin/overview", headers=h).status_code == 200


def test_seed_again_repairs_changed_accounts(client, demo_on):
    _seed()
    db = SessionLocal()
    u = db.query(User).filter(User.email == "learner@clipmind.demo").first()
    u.role, u.is_active, u.full_name = UserRole.EDUCATOR, False, "Renamed"
    db.commit()
    db.close()
    out = _seed()
    assert out["learner@clipmind.demo"] == "reset" and out["creator@clipmind.demo"] == "ok"
    db = SessionLocal()
    u = db.query(User).filter(User.email == "learner@clipmind.demo").first()
    assert (u.role, u.is_active, u.full_name) == (UserRole.LEARNER, True, "Demo Learner")
    db.close()


def test_demo_accounts_cannot_be_changed_or_deleted(client, demo_on):
    _seed()
    h = _headers(client, "creator@clipmind.demo")
    r = client.post("/api/users/me/change-password", headers=h,
                    json={"current_password": "ClipMind@Demo1", "new_password": "hacked12345"})
    assert r.status_code == 403 and "Demo accounts" in r.json()["detail"]
    assert client.patch("/api/users/me", headers=h, json={"email": "me@evil.com"}).status_code == 403
    assert client.post("/api/users/me/logout-all", headers=h).status_code == 403
    r = client.request("DELETE", "/api/users/me", headers=h, json={"current_password": "ClipMind@Demo1"})
    assert r.status_code == 403
    # still works for the next visitor
    assert login(client, "creator@clipmind.demo", "ClipMind@Demo1")
    # but demo accounts can still use the app
    assert client.get("/api/videos/", headers=h).status_code == 200


def test_demo_password_reset_is_refused(client, demo_on):
    _seed()
    from app.services.password_reset import create_reset_token
    db = SessionLocal()
    user = db.query(User).filter(User.email == "learner@clipmind.demo").first()
    token = create_reset_token(user)
    db.close()
    r = client.post("/api/auth/reset-password", json={"token": token, "new_password": "takeover123"})
    assert r.status_code == 403


def test_flag_off_does_nothing(client, monkeypatch):
    monkeypatch.setattr(settings, "demo_accounts", False)
    assert seed_demo(only_if_enabled=True) == 0
    db = SessionLocal()
    assert db.query(User).count() == 0
    db.close()
