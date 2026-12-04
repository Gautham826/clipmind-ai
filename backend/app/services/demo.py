"""
Demo accounts for a public demo site.

With DEMO_ACCOUNTS=true, `python -m app.cli seed-demo` (run automatically at
start-up by docker-entrypoint.sh) creates one account per role (Content
Creator, Educator, Learner and Administrator), all with DEMO_PASSWORD, or
resets them if a visitor changed something.

So that the demo stays usable for the next visitor, demo accounts can't change
their password or email, sign everyone out, delete themselves, or delete
videos, quizzes and shares. The demo Administrator is view-only: it can open
every admin page but can't change users, content or settings.

The site owner gets full admin rights through ADMIN_EMAILS (their own
registered account), not through the demo admin.
"""
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.security import hash_password, password_needs_rehash, verify_password
from app.models.user import User, UserRole

DEMO_DOMAIN = "clipmind.demo"
DEMO_ACCOUNTS = [
    ("creator@clipmind.demo", "Demo Creator", UserRole.CONTENT_CREATOR),
    ("educator@clipmind.demo", "Demo Educator", UserRole.EDUCATOR),
    ("learner@clipmind.demo", "Demo Learner", UserRole.LEARNER),
    ("admin@clipmind.demo", "Demo Admin", UserRole.ADMINISTRATOR),
]


def is_demo_account(user: User | None) -> bool:
    return bool(user and settings.demo_accounts and (user.email or "").lower().endswith("@" + DEMO_DOMAIN))


def block_if_demo(user: User | None, action: str = "change this") -> None:
    if is_demo_account(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Demo accounts can't {action}. Register your own account to try it.",
        )


def block_demo_admin_writes(request: Request, current_user: User = Depends(get_current_user)) -> None:
    """Router-level guard for /api/admin: the demo admin may look, not change."""
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        block_if_demo(current_user, "change anything here: the demo admin is view-only")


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
    elif password_needs_rehash(user.hashed_password):
        user.hashed_password = hash_password(password)  # same password, faster hash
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
    results = [(email, _upsert(db, email, name, role, password)) for email, name, role in DEMO_ACCOUNTS]
    db.commit()
    return results


def promote_admin_emails(db: Session) -> list[tuple[str, str]]:
    """Gives the Administrator role to the accounts listed in ADMIN_EMAILS.

    The owner registers normally on the site, adds their email to ADMIN_EMAILS
    and restarts the server: no shell access needed (Render's free plan has none).
    """
    results = []
    for email in settings.admin_email_list:
        if email.endswith("@" + DEMO_DOMAIN):
            results.append((email, "skipped (demo address)"))
            continue
        user = db.query(User).filter(User.email == email).first()
        if user is None:
            results.append((email, "not registered yet"))
        elif user.role == UserRole.ADMINISTRATOR:
            results.append((email, "already admin"))
        else:
            user.role = UserRole.ADMINISTRATOR
            user.token_version = (user.token_version or 0) + 1  # sign in again to get admin access
            results.append((email, "promoted to admin"))
    db.commit()
    return results
