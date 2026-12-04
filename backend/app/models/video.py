import enum
import uuid
from datetime import datetime

from sqlalchemy import Column, String, DateTime, Enum, Float, ForeignKey, Text
from sqlalchemy.dialects.postgresql import UUID, JSON
from sqlalchemy.dialects.postgresql import ARRAY

from app.core.database import Base


class VideoSourceType(str, enum.Enum):
    UPLOAD = "upload"
    YOUTUBE_URL = "youtube_url"


class VideoStatus(str, enum.Enum):
    UPLOADED = "uploaded"
    PROCESSING = "processing"
    DONE = "done"
    FAILED = "failed"


class Video(Base):
    """
    Core video record. Supports either a locally-uploaded file or a
    remote source URL (e.g. YouTube), driven by source_type.
    """
    __tablename__ = "videos"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)

    title = Column(String(255), nullable=False)
    source_type = Column(Enum(VideoSourceType), nullable=False, default=VideoSourceType.UPLOAD)

    file_path = Column(String(500), nullable=True)   # set when source_type == UPLOAD
    source_url = Column(String(1000), nullable=True)  # set when source_type == YOUTUBE_URL

    status = Column(Enum(VideoStatus), nullable=False, default=VideoStatus.UPLOADED)
    # Whisper language code chosen at upload (e.g. "ta"); None = auto-detect.
    spoken_language = Column(String(10), nullable=True)
    duration_seconds = Column(Float, nullable=True)

    # AI pipeline results
    summary = Column(Text, nullable=True)          # detailed summary
    summary_short = Column(Text, nullable=True)    # short/highlight summary (PRD requires both)
    keywords = Column(ARRAY(String), nullable=True)
    key_moments = Column(JSON, nullable=True)   # list of {timestamp, title, description}
    analytics = Column(JSON, nullable=True)     # dict of computed metrics
    # Chapters, highlights and tone over time (see services/video_insights.py)
    insights = Column(JSON, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)