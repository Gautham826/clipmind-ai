"""
Command-line helpers, run from the backend folder:

    python -m app.cli make-admin you@example.com
    python -m app.cli list-admins

Sign-up can't create administrators (by design), so this is how the first
admin is made: register a normal account in the app, then promote it here.
"""
import sys

from app.core.database import SessionLocal
from app.models.user import User, UserRole
from app.services.platform import record_event


def make_admin(email: str) -> int:
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email.strip().lower()).first() or \
            db.query(User).filter(User.email == email.strip()).first()
        if user is None:
            print(f"No account found for {email}. Register it in the app first.")
            return 1
        if user.role == UserRole.ADMINISTRATOR and user.is_active:
            print(f"{user.email} is already an active administrator.")
            return 0
        previous = user.role.value
        user.role = UserRole.ADMINISTRATOR
        user.is_active = True
        user.token_version = (user.token_version or 0) + 1  # sign in again to get the new role
        db.commit()
        record_event(db, "admin.user_role_changed", None, actor_email="cli", target_type="user", target_id=user.id,
                     details={"email": user.email, "role": {"from": previous, "to": "administrator"}})
        print(f"{user.email} is now an administrator. Sign out and sign in again to open the admin console.")
        return 0
    finally:
        db.close()


def list_admins() -> int:
    db = SessionLocal()
    try:
        admins = db.query(User).filter(User.role == UserRole.ADMINISTRATOR).all()
        if not admins:
            print("No administrators yet. Run: python -m app.cli make-admin you@example.com")
        for a in admins:
            print(f"{a.email}  ({'active' if a.is_active else 'deactivated'})")
        return 0
    finally:
        db.close()


def main(argv: list[str]) -> int:
    if len(argv) >= 2 and argv[0] == "make-admin":
        return make_admin(argv[1])
    if argv[:1] == ["list-admins"]:
        return list_admins()
    print(__doc__)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))