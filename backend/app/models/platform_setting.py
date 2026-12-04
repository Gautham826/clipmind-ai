from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text

from app.core.database import Base


class PlatformSettings(Base):
    """
    Platform-wide switches an administrator can change without a redeploy.
    Always a single row (id = 1); see app.services.platform.get_platform_settings.
    """
    __tablename__ = "platform_settings"

    id = Column(Integer, primary_key=True, default=1)
    allow_registration = Column(Boolean, nullable=False, default=True)
    youtube_import_enabled = Column(Boolean, nullable=False, default=True)
    max_upload_size_mb = Column(Integer, nullable=False, default=500)
    announcement = Column(Text, nullable=True)
    updated_by_email = Column(String(255), nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)