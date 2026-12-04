import enum
import uuid
from datetime import datetime

from sqlalchemy import Column, String, DateTime, Enum, ForeignKey, Integer, Text
from sqlalchemy.dialects.postgresql import UUID

from app.core.database import Base


class JobStatus(str, enum.Enum):
    QUEUED = "QUEUED"
    PROCESSING = "PROCESSING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"


class JobStep(str, enum.Enum):
    VIDEO_UPLOADED = "VIDEO_UPLOADED"
    AUDIO_EXTRACTION = "AUDIO_EXTRACTION"
    TRANSCRIPTION = "TRANSCRIPTION"
    SUMMARY_GENERATION = "SUMMARY_GENERATION"
    KEY_MOMENT_DETECTION = "KEY_MOMENT_DETECTION"
    KEYWORD_EXTRACTION = "KEYWORD_EXTRACTION"
    ANALYTICS = "ANALYTICS"
    COMPLETED = "COMPLETED"


class ProcessingJob(Base):
    """
    Tracks the async AI processing pipeline for a single video.
    """
    __tablename__ = "processing_jobs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    video_id = Column(UUID(as_uuid=True), ForeignKey("videos.id"), nullable=False, index=True)

    status = Column(Enum(JobStatus), nullable=False, default=JobStatus.QUEUED)
    current_step = Column(Enum(JobStep), nullable=False, default=JobStep.VIDEO_UPLOADED)
    progress = Column(Integer, nullable=False, default=0)

    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    error_message = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)