"""
Forgot-password links.

The link carries a signed, short-lived token (no extra database table). It
embeds a fingerprint of the user's current password hash, so it stops
working the moment the password changes: each link can be used only once,
and an old link is dead after any later reset or password change.
"""
import hashlib
import html
from datetime import datetime, timedelta
from typing import Optional

from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.user import User

PURPOSE = "password_reset"


def _fingerprint(user: User) -> str:
    return hashlib.sha256(f"{user.hashed_password}:{user.token_version}".encode()).hexdigest()[:24]


def create_reset_token(user: User) -> str:
    expire = datetime.utcnow() + timedelta(minutes=settings.password_reset_expire_minutes)
    payload = {"sub": str(user.id), "purpose": PURPOSE, "fp": _fingerprint(user), "exp": expire}
    return jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)


def user_from_reset_token(db: Session, token: str) -> Optional[User]:
    """The user a valid, unused, unexpired token belongs to, else None."""
    try:
        data = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        return None
    if data.get("purpose") != PURPOSE or not data.get("sub"):
        return None
    user = db.query(User).filter(User.id == data["sub"]).first()
    if user is None or not user.is_active or data.get("fp") != _fingerprint(user):
        return None
    return user


def reset_link(token: str) -> str:
    return f"{settings.frontend_origin.rstrip('/')}/reset-password?token={token}"


def reset_email(user: User, link: str) -> tuple[str, str, str]:
    """(subject, plain text, html) for the reset email."""
    minutes = settings.password_reset_expire_minutes
    subject = "Reset your ClipMind password"
    text = (
        f"Hi {user.full_name},\n\n"
        f"We got a request to reset the password for your ClipMind account ({user.email}).\n"
        f"Open this link to choose a new password. It works once and expires in {minutes} minutes:\n\n"
        f"{link}\n\n"
        "If you didn't ask for this, you can ignore this email. Your password won't change.\n\n"
        "- ClipMind AI"
    )
    name = html.escape(user.full_name)
    safe_link = html.escape(link, quote=True)
    body = f"""<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f1f1f">
  <h2 style="color:#7b2cbf">Reset your ClipMind password</h2>
  <p>Hi {name},</p>
  <p>We got a request to reset the password for your ClipMind account.</p>
  <p><a href="{safe_link}" style="display:inline-block;background:#9d4edd;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Choose a new password</a></p>
  <p style="color:#555;font-size:14px">The link works once and expires in {minutes} minutes.
  If you didn't ask for this, ignore this email and your password stays the same.</p>
</div>"""
    return subject, text, body
