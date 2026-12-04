"""
Demo accounts for a public demo site.

With DEMO_ACCOUNTS=true, `python -m app.cli seed-demo` (run automatically at
start-up by docker-entrypoint.sh) creates one account per role, or resets it
if a visitor changed it. Demo accounts can't change their password or email,
sign everyone out, or delete themselves, so the next visitor can still log in.
"""
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password, verify_password
from app.models.user import User, UserRole

DEMO_DOMAIN = "clipmind.demo"
PUBLIC_DEMO_ACCOUNTS = [
    ("creator@clipmind.demo", "Demo Creator", UserRole.CONTENT_CREATOR),
    ("educator@clipmind.demo", "Demo Educator", UserRole.EDUCATOR),
    ("learner@clipmind.demo", "Demo Learner", UserRole.LEARNER),
]
ADMIN_DEMO_ACCOUNT = ("admin@clipmind.demo", "Demo Admin", UserRole.ADMINISTRATOR)


def is_demo_account(user: User | None) -> bool:
    return bool(user and settings.demo_accounts and (user.email or "").lower().endswith("@" + DEMO_DOMAIN))


def block_if_demo(user: User | None, action: str = "change this") -> None:
    if is_demo_account(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Demo accounts can't {action}. Register your own account to try it.",
        )


def _upsert(db: Session, email: str, name: str, role: UserRole, password: str) -> str:
    user = db.query(User).filter(User.email == email).first()
    if user is None:
        db.add(User(email=email, full_name=name, role=role, hashed_password=hash_password(password), is_active=True))
        return "created"
    changed = False
    if not verify_password(password, user.hashed_password):
        user.hashed_password = hash_password(password)
        user.token_version = (user.token_version or 0) + 1
        changed = True
    for field, value in (("full_name", name), ("role", role), ("is_active", True)):
        if getattr(user, field) != value:
            setattr(user, field, value)
            changed = True
    return "reset" if changed else "ok"


def seed_demo_accounts(db: Session) -> list[tuple[str, str]]:
    """Creates/resets the demo accounts. Returns [(email, outcome), ...]."""
    password = settings.demo_password
    if len(password) < 8:
        raise ValueError("DEMO_PASSWORD must be at least 8 characters")
    results = [(email, _upsert(db, email, name, role, password)) for email, name, role in PUBLIC_DEMO_ACCOUNTS]
    admin_password = settings.demo_admin_password.strip()
    if admin_password:
        if len(admin_password) < 12:
            raise ValueError("DEMO_ADMIN_PASSWORD must be at least 12 characters")
        if admin_password == password:
            raise ValueError("DEMO_ADMIN_PASSWORD must be different from DEMO_PASSWORD")
        email, name, role = ADMIN_DEMO_ACCOUNT
        results.append((email, _upsert(db, email, name, role, admin_password)))
    db.commit()
    return results
