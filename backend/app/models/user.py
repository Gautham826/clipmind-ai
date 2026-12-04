import enum
import uuid
from datetime import datetime

from sqlalchemy import Column, String, DateTime, Enum, Boolean, Integer
from sqlalchemy.dialects.postgresql import UUID

from app.core.database import Base


class UserRole(str, enum.Enum):
    CONTENT_CREATOR = "content_creator"
    LEARNER = "learner"
    EDUCATOR = "educator"
    ADMINISTRATOR = "administrator"


class User(Base):
    """
    Core user record. Role drives RBAC across the platform:
    Content Creator -> upload/manage videos, generate summaries/key moments
    Learner         -> consume content, bookmark, search transcripts
    Educator        -> upload lectures, share summaries, classroom analytics
    Administrator   -> manage users, monitor platform, audit logs
    """
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    full_name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(Enum(UserRole), nullable=False, default=UserRole.LEARNER)
    is_active = Column(Boolean, default=True)
    # Bumped on "Log out all devices" / password change. Every JWT embeds the
    # token_version it was issued with ("tv" claim); a request is rejected if
    # that no longer matches the user's current value, which is how a single
    # click revokes every previously-issued token at once.
    token_version = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)