from pydantic import BaseModel, field_validator
from typing import Optional
import uuid

from app.models.video import VideoStatus
from app.services.languages import normalize_language
from app.services.youtube_service import extract_video_id


class YouTubeImportRequest(BaseModel):
    url: str
    title: Optional[str] = None
    # Spoken language (Whisper code like "ta"); blank/"auto" = detect automatically.
    language: Optional[str] = None

    @field_validator("language")
    @classmethod
    def check_language(cls, v: Optional[str]) -> Optional[str]:
        return normalize_language(v)

    @field_validator("url")
    @classmethod
    def must_be_youtube_url(cls, v: str) -> str:
        # Strict host + video-id check (not a substring match) so this endpoint
        # can't be used to make the server fetch arbitrary URLs.
        if extract_video_id(v) is None:
            raise ValueError("URL must be a valid YouTube video link")
        return v.strip()

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip()
        return v[:255] or None


class YouTubeImportResponse(BaseModel):
    videoId: uuid.UUID
    status: VideoStatus