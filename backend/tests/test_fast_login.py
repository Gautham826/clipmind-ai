"""Old 12-round password hashes still work and are upgraded to the faster setting."""
from passlib.context import CryptContext

from app.core.database import SessionLocal
from app.models.user import User, UserRole
from tests.conftest import login


def test_old_hash_still_signs_in_and_is_upgraded(client):
    old_hash = CryptContext(schemes=["bcrypt"], bcrypt__rounds=12).hash("password123")
    db = SessionLocal()
    db.add(User(email="old@example.com", full_name="Old", role=UserRole.LEARNER, hashed_password=old_hash, is_active=True))
    db.commit()
    db.close()

    assert login(client, "old@example.com", "password123")

    db = SessionLocal()
    new_hash = db.query(User).filter(User.email == "old@example.com").first().hashed_password
    db.close()
    assert new_hash.startswith("$2b$10$") and new_hash != old_hash
    assert login(client, "old@example.com", "password123")  # still the same password
