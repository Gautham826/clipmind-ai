import uuid
from datetime import datetime
from typing import Optional, Any

from pydantic import BaseModel

from app.models.video import VideoSourceType, VideoStatus


class VideoOut(BaseModel):
    id: uuid.UUID
    owner_id: uuid.UUID
    title: str
    source_type: VideoSourceType
    file_path: Optional[str] = None
    source_url: Optional[str] = None
    status: VideoStatus
    duration_seconds: Optional[float] = None
    spoken_language: Optional[str] = None

    # AI pipeline results (Phase 4)
    summary: Optional[str] = None
    summary_short: Optional[str] = None
    keywords: Optional[list[str]] = None
    key_moments: Optional[list[dict[str, Any]]] = None
    analytics: Optional[dict[str, Any]] = None
    insights: Optional[dict[str, Any]] = None

    created_at: datetime
    updated_at: datetime

    # "owner" for your own videos, "shared" when someone shared it with you
    # (read-only: no transcript editing, deleting or re-sharing).
    access: str = "owner"
    shared_by_name: Optional[str] = None
    share_note: Optional[str] = None

    class Config:
        from_attributes = True