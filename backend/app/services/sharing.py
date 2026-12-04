"""
Who may see a video: its owner, or anyone it has been shared with.
Only the owner may change it (edit transcript, delete, share, re-run).
"""
from datetime import datetime
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.video import Video
from app.models.video_share import VideoShare


def get_viewable_video(db: Session, video_id, user: User) -> tuple[Video, Optional[VideoShare]]:
    """
    Return (video, share). share is None when the user owns the video.
    404 if the video doesn't exist, 403 if it's neither theirs nor shared with them.
    """
    video = db.query(Video).filter(Video.id == video_id).first()
    if video is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")
    if video.owner_id == user.id:
        return video, None
    share = (
        db.query(VideoShare)
        .filter(VideoShare.video_id == video.id, VideoShare.recipient_id == user.id)
        .first()
    )
    if share is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your video")
    return video, share


def mark_viewed(db: Session, share: Optional[VideoShare]) -> None:
    """Record the first time a recipient opens a shared video."""
    if share is not None and share.viewed_at is None:
        share.viewed_at = datetime.utcnow()
        db.commit()
