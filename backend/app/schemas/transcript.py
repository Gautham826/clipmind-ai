import uuid
from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, field_validator

from app.services.languages import clean_text


class TranscriptSegment(BaseModel):
    start: float
    end: float
    text: str

    @field_validator("text")
    @classmethod
    def _clean(cls, v: str) -> str:
        return clean_text(v)


class TranscriptOut(BaseModel):
    id: uuid.UUID
    video_id: uuid.UUID
    transcript: str
    language: Optional[str] = None
    segments: Optional[List[TranscriptSegment]] = None
    created_at: datetime
    updated_at: datetime

    @field_validator("transcript")
    @classmethod
    def _clean_transcript(cls, v: str) -> str:
        return clean_text(v)

    class Config:
        from_attributes = True


class TranscriptUpdate(BaseModel):
    """
    Payload for saving edits made in the Transcript Editor.
    Either edited segments (preferred — regenerates the flat transcript
    text from them) or a raw transcript string can be sent.
    """
    segments: Optional[List[TranscriptSegment]] = None
    transcript: Optional[str] = None