from datetime import datetime, timedelta

from jose import jwt, JWTError
from passlib.context import CryptContext

from app.core.config import settings

# 10 bcrypt rounds: still a strong, slow hash, but about 4x faster to check than
# passlib's default of 12. That matters on small cloud servers (Render's free
# plan has a tenth of a CPU, where 12 rounds took ~2 s per sign-in).
# Older 12-round hashes keep working and are upgraded at the next sign-in.
pwd_context = CryptContext(
    schemes=["bcrypt"], deprecated="auto", bcrypt__default_rounds=10, bcrypt__max_rounds=10
)


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def password_needs_rehash(hashed_password: str) -> bool:
    """True for hashes made with older settings (e.g. 12 rounds)."""
    return pwd_context.needs_update(hashed_password)


def create_access_token(
    subject: str, role: str, token_version: int = 0, expires_minutes: int | None = None
) -> str:
    expire = datetime.utcnow() + timedelta(
        minutes=expires_minutes or settings.access_token_expire_minutes
    )
    to_encode = {"sub": subject, "role": role, "tv": token_version, "exp": expire}
    return jwt.encode(to_encode, settings.secret_key, algorithm=settings.algorithm)


def decode_access_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        return None