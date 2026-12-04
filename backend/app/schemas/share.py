import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, field_validator

from app.models.video import VideoSourceType, VideoStatus


class ShareCreate(BaseModel):
    # One or more email addresses; the frontend splits on commas/new lines.
    emails: list[str] = Field(..., min_length=1, max_length=50)
    note: Optional[str] = Field(default=None, max_length=500)

    @field_validator("emails")
    @classmethod
    def _clean_emails(cls, v: list[str]) -> list[str]:
        seen: list[str] = []
        for raw in v:
            email = raw.strip().lower()
            if email and email not in seen:
                seen.append(email)
        if not seen:
            raise ValueError("Enter at least one email address")
        return seen

    @field_validator("note")
    @classmethod
    def _clean_note(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return v.strip() or None


class ShareRecipientOut(BaseModel):
    id: uuid.UUID
    recipient_id: uuid.UUID
    recipient_name: str
    recipient_email: str
    recipient_role: str
    note: Optional[str] = None
    created_at: datetime
    viewed_at: Optional[datetime] = None


class ShareCreateResult(BaseModel):
    added: list[ShareRecipientOut]
    already_shared: list[str]
    not_found: list[str]
    skipped: list[str]  # yourself, or deactivated accounts


class SharedVideoOut(BaseModel):
    """A video someone shared with the current user ("Shared with me")."""
    share_id: uuid.UUID
    video_id: uuid.UUID
    title: str
    status: VideoStatus
    source_type: VideoSourceType
    duration_seconds: Optional[float] = None
    summary_short: Optional[str] = None
    keywords: Optional[list[str]] = None
    key_moment_count: int = 0
    shared_by_name: str
    shared_by_email: str
    shared_by_role: str
    note: Optional[str] = None
    shared_at: datetime
    viewed_at: Optional[datetime] = None
    # A published quiz is waiting for this learner.
    quiz_available: bool = False


class SentShareStats(BaseModel):
    video_id: uuid.UUID
    shared_count: int
    viewed_count: int
