from datetime import datetime, timedelta

import pytest
from jose import jwt

import app.routers.auth as auth_router
from app.core.config import settings
from app.core.database import SessionLocal
from app.models.audit_log import AuditLog
from app.models.user import User

from conftest import login, make_user


@pytest.fixture(autouse=True)
def _capture_mail(monkeypatch):
    """Collect 'sent' emails instead of printing/sending them; reset the cooldown."""
    sent = []
    monkeypatch.setattr(auth_router, "send_email", lambda to, subject, text, html=None: sent.append({"to": to, "text": text}))
    auth_router._last_reset_request.clear()
    return sent


def _link_token(mail):
    line = next(l for l in mail["text"].splitlines() if "/reset-password?token=" in l)
    return line.split("token=", 1)[1].strip()


def test_forgot_password_sends_link_for_existing_user(client, _capture_mail):
    make_user("sam@example.com", name="Sam Student")
    r = client.post("/api/auth/forgot-password", json={"email": "SAM@example.com"})
    assert r.status_code == 200
    assert r.json()["delivery"] in ("email", "console")
    assert len(_capture_mail) == 1
    assert _capture_mail[0]["to"] == "sam@example.com"
    assert f"{settings.frontend_origin}/reset-password?token=" in _capture_mail[0]["text"]


def test_unknown_and_inactive_emails_get_same_answer_and_no_mail(client, _capture_mail):
    make_user("off@example.com", active=False)
    a = client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
    b = client.post("/api/auth/forgot-password", json={"email": "off@example.com"})
    assert a.status_code == b.status_code == 200
    assert a.json() == b.json()
    assert _capture_mail == []


def test_reset_changes_password_signs_out_and_link_is_single_use(client, _capture_mail):
    make_user("sam@example.com")
    old_headers = login(client, "sam@example.com")
    client.post("/api/auth/forgot-password", json={"email": "sam@example.com"})
    token = _link_token(_capture_mail[0])

    r = client.post("/api/auth/reset-password", json={"token": token, "new_password": "brandnew123"})
    assert r.status_code == 204, r.text

    # Old password no longer works, new one does, old sessions are signed out.
    assert client.post("/api/auth/login", json={"email": "sam@example.com", "password": "password123"}).status_code == 401
    login(client, "sam@example.com", "brandnew123")
    assert client.get("/api/auth/me", headers=old_headers).status_code == 401

    # The same link can't be used twice.
    again = client.post("/api/auth/reset-password", json={"token": token, "new_password": "another123"})
    assert again.status_code == 400

    db = SessionLocal()
    try:
        actions = [a for (a,) in db.query(AuditLog.action).all()]
    finally:
        db.close()
    assert "auth.password_reset_requested" in actions and "auth.password_reset" in actions


def test_expired_wrong_purpose_and_garbage_tokens_are_rejected(client):
    user = make_user("sam@example.com")
    expired = jwt.encode(
        {"sub": str(user.id), "purpose": "password_reset", "fp": "x", "exp": datetime.utcnow() - timedelta(minutes=1)},
        settings.secret_key, algorithm=settings.algorithm,
    )
    login_token = login(client, "sam@example.com")["Authorization"].split()[1]
    for bad in (expired, login_token, "not-a-real-token-at-all"):
        r = client.post("/api/auth/reset-password", json={"token": bad, "new_password": "brandnew123"})
        assert r.status_code == 400, bad


def test_short_new_password_is_rejected(client, _capture_mail):
    make_user("sam@example.com")
    client.post("/api/auth/forgot-password", json={"email": "sam@example.com"})
    token = _link_token(_capture_mail[0])
    r = client.post("/api/auth/reset-password", json={"token": token, "new_password": "short"})
    assert r.status_code == 422


def test_requests_are_rate_limited_per_email(client, _capture_mail):
    make_user("sam@example.com")
    for _ in range(3):
        assert client.post("/api/auth/forgot-password", json={"email": "sam@example.com"}).status_code == 200
    assert len(_capture_mail) == 1


def test_link_dies_after_normal_password_change(client, _capture_mail):
    make_user("sam@example.com")
    client.post("/api/auth/forgot-password", json={"email": "sam@example.com"})
    token = _link_token(_capture_mail[0])
    headers = login(client, "sam@example.com")
    r = client.post("/api/users/me/change-password", headers=headers,
                    json={"current_password": "password123", "new_password": "changed123"})
    assert r.status_code == 204
    assert client.post("/api/auth/reset-password", json={"token": token, "new_password": "brandnew123"}).status_code == 400
    db = SessionLocal()
    try:
        assert db.query(User).filter(User.email == "sam@example.com").count() == 1
    finally:
        db.close()
