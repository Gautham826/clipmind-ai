import uuid
from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID

from app.core.database import Base


class VideoShare(Base):
    """
    One video shared by its owner with one other user (e.g. an educator
    sharing a lecture with a learner). The recipient can watch the video and
    read its summary, key moments and transcript, but can't edit or delete it.
    """
    __tablename__ = "video_shares"
    __table_args__ = (UniqueConstraint("video_id", "recipient_id", name="uq_video_share_recipient"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    video_id = Column(UUID(as_uuid=True), ForeignKey("videos.id"), nullable=False, index=True)
    shared_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    recipient_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    note = Column(String(500), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    # Set the first time the recipient opens the video; drives "opened" counts.
    viewed_at = Column(DateTime, nullable=True)
