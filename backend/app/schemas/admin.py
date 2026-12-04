import uuid
from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, Field

from app.models.processing_job import JobStatus, JobStep
from app.models.user import UserRole
from app.models.video import VideoSourceType, VideoStatus


class AdminUserOut(BaseModel):
    id: uuid.UUID
    full_name: str
    email: str
    role: UserRole
    is_active: bool
    created_at: datetime
    video_count: int = 0
    last_login_at: Optional[datetime] = None


class AdminUserList(BaseModel):
    items: list[AdminUserOut]
    total: int


class AdminUserUpdate(BaseModel):
    role: Optional[UserRole] = None
    is_active: Optional[bool] = None


class AdminVideoOut(BaseModel):
    id: uuid.UUID
    title: str
    status: VideoStatus
    source_type: VideoSourceType
    source_url: Optional[str] = None
    duration_seconds: Optional[float] = None
    size_bytes: Optional[int] = None
    owner_id: uuid.UUID
    owner_name: Optional[str] = None
    owner_email: Optional[str] = None
    created_at: datetime


class AdminVideoList(BaseModel):
    items: list[AdminVideoOut]
    total: int


class AdminJobOut(BaseModel):
    id: uuid.UUID
    video_id: uuid.UUID
    video_title: str
    owner_email: Optional[str] = None
    status: JobStatus
    current_step: JobStep
    progress: int
    error_message: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    duration_seconds: Optional[float] = None
    is_stuck: bool = False


class AdminJobList(BaseModel):
    items: list[AdminJobOut]
    total: int
    counts: dict[str, int]


class AuditLogOut(BaseModel):
    id: uuid.UUID
    actor_id: Optional[uuid.UUID] = None
    actor_email: Optional[str] = None
    action: str
    target_type: Optional[str] = None
    target_id: Optional[str] = None
    details: Optional[dict[str, Any]] = None
    ip_address: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class AuditLogList(BaseModel):
    items: list[AuditLogOut]
    total: int
    actions: list[str]


class PlatformSettingsOut(BaseModel):
    allow_registration: bool
    youtube_import_enabled: bool
    max_upload_size_mb: int
    announcement: Optional[str] = None
    updated_by_email: Optional[str] = None
    updated_at: Optional[datetime] = None
    # Read-only facts about this deployment, shown for context.
    storage_backend: str
    whisper_model: str
    groq_model: str

    class Config:
        from_attributes = True


class PlatformSettingsUpdate(BaseModel):
    allow_registration: Optional[bool] = None
    youtube_import_enabled: Optional[bool] = None
    max_upload_size_mb: Optional[int] = Field(default=None, ge=1, le=5000)
    announcement: Optional[str] = Field(default=None, max_length=500)


class PublicPlatformInfo(BaseModel):
    """What any visitor/user may know about the platform's switches."""
    allow_registration: bool
    youtube_import_enabled: bool
    # Why YouTube import is off, for the upload screen ("server" or "admin").
    youtube_off_reason: Optional[str] = None
    max_upload_size_mb: int
    announcement: Optional[str] = None


class AdminOverview(BaseModel):
    users: dict[str, Any]
    videos: dict[str, Any]
    jobs: dict[str, Any]
    storage: dict[str, Any]
    activity: list[dict[str, Any]]
    recent_events: list[AuditLogOut]